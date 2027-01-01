//! 图片查看器「另存为」。目标路径只来自原生保存对话框，前端拿不到也不传递任意路径的写能力。

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::desktop_state::DesktopStateRepository;
use crate::diagnostics::{log_error, log_info};
use crate::history::HistoryEntry;
use crate::window::IMAGE_VIEWER_WINDOW_LABEL;

const LOG_TARGET: &str = "imageExport";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ImageSaveOutcome {
    Saved,
    Cancelled,
}

static SAVE_DIALOG_OPEN: AtomicBool = AtomicBool::new(false);

struct DialogGuard<'a>(&'a AtomicBool);

impl Drop for DialogGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

// 守卫随闭包结束释放；blocking 任务 panic 或 spawn 失败时同样释放，不会把查看器永久锁在「保存中」。
fn try_acquire_dialog(flag: &AtomicBool) -> Option<DialogGuard<'_>> {
    if flag.swap(true, Ordering::AcqRel) {
        return None;
    }
    Some(DialogGuard(flag))
}

fn ensure_image_viewer_window(label: &str) -> Result<(), &'static str> {
    if label == IMAGE_VIEWER_WINDOW_LABEL {
        Ok(())
    } else {
        Err("imageSaveUnavailable")
    }
}

// 资源已被清理时必须在弹对话框之前失败，不让用户选完位置才看到错误。
fn resolve_image_source(entry: Option<HistoryEntry>) -> Result<PathBuf, &'static str> {
    let HistoryEntry::Image { image_path, .. } = entry.ok_or("imageSourceMissing")? else {
        return Err("imageSourceMissing");
    };
    let path = PathBuf::from(image_path);
    if path.is_file() {
        Ok(path)
    } else {
        Err("imageSourceMissing")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct LocalTime {
    year: i32,
    month: u32,
    day: u32,
    hour: u32,
    minute: u32,
    second: u32,
}

fn default_image_file_name(time: LocalTime) -> String {
    format!(
        "MClip-{:04}{:02}{:02}-{:02}{:02}{:02}.png",
        time.year, time.month, time.day, time.hour, time.minute, time.second
    )
}

#[cfg(unix)]
fn local_time_now() -> Option<LocalTime> {
    use std::time::{SystemTime, UNIX_EPOCH};

    let seconds: libc::time_t =
        SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs() as libc::time_t;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    // SAFETY: `tm` 是合法可写的 `libc::tm`，`localtime_r` 只通过传入的指针写入结果。
    let local = unsafe { libc::localtime_r(&seconds, &mut tm) };
    if local.is_null() {
        return None;
    }
    Some(LocalTime {
        year: tm.tm_year + 1900,
        month: u32::try_from(tm.tm_mon + 1).ok()?,
        day: u32::try_from(tm.tm_mday).ok()?,
        hour: u32::try_from(tm.tm_hour).ok()?,
        minute: u32::try_from(tm.tm_min).ok()?,
        second: u32::try_from(tm.tm_sec).ok()?,
    })
}

#[cfg(windows)]
fn local_time_now() -> Option<LocalTime> {
    use windows_sys::Win32::Foundation::SYSTEMTIME;
    use windows_sys::Win32::System::SystemInformation::GetLocalTime;

    let mut system_time: SYSTEMTIME = unsafe { std::mem::zeroed() };
    // SAFETY: `system_time` 是合法可写的 SYSTEMTIME。
    unsafe { GetLocalTime(&mut system_time) };
    Some(LocalTime {
        year: i32::from(system_time.wYear),
        month: u32::from(system_time.wMonth),
        day: u32::from(system_time.wDay),
        hour: u32::from(system_time.wHour),
        minute: u32::from(system_time.wMinute),
        second: u32::from(system_time.wSecond),
    })
}

#[cfg(not(any(unix, windows)))]
fn local_time_now() -> Option<LocalTime> {
    None
}

#[tauri::command]
pub async fn save_image_viewer_item(
    app_handle: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<ImageSaveOutcome, &'static str> {
    let result = save_image_viewer_item_inner(app_handle.clone(), window, id).await;
    // 日志只含 outcome 与 reason code，不含目标路径、文件名或条目 id。
    match &result {
        Ok(outcome) => log_info(
            &app_handle,
            LOG_TARGET,
            match outcome {
                ImageSaveOutcome::Saved => "saveImageOutcome=saved",
                ImageSaveOutcome::Cancelled => "saveImageOutcome=cancelled",
            },
        ),
        Err(code) => log_error(&app_handle, LOG_TARGET, code),
    }
    result
}

async fn save_image_viewer_item_inner(
    app_handle: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<ImageSaveOutcome, &'static str> {
    ensure_image_viewer_window(window.label())?;
    let guard = try_acquire_dialog(&SAVE_DIALOG_OPEN).ok_or("imageSaveBusy")?;
    let file_name = default_image_file_name(local_time_now().ok_or("imageSaveFailed")?);
    let repository = app_handle.state::<DesktopStateRepository>().inner().clone();

    // blocking 对话框与文件复制都不能占用主线程或 async 执行器。
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let entry = repository
            .find_history_item(&id)
            .map_err(|_| "imageSaveFailed")?;
        let source = resolve_image_source(entry)?;
        let Some(destination) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(file_name.as_str())
            .add_filter("PNG", &["png"])
            .blocking_save_file()
        else {
            return Ok(ImageSaveOutcome::Cancelled);
        };
        let destination = destination.into_path().map_err(|_| "imageSaveFailed")?;
        // 直接复制已存储的 PNG 字节，不重新编码；覆盖确认由原生对话框负责。
        std::fs::copy(&source, destination).map_err(|_| "imageSaveFailed")?;
        Ok(ImageSaveOutcome::Saved)
    })
    .await
    .map_err(|_| "imageSaveFailed")?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::HistoryEntryCommon;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn common() -> HistoryEntryCommon {
        HistoryEntryCommon {
            id: "image-1".into(),
            display_text: "Image".into(),
            first_copied_at: 1,
            last_copied_at: 1,
            source_app: None,
            copy_count: 1,
            is_pinned: false,
            pinned_at: None,
        }
    }

    fn image_entry(path: &str) -> HistoryEntry {
        HistoryEntry::Image {
            common: common(),
            image_path: path.into(),
            width: 1,
            height: 1,
            byte_size: 3,
            content_hash: "hash".into(),
        }
    }

    #[test]
    fn default_file_name_is_local_time_and_zero_padded() {
        let name = default_image_file_name(LocalTime {
            year: 2027,
            month: 1,
            day: 2,
            hour: 9,
            minute: 5,
            second: 3,
        });
        assert_eq!(name, "MClip-20270102-090503.png");

        let wide = default_image_file_name(LocalTime {
            year: 2027,
            month: 12,
            day: 31,
            hour: 23,
            minute: 59,
            second: 59,
        });
        assert_eq!(wide, "MClip-20271231-235959.png");
    }

    #[test]
    fn local_time_now_is_a_calendar_time() {
        let now = local_time_now().expect("local time");
        assert!((2020..=9999).contains(&now.year));
        assert!((1..=12).contains(&now.month));
        assert!((1..=31).contains(&now.day));
        assert!(now.hour <= 23 && now.minute <= 59 && now.second <= 60);
    }

    #[test]
    fn only_the_image_viewer_window_may_save() {
        assert_eq!(ensure_image_viewer_window("image-viewer"), Ok(()));
        for label in ["main", "preview", "preview-detail", "preferences", ""] {
            assert_eq!(
                ensure_image_viewer_window(label),
                Err("imageSaveUnavailable")
            );
        }
    }

    #[test]
    fn a_second_dialog_is_rejected_until_the_first_guard_drops() {
        let flag = AtomicBool::new(false);
        let guard = try_acquire_dialog(&flag).expect("first acquire");
        assert!(try_acquire_dialog(&flag).is_none());
        assert!(flag.load(Ordering::Acquire));
        drop(guard);
        assert!(!flag.load(Ordering::Acquire));
        assert!(try_acquire_dialog(&flag).is_some());
    }

    #[test]
    fn missing_entry_non_image_entry_and_missing_file_all_fail_before_the_dialog() {
        assert_eq!(
            resolve_image_source(None).unwrap_err(),
            "imageSourceMissing"
        );

        let text = HistoryEntry::Text {
            common: common(),
            text: "not an image".into(),
            secret_type: None,
            secret_detector_version: None,
        };
        assert_eq!(
            resolve_image_source(Some(text)).unwrap_err(),
            "imageSourceMissing"
        );

        let missing = image_entry("/nonexistent/mclip-image-export-test/missing.png");
        assert_eq!(
            resolve_image_source(Some(missing)).unwrap_err(),
            "imageSourceMissing"
        );
    }

    #[test]
    fn an_existing_image_file_resolves_to_its_stored_path() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos())
            .unwrap_or_default();
        let path = std::env::temp_dir().join(format!("mclip-image-export-{nonce}.png"));
        std::fs::write(&path, b"png").expect("write fixture");
        let result = resolve_image_source(Some(image_entry(path.to_str().unwrap())));
        std::fs::remove_file(&path).ok();
        assert_eq!(result, Ok(path));
    }

    #[test]
    fn outcome_serializes_to_the_frontend_contract() {
        assert_eq!(
            serde_json::to_value(ImageSaveOutcome::Saved).unwrap(),
            "saved"
        );
        assert_eq!(
            serde_json::to_value(ImageSaveOutcome::Cancelled).unwrap(),
            "cancelled"
        );
    }
}
