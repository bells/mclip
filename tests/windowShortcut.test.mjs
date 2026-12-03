import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function loadModule(path) {
  const { outputText } = ts.transpileModule(await readFile(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

test("records portable primary modifiers and only supported key combinations", async () => {
  const { recordWindowShortcut, formatWindowShortcut } = await loadModule("src/utils/windowShortcut.ts");
  assert.equal(recordWindowShortcut({ code: "Space", metaKey: true, shiftKey: true }, true), "CommandOrControl+Shift+Space");
  assert.equal(recordWindowShortcut({ code: "KeyK", ctrlKey: true, altKey: true }, false), "CommandOrControl+Alt+K");
  assert.equal(recordWindowShortcut({ code: "F8", ctrlKey: true }, true), "Ctrl+F8");
  assert.equal(recordWindowShortcut({ code: "KeyV", shiftKey: true }, true), null);
  assert.equal(recordWindowShortcut({ code: "Escape", metaKey: true }, true), null);
  assert.equal(formatWindowShortcut("CommandOrControl+Shift+V", true), "⌘\u2002⇧\u2002V");
  assert.equal(formatWindowShortcut("CommandOrControl+Shift+V", false), "Ctrl+Shift+V");
});

test("a rejected shortcut is never retried by a queued edit to another setting", async () => {
  const { createPreferenceSaveController } = await loadModule("src/components/preferences/preferenceSaveController.ts");
  const attempts = [];
  let feedback;
  const controller = createPreferenceSaveController({
    initialSettings: { windowShortcut: "original", autoPaste: false },
    normalize: (settings) => settings,
    onFeedback: (next) => { feedback = next; },
    onSettings: () => {},
    save: async (settings) => {
      attempts.push(settings);
      if (settings.windowShortcut === "occupied") throw "windowShortcutUnavailable";
      return settings;
    },
  });

  const shortcut = controller.apply("shortcut", (settings) => ({ ...settings, windowShortcut: "occupied" }));
  const autoPaste = controller.apply("auto-paste", (settings) => ({ ...settings, autoPaste: true }));
  await Promise.all([shortcut, autoPaste]);

  assert.deepEqual(attempts, [
    { windowShortcut: "occupied", autoPaste: false },
    { windowShortcut: "original", autoPaste: true },
  ]);
  assert.deepEqual(controller.getLatest(), attempts[1]);
  assert.deepEqual(feedback, { shortcut: "error", "auto-paste": "saved" });
});
