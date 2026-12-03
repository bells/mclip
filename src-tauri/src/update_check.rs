//! Shared manual and opt-in background checks for public desktop releases.

use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use reqwest::{redirect::Policy, Client, StatusCode};
use semver::Version;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tokio::sync::{Mutex, Notify};

use crate::desktop_state::DesktopStateRepository;
use crate::diagnostics::{log_error, open_project_link};
use crate::settings::{resolve_app_language, settings_path, ResolvedAppLanguage};
use crate::storage::write_text_atomically;

const RELEASE_URL: &str = "https://api.github.com/repos/bells/mclip/releases/latest";
const CHECK_INTERVAL: Duration = Duration::from_secs(24 * 60 * 60);
const STARTUP_DELAY: Duration = Duration::from_secs(20);
const MAX_RELEASE_BYTES: usize = 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UpdateCheckResult {
    Available { latest_version: String },
    UpToDate { current_version: String },
    NotFound,
}

type CheckResult = Result<UpdateCheckResult, &'static str>;

#[derive(Default)]
pub struct UpdateChecker {
    history: Mutex<CheckHistory>,
    settings_changed: Notify,
}

#[derive(Default)]
struct CheckHistory {
    last_attempt: Option<u64>,
    last_completed: Option<(Instant, CheckResult)>,
    notified_version: Option<String>,
}

impl UpdateChecker {
    pub fn wake(&self) {
        self.settings_changed.notify_one();
    }
}

#[tauri::command]
pub async fn check_for_updates(window: WebviewWindow) -> CheckResult {
    if window.label() != "preferences" {
        return Err("updateCheckUnavailable");
    }

    let started = Instant::now();
    let app = window.app_handle();
    let checker = app.state::<UpdateChecker>();
    let mut history = checker.history.lock().await;
    // A manual check waiting for an in-flight request can use that request's result.
    if let Some((completed, result)) = &history.last_completed {
        if *completed >= started {
            return result.clone();
        }
    }
    check_and_record(app, &mut history, last_attempt_path(app)).await
}

pub fn start_automatic_checks(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let checker = app.state::<UpdateChecker>();
        let repository = app.state::<DesktopStateRepository>();

        let _ = tokio::time::timeout(STARTUP_DELAY, checker.settings_changed.notified()).await;
        loop {
            if let Some(delay) = check_automatically(&app, &checker, &repository).await {
                let _ = tokio::time::timeout(delay, checker.settings_changed.notified()).await;
            } else {
                checker.settings_changed.notified().await;
            }
        }
    });
}

async fn check_automatically(
    app: &AppHandle,
    checker: &UpdateChecker,
    repository: &DesktopStateRepository,
) -> Option<Duration> {
    if !repository.settings().ok()?.auto_check_updates {
        return None;
    }

    let mut history = checker.history.lock().await;
    let path = last_attempt_path(app);
    if history.last_attempt.is_none() {
        if let Some(path) = path.clone() {
            history.last_attempt = tauri::async_runtime::spawn_blocking(move || {
                std::fs::read_to_string(path).ok()?.trim().parse().ok()
            })
            .await
            .ok()
            .flatten();
        }
    }
    if let Some(delay) = time_until_next_check(history.last_attempt, now_seconds()) {
        return Some(delay);
    }
    if !repository.settings().ok()?.auto_check_updates {
        return None;
    }

    if let Ok(UpdateCheckResult::Available { latest_version }) =
        check_and_record(app, &mut history, path).await
    {
        let settings = repository.settings().ok()?;
        if settings.auto_check_updates
            && history.notified_version.as_deref() != Some(latest_version.as_str())
        {
            show_update_notice(
                app,
                &latest_version,
                resolve_app_language(&settings.language),
            );
            history.notified_version = Some(latest_version);
        }
    }

    Some(CHECK_INTERVAL)
}

fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn time_until_next_check(last_attempt: Option<u64>, now: u64) -> Option<Duration> {
    let elapsed = Duration::from_secs(now.checked_sub(last_attempt?)?);
    CHECK_INTERVAL
        .checked_sub(elapsed)
        .filter(|delay| !delay.is_zero())
}

fn last_attempt_path(app: &AppHandle) -> Option<PathBuf> {
    Some(settings_path(app).ok()?.with_file_name("update-last-check"))
}

async fn check_and_record(
    app: &AppHandle,
    history: &mut CheckHistory,
    path: Option<PathBuf>,
) -> CheckResult {
    let result = fetch_latest_release(&app.package_info().version).await;
    if let Err(code) = result {
        log_error(app, "updates", code);
    }

    let checked_at = now_seconds();
    history.last_attempt = Some(checked_at);
    if let Some(path) = path {
        if !matches!(
            tauri::async_runtime::spawn_blocking(move || {
                write_text_atomically(&path, &checked_at.to_string())
            })
            .await,
            Ok(Ok(()))
        ) {
            log_error(app, "updates", "updateCheckTimeWriteFailed");
        }
    }
    history.last_completed = Some((Instant::now(), result.clone()));
    result
}

async fn fetch_latest_release(current: &Version) -> CheckResult {
    let client = Client::builder()
        .user_agent("mclip")
        .redirect(Policy::none())
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| "updateCheckClientFailed")?;
    fetch_release(&client, RELEASE_URL, current).await
}

