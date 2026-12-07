import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("normal Cargo builds enable SQLite history for the desktop and CLI", () => {
  const { packages } = JSON.parse(execFileSync("cargo", [
    "metadata", "--locked", "--no-deps", "--format-version", "1",
    "--manifest-path", "src-tauri/Cargo.toml",
  ], { encoding: "utf8" }));
  const app = packages.find(({ name }) => name === "mclip");
  assert.ok(app, "mclip Cargo package is present");
  assert.ok(app.features.default?.includes("sqlite-history"), "SQLite is a default Cargo feature");
});
