//! Tauri 应用入口与全局生命周期管理。
//! 这里负责托盘、快捷键、窗口焦点规则以及所有前端可调用命令的注册。

pub mod agent_cli;
mod auto_paste;
mod auxiliary_window_contract;
pub mod auxiliary_windows;
mod capture_pause;
pub mod cli_install;
mod clipboard;
mod desktop_capabilities;
mod desktop_state;
mod diagnostics;
mod history;
mod history_query;
mod history_store;
mod ignored_apps;
mod image_cache;
pub mod performance;
mod performance_pages;
mod preview_connector;
pub mod sensitive_content;
mod settings;
mod source_app;
#[cfg(feature = "sqlite-history")]
mod sqlite_history;
mod storage;
pub mod text_transform;
mod update_check;
mod window;

use std::io;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[cfg(target_os = "macos")]
use tauri::tray::TrayIcon;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_positioner::on_tray_event;

use crate::auto_paste::{remember_current_paste_target, AutoPasteTargetState};
use crate::auxiliary_window_contract::AuxiliaryWindowRegistry;
use crate::auxiliary_windows::{ensure_auxiliary_window, mark_auxiliary_window_ready};
use crate::capture_pause::{get_capture_status, CaptureGate};
use crate::cli_install::{get_cli_install_status, install_cli};
#[cfg(target_os = "linux")]
use crate::clipboard::initialize_linux_clipboard_broker;
use crate::clipboard::{
    capture_baseline, copy_history_item, copy_text_to_clipboard, get_auto_paste_permission_status,
    open_auto_paste_permission_settings, paste_current_clipboard, spawn_clipboard_watcher,
};
use crate::desktop_capabilities::{get_desktop_capabilities, DesktopCapabilityState};
use crate::desktop_state::DesktopStateRepository;
use crate::diagnostics::{
    copy_diagnostic_report, initialize_diagnostics, log_error, log_info, open_issue_report,
    open_logs_dir, open_project_link, write_client_log,
};
use crate::history::{
    clear_history, clear_history_keep_pinned, delete_history_item, get_history_detail,
    get_history_snapshot, get_visible_history_revision, history_path, query_history_page,
    reclassify_sensitive_history, replace_history_text, reveal_sensitive_history_text,
    set_history_item_pinned, toggle_history_item_pinned,
};
use crate::history_store::HistoryStore;
use crate::image_cache::{get_image_base64, get_image_cache_stats, ImageDataCache};
use crate::performance::{
    is_performance_mode_enabled, record_frontend_performance, record_rust_milestone,
    PerformanceAutomationAction, PerformanceMilestoneName, PerformanceOutcome, PerformanceRecorder,
    PERFORMANCE_AUTOMATION_EVENT, PERFORMANCE_CLOSE_VIEWER_ARGUMENT,
    PERFORMANCE_OPEN_VIEWER_ARGUMENT, PERFORMANCE_QUIT_ARGUMENT,
};
use crate::settings::{
    get_settings, load_settings, resolve_app_language, AppLanguage, AppSettings, MenuBarIconStyle,
    ResolvedAppLanguage,
};
use crate::source_app::get_source_app_detection_status;
use crate::text_transform::{get_applicable_text_transform_actions, transform_text};
use crate::window::{
    adjust_window_height, adjust_window_height_to_content, close_image_viewer,
    configure_main_window, get_history_preview_pointer_position,
    hide_history_preview_detail_window, hide_history_preview_window, hide_main_window,
    is_image_viewer_visible, is_pointer_over_history_preview_window,
    is_pointer_over_preview_window, resize_history_detail_window, resize_history_preview_window,
    show_about_window, show_history_preview_detail_window, show_history_preview_window,
    show_image_viewer, show_main_window, show_preferences_window, show_quick_action_window,
    toggle_image_viewer_maximize, toggle_main_window, TrayWindowAnchor, WindowPlacement,
    IMAGE_VIEWER_WINDOW_LABEL,
};
#[cfg(target_os = "macos")]
use crate::window::{is_left_mouse_press_on_macos_tray, macos_tray_window_anchor};

const SHOW_GUARD_MS: u64 = 450;
const TOGGLE_WINDOW_SHORTCUT: &str = "CommandOrControl+Shift+V";
const TRAY_ICON_ID: &str = "main";
const APP_MENU_BAR_ICON_BYTES: &[u8] = include_bytes!("../icons/128x128@2x.png");
const LIGHT_MENU_BAR_ICON_BYTES: &[u8] = include_bytes!("../icons/menu-bar-icon-light.png");
const M_MENU_BAR_ICON_BYTES: &[u8] = include_bytes!("../icons/menu-bar-icon-m.png");
const HIGH_CONTRAST_LIGHT_TRAY_ICON_BYTES: &[u8] =
    include_bytes!("../icons/menu-bar-icon-light-high-contrast.png");
const HIGH_CONTRAST_M_TRAY_ICON_BYTES: &[u8] =
    include_bytes!("../icons/menu-bar-icon-m-high-contrast.png");
#[cfg(any(target_os = "macos", test))]
const TRAY_POSITION_AUTOSAVE_NAME: &str = "com.watson.mclip.tray.main";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TrayIconPlatform {
    Macos,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TrayClickAction {
    ToggleMainWindow,
    ShowContextMenu,
    Ignore,
}

fn tray_click_action(event: &TrayIconEvent, platform: TrayIconPlatform) -> TrayClickAction {
    match event {
        TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } => TrayClickAction::ToggleMainWindow,
        TrayIconEvent::Click {
            button: MouseButton::Right,
            button_state: MouseButtonState::Up,
            ..
        } if platform == TrayIconPlatform::Macos => TrayClickAction::ShowContextMenu,
        _ => TrayClickAction::Ignore,
    }
}

#[derive(Debug, Default)]
pub(crate) struct PreviewFocusLossGuard {
    deadline: Mutex<Option<Instant>>,
}

impl PreviewFocusLossGuard {
    #[cfg(any(target_os = "windows", test))]
    pub(crate) fn protect(&self) {
        if let Ok(mut deadline) = self.deadline.lock() {
            *deadline = Some(Instant::now() + Duration::from_millis(SHOW_GUARD_MS));
        }
    }

