use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{Manager, WebviewWindow};

use crate::storage::write_text_atomically;

const MS_PER_MINUTE: u64 = 60_000;

/// Wall-clock milliseconds since the Unix epoch. Deadlines are persisted, so they have to
/// be wall clock; a clock jump only moves the resume moment, and the baseline taken on
/// resume keeps paused-time clipboard content out of history either way.
pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureStatus {
    pub paused: bool,
    pub save_failed: bool,
    /// Epoch milliseconds at which a timed pause resumes capture; `None` means indefinite.
    pub resume_at: Option<u64>,
}

impl CaptureStatus {
    /// The deadline of an active timed pause. A running gate never carries one.
    pub(crate) fn timed_pause_deadline(self) -> Option<u64> {
        self.paused.then_some(self.resume_at).flatten()
    }

    /// Whole minutes a timed pause still has left, rounded up so the label never reads 0.
    pub(crate) fn timed_pause_remaining_minutes(self, now_ms: u64) -> Option<u64> {
        let remaining_ms = self.timed_pause_deadline()?.checked_sub(now_ms)?;
        (remaining_ms > 0).then(|| remaining_ms.div_ceil(MS_PER_MINUTE))
    }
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
#[serde(rename_all = "camelCase")]
struct SavedCapture {
    paused: bool,
    /// Absent in v1.0.0 files and in indefinite pauses. v1.0.0 ignores it on downgrade,
    /// which turns a timed pause into an indefinite one: the safe direction.
    #[serde(default)]
    resume_at: Option<u64>,
}

// A failing gate lock is treated as paused so no capture can slip through.
const FAIL_CLOSED: CaptureStatus = CaptureStatus {
    paused: true,
    save_failed: true,
    resume_at: None,
};

fn persisted(status: &CaptureStatus) -> String {
    match status.timed_pause_deadline() {
        Some(deadline) => format!(r#"{{"paused":true,"resumeAt":{deadline}}}"#),
        None if status.paused => r#"{"paused":true}"#.to_owned(),
        None => r#"{"paused":false}"#.to_owned(),
    }
}

/// Writes `next` and only then commits it. A failed write keeps the running state and only
/// marks `save_failed`, so the capture state never changes on a failed save.
fn commit(state: &mut GateState, path: &Path, next: CaptureStatus) -> bool {
    if write_text_atomically(path, &persisted(&next)).is_err() {
        state.status.save_failed = true;
        return false;
    }
    state.status = next;
    true
}

/// The one resume path, shared by the tray item and timed-pause expiry: write first, then
/// sample the baseline and bump the generation so a read started before the pause can never
/// commit and the clipboard content present at resume is not recorded.
fn resume(
    state: &mut GateState,
    path: &Path,
    baseline: impl FnOnce() -> CaptureBaseline,
) -> CaptureStatus {
    if commit(
        state,
        path,
        CaptureStatus {
            paused: false,
            save_failed: false,
            resume_at: None,
        },
    ) {
        state.baseline = baseline();
        state.generation = state.generation.wrapping_add(1);
    }
    state.status
}

impl CaptureGate {
    pub(crate) fn load(path: PathBuf) -> Self {
        let now = now_ms();
        let status = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice::<SavedCapture>(&bytes)
                .ok()
                .map(|saved| {
                    let resume_at = saved.paused.then_some(saved.resume_at).flatten();
                    // A deadline that passed while the app was closed resumes at launch.
                    // generation stays 0 so `prime` treats the launch-time clipboard as the
                    // baseline and nothing copied before launch is recorded.
                    let expired = resume_at.is_some_and(|deadline| deadline <= now);
                    CaptureStatus {
                        paused: saved.paused && !expired,
                        save_failed: false,
                        resume_at: resume_at.filter(|_| !expired),
                    }
                }),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                Some(CaptureStatus::default())
            }
            Err(_) => None,
        }
        .unwrap_or(CaptureStatus {
            paused: true,
            save_failed: true,
            resume_at: None,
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
            .unwrap_or(FAIL_CLOSED)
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
            return FAIL_CLOSED;
        };
        if state.status.paused {
            return resume(&mut state, &self.path, baseline);
        }
        if commit(
            &mut state,
            &self.path,
            CaptureStatus {
                paused: true,
                save_failed: false,
                resume_at: None,
            },
        ) {
            state.baseline = CaptureBaseline::Unknown;
            state.generation = state.generation.wrapping_add(1);
        }
        state.status
    }

    /// Enters a timed pause, or moves the deadline of an existing pause. A deadline that is
    /// not in the future is rejected without touching the file.
    pub(crate) fn pause_with_deadline(&self, deadline_ms: u64, now_ms: u64) -> CaptureStatus {
        let Ok(mut state) = self.state.lock() else {
            return FAIL_CLOSED;
        };
        if deadline_ms <= now_ms {
            return state.status;
        }
        let entered_pause = !state.status.paused;
        if commit(
            &mut state,
            &self.path,
            CaptureStatus {
                paused: true,
                save_failed: false,
                resume_at: Some(deadline_ms),
            },
        ) && entered_pause
        {
            state.baseline = CaptureBaseline::Unknown;
            state.generation = state.generation.wrapping_add(1);
        }
        state.status
    }

    /// Resumes a timed pause whose deadline has passed. Returns the status after the
    /// attempt, or `None` when there was nothing to expire; a failed save leaves the pause
    /// and its deadline in place so the next check retries.
    pub(crate) fn expire_if_due(
        &self,
        now_ms: u64,
        baseline: impl FnOnce() -> CaptureBaseline,
    ) -> Option<CaptureStatus> {
        let mut state = self.state.lock().ok()?;
        if state.status.timed_pause_deadline()? > now_ms {
            return None;
        }
        Some(resume(&mut state, &self.path, baseline))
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

/// What the resume timer should do after a wake-up.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum CaptureWakeOutcome {
    /// Capture is running again, or the pause is no longer timed: nothing left to wait for.
    Settled,
    /// The pause is still timed: check again after `delay_ms` (the clock moved back, or the
    /// resume could not be saved).
    Retry { delay_ms: u64 },
}

#[derive(Default)]
struct TimerSlot {
    revision: u64,
    task: Option<tauri::async_runtime::JoinHandle<()>>,
}

/// One wake-up chain for the current timed pause. A new schedule replaces the previous one
/// and a superseded task exits without calling `check`, so only the newest chain ever asks
/// the gate. The Windows watcher is event driven and has no polling tick, which makes this
/// timer the primary resume path there.
#[derive(Default)]
pub(crate) struct CaptureResumeTimer {
    slot: Arc<Mutex<TimerSlot>>,
}

impl CaptureResumeTimer {
    pub(crate) fn schedule(
        &self,
        delay_ms: u64,
        check: impl Fn() -> CaptureWakeOutcome + Send + Sync + 'static,
    ) {
        let Ok(mut slot) = self.slot.lock() else {
            return;
        };
        slot.revision = slot.revision.wrapping_add(1);
        let revision = slot.revision;
        if let Some(previous) = slot.task.take() {
            previous.abort();
        }
        let shared = Arc::clone(&self.slot);
        let check = Arc::new(check);
        slot.task = Some(tauri::async_runtime::spawn(async move {
            let mut delay = Duration::from_millis(delay_ms);
            loop {
                tokio::time::sleep(delay).await;
                let is_current = shared
                    .lock()
                    .map(|current| current.revision == revision)
                    .unwrap_or(false);
                if !is_current {
                    return;
                }
                // The check writes the state file and samples the clipboard: keep it off
                // the async worker threads.
                let outcome = tauri::async_runtime::spawn_blocking({
                    let check = Arc::clone(&check);
                    move || check()
                })
                .await;
                match outcome {
                    Ok(CaptureWakeOutcome::Retry { delay_ms }) => {
                        delay = Duration::from_millis(delay_ms);
                    }
                    _ => return,
                }
            }
        }));
    }

    pub(crate) fn cancel(&self) {
        if let Ok(mut slot) = self.slot.lock() {
            slot.revision = slot.revision.wrapping_add(1);
            if let Some(task) = slot.task.take() {
                task.abort();
            }
        }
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
