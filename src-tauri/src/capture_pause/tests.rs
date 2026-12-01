use super::*;
use std::sync::atomic::{AtomicU32, Ordering};

fn directory() -> PathBuf {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    std::env::temp_dir().join(format!(
        "mclip-capture-status-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed),
    ))
}

#[test]
fn pause_is_durable_and_invalidates_pre_pause_reads_even_after_resume() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    let before = gate.ticket().unwrap();
    assert!(gate.toggle(|| panic!("paused does not read")).paused);
    assert!(CaptureGate::load(file.clone()).status().paused);
    assert!(gate.if_current(&before, || panic!("stale write")).is_none());
    assert!(!gate.toggle(|| CaptureBaseline::SystemToken(99)).paused);
    assert!(gate.if_current(&before, || panic!("stale write")).is_none());

    let after = gate.ticket().unwrap();
    let mut cursor = CaptureCursor::default();
    assert!(!cursor.is_new_state(&after, Some(99)));
    assert!(cursor.is_new_state(&after, Some(100)));
    assert!(cursor.accepts("new"));
    assert_eq!(gate.if_current(&after, || 7), Some(7));
    assert!(!CaptureGate::load(file).status().paused);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn failed_pause_save_preserves_the_generation_and_status() {
    let blocked = directory();
    fs::write(&blocked, b"file blocks settings directory").unwrap();
    let gate = CaptureGate {
        path: blocked.join("capture-state.json"),
        state: Mutex::new(GateState {
            status: CaptureStatus::default(),
            generation: 0,
            baseline: CaptureBaseline::Unknown,
        }),
    };
    let before = gate.ticket().unwrap();
    assert_eq!(
        gate.toggle(|| panic!("failed save does not read")),
        CaptureStatus {
            paused: false,
            save_failed: true
        }
    );
    assert_eq!(gate.if_current(&before, || true), Some(true));
    fs::remove_file(blocked).unwrap();
}

#[test]
fn signature_baseline_when_no_system_sequence_is_available() {
    let mut cursor = CaptureCursor::default();
    let mut ticket = CaptureTicket {
        generation: 0,
        baseline: CaptureBaseline::Signature("during pause".into()),
    };
    assert!(cursor.is_new_state(&ticket, None));
    assert!(!cursor.accepts("during pause"));
    assert!(cursor.accepts("next"));
    ticket.generation += 1;
    ticket.baseline = CaptureBaseline::Unknown;
    assert!(cursor.is_new_state(&ticket, None));
    assert!(!cursor.accepts("first successful read"));
    assert!(cursor.accepts("next changed read"));
}

#[test]
fn transient_write_failure_retries_and_confirms_only_committed_signature() {
    let gate = CaptureGate::load(directory().join("capture-state.json"));
    gate.prime(|| CaptureBaseline::SystemToken(1));
    let ticket = gate.ticket().unwrap();
    let mut cursor = CaptureCursor::default();
    assert!(cursor.is_new_state(&ticket, Some(2)));
    let mut attempts = 0;
    let result = cursor.commit_capture("pending", || {
        attempts += 1;
        Some(if attempts == 1 {
            Err("historyBusy".to_owned())
        } else {
            Ok(15)
        })
    });
    assert_eq!(result, Some(Ok(15)));
    assert_eq!(attempts, 2);
    assert_eq!(cursor.commit_capture("pending", || Some(Ok(99))), None);

    let result = cursor.commit_capture("next", || Some(Err::<(), _>("historyWriteFailed".into())));
    assert_eq!(result, Some(Err("historyWriteFailed".into())));
    assert_eq!(cursor.commit_capture("next", || Some(Ok(20))), Some(Ok(20)));
}
