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

async function restore({ failAt, autoPaste = true, error = "private-data" } = {}) {
  const calls = [];
  const step = (name) => async () => {
    calls.push(name);
    if (name === failAt) throw error;
  };
  const imports = {
    "./ipc/commands": { copyHistoryItem: step("copy"), pasteClipboard: step("paste") },
    "./ipc/events": { reportHistoryFailure: (code) => calls.push(code) },
  };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: (name) => imports[name] });
  await exports.restoreHistoryItem({
    id: "test", autoPaste, dismissPreview: step("dismiss"), hideMain: step("hide"),
    cancelDismissal: () => calls.push("cancel"),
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
