import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const compilerOptions = {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
};

// 转译产物写到临时目录后，相对导入会指向不存在的路径；把依赖一起转译并改写说明符。
async function importTypeScriptModule(sourcePath, dependencies = []) {
  const compilationId = `mclip-${path.basename(sourcePath, ".ts")}-${Date.now()}-${Math.random()}`;
  const transpile = async (filePath) =>
    ts.transpileModule(await readFile(path.resolve(filePath), "utf8"), {
      compilerOptions,
      fileName: path.resolve(filePath),
    }).outputText;
  const dependencyNames = new Map(
    dependencies.map((dependency) => [
      path.basename(dependency, ".ts"),
      `${compilationId}-${path.basename(dependency, ".ts")}.mjs`,
    ]),
  );
  const [mainOutput, ...dependencyOutputs] = await Promise.all([
    transpile(sourcePath),
    ...dependencies.map(transpile),
  ]);

  let compiledSource = mainOutput;
  for (const [moduleName, compiledName] of dependencyNames) {
    compiledSource = compiledSource.replace(`"./${moduleName}"`, `"./${compiledName}"`);
  }

  await Promise.all([
    writeFile(path.join(tmpdir(), `${compilationId}.mjs`), compiledSource, "utf8"),
    ...dependencyOutputs.map((output, index) =>
      writeFile(path.join(tmpdir(), [...dependencyNames.values()][index]), output, "utf8"),
    ),
  ]);

  return import(pathToFileURL(path.join(tmpdir(), `${compilationId}.mjs`)).href);
}

const readSource = (sourcePath) => readFile(sourcePath, "utf8");

const { formatCaptureResumeTime, getCapturePausedMessage } = await importTypeScriptModule(
  "src/utils/captureStatus.ts",
  ["src/utils/language.ts"],
);

const RESUME_AT = Date.UTC(2027, 0, 1, 14, 35);
const LOCALE_OF = { zhCn: "zh-CN", en: "en-US", ja: "ja-JP" };
const localTime = (locale) =>
  new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(RESUME_AT);

test("the resume time is a local HH:MM formatted in the display language", () => {
  // 中文与日文是 24 小时制，英文跟随 en-US 的 12 小时制；三者都是本机时区。
  assert.match(formatCaptureResumeTime(RESUME_AT, "zhCn"), /^\d{2}:\d{2}$/);
  assert.match(formatCaptureResumeTime(RESUME_AT, "ja"), /^\d{2}:\d{2}$/);
  assert.match(formatCaptureResumeTime(RESUME_AT, "en"), /^\d{2}:\d{2} (AM|PM)$/);
  for (const [language, locale] of Object.entries(LOCALE_OF)) {
    assert.equal(formatCaptureResumeTime(RESUME_AT, language), localTime(locale));
  }
  // `system` 解析为三种显示语言之一，不会把 locale 原样透传。
  assert.ok(
    Object.values(LOCALE_OF)
      .map((locale) => localTime(locale))
      .includes(formatCaptureResumeTime(RESUME_AT, "system")),
  );
});

test("only a timed pause shows the auto-resume time; an indefinite pause keeps its message", () => {
  const capture = {
    paused: "已暂停",
    pausedTimed: (time) => `已暂停 · 将于 ${time} 自动恢复`,
  };
  // 运行态没有暂停提示。
  assert.equal(
    getCapturePausedMessage({ paused: false, saveFailed: false, resumeAt: null }, "en", capture),
    null,
  );
  // 无限期暂停保持现有文案，且不会调用带时间的词条。
  const withoutTimed = { paused: "已暂停", pausedTimed: () => assert.fail("indefinite pause has no time") };
  assert.equal(
    getCapturePausedMessage({ paused: true, saveFailed: false, resumeAt: null }, "en", withoutTimed),
    "已暂停",
  );
  // 保存失败不影响暂停提示的取舍。
  assert.equal(
    getCapturePausedMessage({ paused: true, saveFailed: true, resumeAt: null }, "en", withoutTimed),
    "已暂停",
  );
  // 定时暂停按显示语言格式化时间。
  const timed = { paused: true, saveFailed: false, resumeAt: RESUME_AT };
  assert.equal(
    getCapturePausedMessage(timed, "zhCn", capture),
    `已暂停 · 将于 ${localTime("zh-CN")} 自动恢复`,
  );
  assert.equal(
    getCapturePausedMessage(timed, "en", capture),
    `已暂停 · 将于 ${localTime("en-US")} 自动恢复`,
  );
  assert.equal(
    getCapturePausedMessage(timed, "ja", capture),
    `已暂停 · 将于 ${localTime("ja-JP")} 自动恢复`,
  );
});

test("every dictionary carries the timed pause message next to the unchanged pause message", async () => {
  const expectations = [
    ["src/i18n/zhCn.ts", "剪贴板记录已暂停", /pausedTimed: \(time: string\) => `剪贴板记录已暂停 · 将于 \$\{time\} 自动恢复`/],
    ["src/i18n/en.ts", "Clipboard capture is paused", /pausedTimed: \(time: string\) => `Clipboard capture is paused · auto-resumes at \$\{time\}`/],
    ["src/i18n/ja.ts", "クリップボードの記録は一時停止中です", /pausedTimed: \(time: string\) => `クリップボードの記録は一時停止中です · \$\{time\} に自動で再開`/],
  ];
  for (const [sourcePath, paused, timed] of expectations) {
    const source = await readSource(sourcePath);
    assert.ok(source.includes(`paused: "${paused}"`), `${sourcePath} keeps its pause message`);
    assert.match(source, timed);
  }
});

