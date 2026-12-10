//! 默认关闭的本地性能里程碑。
//! 记录结构只允许枚举和数字，避免把剪贴板内容带入性能证据。

use std::collections::HashSet;
use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::history::MAX_PERSISTED_HISTORY_COUNT;
use crate::text_transform::TextTransformAction;

const PERFORMANCE_MODE_ENV: &str = "MCLIP_PERF_MODE";
const PERFORMANCE_TRACE_PATH_ENV: &str = "MCLIP_PERF_TRACE_PATH";
const PERFORMANCE_CONFIG_DIR_ENV: &str = "MCLIP_PERF_CONFIG_DIR";
pub const PERFORMANCE_AUTOMATION_EVENT: &str = "performance-automation";
pub const PERFORMANCE_OPEN_VIEWER_ARGUMENT: &str = "--mclip-performance-action=open-viewer";
pub const PERFORMANCE_CLOSE_VIEWER_ARGUMENT: &str = "--mclip-performance-action=close-viewer";
pub const PERFORMANCE_QUIT_ARGUMENT: &str = "--mclip-performance-action=quit";
const MAX_INTERACTION_ID_CHARS: usize = 64;
const MAX_ELAPSED_MS: f64 = 3_600_000.0;
const MAX_FIXTURE_SIZE: u32 = MAX_PERSISTED_HISTORY_COUNT as u32;

static PROCESS_STARTED_AT: OnceLock<Instant> = OnceLock::new();
static INTERACTION_SEQUENCE: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Copy, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PerformanceClock {
    Rust,
    Frontend,
}

#[derive(Debug, Clone, Copy, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PerformanceMilestoneName {
    ProcessEntry,
    SetupStart,
    TrayReady,
    BootstrapReady,
    RouteReady,
    ListenersReady,
    HistoryReady,
    MainShowRequest,
    MainNativeVisible,
    MainPainted,
    PreviewRequest,
    PreviewNativeVisible,
    PreviewPainted,
    ViewerRequest,
    ViewerNativeVisible,
    ViewerPainted,
    ImageCacheHit,
    ImageCacheMiss,
    ImageReady,
    ImageError,
    PageProbeReady,
    PageRequest,
    PageDispatchReady,
    PagePainted,
    HistorySnapshotRead,
    TextTransformComplete,
}

#[derive(Debug, Clone, Copy, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PerformanceWindowLabel {
    Main,
    Preview,
    PreviewDetail,
    ImageViewer,
    About,
    Preferences,
    QuickAction,
}

