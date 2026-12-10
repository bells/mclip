use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

fn cli_path() -> &'static str {
    env!("CARGO_BIN_EXE_mclip-cli")
}

const REMEMBER_DOCS_ID: &str = "h_72a416715c8413f3530461c02d0f14f03b096ad289bac1c4211d80c6481a9d5f";

fn write_history_fixture(name: &str) -> PathBuf {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after unix epoch")
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("mclip-agent-cli-{name}-{unique}"));
    fs::create_dir_all(&dir).expect("fixture directory should be created");
    let path = dir.join("history.json");
    fs::write(
        &path,
        r#"[
  {
    "kind": "text",
    "id": "text-panic",
    "displayText": "panic: database unavailable",
    "firstCopiedAt": 1781234500000,
    "lastCopiedAt": 1781234567890,
    "sourceApp": "Cursor",
    "copyCount": 2,
    "text": "thread 'main' panicked at database unavailable"
  },
  {
    "kind": "files",
    "id": "files-report",
    "displayText": "report.txt, notes.md",
    "firstCopiedAt": 1781234400000,
    "lastCopiedAt": 1781234400000,
    "sourceApp": "Finder",
    "copyCount": 1,
    "filePaths": ["/tmp/report.txt", "/tmp/notes.md"]
  },
  {
    "kind": "text",
    "id": "h_72a416715c8413f3530461c02d0f14f03b096ad289bac1c4211d80c6481a9d5f",
    "displayText": "older note",
    "firstCopiedAt": 1781234300000,
    "lastCopiedAt": 1781234300000,
    "sourceApp": null,
    "copyCount": 1,
    "text": "remember to update docs"
  }
]
"#,
    )
    .expect("fixture history should be written");
    path
}

fn write_invalid_history_fixture(name: &str) -> PathBuf {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after unix epoch")
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("mclip-agent-cli-{name}-{unique}"));
    fs::create_dir_all(&dir).expect("fixture directory should be created");
    let path = dir.join("history.json");
    fs::write(&path, "not-json").expect("fixture history should be written");
    path
}

fn missing_history_fixture(name: &str) -> PathBuf {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time should be after unix epoch")
        .as_nanos();
    std::env::temp_dir()
        .join(format!("mclip-agent-cli-{name}-{unique}"))
        .join("history.json")
}

fn run_cli(args: &[&str]) -> std::process::Output {
    Command::new(cli_path())
        .args(args)
        .output()
        .expect("mclip-cli should run")
}

fn run_cli_with_stdin(args: &[&str], stdin: &str) -> std::process::Output {
    run_cli_with_stdin_bytes(args, stdin.as_bytes())
}

fn run_cli_with_stdin_bytes(args: &[&str], stdin: &[u8]) -> std::process::Output {
    let clipboard_sink =
        std::env::temp_dir().join(format!("mclip-cli-test-clipboard-{}", std::process::id()));
    let mut child = Command::new(cli_path())
        .args(args)
        .env("MCLIP_CLI_TEST_CLIPBOARD_PATH", clipboard_sink)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("mclip-cli should run");

    child
        .stdin
        .as_mut()
        .expect("stdin should be piped")
        .write_all(stdin)
        .expect("stdin should be written");

    child
        .wait_with_output()
        .expect("mclip-cli output should be collected")
}

