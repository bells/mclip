import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

import { parseHistoryQuery, updateHistoryFilter } from "../src/utils/historyQuery.ts";
import {
  shouldAutoPasteAfterHistoryPreviewSelection,
  shouldAutoPasteAfterHistorySelection,
} from "../src/utils/selectionBehavior.ts";

test("filter controls compose with typed prefixes and preserve keywords", () => {
  const files = updateHistoryFilter("IS:PINNED Type:Text  合同 2026", "files");
  assert.equal(files, "type:files is:pinned 合同 2026");
  assert.deepEqual(parseHistoryQuery(files), { text: "合同 2026", kind: "files", pinned: true });
  assert.equal(updateHistoryFilter(files, "pinned"), "type:files 合同 2026");
  assert.equal(updateHistoryFilter(files, "all"), "is:pinned 合同 2026");
  assert.equal(updateHistoryFilter("is:pinned 合同 2026", "pinned"), "合同 2026");
  assert.equal(updateHistoryFilter("key type:text", "image"), "type:image key type:text");
  assert.equal(updateHistoryFilter("key", "unknown"), "key");
});

test("empty filters leave a space to type and clearing restores the default query", () => {
  const query = updateHistoryFilter(updateHistoryFilter("", "image"), "pinned");
  assert.deepEqual(parseHistoryQuery(query + "猫"), { text: "猫", kind: "image", pinned: true });
  assert.deepEqual(parseHistoryQuery(""), { text: "", kind: undefined, pinned: undefined });
});

test("copy-only overrides a single action in either list", () => {
  for (const shouldPaste of [shouldAutoPasteAfterHistorySelection, shouldAutoPasteAfterHistoryPreviewSelection]) {
    for (const autoPaste of [true, false]) {
      const settings = Object.freeze({ autoPaste });
      assert.equal(shouldPaste(settings, true), false);
      assert.equal(shouldPaste(settings), autoPaste);
    }
  }
});

const source = await readFile("src/services/restoreHistoryItem.ts", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Loads the restore service with every IPC edge replaced by ordered recording steps.
function createRestoreHarness() {
  const calls = [];
  const state = { error: "private-data", failAt: null };
  const step = (name) => async () => {
    calls.push(name);
    if (name === state.failAt) throw state.error;
  };
  const imports = {
    "./ipc/commands": {
      copyTextToClipboard: async (text) => {
        calls.push(["copyText", text]);
        if (state.failAt === "copyText") throw state.error;
      },
      hideHistoryPreviewWindow: step("hidePreview"),
      pasteClipboard: step("paste"),
    },
    "./ipc/events": {
      notifyHistoryPreviewSelectionCancelled: async () => {
        calls.push("cancel");
      },
      notifyHistoryPreviewSelectionStarted: step("selectionStarted"),
      reportHistoryFailure: (code) => calls.push(code),
    },
    "./ipc/windows": { hideMainWindow: step("hide") },
  };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: (name) => imports[name], console: { error() {} } });
  return { calls, exports, state };
}

async function restore({ failAt, autoPaste = true, error = "private-data" } = {}) {
  const { calls, exports, state } = createRestoreHarness();
  Object.assign(state, { failAt, error });
  const step = (name) => async () => {
    calls.push(name);
    if (name === state.failAt) throw state.error;
  };
  await exports.restoreHistoryItem({
    autoPaste, writeClipboard: step("copy"), dismissPreview: step("dismiss"),
    hideMain: step("hide"), cancelDismissal: () => calls.push("cancel"),
  });
  return calls;
}

test("copy before hiding and paste only on request", async () => {
  assert.deepEqual(await restore(), ["dismiss", "copy", "hide", "paste"]);
  assert.deepEqual(await restore({ autoPaste: false }), ["dismiss", "copy", "hide"]);
});

test("failures stop at the right stage and never propagate native details", async () => {
  assert.deepEqual(await restore({ failAt: "copy" }), ["dismiss", "copy", "cancel", "copyFailed"]);
  assert.deepEqual(await restore({ failAt: "copy", error: "itemMissing" }),
    ["dismiss", "copy", "cancel", "itemMissing"]);
  assert.deepEqual(await restore({ failAt: "hide" }), ["dismiss", "copy", "hide", "cancel", "hideFailed"]);
  assert.deepEqual(await restore({ failAt: "paste" }), ["dismiss", "copy", "hide", "paste", "pasteFailed"]);
});

test("preview-family selection tells the main window before hiding the preview", async () => {
  const { calls, exports } = createRestoreHarness();
  const step = (name) => async () => calls.push(name);

  await exports.restoreHistoryItemFromPreview({ autoPaste: true, writeClipboard: step("copy") });
  assert.deepEqual(calls, ["selectionStarted", "hidePreview", "copy", "hide", "paste"]);

  const failed = createRestoreHarness();
  failed.state.failAt = "copy";
  await failed.exports.restoreHistoryItemFromPreview({ autoPaste: true, writeClipboard: async () => {
    failed.calls.push("copy");
    throw failed.state.error;
  } });
  assert.deepEqual(failed.calls, ["selectionStarted", "hidePreview", "copy", "cancel", "copyFailed"]);
});

test("copying file paths writes newline-separated plain paths and follows auto-paste", async () => {
  const single = createRestoreHarness();
  await single.exports.copyHistoryFilePathsFromPreview({ autoPaste: false, filePaths: ["/Users/me/notes.txt"] });
  assert.deepEqual(single.calls, ["selectionStarted", "hidePreview", ["copyText", "/Users/me/notes.txt"], "hide"]);

  const multiple = createRestoreHarness();
  await multiple.exports.copyHistoryFilePathsFromPreview({
    autoPaste: true,
    filePaths: ["/Users/me/notes.txt", "/Users/me/draft v2.txt"],
  });
  assert.deepEqual(multiple.calls, [
    "selectionStarted", "hidePreview",
    ["copyText", "/Users/me/notes.txt\n/Users/me/draft v2.txt"],
    "hide", "paste",
  ]);
  const text = multiple.calls.find(([name]) => name === "copyText")[1];
  assert.equal(text.split("\n").length, 2);
  assert.doesNotMatch(text, /["'`]|file:\/\//);

  const failed = createRestoreHarness();
  failed.state.failAt = "copyText";
  await failed.exports.copyHistoryFilePathsFromPreview({ autoPaste: true, filePaths: ["/Users/me/notes.txt"] });
  assert.deepEqual(failed.calls, ["selectionStarted", "hidePreview", ["copyText", "/Users/me/notes.txt"], "cancel", "copyFailed"]);
});