async fn fetch_release(client: &Client, url: &str, current: &Version) -> CheckResult {
    let mut response = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "updateCheckRequestFailed")?;
    match response.status() {
        StatusCode::NOT_FOUND => return Ok(UpdateCheckResult::NotFound),
        StatusCode::OK => {}
        _ => return Err("updateCheckHttpError"),
    }

    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "updateCheckReadFailed")?
    {
        if body.len() + chunk.len() > MAX_RELEASE_BYTES {
            return Err("updateCheckResponseTooLarge");
        }
        body.extend_from_slice(&chunk);
    }
    classify_release(&body, current)
}

fn classify_release(body: &[u8], current: &Version) -> CheckResult {
    #[derive(Deserialize)]
    struct GitHubRelease {
        tag_name: String,
        draft: bool,
        prerelease: bool,
    }

    let release: GitHubRelease =
        serde_json::from_slice(body).map_err(|_| "updateCheckInvalidRelease")?;
    let latest = Version::parse(release.tag_name.trim().trim_start_matches(['v', 'V']))
        .map_err(|_| "updateCheckInvalidRelease")?;
    if release.draft || release.prerelease || !latest.pre.is_empty() {
        return Ok(UpdateCheckResult::NotFound);
    }

    Ok(if latest.cmp_precedence(current).is_gt() {
        UpdateCheckResult::Available {
            latest_version: latest.to_string(),
        }
    } else {
        UpdateCheckResult::UpToDate {
            current_version: current.to_string(),
        }
    })
}

fn show_update_notice(app: &AppHandle, latest: &str, language: ResolvedAppLanguage) {
    let current = &app.package_info().version;
    let (title, message, open, later) = match language {
        ResolvedAppLanguage::ZhCn => (
            "mclip 有新版本",
            format!("mclip {latest} 已发布。当前版本为 {current}。"),
            "打开下载页",
            "稍后",
        ),
        ResolvedAppLanguage::En => (
            "mclip Update Available",
            format!("mclip {latest} is available. You’re running {current}."),
            "Open Download Page",
            "Later",
        ),
        ResolvedAppLanguage::Ja => (
            "mclip のアップデート",
            format!("mclip {latest} が公開されました。現在のバージョンは {current} です。"),
            "ダウンロードページを開く",
            "後で",
        ),
    };

    let handle = app.clone();
    app.dialog()
        .message(message)
        .title(title)
        .buttons(MessageDialogButtons::OkCancelCustom(
            open.into(),
            later.into(),
        ))
        .show(move |confirmed| {
            if confirmed && open_project_link(handle.clone(), "latestRelease".into()).is_err() {
                log_error(&handle, "updates", "updateNoticeOpenReleaseFailed");
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn background_checks_share_a_daily_interval_across_restarts() {
        let day = CHECK_INTERVAL.as_secs();
        assert_eq!(
            time_until_next_check(Some(day), 2 * day - 1),
            Some(Duration::from_secs(1))
        );
        assert_eq!(time_until_next_check(Some(day), 2 * day), None);
        assert_eq!(time_until_next_check(None, day), None);
        assert_eq!(time_until_next_check(Some(day), day - 1), None);
    }

    #[test]
    fn release_check_uses_semver_precedence_and_reports_the_running_version() {
        fn classify(tag: &str, current: &str) -> CheckResult {
            let body = format!(r#"{{"tag_name":"{tag}","draft":false,"prerelease":false}}"#);
            classify_release(body.as_bytes(), &Version::parse(current).unwrap())
        }

        assert_eq!(
            classify("v0.10.0", "0.9.9"),
            Ok(UpdateCheckResult::Available {
                latest_version: "0.10.0".into(),
            })
        );
        assert_eq!(
            classify("v1.0.0", "1.0.0-rc.1"),
            Ok(UpdateCheckResult::Available {
                latest_version: "1.0.0".into(),
            })
        );
        for tag in ["v0.2.0", "v1.0.0+build.2"] {
            assert_eq!(
                classify(tag, "1.0.0"),
                Ok(UpdateCheckResult::UpToDate {
                    current_version: "1.0.0".into(),
                })
            );
        }
        assert_eq!(
            classify("v2.0.0-rc.1", "1.0.0"),
            Ok(UpdateCheckResult::NotFound)
        );
        assert_eq!(classify("v1..0", "1.0.0"), Err("updateCheckInvalidRelease"));
        assert_eq!(
            classify_release(b"null", &Version::new(1, 0, 0)),
            Err("updateCheckInvalidRelease")
        );
    }

    #[test]
    fn release_check_keeps_the_ipc_shape_and_ignores_drafts_and_prereleases() {
        assert_eq!(
            serde_json::to_value(UpdateCheckResult::Available {
                latest_version: "1.1.0".into(),
            })
            .unwrap(),
            serde_json::json!({ "kind": "available", "latestVersion": "1.1.0" })
        );

        for (draft, prerelease) in [(true, false), (false, true)] {
            let body =
                format!(r#"{{"tag_name":"v2.0.0","draft":{draft},"prerelease":{prerelease}}}"#);
            assert_eq!(
                classify_release(body.as_bytes(), &Version::new(1, 0, 0)),
                Ok(UpdateCheckResult::NotFound)
            );
        }
    }
}