test("the main window footer renders the pause message through the shared helper without a countdown", async () => {
  const app = await readSource("src/App.tsx");
  assert.match(
    app,
    /getCapturePausedMessage\(captureStatus, settings\.language, t\.capture\)/,
  );
  assert.match(app, /\{capturePausedMessage \? <div>\{capturePausedMessage\}<\/div> : null\}/);
  // 无限期暂停与保存失败的提示条件不变。
  assert.match(app, /\{captureStatus\.saveFailed \? <div>\{t\.capture\.saveFailed\}<\/div> : null\}/);
  // 不引入前端倒计时：footer 相关代码没有定时器。
  assert.doesNotMatch(app, /setInterval|setTimeout\([^)]*resumeAt/);
});

test("the IPC contract exposes resumeAt as epoch millis or null on both sides", async () => {
  const [types, rust] = await Promise.all([
    readSource("src/types.ts"),
    readSource("src-tauri/src/capture_pause.rs"),
  ]);
  assert.match(types, /export interface CaptureStatus \{[^}]*resumeAt: number \| null;/s);
  assert.match(
    rust,
    /#\[serde\(rename_all = "camelCase"\)\]\npub struct CaptureStatus \{[^}]*pub resume_at: Option<u64>,/s,
  );
  // 旧文件缺省为空，回退到 v1.0.0 时未知字段被忽略。
  assert.match(
    rust,
    /struct SavedCapture \{[^}]*#\[serde\(default\)\]\s+resume_at: Option<u64>,/s,
  );
});

test("the polling watchers run the same expiry check before taking a capture ticket", async () => {
  const clipboard = await readSource("src-tauri/src/clipboard.rs");
  const check = clipboard.slice(clipboard.indexOf("fn check_clipboard("));
  const ticket = check.indexOf("let Some(ticket) = gate.ticket() else { return };");
  const expiry = check.indexOf("crate::expire_timed_capture_pause(app_handle);");
  assert.ok(expiry !== -1, "check_clipboard must run the timed-pause expiry fallback");
  assert.ok(expiry < ticket, "the fallback must run before a ticket is taken");
});

test("timed pause logs carry only a reason code, minutes and remaining time", async () => {
  const lib = await readSource("src-tauri/src/lib.rs");
  const messages = [...lib.matchAll(/"(timed capture pause[^"]*)"/g)].map((match) => match[1]);
  assert.equal(messages.length, 5);
  for (const message of messages) {
    assert.match(
      message,
      /^timed capture pause( [a-z]+)?: reason=(\{reason\}|[A-Za-z]+)( minutes=\{minutes\})?( remainingMs=\{\})?$/,
      message,
    );
  }
  // 设置与到期复用同一条通知路径：主线程刷新托盘标签并向 main 发送状态。
  assert.match(lib, /fn notify_capture_status\(app: &AppHandle\)/);
  assert.match(lib, /configure_tray_menu\(&update, &settings\.language\);[\s\S]*?if emit_status\s+&& update\s+\.emit_to\("main", "capture-status-updated", status\)/);
});

test("the tray offers the three durations as a submenu everywhere except flat on Linux", async () => {
  const lib = await readSource("src-tauri/src/lib.rs");
  assert.match(lib, /const TIMED_PAUSE_MINUTES: \[\(&str, u64\); 3\] = \[\("pause-5", 5\), \("pause-15", 15\), \("pause-30", 30\)\]/);
  // macOS 与 Windows：子菜单保留「暂停记录」一键入口。
  assert.match(
    lib,
    /#\[cfg\(not\(target_os = "linux"\)\)\]\s+let timed_pause_menu = Submenu::with_items\(/,
  );
  assert.match(lib, /&capture_item,\s+&timed_pause_menu,\s+&preferences_item,/);
  // Linux：三个时长项与「暂停记录」同级平铺。
  assert.match(
    lib,
    /#\[cfg\(target_os = "linux"\)\]\s+let menu = Menu::with_items\([\s\S]*?&capture_item,\s+&timed_pause_items\[0\],\s+&timed_pause_items\[1\],\s+&timed_pause_items\[2\],/,
  );
  // 菜单事件按同一组 id 分发，并保留 toggle-capture 的无限期入口。
  assert.match(lib, /else if let Some\(minutes\) = timed_pause_minutes\(event\.id\.as_ref\(\)\)/);
  assert.match(lib, /else if event\.id == "toggle-capture"/);
  // macOS 在打开菜单前刷新标签。
  assert.match(
    lib,
    /if action == TrayClickAction::ShowContextMenu \{\s+#\[cfg\(target_os = "macos"\)\]\s+\{[\s\S]*?configure_tray_menu\(tray\.app_handle\(\), &settings\.language\);[\s\S]*?show_macos_tray_menu\(tray, &menu\)/,
  );
  // 启动时按当前截止时间重建或取消定时器。
  assert.match(lib, /app\.manage\(CaptureResumeTimer::default\(\)\);/);
  assert.match(lib, /sync_resume_timer\(app\.handle\(\)\);/);
});
