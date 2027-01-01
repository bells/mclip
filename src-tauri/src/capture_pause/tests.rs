use super::*;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;
use std::time::Instant;

const MINUTE_MS: u64 = 60_000;
// Fixed wall clock so deadlines are deterministic; nothing here reads the real clock
// except the restart test, which exercises the launch-time expiry check.
const NOW: u64 = 1_800_000_000_000;

fn directory() -> PathBuf {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    std::env::temp_dir().join(format!(
        "mclip-capture-status-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed),
    ))
}

fn read_state(path: &Path) -> String {
    fs::read_to_string(path).unwrap()
}

fn saved(path: &Path, content: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

// Tests that never write leave no directory behind.
fn cleanup(root: &Path) {
    match fs::remove_dir_all(root) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => panic!("failed to remove {root:?}: {error}"),
    }
}

fn timed(deadline: u64) -> CaptureStatus {
    CaptureStatus {
        paused: true,
        save_failed: false,
        resume_at: Some(deadline),
    }
}

fn gate_at(path: PathBuf, status: CaptureStatus, generation: u64) -> CaptureGate {
    CaptureGate {
        path,
        state: Mutex::new(GateState {
            status,
            generation,
            baseline: CaptureBaseline::Unknown,
        }),
    }
}

// A file where the state directory should be makes every save fail.
fn blocked_directory() -> PathBuf {
    let blocked = directory();
    fs::write(&blocked, b"file blocks settings directory").unwrap();
    blocked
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
    cleanup(&root);
}

#[test]
fn failed_pause_save_preserves_the_generation_and_status() {
    let blocked = blocked_directory();
    let gate = gate_at(
        blocked.join("capture-state.json"),
        CaptureStatus::default(),
        0,
    );
    let before = gate.ticket().unwrap();
    assert_eq!(
        gate.toggle(|| panic!("failed save does not read")),
        CaptureStatus {
            paused: false,
            save_failed: true,
            resume_at: None,
        }
    );
    assert_eq!(gate.if_current(&before, || true), Some(true));
    fs::remove_file(blocked).unwrap();
}