#[test]
fn transform_is_content_only_history_independent_and_covers_all_actions() {
    let invalid_history = write_invalid_history_fixture("transform-history-independent");
    let history_arg = invalid_history
        .to_str()
        .expect("history path should be utf-8");
    let cases = [
        (
            "json-prettify",
            "{\"b\":2,\"a\":1}",
            "{\n  \"a\": 1,\n  \"b\": 2\n}",
        ),
        ("json-minify", "{ \"b\": 2, \"a\": 1 }", "{\"a\":1,\"b\":2}"),
        ("base64-encode", "hello", "aGVsbG8="),
        ("base64-decode", "aGVsbG8=", "hello"),
        ("url-component-encode", "a/b ?", "a%2Fb%20%3F"),
        ("url-component-decode", "a%2Fb%20%3F", "a/b ?"),
    ];
    for (action, input, expected) in cases {
        let output =
            run_cli_with_stdin(&["--history-path", history_arg, "transform", action], input);
        assert!(
            output.status.success(),
            "{action} stderr: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert_eq!(String::from_utf8(output.stdout).unwrap(), expected);
        assert!(output.stderr.is_empty());
    }
}

#[test]
fn transform_explicit_text_help_and_failures_preserve_pipeline_contract() {
    let missing_history = missing_history_fixture("transform-help");
    let history_arg = missing_history
        .to_str()
        .expect("history path should be utf-8");
    let help = run_cli(&["--history-path", history_arg, "transform", "--help"]);
    assert_eq!(help.status.code(), Some(0));
    assert!(String::from_utf8_lossy(&help.stdout).contains("transform <"));

    let explicit = run_cli(&[
        "--history-path",
        history_arg,
        "transform",
        "base64-encode",
        "--text",
        "hello",
    ]);
    assert!(explicit.status.success());
    assert_eq!(String::from_utf8(explicit.stdout).unwrap(), "aGVsbG8=");
    assert!(!missing_history.exists());

    let invalid = run_cli_with_stdin(&["transform", "json-prettify"], "synthetic invalid json");
    assert_eq!(invalid.status.code(), Some(1));
    assert!(invalid.stdout.is_empty());
    let stderr = String::from_utf8_lossy(&invalid.stderr);
    assert!(stderr.contains("invalidJson"));
    assert!(!stderr.contains("synthetic invalid json"));

    let ambiguous = run_cli_with_stdin(&["transform", "base64-encode", "--text", "hello"], "other");
    assert_eq!(ambiguous.status.code(), Some(2));
    assert!(ambiguous.stdout.is_empty());

    let invalid_utf8 = run_cli_with_stdin_bytes(&["transform", "base64-encode"], &[0xff, 0xfe]);
    assert_eq!(invalid_utf8.status.code(), Some(2));
    assert!(invalid_utf8.stdout.is_empty());
    assert!(String::from_utf8_lossy(&invalid_utf8.stderr).contains("UTF-8"));
}

#[test]
fn copy_stdin_modes_do_not_mutate_history_and_ambiguous_sources_fail_first() {
    let history_path = write_history_fixture("copy-stdin");
    let history_arg = history_path.to_str().expect("history path should be utf-8");
    let before = fs::read(&history_path).unwrap();

    for args in [
        vec!["--history-path", history_arg, "copy"],
        vec!["--history-path", history_arg, "copy", "--stdin"],
    ] {
        let output = run_cli_with_stdin(&args, "pipeline clipboard text");
        assert!(
            output.status.success(),
            "stderr: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert!(String::from_utf8_lossy(&output.stdout).contains("Copied stdin text"));
        assert_eq!(fs::read(&history_path).unwrap(), before);
    }

    let ambiguous = run_cli_with_stdin(
        &["--history-path", history_arg, "copy", "--id", "text-panic"],
        "other source",
    );
    assert_eq!(ambiguous.status.code(), Some(2));
    assert!(ambiguous.stdout.is_empty());
    assert_eq!(fs::read(&history_path).unwrap(), before);
}

fn read_history(path: &PathBuf) -> serde_json::Value {
    serde_json::from_str(&fs::read_to_string(path).expect("history should be readable"))
        .expect("history should be json")
}

#[test]
fn top_level_help_does_not_read_history_file() {
    let history_path = write_invalid_history_fixture("help-no-history");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "--help",
    ]);

    assert_eq!(output.status.code(), Some(0));
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("mclip-cli"));
    assert!(stdout.contains("agent"));
    assert!(String::from_utf8_lossy(&output.stderr).is_empty());
}

#[test]
fn command_help_does_not_read_history_file() {
    let history_path = write_invalid_history_fixture("command-help-no-history");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "list",
        "--help",
    ]);

    assert_eq!(output.status.code(), Some(0));
    assert!(String::from_utf8_lossy(&output.stdout).contains("mclip-cli"));
    assert!(String::from_utf8_lossy(&output.stderr).is_empty());
}

#[test]
fn version_commands_do_not_read_history_file() {
    let history_paths = [
        write_invalid_history_fixture("version-invalid-history"),
        missing_history_fixture("version-missing-history"),
    ];

    for history_path in history_paths {
        for version_arg in ["--version", "-V", "version"] {
            let output = run_cli(&[
                "--history-path",
                history_path.to_str().expect("history path should be utf-8"),
                version_arg,
            ]);

            assert_eq!(output.status.code(), Some(0), "{version_arg}");
            assert_eq!(
                String::from_utf8_lossy(&output.stdout),
                format!("mclip-cli {}\n", env!("CARGO_PKG_VERSION")),
            );
            assert!(String::from_utf8_lossy(&output.stderr).is_empty());
        }
    }
}