impl PerformanceWindowLabel {
    pub fn from_window_label(label: &str) -> Option<Self> {
        match label {
            "main" => Some(Self::Main),
            "preview" => Some(Self::Preview),
            "preview-detail" => Some(Self::PreviewDetail),
            "image-viewer" => Some(Self::ImageViewer),
            "about" => Some(Self::About),
            "preferences" => Some(Self::Preferences),
            "quick-action" => Some(Self::QuickAction),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PerformanceOutcome {
    Success,
    Failure,
}

#[derive(Debug, Clone, Copy, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PerformanceAutomationAction {
    OpenViewer,
    CloseViewer,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PerformanceInteraction {
    pub interaction_id: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PerformanceMilestone {
    pub clock: PerformanceClock,
    pub milestone: PerformanceMilestoneName,
    pub window_label: Option<PerformanceWindowLabel>,
    pub interaction_id: Option<String>,
    pub elapsed_ms: f64,
    pub fixture_size: Option<u32>,
    pub outcome: PerformanceOutcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_transform_action: Option<TextTransformAction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<f64>,
}

impl PerformanceMilestone {
    fn validate(&self) -> Result<(), String> {
        if !self.elapsed_ms.is_finite()
            || self.elapsed_ms.is_sign_negative()
            || self.elapsed_ms > MAX_ELAPSED_MS
        {
            return Err("performance elapsedMs is outside the allowed range".to_string());
        }

        if self.duration_ms.is_some_and(|duration| {
            !duration.is_finite() || duration.is_sign_negative() || duration > MAX_ELAPSED_MS
        }) {
            return Err("performance durationMs is outside the allowed range".to_string());
        }

        if self
            .fixture_size
            .is_some_and(|size| size > MAX_FIXTURE_SIZE)
        {
            return Err("performance fixtureSize is outside the allowed range".to_string());
        }

        if let Some(interaction_id) = &self.interaction_id {
            if interaction_id.is_empty()
                || interaction_id.chars().count() > MAX_INTERACTION_ID_CHARS
                || !interaction_id
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || character == '-')
            {
                return Err("performance interactionId is invalid".to_string());
            }
        }

        Ok(())
    }
}

#[derive(Debug)]
pub struct PerformanceRecorder {
    sender: Option<Sender<PerformanceMilestone>>,
    page_probes: Mutex<HashSet<PerformanceWindowLabel>>,
}

impl PerformanceRecorder {
    pub fn from_env() -> Result<Self, String> {
        if env::var(PERFORMANCE_MODE_ENV).as_deref() != Ok("1") {
            return Ok(Self {
                sender: None,
                page_probes: Mutex::default(),
            });
        }

        let trace_path = env::var_os(PERFORMANCE_TRACE_PATH_ENV)
            .map(PathBuf::from)
            .ok_or_else(|| {
                format!("{PERFORMANCE_TRACE_PATH_ENV} is required in performance mode")
            })?;
        if !trace_path.is_absolute() {
            return Err(format!("{PERFORMANCE_TRACE_PATH_ENV} must be absolute"));
        }

        if let Some(parent) = trace_path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }

        let (sender, receiver) = mpsc::channel::<PerformanceMilestone>();
        thread::Builder::new()
            .name("mclip-performance-writer".to_string())
            .spawn(move || {
                while let Ok(milestone) = receiver.recv() {
                    let Ok(line) = serde_json::to_string(&milestone) else {
                        continue;
                    };
                    let Ok(mut file) = OpenOptions::new()
                        .create(true)
                        .append(true)
                        .open(&trace_path)
                    else {
                        continue;
                    };
                    let _ = writeln!(file, "{line}");
                }
            })
            .map_err(|error| error.to_string())?;

        Ok(Self {
            sender: Some(sender),
            page_probes: Mutex::default(),
        })
    }

    pub fn is_enabled(&self) -> bool {
        self.sender.is_some()
    }

    pub fn record(&self, milestone: PerformanceMilestone) -> Result<(), String> {
        milestone.validate()?;
        if self.is_enabled()
            && milestone.milestone == PerformanceMilestoneName::PageProbeReady
            && milestone.clock == PerformanceClock::Frontend
        {
            if let Some(label) = milestone.window_label {
                self.page_probes
                    .lock()
                    .map_err(|_| "pageProbeLockFailed")?
                    .insert(label);
            }
        }
        match &self.sender {
            Some(sender) => sender.send(milestone).map_err(|error| error.to_string()),
            None => Ok(()),
        }
    }

    pub fn page_probe_ready(&self, label: PerformanceWindowLabel) -> bool {
        self.page_probes
            .lock()
            .is_ok_and(|probes| probes.contains(&label))
    }
}

pub fn mark_process_entry() {
    let _ = PROCESS_STARTED_AT.set(Instant::now());
}

pub fn process_elapsed_ms() -> f64 {
    PROCESS_STARTED_AT
        .get_or_init(Instant::now)
        .elapsed()
        .as_secs_f64()
        * 1_000.0
}

pub fn next_interaction_id(prefix: &str) -> String {
    let sequence = INTERACTION_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{sequence}")
}

pub fn record_rust_milestone(
    recorder: &PerformanceRecorder,
    milestone: PerformanceMilestoneName,
    window_label: Option<PerformanceWindowLabel>,
    interaction_id: Option<String>,
    outcome: PerformanceOutcome,
) {
    if !recorder.is_enabled() {
        return;
    }
    let _ = recorder.record(PerformanceMilestone {
        clock: PerformanceClock::Rust,
        milestone,
        window_label,
        interaction_id,
        elapsed_ms: process_elapsed_ms(),
        fixture_size: performance_fixture_size(),
        outcome,
        text_transform_action: None,
        duration_ms: None,
    });
}

pub fn record_text_transform_performance(
    recorder: &PerformanceRecorder,
    action: TextTransformAction,
    duration_ms: f64,
    outcome: PerformanceOutcome,
) {
    if !recorder.is_enabled() {
        return;
    }
    let _ = recorder.record(PerformanceMilestone {
        clock: PerformanceClock::Rust,
        milestone: PerformanceMilestoneName::TextTransformComplete,
        window_label: None,
        interaction_id: Some(next_interaction_id("transform")),
        elapsed_ms: process_elapsed_ms(),
        fixture_size: None,
        outcome,
        text_transform_action: Some(action),
        duration_ms: Some(duration_ms),
    });
}

fn performance_fixture_size() -> Option<u32> {
    env::var("MCLIP_PERF_FIXTURE_SIZE")
        .ok()
        .and_then(|value| value.parse::<u32>().ok())
        .filter(|size| *size <= MAX_FIXTURE_SIZE)
}

pub fn performance_config_dir_override() -> Result<Option<PathBuf>, String> {
    if env::var(PERFORMANCE_MODE_ENV).as_deref() != Ok("1") {
        return Ok(None);
    }

    let Some(config_dir) = env::var_os(PERFORMANCE_CONFIG_DIR_ENV).map(PathBuf::from) else {
        return Ok(None);
    };
    validate_performance_config_dir(&config_dir, &env::temp_dir()).map(Some)
}

fn validate_performance_config_dir(
    config_dir: &std::path::Path,
    temp_root: &std::path::Path,
) -> Result<PathBuf, String> {
    let config_dir = config_dir
        .canonicalize()
        .map_err(|error| format!("invalid {PERFORMANCE_CONFIG_DIR_ENV}: {error}"))?;
    let temp_root = temp_root
        .canonicalize()
        .map_err(|error| format!("failed to resolve temporary directory: {error}"))?;

    if config_dir == temp_root || !config_dir.starts_with(&temp_root) {
        return Err(format!(
            "{PERFORMANCE_CONFIG_DIR_ENV} must resolve inside {}",
            temp_root.display()
        ));
    }

    Ok(config_dir)
}

#[tauri::command]
pub fn is_performance_mode_enabled(recorder: State<'_, PerformanceRecorder>) -> bool {
    recorder.is_enabled()
}

#[tauri::command]
pub fn record_frontend_performance(
    recorder: State<'_, PerformanceRecorder>,
    milestone: PerformanceMilestone,
) -> Result<(), String> {
    if milestone.clock != PerformanceClock::Frontend {
        return Err("frontend performance command requires the frontend clock".to_string());
    }

    let rust_receipt =
        frontend_receipt_at(&milestone, process_elapsed_ms(), performance_fixture_size());
    recorder.record(milestone)?;
    recorder.record(rust_receipt)
}

fn frontend_receipt_at(
    milestone: &PerformanceMilestone,
    elapsed_ms: f64,
    fixture_size: Option<u32>,
) -> PerformanceMilestone {
    PerformanceMilestone {
        clock: PerformanceClock::Rust,
        milestone: milestone.milestone,
        window_label: milestone.window_label,
        interaction_id: milestone.interaction_id.clone(),
        elapsed_ms,
        fixture_size,
        outcome: milestone.outcome,
        text_transform_action: milestone.text_transform_action,
        duration_ms: milestone.duration_ms,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        PerformanceClock, PerformanceMilestone, PerformanceMilestoneName, PerformanceOutcome,
        PerformanceWindowLabel,
    };

    #[test]
    fn performance_payload_accepts_the_full_history_and_legacy_pins() {
        let payload = serde_json::json!({
            "clock": "frontend",
            "milestone": "historyReady",
            "windowLabel": "main",
            "elapsedMs": 12.5,
            "fixtureSize": 5100,
            "outcome": "success"
        });
        let mut milestone: PerformanceMilestone = serde_json::from_value(payload).unwrap();
        assert!(milestone.validate().is_ok());
        milestone.fixture_size = Some(5_101);
        assert!(milestone.validate().is_err());
    }

    #[test]
    fn performance_payload_rejects_unknown_content_fields() {
        let payload = serde_json::json!({
            "clock": "frontend",
            "milestone": "historyReady",
            "windowLabel": "main",
            "interactionId": "startup-1",
            "elapsedMs": 12.5,
            "fixtureSize": 50,
            "outcome": "success",
            "clipboardText": "secret"
        });

        assert!(serde_json::from_value::<PerformanceMilestone>(payload).is_err());
    }

    #[test]
    fn performance_payload_accepts_only_safe_interaction_ids() {
        let safe = PerformanceMilestone {
            clock: PerformanceClock::Frontend,
            milestone: PerformanceMilestoneName::PreviewPainted,
            window_label: Some(PerformanceWindowLabel::Preview),
            interaction_id: Some("preview-42".to_string()),
            elapsed_ms: 8.0,
            fixture_size: Some(50),
            outcome: PerformanceOutcome::Success,
            text_transform_action: None,
            duration_ms: None,
        };
        assert!(safe.validate().is_ok());

        let unsafe_payload = PerformanceMilestone {
            interaction_id: Some("/Users/example/clipboard.txt".to_string()),
            ..safe
        };
        assert!(unsafe_payload.validate().is_err());
    }

    #[test]
    fn performance_config_override_is_limited_to_temp_root() {
        let temp_root = std::env::temp_dir();
        let fixture_dir = temp_root.join(format!("mclip-performance-test-{}", std::process::id()));
        std::fs::create_dir_all(&fixture_dir).unwrap();

        assert!(super::validate_performance_config_dir(&fixture_dir, &temp_root).is_ok());
        assert!(
            super::validate_performance_config_dir(std::path::Path::new("/"), &temp_root).is_err()
        );
    }

    #[test]
    fn frontend_receipt_preserves_safe_correlation_in_the_rust_clock() {
        let frontend = PerformanceMilestone {
            clock: PerformanceClock::Frontend,
            milestone: PerformanceMilestoneName::ViewerPainted,
            window_label: Some(PerformanceWindowLabel::ImageViewer),
            interaction_id: Some("viewer-17".to_string()),
            elapsed_ms: 12.0,
            fixture_size: None,
            outcome: PerformanceOutcome::Success,
            text_transform_action: None,
            duration_ms: None,
        };

        let receipt = super::frontend_receipt_at(&frontend, 24.5, Some(50));

        assert_eq!(receipt.clock, PerformanceClock::Rust);
        assert_eq!(receipt.milestone, PerformanceMilestoneName::ViewerPainted);
        assert_eq!(
            receipt.window_label,
            Some(PerformanceWindowLabel::ImageViewer)
        );
        assert_eq!(receipt.interaction_id.as_deref(), Some("viewer-17"));
        assert_eq!(receipt.elapsed_ms, 24.5);
        assert_eq!(receipt.fixture_size, Some(50));
        assert_eq!(receipt.outcome, PerformanceOutcome::Success);
    }
}
