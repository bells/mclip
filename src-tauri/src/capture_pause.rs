use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{Manager, WebviewWindow};

use crate::storage::write_text_atomically;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureStatus {
    pub paused: bool,
    pub save_failed: bool,
}

#[derive(Clone)]
pub(crate) enum CaptureBaseline {
    Unknown,
    SystemToken(i64),
    Signature(String),
}

#[derive(Clone)]
pub(crate) struct CaptureTicket {
    generation: u64,
    baseline: CaptureBaseline,
}

struct GateState {
    status: CaptureStatus,
    generation: u64,
    baseline: CaptureBaseline,
}

pub(crate) struct CaptureGate {
    path: PathBuf,
    state: Mutex<GateState>,
}

#[derive(Deserialize)]
struct SavedCapture {
    paused: bool,
}

impl CaptureGate {
    pub(crate) fn load(path: PathBuf) -> Self {
        let status = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice::<SavedCapture>(&bytes)
                .ok()
                .map(|saved| CaptureStatus {
                    paused: saved.paused,
                    save_failed: false,
                }),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                Some(CaptureStatus::default())
            }
            Err(_) => None,
        }
        .unwrap_or(CaptureStatus {
            paused: true,
            save_failed: true,
        });
        Self {
            path,
            state: Mutex::new(GateState {
                status,
                generation: 0,
                baseline: CaptureBaseline::Unknown,
            }),
        }
    }

    pub(crate) fn status(&self) -> CaptureStatus {
        self.state
            .lock()
            .map(|state| state.status)
            .unwrap_or(CaptureStatus {
                paused: true,
                save_failed: true,
            })
    }

    pub(crate) fn prime(&self, baseline: impl FnOnce() -> CaptureBaseline) {
        if let Ok(mut state) = self.state.lock() {
            if !state.status.paused && state.generation == 0 {
                state.baseline = baseline();
            }
        }
    }

    pub(crate) fn toggle(&self, baseline: impl FnOnce() -> CaptureBaseline) -> CaptureStatus {
        let Ok(mut state) = self.state.lock() else {
            return CaptureStatus {
                paused: true,
                save_failed: true,
            };
        };
        let paused = !state.status.paused;
        let content = if paused {
            r#"{"paused":true}"#
        } else {
            r#"{"paused":false}"#
        };
        if write_text_atomically(&self.path, content).is_err() {
            state.status.save_failed = true;
            return state.status;
        }
        state.baseline = if paused {
            CaptureBaseline::Unknown
        } else {
            baseline()
        };
        state.generation = state.generation.wrapping_add(1);
        state.status = CaptureStatus {
            paused,
            save_failed: false,
        };
        state.status
    }

    pub(crate) fn ticket(&self) -> Option<CaptureTicket> {
        let state = self.state.lock().ok()?;
        (!state.status.paused).then(|| CaptureTicket {
            generation: state.generation,
            baseline: state.baseline.clone(),
        })
    }

    pub(crate) fn if_current<T>(
        &self,
        ticket: &CaptureTicket,
        write: impl FnOnce() -> T,
    ) -> Option<T> {
        let state = self.state.lock().ok()?;
        if state.status.paused || state.generation != ticket.generation {
            return None;
        }
        let result = write();
        drop(state);
        Some(result)
    }
}

#[derive(Default)]
pub(crate) struct CaptureCursor {
    generation: Option<u64>,
    last_token: Option<i64>,
    last_signature: Option<String>,
    needs_baseline: bool,
}

impl CaptureCursor {
    pub(crate) fn is_new_state(
        &mut self,
        ticket: &CaptureTicket,
        system_token: Option<i64>,
    ) -> bool {
        if self.generation != Some(ticket.generation) {
            self.generation = Some(ticket.generation);
            self.last_token = None;
            self.last_signature = None;
            self.needs_baseline = false;
            match &ticket.baseline {
                CaptureBaseline::SystemToken(token) => self.last_token = Some(*token),
                CaptureBaseline::Signature(signature) => {
                    self.last_signature = Some(signature.clone())
                }
                CaptureBaseline::Unknown => self.needs_baseline = true,
            }
        }
        if system_token.is_some() && self.last_token == system_token {
            return false;
        }
        if self.last_token.is_some() && system_token.is_none() {
            self.needs_baseline = true;
        }
        self.last_token = system_token;
        true
    }

    pub(crate) fn last_signature(&self) -> Option<&str> {
        self.last_signature.as_deref()
    }

    pub(crate) fn accepts(&mut self, signature: &str) -> bool {
        if self.needs_baseline {
            self.needs_baseline = false;
            self.last_signature = Some(signature.to_owned());
            return false;
        }
        self.last_signature.as_deref() != Some(signature)
    }

    pub(crate) fn commit_capture<T>(
        &mut self,
        signature: &str,
        mut write: impl FnMut() -> Option<Result<T, String>>,
    ) -> Option<Result<T, String>> {
        if !self.accepts(signature) {
            return None;
        }
        let first = write();
        let result = if matches!(&first, Some(Err(error)) if error == "historyBusy") {
            // Release the capture gate between attempts so pause can take effect.
            std::thread::sleep(std::time::Duration::from_millis(75));
            write()
        } else {
            first
        };
        match &result {
            Some(Ok(_)) => self.last_signature = Some(signature.to_owned()),
            Some(Err(error)) if error == "historyBusy" => self.last_token = None,
            _ => {}
        }
        result
    }
}

#[tauri::command]
pub fn get_capture_status(window: WebviewWindow) -> Result<CaptureStatus, String> {
    if window.label() != "main" {
        return Err("captureStatusUnavailable".into());
    }
    Ok(window.state::<CaptureGate>().status())
}

#[cfg(test)]
mod tests;