#[test]
fn list_outputs_recent_history_as_json() {
    let history_path = write_history_fixture("list-json");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "list",
        "--limit",
        "2",
        "--json",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains(r#""id":"text-panic""#));
    assert!(stdout.contains(r#""id":"files-report""#));
    assert!(!stdout.contains(REMEMBER_DOCS_ID));
}

#[test]
fn get_outputs_raw_text_by_one_based_index() {
    let history_path = write_history_fixture("get-raw");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "get",
        "--index",
        "3",
        "--raw",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(
        String::from_utf8_lossy(&output.stdout),
        "remember to update docs\n"
    );
}

#[test]
fn search_filters_history_case_insensitively() {
    let history_path = write_history_fixture("search-json");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "search",
        "PANIC",
        "--json",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains(r#""id":"text-panic""#));
    assert!(!stdout.contains(r#""id":"files-report""#));
}

#[test]
fn context_outputs_markdown_for_recent_history() {
    let history_path = write_history_fixture("context-markdown");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "context",
        "--last",
        "2",
        "--format",
        "markdown",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("# mclip Clipboard Context"));
    assert!(stdout.contains("sourceApp: Cursor"));
    assert!(stdout.contains("thread 'main' panicked at database unavailable"));
    assert!(stdout.contains("/tmp/report.txt"));
    assert!(!stdout.contains("remember to update docs"));
}

#[test]
fn agent_mode_outputs_markdown_bundle_for_agents() {
    let history_path = write_history_fixture("agent-markdown");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "agent",
        "--last",
        "2",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("# mclip Agent Mode"));
    assert!(stdout.contains("## Safety Contract"));
    assert!(stdout.contains("add writes text into history without replacing the system clipboard"));
    assert!(stdout.contains("copy writes one selected history item back to the system clipboard"));
    assert!(stdout.contains("printf 'hello' | mclip-cli copy"));
    assert!(stdout.contains("transform reads no history, writes no clipboard"));
    assert!(stdout.contains("thread 'main' panicked at database unavailable"));
    assert!(stdout.contains("/tmp/report.txt"));
    assert!(!stdout.contains("remember to update docs"));
}

#[test]
fn agent_mode_outputs_json_bundle_with_commands_and_context() {
    let history_path = write_history_fixture("agent-json");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "agent",
        "--last",
        "2",
        "--json",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout: serde_json::Value =
        serde_json::from_slice(&output.stdout).expect("stdout should be json");
    assert_eq!(stdout["schemaVersion"], 2);
    assert_eq!(stdout["mode"], "agent");
    assert_eq!(stdout["historyCount"], 3);
    assert_eq!(stdout["selectedCount"], 2);
    assert_eq!(stdout["context"][0]["id"], "text-panic");
    assert_eq!(stdout["context"][1]["id"], "files-report");
    assert!(stdout["commands"]
        .as_array()
        .expect("commands should be an array")
        .iter()
        .any(|command| command["name"] == "add" && command["mutatesHistory"] == true));
    assert!(stdout["commands"]
        .as_array()
        .expect("commands should be an array")
        .iter()
        .any(|command| command["name"] == "copy" && command["writesClipboard"] == true));
    assert!(stdout["commands"]
        .as_array()
        .expect("commands should be an array")
        .iter()
        .any(|command| {
            command["name"] == "transform"
                && command["mutatesHistory"] == false
                && command["writesClipboard"] == false
                && command["purpose"]
                    .as_str()
                    .unwrap_or_default()
                    .contains("without reading history")
        }));
    assert!(stdout["commands"]
        .as_array()
        .expect("commands should be an array")
        .iter()
        .any(|command| {
            command["name"] == "copy"
                && command["purpose"]
                    .as_str()
                    .unwrap_or_default()
                    .contains("stdin source")
        }));
    assert!(stdout["safety"]
        .as_array()
        .expect("safety should be an array")
        .iter()
        .any(|note| note
            .as_str()
            .unwrap_or_default()
            .contains("clear requires --yes")));
}

#[test]
fn add_writes_piped_text_to_history_without_touching_existing_items() {
    let history_path = write_history_fixture("add-stdin");

    let output = run_cli_with_stdin(
        &[
            "--history-path",
            history_path.to_str().expect("history path should be utf-8"),
            "add",
            "--source-app",
            "Codex",
            "--json",
        ],
        "new agent note\nwith details",
    );

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout: serde_json::Value =
        serde_json::from_slice(&output.stdout).expect("stdout should be json");
    assert_eq!(stdout["action"], "add");
    assert_eq!(stdout["historyCount"], 4);

    let history = read_history(&history_path);
    assert_eq!(history[0]["kind"], "text");
    assert_eq!(history[0]["sourceApp"], "Codex");
    assert_eq!(history[0]["text"], "new agent note\nwith details");
    assert_eq!(history[1]["id"], "text-panic");
}

#[test]
fn classified_text_is_masked_by_default_and_revealed_only_explicitly() {
    const SYNTHETIC_SECRET: &str = "sk-proj-SYNTHETIC_FIXTURE_NOT_A_REAL_KEY_1234567890";
    let history_path = missing_history_fixture("sensitive-output");
    fs::create_dir_all(history_path.parent().unwrap()).unwrap();
    let path = history_path.to_str().expect("history path should be utf-8");

    let added = run_cli(&["--history-path", path, "add", "--json", SYNTHETIC_SECRET]);
    assert!(added.status.success());
    let add_output = String::from_utf8_lossy(&added.stdout);
    assert!(!add_output.contains(SYNTHETIC_SECRET));

    for args in [
        vec!["--history-path", path, "list", "--json"],
        vec!["--history-path", path, "get", "--index", "1", "--json"],
        vec!["--history-path", path, "search", "••••••••", "--json"],
        vec!["--history-path", path, "context", "--json"],
    ] {
        let output = run_cli(&args);
        assert!(output.status.success());
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(stdout.contains("••••••••"));
        assert!(stdout.contains("openAiApiKey"));
        assert!(!stdout.contains(SYNTHETIC_SECRET));
    }

    let agent = run_cli(&["--history-path", path, "agent", "--json"]);
    let agent_json: serde_json::Value = serde_json::from_slice(&agent.stdout).unwrap();
    assert_eq!(agent_json["schemaVersion"], 2);
    assert_eq!(agent_json["context"][0]["text"], "••••••••");

    for args in [
        vec!["--history-path", path, "list"],
        vec![
            "--history-path",
            path,
            "search",
            "••••••••",
            "--format",
            "markdown",
        ],
        vec!["--history-path", path, "context"],
        vec!["--history-path", path, "agent"],
    ] {
        let output = run_cli(&args);
        assert!(output.status.success());
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(stdout.contains("••••••••"));
        assert!(!stdout.contains(SYNTHETIC_SECRET));
    }

    let revealed = run_cli(&[
        "--history-path",
        path,
        "get",
        "--index",
        "1",
        "--json",
        "--reveal-secrets",
    ]);
    assert!(String::from_utf8_lossy(&revealed.stdout).contains(SYNTHETIC_SECRET));

    for command in ["list", "search", "context", "agent"] {
        let args = if command == "search" {
            vec![
                "--history-path",
                path,
                command,
                "SYNTHETIC",
                "--reveal-secrets",
            ]
        } else {
            vec!["--history-path", path, command, "--reveal-secrets"]
        };
        let output = run_cli(&args);
        assert!(output.status.success(), "{command}");
        assert!(
            String::from_utf8_lossy(&output.stdout).contains(SYNTHETIC_SECRET),
            "{command}"
        );
    }

    let raw = run_cli(&["--history-path", path, "get", "--index", "1", "--raw"]);
    assert_eq!(
        String::from_utf8_lossy(&raw.stdout).trim(),
        SYNTHETIC_SECRET
    );
}

#[test]
fn add_deduplicates_text_and_moves_it_to_the_front() {
    let history_path = write_history_fixture("add-dedupe");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "add",
        "--source-app",
        "Codex",
        "remember to update docs",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let history = read_history(&history_path);
    assert_eq!(
        history.as_array().expect("history should be array").len(),
        3
    );
    assert_eq!(history[0]["id"], REMEMBER_DOCS_ID);
    assert_eq!(history[0]["copyCount"], 2);
    assert_eq!(history[0]["sourceApp"], "Codex");
}

#[test]
fn add_returns_the_saved_id_when_a_pin_stays_ahead_of_new_history() {
    let history_path = write_history_fixture("add-with-pin");
    let path = history_path.to_str().expect("history path should be utf-8");

    let pinned = run_cli(&[
        "--history-path",
        path,
        "pin",
        "--id",
        "text-panic",
        "--json",
    ]);
    assert!(
        pinned.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pinned.stderr)
    );

    let output = run_cli(&[
        "--history-path",
        path,
        "add",
        "--json",
        "new history behind pin",
    ]);
    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );

    let stdout: serde_json::Value =
        serde_json::from_slice(&output.stdout).expect("stdout should be json");
    let history = read_history(&history_path);
    let saved = history
        .as_array()
        .expect("history should be array")
        .iter()
        .find(|entry| entry["text"] == "new history behind pin")
        .expect("new text should be persisted");

    assert_eq!(history[0]["id"], "text-panic");
    assert_eq!(stdout["id"], saved["id"]);
    assert_ne!(stdout["id"], "text-panic");
}

#[test]
fn delete_removes_history_item_by_one_based_index() {
    let history_path = write_history_fixture("delete-index");

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "delete",
        "--index",
        "2",
        "--json",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout: serde_json::Value =
        serde_json::from_slice(&output.stdout).expect("stdout should be json");
    assert_eq!(stdout["action"], "delete");
    assert_eq!(stdout["id"], "files-report");
    assert_eq!(stdout["historyCount"], 2);

    let history = read_history(&history_path);
    assert_eq!(
        history.as_array().expect("history should be array").len(),
        2
    );
    assert_eq!(history[0]["id"], "text-panic");
    assert_eq!(history[1]["id"], REMEMBER_DOCS_ID);
}

#[test]
fn clear_requires_confirmation_and_removes_history_file() {
    let history_path = write_history_fixture("clear");

    let rejected = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "clear",
    ]);
    assert_eq!(rejected.status.code(), Some(2));
    assert!(history_path.exists());

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().expect("history path should be utf-8"),
        "clear",
        "--yes",
        "--json",
    ]);

    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let stdout: serde_json::Value =
        serde_json::from_slice(&output.stdout).expect("stdout should be json");
    assert_eq!(stdout["action"], "clear");
    assert_eq!(stdout["historyCount"], 0);
    assert_eq!(stdout["pinnedRemovedCount"], 0);
    assert!(!history_path.exists());
}

