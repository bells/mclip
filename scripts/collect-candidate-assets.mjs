import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const build = path.resolve("src-tauri/target/release");
const output = path.resolve(process.env.CANDIDATE_OUTPUT_DIR ?? "candidate-assets");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const { productName } = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"));
const bundlePrefix = `${productName.toLowerCase()}_${version}_`;
const platform = process.env.CANDIDATE_PLATFORM;
const platforms = {
  "macos-arm64": { bundles: [["dmg", ".dmg"]], cli: "mclip-cli-darwin-arm64" },
  "windows-x64": { bundles: [["msi", ".msi"], ["nsis", ".exe"]], cli: "mclip-cli-windows-x64.exe" },
  "linux-x64": { bundles: [["deb", ".deb"], ["appimage", ".AppImage"]], cli: "mclip-cli-linux-x64" },
};
if (!Object.hasOwn(platforms, platform)) throw new Error("Unsupported candidate platform");
const { bundles, cli } = platforms[platform];
const binary = path.join(build, process.platform === "win32" ? "mclip-cli.exe" : "mclip-cli");
const observed = execFileSync(binary, ["--version"], { encoding: "utf8", timeout: 5_000 }).trim();
if (observed !== `mclip-cli ${version}`) throw new Error(`Unexpected CLI version: ${observed}`);

const packages = [];
for (const [folder, extension] of bundles) {
  const source = path.join(build, "bundle", folder);
  const matching = (await readdir(source)).filter(
    (name) => name.toLowerCase().startsWith(bundlePrefix) && name.endsWith(extension),
  );
  if (matching.length !== 1) throw new Error(`Expected one ${extension} package for ${version}`);
  packages.push({ name: matching[0], source: path.join(source, matching[0]) });
}

await mkdir(output, { recursive: true });
for (const { name, source } of [...packages, { name: cli, source: binary }]) {
  const destination = path.join(output, name);
  if ((await stat(source)).size === 0) throw new Error(`Empty candidate asset: ${name}`);
  await copyFile(source, destination);
  const checksum = createHash("sha256").update(await readFile(destination)).digest("hex");
  await writeFile(`${destination}.sha256`, `${checksum}  ${name}\n`);
}
await writeFile(path.join(output, "build.json"), JSON.stringify({
  platform,
  version,
  commit: process.env.GITHUB_SHA ?? null,
  storage: "sqlite-history",
}, null, 2) + "\n");
