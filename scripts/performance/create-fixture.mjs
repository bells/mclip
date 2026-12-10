import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MAX_MAX_HISTORY_COUNT as MAX_FIXTURE_SIZE } from "../../src/constants.ts";

const MIN_FIXTURE_SIZE = 0;
const MAX_STRESS_FIXTURE_SIZE = 50_000;
const DEFAULT_FIXTURE_SIZE = 50;
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XqTzAAAAAElFTkSuQmCC",
  "base64",
);

function assertTemporaryOutput(outputDir) {
  const resolvedOutput = path.resolve(outputDir);
  const resolvedTmp = path.resolve(tmpdir());
  if (
    resolvedOutput !== resolvedTmp &&
    !resolvedOutput.startsWith(`${resolvedTmp}${path.sep}`)
  ) {
    throw new Error(`performance fixture output must be inside ${resolvedTmp}`);
  }
  return resolvedOutput;
}

function createCommon(index) {
  const copiedAt = 1_700_000_000_000 - index;
  return {
    copyCount: (index % 4) + 1,
    displayText: `fixture-${index}`,
    firstCopiedAt: copiedAt - 1_000,
    id: `perf-${index.toString().padStart(3, "0")}`,
    lastCopiedAt: copiedAt,
    sourceApp: null,
  };
}

function createMixedText(index) {
  if (index % 97 === 0) {
    return {
      text: "-----BEGIN PRIVATE KEY-----\nsynthetic test marker " + index,
      secretType: "pemPrivateKey",
      secretDetectorVersion: 1,
    };
  }
  if (index % 11 === 0) {
    return {
      text: JSON.stringify({
        sample: index,
        payload: "检索 ::user_id /synthetic/build/report.json\n".repeat(256),
      }),
    };
  }
  return { text: `检索 fixture ${index} ::user_id /synthetic/build/report.json` };
}

function summarizeFixture(history, historyBytes, settingsBytes, imagePaths) {
  const entries = { text: 0, files: 0, image: 0 };
  const textSizes = [];
  for (const entry of history) {
    entries[entry.kind] += 1;
    if (entry.kind === "text") textSizes.push(Buffer.byteLength(entry.text));
  }
  textSizes.sort((left, right) => left - right);
  const sizeAt = (percentile) => textSizes[Math.max(0, Math.ceil(textSizes.length * percentile) - 1)] ?? 0;
  const uniqueImageAssets = imagePaths.length;
  const imageBytes = TINY_PNG.byteLength * uniqueImageAssets;
  return {
    entries,
    textBytes: { min: sizeAt(0), median: sizeAt(0.5), p95: sizeAt(0.95), max: sizeAt(1) },
    uniqueImageAssets,
    imageBytes,
    historyBytes,
    settingsBytes,
    totalBytes: historyBytes + settingsBytes + imageBytes,
  };
}

export async function createPerformanceFixture({
  count = DEFAULT_FIXTURE_SIZE,
  outputDir,
  profile = "standard",
} = {}) {
  if (profile !== "standard" && profile !== "mixed-v1") {
    throw new Error(`unknown performance fixture profile: ${profile}`);
  }
  const mixed = profile === "mixed-v1";
  const maxCount = mixed ? MAX_STRESS_FIXTURE_SIZE : MAX_FIXTURE_SIZE;
  if (!Number.isInteger(count) || count < MIN_FIXTURE_SIZE || count > maxCount) {
    throw new Error(`fixture count must be an integer between 0 and ${maxCount}`);
  }

  const fixtureRoot = assertTemporaryOutput(
    outputDir ?? await mkdtemp(path.join(tmpdir(), "mclip-performance-")),
  );
  const imageDir = path.join(fixtureRoot, "history-assets", "images");
  await mkdir(imageDir, { recursive: true });

  const imagePaths = [];
  for (let index = 0; index < 10; index += 1) {
    const imagePath = path.join(imageDir, `fixture-${index}.png`);
    await writeFile(imagePath, TINY_PNG);
    imagePaths.push(imagePath);
  }

  const history = Array.from({ length: count }, (_, index) => {
    const common = createCommon(index);
    const variant = mixed ? (index % 10 === 1 ? 1 : index % 10 === 2 ? 2 : 0) : index % 3;
    switch (variant) {
      case 1:
        return {
          ...common,
          displayText: `fixture-${index}.txt`,
          filePaths: [path.join(fixtureRoot, "files", `fixture-${index}.txt`)],
          kind: "files",
        };
      case 2:
        return {
          ...common,
          byteSize: TINY_PNG.byteLength,
          contentHash: `fixture-image-${index % imagePaths.length}`,
          height: 1,
          imagePath: imagePaths[index % imagePaths.length],
          kind: "image",
          width: 1,
        };
      default:
        return {
          ...common,
          kind: "text",
          ...(mixed ? createMixedText(index) : { text: `mclip performance fixture ${index}` }),
        };
    }
  });

  const settings = {
    appearanceTheme: "system",
    autoPaste: false,
    enabledHistoryTypes: { files: true, image: true, text: true },
    historyGroupItemCount: 10,
    language: "system",
    launchAtLogin: false,
    mainWindowItemCount: Math.min(10, Math.max(5, count || 10)),
    maxHistoryCount: Math.min(MAX_FIXTURE_SIZE, Math.max(10, count || 10)),
    menuBarIconStyle: "light",
    showHistoryItemNumbers: true,
    showMainWindowBrand: true,
  };

  const historyJson = `${JSON.stringify(history, null, 2)}\n`;
  const settingsJson = `${JSON.stringify(settings, null, 2)}\n`;
  await Promise.all([
    writeFile(path.join(fixtureRoot, "history.json"), historyJson),
    writeFile(path.join(fixtureRoot, "settings.json"), settingsJson),
  ]);

  const summary = summarizeFixture(history, Buffer.byteLength(historyJson), Buffer.byteLength(settingsJson), imagePaths);
  return { count, fixtureRoot, history, settings, profile, summary };
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--count") {
      options.count = Number(argv[index + 1]);
      index += 1;
    } else if (argv[index] === "--output") {
      options.outputDir = argv[index + 1];
      index += 1;
    } else if (argv[index] === "--profile") {
      options.profile = argv[index + 1];
      index += 1;
    }
  }
  return options;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const fixture = await createPerformanceFixture(parseArguments(process.argv.slice(2)));
  const { count, fixtureRoot, profile, summary } = fixture;
  process.stdout.write(`${JSON.stringify({ count, fixtureRoot, profile, summary })}\n`);
}
