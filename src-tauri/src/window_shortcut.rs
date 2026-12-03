use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

use crate::desktop_capabilities::DesktopCapabilityState;
use crate::diagnostics::log_error;

pub const DEFAULT_WINDOW_SHORTCUT: &str = "CommandOrControl+Shift+V";

pub fn parse_window_shortcut(value: &str) -> Option<Shortcut> {
    if value.len() > 64 {
        return None;
    }
    let (modifiers, key) = value.rsplit_once('+')?;
    if !modifiers.split('+').all(|modifier| {
        matches!(
            modifier,
            "CommandOrControl" | "Ctrl" | "Alt" | "Shift" | "Super"
        )
    }) {
        return None;
    }
    let supported_key = matches!(key.as_bytes(), [b'A'..=b'Z' | b'0'..=b'9'])
        || matches!(
            key,
            "Space"
                | "F1"
                | "F2"
                | "F3"
                | "F4"
                | "F5"
                | "F6"
                | "F7"
                | "F8"
                | "F9"
                | "F10"
                | "F11"
                | "F12"
        );
    let shortcut: Shortcut = value.parse().ok()?;
    (supported_key
        && shortcut
            .mods
            .intersects(Modifiers::CONTROL | Modifiers::SUPER | Modifiers::ALT))
    .then_some(shortcut)
}

#[derive(Default)]
pub struct WindowShortcutState {
    pub settings_write: Mutex<()>,
    active_id: AtomicU32,
}

impl WindowShortcutState {
    pub fn is_active(&self, shortcut: Shortcut) -> bool {
        self.active_id.load(Ordering::Relaxed) == shortcut.id()
    }

    pub fn register(&self, app: &AppHandle, shortcut: Shortcut) -> Result<(), String> {
        let manager = app.global_shortcut();
        if !manager.is_registered(shortcut) {
            manager.register(shortcut).map_err(|_| {
                log_error(app, "shortcut", "windowShortcutRegistrationFailed");
                "windowShortcutUnavailable".to_string()
            })?;
        }
        Ok(())
    }

    pub fn activate(&self, app: &AppHandle, shortcut: Shortcut) {
        self.active_id.store(shortcut.id(), Ordering::Relaxed);
        app.state::<DesktopCapabilityState>()
            .record_global_shortcut_result(true);
    }

    pub fn unregister(&self, app: &AppHandle, shortcut: Shortcut) {
        if app.global_shortcut().unregister(shortcut).is_err() {
            log_error(app, "shortcut", "windowShortcutUnregistrationFailed");
        }
    }

    pub fn register_at_startup(&self, app: &AppHandle, value: &str) {
        if let Some(shortcut) = parse_window_shortcut(value) {
            if self.register(app, shortcut).is_ok() {
                self.activate(app, shortcut);
                return;
            }
        }
        app.state::<DesktopCapabilityState>()
            .record_global_shortcut_result(false);
    }
}