#[test]
fn pin_unpin_filter_dedupe_and_keep_pinned_clear_share_one_persisted_contract() {
    let history_path = write_history_fixture("pin-flow");
    let path = history_path.to_str().expect("history path should be utf-8");

    let pin = run_cli(&[
        "--history-path",
        path,
        "pin",
        "--id",
        REMEMBER_DOCS_ID,
        "--json",
    ]);
    assert!(
        pin.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pin.stderr)
    );
    let pin_json: serde_json::Value = serde_json::from_slice(&pin.stdout).unwrap();
    assert_eq!(pin_json["isPinned"], true);
    assert_eq!(read_history(&history_path)[0]["id"], REMEMBER_DOCS_ID);

    let filtered = run_cli(&["--history-path", path, "list", "--pinned", "--json"]);
    let filtered_json: serde_json::Value = serde_json::from_slice(&filtered.stdout).unwrap();
    assert_eq!(filtered_json.as_array().unwrap().len(), 1);
    assert_eq!(filtered_json[0]["id"], REMEMBER_DOCS_ID);

    let duplicate = run_cli(&[
        "--history-path",
        path,
        "add",
        "remember to update docs",
        "--json",
    ]);
    assert!(duplicate.status.success());
    let history = read_history(&history_path);
    assert_eq!(history[0]["id"], REMEMBER_DOCS_ID);
    assert_eq!(history[0]["isPinned"], true);
    assert_eq!(history[0]["copyCount"], 2);

    let keep = run_cli(&[
        "--history-path",
        path,
        "clear",
        "--yes",
        "--keep-pinned",
        "--json",
    ]);
    let keep_json: serde_json::Value = serde_json::from_slice(&keep.stdout).unwrap();
    assert_eq!(keep_json["historyCount"], 1);
    assert_eq!(keep_json["keptPinned"], true);
    assert_eq!(keep_json["pinnedRemovedCount"], 0);
    assert_eq!(read_history(&history_path).as_array().unwrap().len(), 1);

    let unpin = run_cli(&["--history-path", path, "unpin", "--index", "1", "--json"]);
    let unpin_json: serde_json::Value = serde_json::from_slice(&unpin.stdout).unwrap();
    assert_eq!(unpin_json["isPinned"], false);
    assert_eq!(read_history(&history_path)[0]["isPinned"], false);
}

