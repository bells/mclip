import assert from "node:assert/strict";
import test from "node:test";
import { observeThumbnail } from "../src/utils/thumbnailVisibility.ts";

test("only intersecting thumbnails load, offscreen rows release, and disposed rows ignore queued events", (t) => {
  const observers = [];
  const observed = new Set();
  let disconnected = 0;
  const original = globalThis.IntersectionObserver;
  t.after(() => { globalThis.IntersectionObserver = original; });
  globalThis.IntersectionObserver = class {
    constructor(callback) { observers.push(callback); }
    observe(element) { observed.add(element); }
    unobserve(element) { observed.delete(element); }
    disconnect() { disconnected++; }
  };
  const rows = Array.from({ length: 1000 }, () => ({}));
  const loaded = new Set();
  const stop = rows.map(row => observeThumbnail(row, visible => {
    if (visible) loaded.add(row);
    else loaded.delete(row);
  }));
  assert.equal(observers.length, 1);
  assert.equal(loaded.size, 0);
  const notify = (start, end) => observers[0](rows.map((target, index) => ({
    target, isIntersecting: index >= start && index < end,
  })));
  notify(0, 10);
  assert.deepEqual([...loaded], rows.slice(0, 10));
  notify(990, 1000);
  assert.deepEqual([...loaded], rows.slice(990));
  stop.forEach(dispose => dispose());
  assert.equal(observed.size, 0);
  assert.equal(disconnected, 1);
  notify(0, 1000);
  assert.equal(loaded.size, 10);
});

test("a WebView without IntersectionObserver still shows thumbnails", () => {
  let visible = false;
  observeThumbnail({}, value => { visible = value; });
  assert.equal(visible, true);
});

test("both history lists use deferred thumbnails and the desktop keeps local image reads scoped", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const component of ["HistoryList", "HistoryGroupPreviewWindow"]) {
    const source = await readFile(`src/components/${component}.tsx`, "utf8");
    assert.match(source, /<HistoryThumbnail\b/);
    assert.doesNotMatch(source, /<ImageThumb\b/);
  }
  const { app: { security } } = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"));
  assert.ok(!security.assetProtocol?.enable);
  for (const policy of [security.csp, security.devCsp]) {
    assert.doesNotMatch(policy, /asset:|asset\.localhost/);
    assert.match(policy, /img-src 'self' data:/);
  }
});