    fn is_active(&self) -> bool {
        let Ok(mut deadline) = self.deadline.lock() else {
            return false;
        };
        let active = deadline
            .map(|deadline| deadline.saturating_duration_since(Instant::now()))
            .is_some_and(|remaining| !remaining.is_zero());
        if !active {
            *deadline = None;
        }
        active
    }
}

struct TrayMenuItems {
    capture: MenuItem<tauri::Wry>,
    #[cfg(target_os = "linux")]
    show_main: MenuItem<tauri::Wry>,
    preferences: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

#[cfg(any(target_os = "linux", test))]
fn tray_show_main_label(language: &AppLanguage) -> &'static str {
    match resolve_app_language(language) {
        ResolvedAppLanguage::ZhCn => "打开 mclip",
        ResolvedAppLanguage::En => "Open mclip",
        ResolvedAppLanguage::Ja => "mclip を開く",
    }
}

fn tray_menu_labels(language: &AppLanguage) -> (&'static str, &'static str) {
    match resolve_app_language(language) {
        ResolvedAppLanguage::ZhCn => ("偏好设置…", "退出 mclip"),
        ResolvedAppLanguage::En => ("Preferences…", "Quit mclip"),
        ResolvedAppLanguage::Ja => ("環境設定…", "mclip を終了"),
    }
}

fn tray_capture_label(language: &AppLanguage, paused: bool) -> &'static str {
    match (resolve_app_language(language), paused) {
        (ResolvedAppLanguage::ZhCn, false) => "暂停记录",
        (ResolvedAppLanguage::ZhCn, true) => "继续记录",
        (ResolvedAppLanguage::En, false) => "Pause capture",
        (ResolvedAppLanguage::En, true) => "Resume capture",
        (ResolvedAppLanguage::Ja, false) => "記録を一時停止",
        (ResolvedAppLanguage::Ja, true) => "記録を再開",
    }
}

fn toggle_capture_from_tray(app: AppHandle) {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<CaptureGate>().toggle(|| capture_baseline(&app));
        let update = app.clone();
        if app
            .run_on_main_thread(move || {
                let status = update.state::<CaptureGate>().status();
                if let Ok(settings) = update.state::<DesktopStateRepository>().settings() {
                    configure_tray_menu(&update, &settings.language);
                }
                if update
                    .emit_to("main", "capture-status-updated", status)
                    .is_err()
                {
                    log_error(&update, "capture", "captureStatusNotificationFailed");
                }
            })
            .is_err()
        {
            log_error(&app, "capture", "captureStatusNotificationFailed");
        }
    });
}

fn configure_tray_menu(app: &AppHandle, language: &AppLanguage) {
    if let Some(items) = app.try_state::<TrayMenuItems>() {
        let (preferences, quit) = tray_menu_labels(language);
        let paused = app.state::<CaptureGate>().status().paused;
        if items.preferences.set_text(preferences).is_err()
            || items.quit.set_text(quit).is_err()
            || items
                .capture
                .set_text(tray_capture_label(language, paused))
                .is_err()
        {
            log_error(app, "tray", "menu_labels_update_failed");
        }
        #[cfg(target_os = "linux")]
        if items
            .show_main
            .set_text(tray_show_main_label(language))
            .is_err()
        {
            log_error(app, "tray", "menu_labels_update_failed");
        }
    }
}

fn tray_tooltip(language: &AppLanguage) -> &'static str {
    match resolve_app_language(language) {
        ResolvedAppLanguage::ZhCn => "更好用的剪贴板工具 mclip",
        ResolvedAppLanguage::En => "A better clipboard history tool, mclip",
        ResolvedAppLanguage::Ja => "もっと使いやすいクリップボード履歴、mclip",
    }
}

#[tauri::command]
fn quit_app(app_handle: AppHandle) {
    log_info(&app_handle, "app", "mclip exiting by user request");
    app_handle.exit(0);
}

#[tauri::command]
async fn save_settings(
    app_handle: AppHandle,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let blocking_handle = app_handle.clone();
    let saved_settings = tauri::async_runtime::spawn_blocking(move || {
        settings::save_settings(blocking_handle, settings)
    })
    .await
    .map_err(|error| error.to_string())??;
    app_handle.state::<update_check::UpdateChecker>().wake();
    configure_tray_tooltip(&app_handle, &saved_settings.language);
    configure_tray_menu(&app_handle, &saved_settings.language);
    configure_tray_icon(&app_handle, &saved_settings.menu_bar_icon_style);
    Ok(saved_settings)
}

// Opening the window from tray/shortcut briefly changes focus on macOS and
// Windows. This guard prevents the just-opened popover from hiding itself.
fn protect_next_focus_loss(show_guard_until: &Arc<Mutex<Option<Instant>>>) {
    if let Ok(mut deadline) = show_guard_until.lock() {
        *deadline = Some(Instant::now() + Duration::from_millis(SHOW_GUARD_MS));
    }
}

fn should_hide_main_window_on_focus_loss(
    focus_loss_guard_active: bool,
    is_pointer_over_preview: bool,
    image_viewer_visible: bool,
) -> bool {
    !focus_loss_guard_active && !is_pointer_over_preview && !image_viewer_visible
}

