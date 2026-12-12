import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { createPerformanceFixture } from "./create-fixture.mjs";

const { values } = parseArgs({
  options: {
    binary: { type: "string" },
    runs: { type: "string", default: "20" },
    warmups: { type: "string", default: "5" },
    "steady-state": { type: "boolean", default: false },
    "default-store": { type: "boolean", default: false },
  },
});
const binary = path.resolve(values.binary ?? "");
const runs = Number(values.runs);
const warmups = Number(values.warmups);
if (!values.binary || !Number.isSafeInteger(runs) || runs < 1 || !Number.isSafeInteger(warmups) || warmups < 0) {
  throw new Error("provide --binary, with positive --runs and non-negative --warmups");
}
const runFile = promisify(execFile);
const concurrentWriters = 8;
const steadyState = values["steady-state"];
const useDefaultStore = steadyState || values["default-store"];

async function cli(historyPath, ...args) {
  const env = { ...process.env };
  delete env.MCLIP_HISTORY_PATH;
  if (useDefaultStore) {
    env.MCLIP_PERF_MODE = "1";
    env.MCLIP_PERF_CONFIG_DIR = path.dirname(historyPath);
  }
  const { stdout } = await runFile(binary, useDefaultStore ? args : ["--history-path", historyPath, ...args], {
    timeout: 90_000,
    env,
  });
  return JSON.parse(stdout);
}

function summarize(values) {
  const sorted = values.toSorted((left, right) => left - right);
  return {
    medianMs: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    values,
  };
}

async function measure(operation) {
  const samples = [];
  for (let index = 0; index < warmups + runs; index += 1) {
    const elapsed = await operation(index);
    if (index >= warmups) samples.push(elapsed);
  }
  return summarize(samples);
}

async function benchmark(root, count, profile) {
  const fixture = await createPerformanceFixture({ count, profile, outputDir: root });
  const historyPath = path.join(root, "history.json");
  const originalPath = path.join(root, "baseline.json");
  await copyFile(historyPath, originalPath);
  const databasePath = path.join(root, "history-v1", "history.sqlite3");
  let storageBytes;
  if (useDefaultStore) {
    const migrationStarted = performance.now();
    await cli(historyPath, "list", "--limit", "1", "--json");
    storageBytes = {
      importMs: performance.now() - migrationStarted,
      databaseBytes: (await stat(databasePath)).size,
    };
  }
  async function resetStore() {
    await copyFile(originalPath, historyPath);
    if (useDefaultStore) {
      await rm(path.dirname(databasePath), { force: true, recursive: true });
      await cli(historyPath, "list", "--limit", "1", "--json");
    }
  }
  if (steadyState) {
    // Preserve the migrated database across calls, including warmups, so
    // writes exercise eviction at the configured capacity.
    const search = (term, expected) => measure(async () => {
      const start = performance.now();
      const hits = await cli(historyPath, "search", term, "--limit", "10", "--json");
      if (hits.length !== expected) throw new Error("unexpected short query result");
      return performance.now() - start;
    });
    const write = (writers) => measure(async (index) => {
      const prefix = `v1perf-${writers}-${index}-`;
      const start = performance.now();
      await Promise.all(Array.from({ length: writers }, (_, writer) =>
        cli(historyPath, "add", prefix + writer, "--json"),
      ));
      const elapsed = performance.now() - start;
      const hits = await cli(historyPath, "search", prefix, "--limit", String(writers), "--json");
      const saved = new Set(hits.map(hit => hit.text));
      for (let writer = 0; writer < writers; writer++) {
        if (!saved.has(prefix + writer)) throw new Error("missing committed write");
      }
      return elapsed;
    });
    return {
      count, profile, fixture: fixture.summary, storageBytes,
      shortHit: await search("检索", 10),
      shortMiss: await search("空缺", 0),
      writeOnce: await write(1),
      writeConcurrent: await write(concurrentWriters),
    };
  }
  const coldQuery = await measure(async () => {
    const start = performance.now();
    const hits = await cli(historyPath, "search", "fixture", "--limit", "10", "--json");
    if (hits.length !== 10) throw new Error("unexpected baseline search result");
    return performance.now() - start;
  });
  if (count > 1000) return { count, profile, fixture: fixture.summary, storageBytes, coldQuery };

  const writeOnce = await measure(async (index) => {
    await resetStore();
    const start = performance.now();
    const output = await cli(historyPath, "add", "--json", "--max-history", "1000", `synthetic-writer-single-${index}`);
    if (output.action !== "add") throw new Error("single write did not acknowledge");
    return performance.now() - start;
  });

  const concurrentPreserved = [];
  const writeConcurrent = await measure(async (index) => {
    await resetStore();
    const start = performance.now();
    const prefix = `synthetic-writer-concurrent-${index}-`;
    await Promise.all(Array.from({ length: concurrentWriters }, (_, writer) =>
      cli(historyPath, "add", "--json", "--max-history", "1000", `${prefix}${writer}`),
    ));
    const elapsed = performance.now() - start;
    const hits = await cli(historyPath, "search", prefix, "--limit", String(concurrentWriters), "--json");
    if (index >= warmups) concurrentPreserved.push(hits.length);
    return elapsed;
  });

  return { count, profile, fixture: fixture.summary, storageBytes, coldQuery, writeOnce, writeConcurrent, concurrentPreserved };
}

const root = await mkdtemp(path.join(os.tmpdir(), "mclip-v1-cli-benchmark-"));
try {
  const fixtures = [];
  const workloads = steadyState ? [[200, "mixed-v1"], [5000, "mixed-v1"]] : [
    [200, "standard"], [1_000, "standard"], [1_000, "mixed-v1"],
    [10_000, "mixed-v1"], [50_000, "mixed-v1"],
  ];
  for (const [count, profile] of workloads) {
    fixtures.push(await benchmark(path.join(root, `${profile}-${count}`), count, profile));
  }
  process.stdout.write(JSON.stringify({
    cpu: os.cpus()[0]?.model ?? "unknown",
    memoryBytes: os.totalmem(),
    platform: os.platform(),
    architecture: os.arch(),
    systemVersion: os.version(),
    source: useDefaultStore ? "isolated default store" : "explicit JSON path",
    runs, warmups, concurrentWriters, steadyState,
    cache: "warm filesystem cache, new process per invocation",
    fixtures,
  }, null, 2) + "\n");
} finally {
  await rm(root, { force: true, recursive: true });
}