#[test]
fn cli_rejects_the_one_hundred_and_first_pin_without_mutating_history() {
    let history_path = missing_history_fixture("pin-cap");
    fs::create_dir_all(history_path.parent().unwrap()).unwrap();
    let entries = (0..=100)
        .map(|index| {
            serde_json::json!({
                "kind": "text",
                "id": format!("item-{index}"),
                "displayText": format!("item-{index}"),
                "firstCopiedAt": index,
                "lastCopiedAt": index,
                "sourceApp": null,
                "copyCount": 1,
                "isPinned": index < 100,
                "pinnedAt": (index < 100).then_some(index),
                "text": format!("item-{index}")
            })
        })
        .collect::<Vec<_>>();
    fs::write(&history_path, serde_json::to_vec(&entries).unwrap()).unwrap();
    let before = fs::read(&history_path).unwrap();

    let output = run_cli(&[
        "--history-path",
        history_path.to_str().unwrap(),
        "pin",
        "--id",
        "item-100",
        "--json",
    ]);
    assert_eq!(output.status.code(), Some(1));
    assert!(String::from_utf8_lossy(&output.stderr).contains("Pin limit reached (100/10)"));
    assert_eq!(fs::read(&history_path).unwrap(), before);
}

#[test]
fn pin_settings_and_metadata_are_scoped_compatible_and_masked() {
    let history_path = missing_history_fixture("pin-settings");
    fs::create_dir_all(history_path.parent().unwrap()).unwrap();
    let settings_path = history_path.with_file_name("settings.json");
    let entries = (0..22)
        .map(|i| {
            serde_json::json!({
                "kind":"text", "id":format!("pin-{i}"), "displayText":format!("text-{i}"),
                "text":format!("text-{i}"), "firstCopiedAt":i, "lastCopiedAt":i, "copyCount":1,
                "isPinned":false, "pinnedAt":null
            })
        })
        .collect::<Vec<_>>();
    let path = history_path.to_str().unwrap();
    for cap in [5, 10, 20] {
        fs::write(&history_path, serde_json::to_vec(&entries).unwrap()).unwrap();
        fs::write(
            &settings_path,
            format!(r#"{{"launchAtLogin":false,"maxHistoryCount":200,"maxPinnedItems":{cap}}}"#),
        )
        .unwrap();
        for i in 0..cap {
            assert!(
                run_cli(&["--history-path", path, "pin", "--id", &format!("pin-{i}")])
                    .status
                    .success()
            );
        }
        let before = fs::read(&history_path).unwrap();
        let rejected = run_cli(&["--history-path", path, "pin", "--id", "pin-21"]);
        assert_eq!(rejected.status.code(), Some(1));
        assert!(rejected.stdout.is_empty());
        let advice = if cap < 20 {
            "Unpin an item first or update settings."
        } else {
            "Unpin an item first."
        };
        assert_eq!(
            String::from_utf8(rejected.stderr).unwrap(),
            format!("mclip-cli: Pin limit reached ({cap}/{cap}). {advice}\n")
        );
        assert_eq!(fs::read(&history_path).unwrap(), before);
        assert!(run_cli(&["--history-path", path, "pin", "--id", "pin-0"])
            .status
            .success());
        assert_eq!(fs::read(&history_path).unwrap(), before);
        let meta = run_cli(&[
            "--history-path",
            path,
            "list",
            "--format",
            "json",
            "--with-meta",
            "--limit",
            "1",
            "--pinned",
        ]);
        let value: serde_json::Value = serde_json::from_slice(&meta.stdout).unwrap();
        assert_eq!(value["meta"]["pinnedCount"], cap);
        assert_eq!(value["meta"]["maxPinnedItems"], cap);
        assert_eq!(value["data"].as_array().unwrap().len(), 1);
        assert!(run_cli(&["--history-path", path, "unpin", "--id", "pin-0"])
            .status
            .success());
        assert!(run_cli(&["--history-path", path, "pin", "--id", "pin-21"])
            .status
            .success());
    }
    fs::write(&settings_path, b"invalid").unwrap();
    for args in [
        vec!["pin", "--id", "pin-0"],
        vec!["unpin", "--id", "pin-0"],
        vec!["list", "--json", "--with-meta"],
    ] {
        let output = run_cli(&[vec!["--history-path", path], args].concat());
        assert_eq!(output.status.code(), Some(1));
        assert!(output.stdout.is_empty());
        assert!(!String::from_utf8_lossy(&output.stderr).contains(path));
    }
    let old = run_cli(&["--history-path", path, "list", "--json"]);
    assert!(serde_json::from_slice::<serde_json::Value>(&old.stdout)
        .unwrap()
        .is_array());
    for args in [
        vec!["list", "--with-meta"],
        vec!["search", "text", "--with-meta"],
    ] {
        assert_eq!(
            run_cli(&[vec!["--history-path", path], args].concat())
                .status
                .code(),
            Some(2)
        );
    }
    fs::remove_file(&settings_path).unwrap();
    let meta = run_cli(&[
        "--history-path",
        path,
        "list",
        "--json",
        "--with-meta",
        "--kind",
        "image",
    ]);
    let value: serde_json::Value = serde_json::from_slice(&meta.stdout).unwrap();
    assert_eq!(
        value["meta"],
        serde_json::json!({"pinnedCount":20,"maxPinnedItems":10})
    );
    assert_eq!(value["data"], serde_json::json!([]));
    fs::create_dir(&settings_path).unwrap();
    assert_eq!(
        run_cli(&["--history-path", path, "pin", "--id", "pin-0"])
            .status
            .code(),
        Some(1)
    );
    fs::remove_dir(&settings_path).unwrap();
    let mut secret = entries[0].clone();
    secret["text"] = serde_json::json!("-----BEGIN PRIVATE KEY----- fixture");
    secret["displayText"] = secret["text"].clone();
    secret["secretType"] = serde_json::json!("privateKey");
    secret["secretDetectorVersion"] = serde_json::json!(1);
    fs::write(&history_path, serde_json::to_vec(&vec![secret]).unwrap()).unwrap();
    let masked = run_cli(&["--history-path", path, "list", "--json", "--with-meta"]);
    assert!(!String::from_utf8_lossy(&masked.stdout).contains("BEGIN PRIVATE KEY"));
    let revealed = run_cli(&[
        "--history-path",
        path,
        "list",
        "--json",
        "--with-meta",
        "--reveal-secrets",
    ]);
    assert!(String::from_utf8_lossy(&revealed.stdout).contains("BEGIN PRIVATE KEY"));
    fs::remove_dir_all(history_path.parent().unwrap()).unwrap();
}

fn concurrent_adds(cli: impl Fn() -> Command, texts: &[String]) -> Vec<&str> {
    let writers = texts
        .iter()
        .map(|text| {
            cli()
                .args(["add", "--json", text])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .unwrap()
        })
        .collect::<Vec<_>>();
    let mut busy = Vec::new();
    for (text, writer) in texts.iter().zip(writers) {
        let output = writer.wait_with_output().unwrap();
        if !output.status.success() {
            assert_eq!(output.status.code(), Some(1), "{output:?}");
            assert_eq!(
                String::from_utf8_lossy(&output.stderr).trim(),
                "mclip-cli: historyBusy"
            );
            busy.push(text.as_str());
        }
    }
    assert!(
        busy.len() < texts.len(),
        "at least one writer must acquire the lock"
    );
    busy
}

fn retry_contended_adds(cli: impl Fn() -> Command, busy: &[&str]) {
    for text in busy {
        let output = cli().args(["add", "--json", text]).output().unwrap();
        assert!(output.status.success(), "{output:?}");
    }
}

#[test]
fn history_writes_preserve_all_concurrent_cli_adds() {
    let history = missing_history_fixture("concurrent-add");
    let cli = || {
        let mut process = Command::new(cli_path());
        process.arg("--history-path").arg(&history);
        process
    };
    let texts = (0..24)
        .map(|i| format!("synthetic writer {i}"))
        .collect::<Vec<_>>();
    let busy = concurrent_adds(cli, &texts);
    let acknowledged = read_history(&history);
    let acknowledged = acknowledged.as_array().unwrap();
    assert_eq!(acknowledged.len(), texts.len() - busy.len());
    for text in &texts {
        assert_eq!(
            acknowledged.iter().any(|entry| entry["text"] == *text),
            !busy.contains(&text.as_str()),
        );
    }
    retry_contended_adds(cli, &busy);
    assert_eq!(
        read_history(&history).as_array().unwrap().len(),
        texts.len()
    );
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}

#[test]
fn history_writes_report_commit_if_image_cleanup_fails() {
    let history = write_history_fixture("committed-before-cleanup");
    let assets = history.with_file_name("history-assets");
    fs::create_dir(&assets).unwrap();
    fs::write(assets.join("images"), b"blocks the image directory").unwrap();

    let output = run_cli(&[
        "--history-path",
        history.to_str().unwrap(),
        "add",
        "synthetic committed text",
    ]);
    assert_eq!(
        read_history(&history)[0]["text"],
        "synthetic committed text"
    );
    assert!(output.status.success(), "{:?}", output);
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}

#[test]
fn history_writes_time_out_without_touching_committed_history() {
    let history = write_history_fixture("write-contention");
    let before = fs::read(&history).unwrap();
    let guard = fs::File::create(history.with_file_name(".history.json.lock")).unwrap();
    guard.lock().unwrap();
    let output = run_cli(&[
        "--history-path",
        history.to_str().unwrap(),
        "add",
        "synthetic blocked text",
    ]);
    assert_eq!(output.status.code(), Some(1));
    assert!(String::from_utf8_lossy(&output.stderr).contains("historyBusy"));
    assert_eq!(fs::read(&history).unwrap(), before);
    drop(guard);
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}

#[cfg(all(feature = "sqlite-history", debug_assertions))]
#[test]
fn sqlite_default_cli_concurrent_migration_writes_and_export_leave_legacy_isolated() {
    let history = write_history_fixture("sqlite-concurrent-migration");
    let before = fs::read(&history).unwrap();
    let root = history.parent().unwrap();
    let cli = || {
        let mut process = Command::new(cli_path());
        process
            .env("MCLIP_APP_CONFIG_DIR", root)
            .env_remove("MCLIP_HISTORY_PATH");
        process
    };
    let texts = (0..16)
        .map(|i| format!("synthetic SQLite writer {i}"))
        .collect::<Vec<_>>();
    let busy = concurrent_adds(cli, &texts);
    let after_first_pass = cli()
        .args(["list", "--limit", "100", "--json"])
        .output()
        .unwrap();
    assert!(after_first_pass.status.success(), "{after_first_pass:?}");
    let acknowledged: Vec<serde_json::Value> =
        serde_json::from_slice(&after_first_pass.stdout).unwrap();
    assert_eq!(acknowledged.len(), texts.len() - busy.len() + 3);
    for text in &texts {
        assert_eq!(
            acknowledged.iter().any(|entry| entry["text"] == *text),
            !busy.contains(&text.as_str()),
        );
    }
    retry_contended_adds(cli, &busy);
    assert_eq!(fs::read(&history).unwrap(), before);
    assert!(root.join("history-v1/history.sqlite3").is_file());
    let list = cli()
        .args(["list", "--limit", "100", "--json"])
        .output()
        .unwrap();
    assert!(list.status.success(), "{list:?}");
    let entries: serde_json::Value = serde_json::from_slice(&list.stdout).unwrap();
    assert_eq!(entries.as_array().unwrap().len(), 19);

    let compatibility = cli()
        .env("MCLIP_HISTORY_PATH", &history)
        .args(["add", "old JSON branch"])
        .output()
        .unwrap();
    assert!(compatibility.status.success(), "{compatibility:?}");
    let export_root = root.join("recovery");
    let export = cli()
        .args(["export-v02", "--directory"])
        .arg(&export_root)
        .output()
        .unwrap();
    assert!(export.status.success(), "{export:?}");
    assert_eq!(read_history(&export_root.join("history.json")), entries);
    assert_eq!(read_history(&history).as_array().unwrap().len(), 4);
    fs::remove_dir_all(root).unwrap();
}

#[cfg(all(feature = "sqlite-history", debug_assertions))]
#[test]
fn sqlite_default_cli_caps_ordinary_history_at_5000_and_preserves_pins() {
    let history = write_history_fixture("sqlite-retention");
    let root = history.parent().unwrap();
    let initial: Vec<_> = (0..=5_000)
        .map(|i| {
            serde_json::json!({
                "id": format!("retention-{i}"),
                "kind": "text",
                "displayText": format!("检索 {i}"),
                "text": format!("检索 {i}"),
                "firstCopiedAt": i + 1,
                "lastCopiedAt": i + 1,
                "copyCount": 1,
                "isPinned": i == 0,
                "pinnedAt": if i == 0 { Some(1) } else { None },
            })
        })
        .collect();
    let legacy = serde_json::to_vec(&initial).unwrap();
    fs::write(&history, &legacy).unwrap();
    fs::write(
        root.join("settings.json"),
        r#"{"launchAtLogin":false,"maxHistoryCount":5000}"#,
    )
    .unwrap();
    let cli = |args: &[&str]| {
        let output = Command::new(cli_path())
            .env("MCLIP_APP_CONFIG_DIR", root)
            .env_remove("MCLIP_HISTORY_PATH")
            .env_remove("MCLIP_PERF_MODE")
            .args(args)
            .output()
            .unwrap();
        assert!(output.status.success(), "{args:?}: {output:?}");
        serde_json::from_slice::<serde_json::Value>(&output.stdout).unwrap()
    };

    let first = cli(&["add", "--json", "new SQLite record"]);
    assert_eq!(first["historyCount"], 5_001);
    let second = cli(&[
        "add",
        "--json",
        "--max-history",
        "5001",
        "newer SQLite record",
    ]);
    assert_eq!(second["historyCount"], 5_001);
    let rows = cli(&["list", "--limit", "5002", "--json"]);
    let rows = rows.as_array().unwrap();
    assert_eq!(rows.len(), 5_001);
    assert_eq!(rows[0]["id"], "retention-0");
    assert_eq!(rows.last().unwrap()["id"], "retention-3");
    assert_eq!(fs::read(&history).unwrap(), legacy);

    let json = cli(&[
        "--history-path",
        history.to_str().unwrap(),
        "add",
        "--json",
        "explicit JSON record",
    ]);
    assert_eq!(json["historyCount"], 1_001);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn cli_latest_uses_copy_time_type_and_stable_order_instead_of_pin_order() {
    let history = write_history_fixture("latest");
    let path = history.to_str().unwrap();
    let mut entries = read_history(&history).as_array().unwrap().clone();
    entries[2]["isPinned"] = true.into();
    entries[2]["pinnedAt"] = 1_781_234_567_999_u64.into();
    fs::write(&history, serde_json::to_vec(&entries).unwrap()).unwrap();

    let latest = run_cli(&["--history-path", path, "get", "--latest", "--json"]);
    assert!(latest.status.success(), "{latest:?}");
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&latest.stdout).unwrap()["id"],
        "text-panic"
    );
    let files = run_cli(&[
        "--history-path",
        path,
        "get",
        "--latest",
        "--kind",
        "files",
        "--json",
    ]);
    assert!(files.status.success(), "{files:?}");
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&files.stdout).unwrap()["id"],
        "files-report"
    );
    for args in [&["--index", "1"][..], &["--id", "text-panic"][..]] {
        let conflict = run_cli(&[&["--history-path", path, "get", "--latest"][..], args].concat());
        assert_eq!(conflict.status.code(), Some(2));
    }
    assert_eq!(
        run_cli(&["--history-path", path, "get", "--latest", "--kind", "image"])
            .status
            .code(),
        Some(1),
    );

    entries[2]["lastCopiedAt"] = entries[0]["lastCopiedAt"].clone();
    fs::write(&history, serde_json::to_vec(&entries).unwrap()).unwrap();
    let tied = run_cli(&["--history-path", path, "get", "--latest", "--json"]);
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&tied.stdout).unwrap()["id"],
        REMEMBER_DOCS_ID
    );
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}