fn build_tray(
    app: &App,
    show_guard_until: Arc<Mutex<Option<Instant>>>,
    startup_settings: &AppSettings,
) -> Result<(), Box<dyn std::error::Error>> {
    let (preferences_label, quit_label) = tray_menu_labels(&startup_settings.language);
    let is_paused = app.state::<CaptureGate>().status().paused;
    let capture_item = MenuItem::with_id(
        app,
        "toggle-capture",
        tray_capture_label(&startup_settings.language, is_paused),
        true,
        None::<&str>,
    )?;
    let preferences_item =
        MenuItem::with_id(app, "preferences", preferences_label, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)?;
    #[cfg(target_os = "linux")]
    let show_main_item = MenuItem::with_id(
        app,
        "show-main",
        tray_show_main_label(&startup_settings.language),
        true,
        None::<&str>,
    )?;
    #[cfg(target_os = "linux")]
    let menu = Menu::with_items(
        app,
        &[
            &show_main_item,
            &capture_item,
            &preferences_item,
            &separator,
            &quit_item,
        ],
    )?;
    #[cfg(not(target_os = "linux"))]
    let menu = Menu::with_items(
        app,
        &[&capture_item, &preferences_item, &separator, &quit_item],
    )?;
    app.manage(TrayMenuItems {
        capture: capture_item,
        #[cfg(target_os = "linux")]
        show_main: show_main_item,
        preferences: preferences_item,
        quit: quit_item,
    });

    let default_icon = app
        .default_window_icon()
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "missing default window icon"))?
        .clone();
    let icon = menu_bar_icon(&startup_settings.menu_bar_icon_style).unwrap_or_else(|error| {
        log_error(
            app.handle(),
            "tray",
            &format!("failed to load configured tray icon: {error}"),
        );
        default_icon
    });

    let builder = TrayIconBuilder::with_id(TRAY_ICON_ID)
        .icon(icon)
        .icon_as_template(menu_bar_icon_is_template(
            &startup_settings.menu_bar_icon_style,
        ))
        .tooltip(tray_tooltip(&startup_settings.language))
        .show_menu_on_left_click(false);
    // An attached NSStatusItem menu can consume left clicks before tray-icon sees them.
    // macOS attaches the retained menu only while handling a right click.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.menu(&menu);
    #[cfg(target_os = "linux")]
    let menu_show_guard_until = Arc::clone(&show_guard_until);

    builder
        .on_tray_icon_event(move |tray, event| {
            on_tray_event(tray.app_handle(), &event);

            let action = tray_click_action(&event, current_tray_icon_platform());
            if action == TrayClickAction::ShowContextMenu {
                #[cfg(target_os = "macos")]
                if show_macos_tray_menu(tray, &menu).is_err() {
                    log_error(tray.app_handle(), "tray", "context_menu_open_failed");
                }
                return;
            }
            if action != TrayClickAction::ToggleMainWindow {
                return;
            }
            if let TrayIconEvent::Click {
                position,
                rect,
                ..
            } = event
            {
                remember_current_paste_target(tray.app_handle());
                protect_next_focus_loss(&show_guard_until);
                let event_anchor = TrayWindowAnchor::from_event(position, rect);
                #[cfg(target_os = "macos")]
                let anchor = macos_tray_window_anchor(tray, position, rect).unwrap_or_else(|error| {
                    log_error(
                        tray.app_handle(),
                        "tray",
                        &format!(
                            "failed to resolve native macOS tray geometry; using event coordinates: {error}"
                        ),
                    );
                    event_anchor
                });
                #[cfg(not(target_os = "macos"))]
                let anchor = event_anchor;

                #[cfg(all(target_os = "macos", debug_assertions))]
                log_info(
                    tray.app_handle(),
                    "tray",
                    &format!("resolved native tray click anchor: {anchor:?}"),
                );

                if let Err(error) = toggle_main_window(
                    tray.app_handle(),
                    WindowPlacement::Tray(anchor),
                ) {
                    log_error(
                        tray.app_handle(),
                        "tray",
                        &format!("failed to toggle main window from tray: {error}"),
                    );
                }
            }
        })
        .on_menu_event(move |app, event| {
            #[cfg(target_os = "linux")]
            if event.id == "show-main" {
                remember_current_paste_target(app);
                protect_next_focus_loss(&menu_show_guard_until);
                // AppIndicator supplies neither click events nor icon geometry.
                if show_main_window(app, WindowPlacement::Center).is_err() {
                    log_error(app, "tray", "main_window_open_failed");
                }
                return;
            }
            if event.id == "quit" {
                app.exit(0);
            } else if event.id == "toggle-capture" {
                toggle_capture_from_tray(app.clone());
            } else if event.id == "preferences" {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    if show_preferences_window(handle.clone()).await.is_err() {
                        log_error(&handle, "tray", "preferences_open_failed");
                    }
                });
            }
        })
        .build(app)?;

    Ok(())
}

fn configure_tray_tooltip(app_handle: &AppHandle, language: &AppLanguage) {
    if let Err(error) = set_tray_tooltip(app_handle, language) {
        log_error(
            app_handle,
            "tray",
            &format!("failed to update tray tooltip: {error}"),
        );
    }
}

fn configure_tray_icon(app_handle: &AppHandle, style: &MenuBarIconStyle) {
    if let Err(error) = set_tray_icon(app_handle, style) {
        log_error(
            app_handle,
            "tray",
            &format!("failed to update tray icon: {error}"),
        );
    }
}

fn current_tray_icon_platform() -> TrayIconPlatform {
    if cfg!(target_os = "macos") {
        TrayIconPlatform::Macos
    } else {
        TrayIconPlatform::Other
    }
}

fn menu_bar_icon_bytes_for_platform(
    style: &MenuBarIconStyle,
    platform: TrayIconPlatform,
) -> &'static [u8] {
    match (platform, style) {
        (TrayIconPlatform::Other, MenuBarIconStyle::Light) => HIGH_CONTRAST_LIGHT_TRAY_ICON_BYTES,
        (TrayIconPlatform::Other, MenuBarIconStyle::M) => HIGH_CONTRAST_M_TRAY_ICON_BYTES,
        (_, MenuBarIconStyle::AppIcon) => APP_MENU_BAR_ICON_BYTES,
        (_, MenuBarIconStyle::Light) => LIGHT_MENU_BAR_ICON_BYTES,
        (_, MenuBarIconStyle::M) => M_MENU_BAR_ICON_BYTES,
    }
}

fn menu_bar_icon_is_template_for_platform(
    style: &MenuBarIconStyle,
    platform: TrayIconPlatform,
) -> bool {
    platform == TrayIconPlatform::Macos
        && matches!(style, MenuBarIconStyle::Light | MenuBarIconStyle::M)
}

fn menu_bar_icon_is_template(style: &MenuBarIconStyle) -> bool {
    menu_bar_icon_is_template_for_platform(style, current_tray_icon_platform())
}

fn menu_bar_icon_for_platform(
    style: &MenuBarIconStyle,
    platform: TrayIconPlatform,
) -> Result<Image<'static>, String> {
    Image::from_bytes(menu_bar_icon_bytes_for_platform(style, platform))
        .map_err(|error| error.to_string())
}