#[test]
fn timed_pause_expires_through_the_manual_resume_path_for_every_duration() {
    for minutes in [5, 15, 30] {
        let root = directory();
        let file = root.join("capture-state.json");
        let gate = CaptureGate::load(file.clone());
        gate.prime(|| CaptureBaseline::SystemToken(1));

        let deadline = NOW + minutes * MINUTE_MS;
        assert_eq!(gate.pause_with_deadline(deadline, NOW), timed(deadline));
        assert_eq!(
            read_state(&file),
            format!(r#"{{"paused":true,"resumeAt":{deadline}}}"#)
        );
        assert!(gate.ticket().is_none(), "nothing is read while paused");

        assert_eq!(
            gate.expire_if_due(deadline - 1, || panic!("not due yet")),
            None
        );
        let resumed = gate
            .expire_if_due(deadline, || CaptureBaseline::SystemToken(42))
            .unwrap();
        assert_eq!(resumed, CaptureStatus::default());
        assert_eq!(read_state(&file), r#"{"paused":false}"#);
        assert_eq!(
            gate.expire_if_due(deadline + 1, || panic!("already running")),
            None
        );

        // The baseline sampled at resume counts as already seen: what is on the clipboard at
        // resume is not recorded, the next change is.
        let ticket = gate.ticket().unwrap();
        let mut cursor = CaptureCursor::default();
        assert!(!cursor.is_new_state(&ticket, Some(42)));
        assert!(cursor.is_new_state(&ticket, Some(43)));
        assert!(cursor.accepts("copied after resume"));
        cleanup(&root);
    }
}

#[test]
fn selecting_a_duration_again_moves_the_deadline_without_resuming() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    let first = NOW + 15 * MINUTE_MS;
    gate.pause_with_deadline(first, NOW);

    let second = NOW + MINUTE_MS + 5 * MINUTE_MS;
    assert_eq!(
        gate.pause_with_deadline(second, NOW + MINUTE_MS),
        timed(second)
    );
    assert_eq!(
        read_state(&file),
        format!(r#"{{"paused":true,"resumeAt":{second}}}"#)
    );
    // The shortened deadline decides: not due just before it, and it resumes long before
    // the overridden one would have.
    assert_eq!(
        gate.expire_if_due(second - 1, || panic!("not due yet")),
        None
    );
    assert_eq!(
        gate.expire_if_due(second, || CaptureBaseline::Signature("at resume".into()))
            .unwrap(),
        CaptureStatus::default()
    );

    // An indefinite pause can be turned into a timed one.
    assert!(gate.toggle(|| panic!("pausing does not read")).paused);
    assert_eq!(gate.status().resume_at, None);
    let third = NOW + 2 * MINUTE_MS + 30 * MINUTE_MS;
    assert_eq!(
        gate.pause_with_deadline(third, NOW + 2 * MINUTE_MS)
            .resume_at,
        Some(third)
    );
    cleanup(&root);
}

#[test]
fn manual_resume_clears_the_deadline() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    let deadline = NOW + 5 * MINUTE_MS;
    gate.pause_with_deadline(deadline, NOW);

    assert_eq!(
        gate.toggle(|| CaptureBaseline::SystemToken(7)),
        CaptureStatus::default()
    );
    assert_eq!(read_state(&file), r#"{"paused":false}"#);
    assert_eq!(
        gate.expire_if_due(deadline, || panic!("a cleared deadline must not resume")),
        None
    );
    // Pausing again is indefinite and never carries the old deadline.
    gate.toggle(|| panic!("pausing does not read"));
    assert_eq!(read_state(&file), r#"{"paused":true}"#);
    assert_eq!(gate.status().timed_pause_deadline(), None);
    cleanup(&root);
}

#[test]
fn restart_keeps_an_unexpired_timed_pause_and_resumes_an_expired_one() {
    let root = directory();
    let file = root.join("capture-state.json");

    // Not expired: keeps pausing until the original deadline; the file is left as written.
    let deadline = now_ms() + 10 * MINUTE_MS;
    let content = format!(r#"{{"paused":true,"resumeAt":{deadline}}}"#);
    saved(&file, &content);
    let gate = CaptureGate::load(file.clone());
    assert_eq!(gate.status(), timed(deadline));
    assert!(gate.ticket().is_none());
    assert_eq!(read_state(&file), content);
    assert_eq!(
        gate.expire_if_due(deadline, || CaptureBaseline::SystemToken(3))
            .unwrap(),
        CaptureStatus::default()
    );

    // Expired while the app was closed: starts running and treats the launch-time clipboard
    // as the baseline, exactly like a launch into the running state.
    saved(&file, r#"{"paused":true,"resumeAt":1000}"#);
    let gate = CaptureGate::load(file.clone());
    assert_eq!(gate.status(), CaptureStatus::default());
    gate.prime(|| CaptureBaseline::SystemToken(9));
    let ticket = gate.ticket().unwrap();
    let mut cursor = CaptureCursor::default();
    assert!(!cursor.is_new_state(&ticket, Some(9)));
    assert!(cursor.is_new_state(&ticket, Some(10)));

    // v1.0.0 files without resumeAt behave exactly as before.
    saved(&file, r#"{"paused":true}"#);
    let gate = CaptureGate::load(file.clone());
    assert_eq!(
        gate.status(),
        CaptureStatus {
            paused: true,
            ..CaptureStatus::default()
        }
    );
    assert_eq!(
        gate.expire_if_due(u64::MAX, || panic!("an indefinite pause never expires")),
        None
    );
    saved(&file, r#"{"paused":false}"#);
    assert_eq!(
        CaptureGate::load(file.clone()).status(),
        CaptureStatus::default()
    );

    // A running state never carries a deadline, whatever the file says.
    saved(&file, r#"{"paused":false,"resumeAt":9999999999999999}"#);
    assert_eq!(
        CaptureGate::load(file.clone()).status(),
        CaptureStatus::default()
    );

    // Corrupt files fail closed: paused, unsaved, no deadline.
    for content in [r#"{"resumeAt":1}"#, "not json", ""] {
        saved(&file, content);
        assert_eq!(CaptureGate::load(file.clone()).status(), FAIL_CLOSED);
    }
    cleanup(&root);
}

#[test]
fn failed_timed_pause_saves_keep_the_previous_state() {
    let blocked = blocked_directory();

    // Entering a timed pause from the running state: capture keeps running.
    let gate = gate_at(
        blocked.join("capture-state.json"),
        CaptureStatus::default(),
        0,
    );
    let running = gate.ticket().unwrap();
    assert_eq!(
        gate.pause_with_deadline(NOW + 5 * MINUTE_MS, NOW),
        CaptureStatus {
            paused: false,
            save_failed: true,
            resume_at: None,
        }
    );
    assert!(gate.if_current(&running, || true).is_some());

    // Overriding the deadline: the old deadline stays.
    let first = NOW + 15 * MINUTE_MS;
    let second = NOW + 5 * MINUTE_MS;
    let gate = gate_at(blocked.join("capture-state.json"), timed(first), 3);
    assert_eq!(
        gate.pause_with_deadline(second, NOW),
        CaptureStatus {
            save_failed: true,
            ..timed(first)
        }
    );

    // Expiring: stays paused with its deadline, and no baseline is sampled.
    let gate = gate_at(
        blocked.join("capture-state.json"),
        timed(NOW + MINUTE_MS),
        4,
    );
    assert_eq!(
        gate.expire_if_due(NOW + MINUTE_MS, || panic!("failed save does not read"))
            .unwrap(),
        CaptureStatus {
            save_failed: true,
            ..timed(NOW + MINUTE_MS)
        }
    );
    assert!(gate.ticket().is_none());

    // Once the state can be saved, the next check retries and resumes.
    fs::remove_file(&blocked).unwrap();
    fs::create_dir_all(&blocked).unwrap();
    assert_eq!(
        gate.expire_if_due(NOW + MINUTE_MS, || CaptureBaseline::SystemToken(5))
            .unwrap(),
        CaptureStatus::default()
    );
    assert_eq!(
        read_state(&blocked.join("capture-state.json")),
        r#"{"paused":false}"#
    );
    fs::remove_dir_all(blocked).unwrap();
}

#[test]
fn a_clock_rollback_does_not_resume_before_the_persisted_deadline() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    let deadline = NOW + 5 * MINUTE_MS;
    gate.pause_with_deadline(deadline, NOW);
    let content = read_state(&file);

    for now in [NOW - 2 * MINUTE_MS, NOW, deadline - 1] {
        assert_eq!(
            gate.expire_if_due(now, || panic!("a rolled-back clock must not resume")),
            None
        );
        assert_eq!(gate.status(), timed(deadline));
    }
    assert_eq!(read_state(&file), content);
    assert_eq!(
        gate.expire_if_due(deadline, || CaptureBaseline::SystemToken(1))
            .unwrap(),
        CaptureStatus::default()
    );
    cleanup(&root);
}

#[test]
fn a_deadline_that_is_not_in_the_future_is_rejected_without_writing() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    for deadline in [NOW - 1, NOW] {
        assert_eq!(
            gate.pause_with_deadline(deadline, NOW),
            CaptureStatus::default()
        );
    }
    assert!(!file.exists());
    cleanup(&root);
}

#[test]
fn content_copied_during_a_timed_pause_is_not_recorded_after_expiry() {
    let root = directory();
    let file = root.join("capture-state.json");
    let gate = CaptureGate::load(file.clone());
    gate.prime(|| CaptureBaseline::SystemToken(5));
    let mut cursor = CaptureCursor::default();
    // The launch-time clipboard (token 5) is the baseline and counts as already seen.
    assert!(!cursor.is_new_state(&gate.ticket().unwrap(), Some(5)));

    // The user copies a password while paused. The watcher holds no ticket, so it never reads.
    let deadline = NOW + 5 * MINUTE_MS;
    gate.pause_with_deadline(deadline, NOW);
    assert!(gate.ticket().is_none());
    assert_eq!(
        gate.expire_if_due(deadline, || CaptureBaseline::SystemToken(6))
            .unwrap(),
        CaptureStatus::default()
    );

    // Resume found token 6 (the password) on the clipboard and treats it as already seen.
    let resumed = gate.ticket().unwrap();
    assert!(!cursor.is_new_state(&resumed, Some(6)));
    assert!(cursor.is_new_state(&resumed, Some(7)));
    assert!(cursor.accepts("copied after resume"));

    // Platforms without a system sequence compare against the baseline signature instead.
    let gate = CaptureGate::load(root.join("signature-state.json"));
    let deadline = NOW + 15 * MINUTE_MS;
    gate.pause_with_deadline(deadline, NOW);
    assert_eq!(
        gate.expire_if_due(deadline, || CaptureBaseline::Signature("password".into()))
            .unwrap(),
        CaptureStatus::default()
    );
    let mut cursor = CaptureCursor::default();
    assert!(cursor.is_new_state(&gate.ticket().unwrap(), None));
    assert!(!cursor.accepts("password"));
    assert!(cursor.accepts("next copy"));
    cleanup(&root);
}

#[test]
fn a_timed_pause_taken_during_a_read_invalidates_that_read_even_after_expiry() {
    let root = directory();
    let gate = CaptureGate::load(root.join("capture-state.json"));
    gate.prime(|| CaptureBaseline::SystemToken(1));
    let stale = gate.ticket().unwrap();

    let deadline = NOW + MINUTE_MS;
    gate.pause_with_deadline(deadline, NOW);
    assert!(gate.if_current(&stale, || panic!("paused")).is_none());
    assert_eq!(
        gate.expire_if_due(deadline, || CaptureBaseline::SystemToken(2))
            .unwrap(),
        CaptureStatus::default()
    );
    assert!(gate
        .if_current(&stale, || panic!("the generation moved on"))
        .is_none());
    assert_eq!(
        gate.if_current(&gate.ticket().unwrap(), || "recorded"),
        Some("recorded")
    );
    cleanup(&root);
}

#[test]
fn capture_status_exposes_the_deadline_as_camel_case_and_rounds_remaining_minutes_up() {
    assert_eq!(
        serde_json::to_string(&timed(42)).unwrap(),
        r#"{"paused":true,"saveFailed":false,"resumeAt":42}"#
    );
    assert_eq!(
        serde_json::to_string(&CaptureStatus::default()).unwrap(),
        r#"{"paused":false,"saveFailed":false,"resumeAt":null}"#
    );

    let running = CaptureStatus::default();
    assert_eq!(running.timed_pause_deadline(), None);
    assert_eq!(running.timed_pause_remaining_minutes(NOW), None);
    let indefinite = CaptureStatus {
        paused: true,
        ..running
    };
    assert_eq!(indefinite.timed_pause_remaining_minutes(NOW), None);
    let timed = CaptureStatus {
        resume_at: Some(NOW + 15 * MINUTE_MS),
        ..indefinite
    };
    assert_eq!(timed.timed_pause_remaining_minutes(NOW), Some(15));
    assert_eq!(timed.timed_pause_remaining_minutes(NOW + 1), Some(15));
    assert_eq!(
        timed.timed_pause_remaining_minutes(NOW + MINUTE_MS),
        Some(14)
    );
    assert_eq!(
        timed.timed_pause_remaining_minutes(NOW + 15 * MINUTE_MS - 1),
        Some(1)
    );
    assert_eq!(
        timed.timed_pause_remaining_minutes(NOW + 15 * MINUTE_MS),
        None
    );
    assert_eq!(
        CaptureStatus {
            paused: false,
            ..timed
        }
        .timed_pause_deadline(),
        None
    );
}

fn wait_until(predicate: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !predicate() {
        assert!(Instant::now() < deadline, "the resume timer did not fire");
        thread::sleep(Duration::from_millis(5));
    }
}

fn counting_check(
    calls: Arc<AtomicU32>,
    outcome: fn(u32) -> CaptureWakeOutcome,
) -> impl Fn() -> CaptureWakeOutcome {
    move || outcome(calls.fetch_add(1, Ordering::SeqCst) + 1)
}

#[test]
fn resume_timer_fires_once_and_settles() {
    let timer = CaptureResumeTimer::default();
    let calls = Arc::new(AtomicU32::new(0));
    timer.schedule(
        20,
        counting_check(Arc::clone(&calls), |_| CaptureWakeOutcome::Settled),
    );
    wait_until(|| calls.load(Ordering::SeqCst) == 1);
    thread::sleep(Duration::from_millis(100));
    assert_eq!(calls.load(Ordering::SeqCst), 1);
}

#[test]
fn resume_timer_retries_with_the_requested_delay_until_settled() {
    let timer = CaptureResumeTimer::default();
    let calls = Arc::new(AtomicU32::new(0));
    timer.schedule(
        10,
        counting_check(Arc::clone(&calls), |call| {
            if call < 3 {
                CaptureWakeOutcome::Retry { delay_ms: 10 }
            } else {
                CaptureWakeOutcome::Settled
            }
        }),
    );
    wait_until(|| calls.load(Ordering::SeqCst) == 3);
    thread::sleep(Duration::from_millis(100));
    assert_eq!(calls.load(Ordering::SeqCst), 3);
}

#[test]
fn scheduling_again_replaces_the_pending_wake_up() {
    let timer = CaptureResumeTimer::default();
    let first = Arc::new(AtomicU32::new(0));
    let second = Arc::new(AtomicU32::new(0));
    timer.schedule(
        150,
        counting_check(Arc::clone(&first), |_| CaptureWakeOutcome::Settled),
    );
    timer.schedule(
        10,
        counting_check(Arc::clone(&second), |_| CaptureWakeOutcome::Settled),
    );
    wait_until(|| second.load(Ordering::SeqCst) == 1);
    thread::sleep(Duration::from_millis(250));
    assert_eq!(
        first.load(Ordering::SeqCst),
        0,
        "a superseded chain must not ask the gate"
    );
    assert_eq!(second.load(Ordering::SeqCst), 1);
}

#[test]
fn cancel_stops_the_pending_wake_up() {
    let timer = CaptureResumeTimer::default();
    let calls = Arc::new(AtomicU32::new(0));
    timer.schedule(
        40,
        counting_check(Arc::clone(&calls), |_| CaptureWakeOutcome::Settled),
    );
    timer.cancel();
    thread::sleep(Duration::from_millis(150));
    assert_eq!(calls.load(Ordering::SeqCst), 0);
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