#[test]
fn cli_search_requires_explicit_local_reveal_to_match_classified_body() {
    let history = missing_history_fixture("search-sensitive");
    let path = history.to_str().unwrap();
    let secret = "-----BEGIN PRIVATE KEY-----\nUNIQUE_SYNTHETIC_BODY";
    assert!(run_cli_with_stdin(&["--history-path", path, "add"], secret)
        .status
        .success());
    let args = [
        "--history-path",
        path,
        "search",
        "unique_synthetic_body",
        "--json",
    ];
    let masked = run_cli(&args);
    assert!(masked.status.success());
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&masked.stdout).unwrap(),
        serde_json::json!([])
    );
    let revealed = run_cli(&[&args[..], &["--reveal-secrets"]].concat());
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&revealed.stdout).unwrap()[0]["text"],
        secret
    );
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}

#[test]
fn cli_lookup_and_transform_pipeline_is_history_read_only() {
    let history = missing_history_fixture("transform-pipeline");
    let path = history.to_str().unwrap();
    assert!(
        run_cli_with_stdin(&["--history-path", path, "add"], "{\"sample\": [1,2]}")
            .status
            .success()
    );
    let before = fs::read(&history).unwrap();
    let output = run_cli(&["--history-path", path, "search", "sample", "--json"]);
    assert!(output.status.success(), "{output:?}");
    let entries: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
    let id = entries[0]["id"].as_str().unwrap();
    let selected = run_cli(&["--history-path", path, "get", "--id", id, "--raw"]);
    assert!(selected.status.success(), "{selected:?}");
    let formatted = run_cli_with_stdin(
        &[
            "--history-path",
            path,
            "transform",
            "json-prettify",
            "--stdin",
        ],
        std::str::from_utf8(&selected.stdout).unwrap(),
    );
    assert!(formatted.status.success(), "{formatted:?}");
    assert!(String::from_utf8(formatted.stdout)
        .unwrap()
        .contains("  \"sample\": [\n"));
    assert_eq!(fs::read(&history).unwrap(), before);
    fs::remove_dir_all(history.parent().unwrap()).unwrap();
}