fn menu_bar_icon(style: &MenuBarIconStyle) -> Result<Image<'static>, String> {
    menu_bar_icon_for_platform(style, current_tray_icon_platform())
}

fn set_tray_icon(app_handle: &AppHandle, style: &MenuBarIconStyle) -> Result<(), String> {
    let Some(tray) = app_handle.tray_by_id(TRAY_ICON_ID) else {
        return Err("failed to find tray icon".to_string());
    };

    tray.set_icon(Some(menu_bar_icon(style)?))
        .map_err(|error| error.to_string())?;
    tray.set_icon_as_template(menu_bar_icon_is_template(style))
        .map_err(|error| error.to_string())
}

fn set_tray_tooltip(app_handle: &AppHandle, language: &AppLanguage) -> Result<(), String> {
    let Some(tray) = app_handle.tray_by_id(TRAY_ICON_ID) else {
        return Err("failed to find tray icon".to_string());
    };

    tray.set_tooltip(Some(tray_tooltip(language)))
        .map_err(|error| error.to_string())
}

fn configure_tray_position_persistence(app_handle: &AppHandle) {
    if let Err(error) = set_tray_position_autosave_name(app_handle) {
        log_error(
            app_handle,
            "tray",
            &format!("failed to configure tray position persistence: {error}"),
        );
    }
}

#[cfg(target_os = "macos")]
fn show_macos_tray_menu(tray: &TrayIcon, menu: &Menu<tauri::Wry>) -> Result<(), String> {
    tray.set_menu(Some(menu.clone()))
        .map_err(|error| error.to_string())?;
    let presentation = tray.with_inner_tray_icon(|tray_icon| {
        let button = objc2::MainThreadMarker::new().and_then(|main_thread| {
            tray_icon
                .ns_status_item()
                .and_then(|status_item| status_item.button(main_thread))
        });
        let Some(button) = button else {
            return Err("macOS status item button is unavailable".to_string());
        };

        // AppKit anchors the menu to the status item and tracks it until dismissal.
        unsafe { button.performClick(None) };
        Ok(())
    });
    let detach = tray.set_menu(None::<Menu<tauri::Wry>>);
    detach.map_err(|error| error.to_string())?;
    presentation.map_err(|error| error.to_string())?
}

#[cfg(target_os = "macos")]
fn set_tray_position_autosave_name(app_handle: &AppHandle) -> Result<(), String> {
    let Some(tray) = app_handle.tray_by_id(TRAY_ICON_ID) else {
        return Err("failed to find tray icon".to_string());
    };

    // macOS does not expose a public API to force a status-item order. A stable
    // autosave name lets the system restore the user's menu bar placement.
    let did_configure = tray
        .with_inner_tray_icon(|tray_icon| {
            let Some(status_item) = tray_icon.ns_status_item() else {
                return false;
            };

            let autosave_name = objc2_foundation::NSString::from_str(TRAY_POSITION_AUTOSAVE_NAME);
            status_item.setAutosaveName(Some(&autosave_name));
            true
        })
        .map_err(|error| error.to_string())?;

    if did_configure {
        Ok(())
    } else {
        Err("macOS status item is unavailable".to_string())
    }
}

#[cfg(not(target_os = "macos"))]
fn set_tray_position_autosave_name(_app_handle: &AppHandle) -> Result<(), String> {
    Ok(())
}

fn main_window_placement_from_tray(app_handle: &AppHandle) -> WindowPlacement {
    let Some(tray) = app_handle.tray_by_id(TRAY_ICON_ID) else {
        log_error(
            app_handle,
            "tray",
            "failed to find tray icon for shortcut placement",
        );
        return WindowPlacement::Center;
    };

    match tray.rect() {
        Ok(Some(rect)) => TrayWindowAnchor::from_rect(rect)
            .map(WindowPlacement::Tray)
            .unwrap_or_else(|| {
                log_error(
                    app_handle,
                    "tray",
                    "tray rect was empty; falling back to centered shortcut placement",
                );
                WindowPlacement::Center
            }),
        Ok(None) => {
            log_error(
                app_handle,
                "tray",
                "tray rect was unavailable; falling back to centered shortcut placement",
            );
            WindowPlacement::Center
        }
        Err(error) => {
            log_error(
                app_handle,
                "tray",
                &format!("failed to read tray rect for shortcut placement: {error}"),
            );
            WindowPlacement::Center
        }
    }
}

fn register_global_shortcuts(app: &App, show_guard_until: Arc<Mutex<Option<Instant>>>) {
    let result = app.global_shortcut().on_shortcut(
        TOGGLE_WINDOW_SHORTCUT,
        move |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                remember_current_paste_target(app_handle);
                protect_next_focus_loss(&show_guard_until);
                let placement = main_window_placement_from_tray(app_handle);
                if let Err(error) = toggle_main_window(app_handle, placement) {
                    log_error(
                        app_handle,
                        "shortcut",
                        &format!("failed to toggle main window from shortcut: {error}"),
                    );
                }
            }
        },
    );

    if let Err(error) = result {
        app.state::<DesktopCapabilityState>()
            .record_global_shortcut_result(false);
        log_error(
            app.handle(),
            "shortcut",
            &format!("failed to register global shortcut {TOGGLE_WINDOW_SHORTCUT}: {error}"),
        );
    } else {
        app.state::<DesktopCapabilityState>()
            .record_global_shortcut_result(true);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SingleInstanceLaunchAction {
    ShowMainWindow,
    Performance(PerformanceAutomationAction),
    QuitPerformanceRun,
    Page(performance_pages::PerformancePageAction),
}

fn single_instance_launch_action(
    args: &[String],
    _cwd: &str,
    performance_mode_enabled: bool,
) -> SingleInstanceLaunchAction {
    if performance_mode_enabled {
        if let [_, argument] = args {
            if let Some(action) = performance_pages::PerformancePageAction::from_argument(argument)
            {
                return SingleInstanceLaunchAction::Page(action);
            }
        }
        match args {
            [_, action] if action == PERFORMANCE_OPEN_VIEWER_ARGUMENT => {
                return SingleInstanceLaunchAction::Performance(
                    PerformanceAutomationAction::OpenViewer,
                );
            }
            [_, action] if action == PERFORMANCE_CLOSE_VIEWER_ARGUMENT => {
                return SingleInstanceLaunchAction::Performance(
                    PerformanceAutomationAction::CloseViewer,
                );
            }
            [_, action] if action == PERFORMANCE_QUIT_ARGUMENT => {
                return SingleInstanceLaunchAction::QuitPerformanceRun;
            }
            _ => {}
        }
    }

    SingleInstanceLaunchAction::ShowMainWindow
}

fn handle_single_instance_launch(
    app_handle: &AppHandle,
    args: &[String],
    cwd: &str,
    show_guard_until: &Arc<Mutex<Option<Instant>>>,
) {
    let performance_mode_enabled = app_handle.state::<PerformanceRecorder>().is_enabled();

    match single_instance_launch_action(args, cwd, performance_mode_enabled) {
        SingleInstanceLaunchAction::ShowMainWindow => {
            remember_current_paste_target(app_handle);
            log_info(
                app_handle,
                "app",
                &format!(
                    "reused existing mclip instance after repeated launch; cwd={cwd}; args={}",
                    args.len()
                ),
            );
            protect_next_focus_loss(show_guard_until);

            if let Err(error) =
                show_main_window(app_handle, main_window_placement_from_tray(app_handle))
            {
                log_error(
                    app_handle,
                    "app",
                    &format!("failed to show main window after repeated launch: {error}"),
                );
            }
        }
        SingleInstanceLaunchAction::Performance(PerformanceAutomationAction::OpenViewer) => {
            if let Err(error) = app_handle.emit_to(
                "preview",
                PERFORMANCE_AUTOMATION_EVENT,
                PerformanceAutomationAction::OpenViewer,
            ) {
                log_error(
                    app_handle,
                    "performance",
                    &format!("failed to request performance viewer open: {error}"),
                );
            }
        }
        SingleInstanceLaunchAction::Performance(PerformanceAutomationAction::CloseViewer) => {
            if let Err(error) = close_image_viewer(app_handle.clone()) {
                log_error(
                    app_handle,
                    "performance",
                    &format!("failed to close performance viewer: {error}"),
                );
            }
        }
        SingleInstanceLaunchAction::QuitPerformanceRun => app_handle.exit(0),
        SingleInstanceLaunchAction::Page(action) => {
            let handle = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                if performance_pages::run(handle.clone(), action)
                    .await
                    .is_err()
                {
                    log_error(&handle, "performance", "pageProbeFailed");
                }
            });
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let show_guard_until = Arc::new(Mutex::new(None::<Instant>));
    let performance_recorder =
        PerformanceRecorder::from_env().expect("failed to initialize performance recorder");
    record_rust_milestone(
        &performance_recorder,
        PerformanceMilestoneName::ProcessEntry,
        None,
        None,
        PerformanceOutcome::Success,
    );

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AutoPasteTargetState::default())
        .manage(AuxiliaryWindowRegistry::default())
        .manage(PreviewFocusLossGuard::default())
        .manage(DesktopCapabilityState::detect())
        .manage(update_check::UpdateChecker::default())
        .manage(performance_recorder)
        .on_window_event({
            let show_guard_until = Arc::clone(&show_guard_until);

            move |window, event| {
                if matches!(
                    event,
                    WindowEvent::Moved(_)
                        | WindowEvent::Resized(_)
                        | WindowEvent::ScaleFactorChanged { .. }
                ) {
                    preview_connector::publish_changed_frames(window.app_handle(), window.label());
                }
                if matches!(event, WindowEvent::Destroyed) {
                    window
                        .state::<AuxiliaryWindowRegistry>()
                        .remove_label(window.label());
                }

                if window.label() == IMAGE_VIEWER_WINDOW_LABEL {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = close_image_viewer(window.app_handle().clone());
                    }
                    return;
                }

                if window.label() != "main" {
                    return;
                }

                if let WindowEvent::Focused(false) = event {
                    let remaining_guard = show_guard_until
                        .lock()
                        .ok()
                        .and_then(|deadline| *deadline)
                        .map(|deadline| deadline.saturating_duration_since(Instant::now()))
                        .unwrap_or_default();
                    let preview_focus_loss_guard_active =
                        window.state::<PreviewFocusLossGuard>().is_active();

                    let is_pointer_over_preview =
                        is_pointer_over_preview_window(window.app_handle()).unwrap_or(false);
                    let image_viewer_visible =
                        is_image_viewer_visible(window.app_handle()).unwrap_or(false);

                    // Moving from the main popover into the preview transfers
                    // focus away from the main window. Keep the main window
                    // alive while the pointer is over preview or the focused
                    // image viewer is presenting the same history detail.
                    let has_background_entrypoint = window
                        .state::<DesktopCapabilityState>()
                        .has_background_entrypoint();
                    if has_background_entrypoint
                        && should_hide_main_window_on_focus_loss(
                            !remaining_guard.is_zero() || preview_focus_loss_guard_active,
                            is_pointer_over_preview,
                            image_viewer_visible,
                        )
                    {
                        // AppKit can report focus loss before the tray receives mouseDown.
                        // Keep the window visible until the tray's mouseUp toggles it.
                        #[cfg(target_os = "macos")]
                        if window
                            .app_handle()
                            .tray_by_id(TRAY_ICON_ID)
                            .is_some_and(|tray| is_left_mouse_press_on_macos_tray(window, &tray))
                        {
                            return;
                        }
                        let _ = hide_main_window(window.app_handle());
                    }
                }
            }
        })
        .plugin(tauri_plugin_single_instance::init({
            let show_guard_until = Arc::clone(&show_guard_until);

            move |app_handle, args, cwd| {
                handle_single_instance_launch(app_handle, &args, &cwd, &show_guard_until);
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_positioner::init());
    #[cfg(target_os = "linux")]
    let builder = builder.plugin(
        tauri_plugin_autostart::Builder::new()
            .app_name("mclip")
            .build(),
    );

    builder
        .invoke_handler(tauri::generate_handler![
            copy_history_item,
            copy_text_to_clipboard,
            paste_current_clipboard,
            open_auto_paste_permission_settings,
            get_auto_paste_permission_status,
            get_desktop_capabilities,
            get_source_app_detection_status,
            ignored_apps::pick_ignored_source_apps,
            ignored_apps::resolve_ignored_source_apps,
            get_image_base64,
            get_image_cache_stats,
            quit_app,
            get_settings,
            save_settings,
            update_check::check_for_updates,
            get_cli_install_status,
            install_cli,
            get_history_snapshot,
            get_capture_status,
            get_visible_history_revision,
            query_history_page,
            get_history_detail,
            reveal_sensitive_history_text,
            reclassify_sensitive_history,
            clear_history,
            clear_history_keep_pinned,
            delete_history_item,
            set_history_item_pinned,
            toggle_history_item_pinned,
            replace_history_text,
            transform_text,
            get_applicable_text_transform_actions,
            adjust_window_height,
            adjust_window_height_to_content,
            show_history_preview_window,
            resize_history_preview_window,
            resize_history_detail_window,
            show_history_preview_detail_window,
            hide_history_preview_window,
            hide_history_preview_detail_window,
            show_image_viewer,
            toggle_image_viewer_maximize,
            close_image_viewer,
            show_about_window,
            show_preferences_window,
            show_quick_action_window,
            is_pointer_over_history_preview_window,
            get_history_preview_pointer_position,
            open_logs_dir,
            copy_diagnostic_report,
            open_issue_report,
            open_project_link,
            write_client_log,
            is_performance_mode_enabled,
            record_frontend_performance,
            ensure_auxiliary_window,
            mark_auxiliary_window_ready
        ])
        .setup({
            let show_guard_until = Arc::clone(&show_guard_until);

            move |app| {
                record_rust_milestone(
                    &app.state::<PerformanceRecorder>(),
                    PerformanceMilestoneName::SetupStart,
                    None,
                    None,
                    PerformanceOutcome::Success,
                );
                #[cfg(target_os = "macos")]
                {
                    app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                    app.set_dock_visibility(false);
                }

                let settings_handle = app.handle().clone();
                let settings_loader = std::thread::spawn(move || load_settings(&settings_handle));

                initialize_diagnostics(app.handle())?;
                configure_main_window(app.handle());
                register_global_shortcuts(app, Arc::clone(&show_guard_until));

                let startup_settings = settings_loader
                    .join()
                    .map_err(|_| std::io::Error::other("settings loader thread panicked"))?
                    .unwrap_or_else(|error| {
                        log_error(
                            app.handle(),
                            "settings",
                            &format!("failed to initialize desktop settings state: {error}"),
                        );
                        AppSettings::default()
                    });
                let desktop_history_path =
                    history_path(app.handle()).map_err(std::io::Error::other)?;
                app.manage(CaptureGate::load(
                    desktop_history_path.with_file_name("capture-state.json"),
                ));
                let history_store = HistoryStore::for_app(desktop_history_path);
                let image_cache = ImageDataCache::new(history_store.image_dir());
                app.manage(image_cache.clone());
                let repository = DesktopStateRepository::for_app(
                    history_store,
                    startup_settings.clone(),
                    image_cache,
                );
                app.manage(repository);

                #[cfg(target_os = "linux")]
                if let Err(error) = initialize_linux_clipboard_broker(app.handle()) {
                    log_error(
                        app.handle(),
                        "clipboard",
                        &format!("Linux clipboard capability unavailable: {error}"),
                    );
                }
                spawn_clipboard_watcher(app.handle().clone());
                match build_tray(app, show_guard_until, &startup_settings) {
                    Ok(()) => {
                        app.state::<DesktopCapabilityState>()
                            .record_tray_result(true);
                        configure_tray_position_persistence(app.handle());
                    }
                    Err(error) => {
                        app.state::<DesktopCapabilityState>()
                            .record_tray_result(false);
                        log_error(
                            app.handle(),
                            "tray",
                            &format!("tray activation unavailable: {error}"),
                        );
                        show_main_window(app.handle(), WindowPlacement::Center)
                            .map_err(std::io::Error::other)?;
                    }
                }
                record_rust_milestone(
                    &app.state::<PerformanceRecorder>(),
                    PerformanceMilestoneName::TrayReady,
                    None,
                    None,
                    PerformanceOutcome::Success,
                );
                for label in ["preview", "preview-detail"] {
                    let app_handle = app.handle().clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(error) =
                            auxiliary_windows::ensure_auxiliary_window_ready(&app_handle, label)
                                .await
                        {
                            log_error(
                                &app_handle,
                                "window",
                                &format!("failed to warm auxiliary window {label}: {error}"),
                            );
                        }
                    });
                }
                log_info(app.handle(), "app", "mclip started");
                update_check::start_automatic_checks(app.handle().clone());

                #[cfg(debug_assertions)]
                if std::env::var("MCLIP_SMOKE_WINDOW").as_deref() == Ok("preferences") {
                    tauri::async_runtime::spawn(show_preferences_window(app.handle().clone()));
                }

                Ok(())
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use crate::settings::{AppLanguage, MenuBarIconStyle};

    use serde_json::Value;
    use tauri_plugin_global_shortcut::Shortcut;

    use super::{
        menu_bar_icon_for_platform, menu_bar_icon_is_template_for_platform,
        should_hide_main_window_on_focus_loss, single_instance_launch_action, tray_click_action,
        tray_menu_labels, tray_show_main_label, tray_tooltip, PreviewFocusLossGuard,
        SingleInstanceLaunchAction, TrayClickAction, TrayIconPlatform, TOGGLE_WINDOW_SHORTCUT,
        TRAY_POSITION_AUTOSAVE_NAME,
    };
    use crate::auxiliary_window_contract::{auxiliary_window_descriptor, LogicalWindowSize};
    use crate::performance::{
        PerformanceAutomationAction, PERFORMANCE_CLOSE_VIEWER_ARGUMENT,
        PERFORMANCE_OPEN_VIEWER_ARGUMENT, PERFORMANCE_QUIT_ARGUMENT,
    };
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};

    fn tray_click(button: MouseButton, button_state: MouseButtonState) -> TrayIconEvent {
        TrayIconEvent::Click {
            id: "main".into(),
            position: tauri::PhysicalPosition::new(10.0, 10.0),
            rect: tauri::Rect {
                position: tauri::PhysicalPosition::new(0, 0).into(),
                size: tauri::PhysicalSize::new(20, 20).into(),
            },
            button,
            button_state,
        }
    }

    #[test]
    fn tray_left_click_toggles_once_on_release_on_both_platforms() {
        for platform in [TrayIconPlatform::Macos, TrayIconPlatform::Other] {
            assert_eq!(
                tray_click_action(
                    &tray_click(MouseButton::Left, MouseButtonState::Down),
                    platform
                ),
                TrayClickAction::Ignore,
            );
            assert_eq!(
                tray_click_action(
                    &tray_click(MouseButton::Left, MouseButtonState::Up),
                    platform
                ),
                TrayClickAction::ToggleMainWindow,
            );
        }
    }

    #[test]
    fn tray_right_click_opens_menu_once_on_macos_only() {
        for (button_state, platform, expected) in [
            (
                MouseButtonState::Down,
                TrayIconPlatform::Macos,
                TrayClickAction::Ignore,
            ),
            (
                MouseButtonState::Up,
                TrayIconPlatform::Macos,
                TrayClickAction::ShowContextMenu,
            ),
            (
                MouseButtonState::Down,
                TrayIconPlatform::Other,
                TrayClickAction::Ignore,
            ),
            (
                MouseButtonState::Up,
                TrayIconPlatform::Other,
                TrayClickAction::Ignore,
            ),
        ] {
            assert_eq!(
                tray_click_action(&tray_click(MouseButton::Right, button_state), platform),
                expected
            );
        }
    }

    #[test]
    fn tray_middle_click_and_double_click_do_not_toggle_main() {
        for platform in [TrayIconPlatform::Macos, TrayIconPlatform::Other] {
            for button_state in [MouseButtonState::Down, MouseButtonState::Up] {
                assert_eq!(
                    tray_click_action(&tray_click(MouseButton::Middle, button_state), platform),
                    TrayClickAction::Ignore,
                );
            }
            let click = tray_click(MouseButton::Left, MouseButtonState::Up);
            let TrayIconEvent::Click {
                id, position, rect, ..
            } = click
            else {
                unreachable!()
            };
            assert_eq!(
                tray_click_action(
                    &TrayIconEvent::DoubleClick {
                        id,
                        position,
                        rect,
                        button: MouseButton::Left
                    },
                    platform
                ),
                TrayClickAction::Ignore,
            );
        }
    }

    #[test]
    fn tray_preferences_and_quit_labels_follow_app_language() {
        assert_eq!(tray_show_main_label(&AppLanguage::ZhCn), "打开 mclip");
        assert_eq!(tray_show_main_label(&AppLanguage::En), "Open mclip");
        assert_eq!(tray_show_main_label(&AppLanguage::Ja), "mclip を開く");
        assert!(!tray_show_main_label(&AppLanguage::System).is_empty());
        assert_eq!(
            tray_menu_labels(&AppLanguage::ZhCn),
            ("偏好设置…", "退出 mclip")
        );
        assert_eq!(
            tray_menu_labels(&AppLanguage::En),
            ("Preferences…", "Quit mclip")
        );
        assert_eq!(
            tray_menu_labels(&AppLanguage::Ja),
            ("環境設定…", "mclip を終了")
        );
        let system = tray_menu_labels(&AppLanguage::System);
        assert!([AppLanguage::ZhCn, AppLanguage::En, AppLanguage::Ja]
            .iter()
            .any(|language| tray_menu_labels(language) == system));
    }

    #[test]
    fn toggle_window_shortcut_can_be_parsed() {
        assert!(Shortcut::from_str(TOGGLE_WINDOW_SHORTCUT).is_ok());
    }

    #[test]
    fn repeated_launch_requests_existing_window_to_show() {
        let args = vec!["mclip".to_string()];

        assert_eq!(
            single_instance_launch_action(&args, "C:\\Users\\Watson", false),
            SingleInstanceLaunchAction::ShowMainWindow
        );
    }

    #[test]
    fn performance_actions_require_the_enabled_recorder_and_exact_allowlisted_argument() {
        let open_args = vec![
            "mclip".to_string(),
            PERFORMANCE_OPEN_VIEWER_ARGUMENT.to_string(),
        ];
        let close_args = vec![
            "mclip".to_string(),
            PERFORMANCE_CLOSE_VIEWER_ARGUMENT.to_string(),
        ];
        let quit_args = vec!["mclip".to_string(), PERFORMANCE_QUIT_ARGUMENT.to_string()];

        assert_eq!(
            single_instance_launch_action(&open_args, "/tmp", true),
            SingleInstanceLaunchAction::Performance(PerformanceAutomationAction::OpenViewer)
        );
        assert_eq!(
            single_instance_launch_action(&close_args, "/tmp", true),
            SingleInstanceLaunchAction::Performance(PerformanceAutomationAction::CloseViewer)
        );
        assert_eq!(
            single_instance_launch_action(&quit_args, "/tmp", true),
            SingleInstanceLaunchAction::QuitPerformanceRun
        );
        assert_eq!(
            single_instance_launch_action(&open_args, "/tmp", false),
            SingleInstanceLaunchAction::ShowMainWindow
        );

        let content_args = vec![
            "mclip".to_string(),
            PERFORMANCE_OPEN_VIEWER_ARGUMENT.to_string(),
            "clipboard-content".to_string(),
        ];
        let path_args = vec![
            "mclip".to_string(),
            "--mclip-performance-action=open-viewer=/tmp/image.png".to_string(),
        ];
        assert_eq!(
            single_instance_launch_action(&content_args, "/tmp", true),
            SingleInstanceLaunchAction::ShowMainWindow
        );
        assert_eq!(
            single_instance_launch_action(&path_args, "/tmp", true),
            SingleInstanceLaunchAction::ShowMainWindow
        );
    }

    #[test]
    fn visible_image_viewer_preserves_main_window_on_focus_loss() {
        assert!(!should_hide_main_window_on_focus_loss(false, false, true));
    }

    #[test]
    fn ordinary_focus_loss_still_hides_main_window() {
        assert!(should_hide_main_window_on_focus_loss(false, false, false));
        assert!(!should_hide_main_window_on_focus_loss(true, false, false));
        assert!(!should_hide_main_window_on_focus_loss(false, true, false));
    }

    #[test]
    fn preview_focus_loss_guard_is_short_lived_and_reusable() {
        let guard = PreviewFocusLossGuard::default();

        assert!(!guard.is_active());
        guard.protect();
        assert!(guard.is_active());
    }

    #[test]
    fn page_automation_is_disabled_for_ordinary_launches_and_rejects_extra_inputs() {
        let args = vec!["mclip".into(), "--mclip-performance-page=about".into()];
        assert_eq!(
            single_instance_launch_action(&args, "", false),
            SingleInstanceLaunchAction::ShowMainWindow
        );
        assert!(matches!(
            single_instance_launch_action(&args, "", true),
            SingleInstanceLaunchAction::Page(_)
        ));
        let mut extra = args;
        extra.push("untrusted-input".into());
        assert_eq!(
            single_instance_launch_action(&extra, "", true),
            SingleInstanceLaunchAction::ShowMainWindow
        );
    }

    #[test]
    fn csp_allows_data_url_image_previews() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let security = &config["app"]["security"];

        for key in ["csp", "devCsp"] {
            let csp = security[key].as_str().unwrap();
            let img_src = csp
                .split(';')
                .map(str::trim)
                .find(|directive| directive.starts_with("img-src "))
                .unwrap_or_else(|| panic!("{key} is missing img-src"));

            assert!(
                img_src.split_whitespace().any(|source| source == "data:"),
                "{key} img-src must allow data: because ImageThumb renders PNG previews as data URLs"
            );
        }
    }

    #[test]
    fn preferences_window_uses_settings_center_fixed_bounds() {
        let preferences = auxiliary_window_descriptor("preferences")
            .expect("preferences window should have a dynamic descriptor");
        let expected_size = LogicalWindowSize {
            width: 820.0,
            height: 600.0,
        };

        assert_eq!(preferences.size, expected_size);
        assert_eq!(preferences.min_size, Some(expected_size));
        assert_eq!(preferences.max_size, Some(expected_size));
        assert!(!preferences.resizable);
    }

    #[test]
    fn default_capability_allows_custom_titlebar_dragging() {
        let capability: Value =
            serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        let permissions = capability["permissions"].as_array().unwrap();

        assert!(
            permissions
                .iter()
                .any(|permission| permission.as_str() == Some("core:window:allow-start-dragging")),
            "dialog frames call Window.startDragging() from non-interactive regions"
        );
    }

    #[test]
    fn macos_bundle_is_configured_as_agent_app() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();

        assert_eq!(
            config["bundle"]["macOS"]["infoPlist"].as_str(),
            Some("Info.plist"),
            "macOS bundles must merge src-tauri/Info.plist so mclip starts without a Dock icon"
        );

        let plist_path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("Info.plist");
        let plist = std::fs::read_to_string(&plist_path)
            .unwrap_or_else(|error| panic!("failed to read {}: {error}", plist_path.display()));

        assert!(
            plist.contains("<key>LSUIElement</key>") && plist.contains("<true/>"),
            "Info.plist must declare LSUIElement=true so macOS treats mclip as a menu bar app"
        );
    }

    #[test]
    fn tray_position_autosave_name_is_stable() {
        assert_eq!(TRAY_POSITION_AUTOSAVE_NAME, "com.watson.mclip.tray.main");
    }

    #[test]
    fn tray_tooltip_is_localized() {
        assert_eq!(tray_tooltip(&AppLanguage::ZhCn), "更好用的剪贴板工具 mclip");
        assert_eq!(
            tray_tooltip(&AppLanguage::En),
            "A better clipboard history tool, mclip"
        );
        assert_eq!(
            tray_tooltip(&AppLanguage::Ja),
            "もっと使いやすいクリップボード履歴、mclip"
        );
        assert!(!tray_tooltip(&AppLanguage::System).is_empty());
    }

    #[test]
    fn menu_bar_icon_styles_load_valid_assets() {
        let app_icon =
            menu_bar_icon_for_platform(&MenuBarIconStyle::AppIcon, TrayIconPlatform::Macos)
                .unwrap();
        let light_icon =
            menu_bar_icon_for_platform(&MenuBarIconStyle::Light, TrayIconPlatform::Macos).unwrap();
        let m_icon =
            menu_bar_icon_for_platform(&MenuBarIconStyle::M, TrayIconPlatform::Macos).unwrap();
        let high_contrast_light_icon =
            menu_bar_icon_for_platform(&MenuBarIconStyle::Light, TrayIconPlatform::Other).unwrap();
        let high_contrast_m_icon =
            menu_bar_icon_for_platform(&MenuBarIconStyle::M, TrayIconPlatform::Other).unwrap();

        assert_eq!(app_icon.width(), 256);
        assert_eq!(app_icon.height(), 256);
        assert_eq!(light_icon.width(), 512);
        assert_eq!(light_icon.height(), 512);
        assert_eq!(m_icon.width(), 512);
        assert_eq!(m_icon.height(), 512);
        assert_eq!(high_contrast_light_icon.width(), 32);
        assert_eq!(high_contrast_light_icon.height(), 32);
        assert_eq!(high_contrast_m_icon.width(), 32);
        assert_eq!(high_contrast_m_icon.height(), 32);
    }

    #[test]
    fn template_menu_bar_icons_use_macos_template_rendering() {
        assert!(!menu_bar_icon_is_template_for_platform(
            &MenuBarIconStyle::AppIcon,
            TrayIconPlatform::Macos,
        ));
        assert!(menu_bar_icon_is_template_for_platform(
            &MenuBarIconStyle::Light,
            TrayIconPlatform::Macos,
        ));
        assert!(menu_bar_icon_is_template_for_platform(
            &MenuBarIconStyle::M,
            TrayIconPlatform::Macos,
        ));
        assert!(!menu_bar_icon_is_template_for_platform(
            &MenuBarIconStyle::Light,
            TrayIconPlatform::Other,
        ));
        assert!(!menu_bar_icon_is_template_for_platform(
            &MenuBarIconStyle::M,
            TrayIconPlatform::Other,
        ));
    }
}
