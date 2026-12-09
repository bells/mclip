import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("desktop branding preserves the existing Windows upgrade and app identity", async () => {
  const config = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"));

  assert.equal(config.productName, "MClip");
  assert.equal(config.app.windows[0].title, "MClip");
  assert.equal(config.identifier, "com.watson.mclip");
  assert.equal(config.mainBinaryName, "mclip");
  assert.equal(config.bundle.windows.wix.upgradeCode, "579d5de4-190e-58f4-b781-415858d88b15");
});

test("NSIS stages a complete desktop shortcut before copying it to the desktop", async () => {
  const config = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"));
  const hooks = config.bundle.windows.nsis?.installerHooks;
  assert.ok(hooks, "the Windows bundle must load the shortcut hooks");
  const script = await readFile(`src-tauri/${hooks}`, "utf8");

  assert.match(script, /CreateShortcut "\$PLUGINSDIR\\\$\{PRODUCTNAME\}\.lnk" "\$INSTDIR\\\$\{MAINBINARYNAME\}\.exe"/);
  assert.match(script, /CopyFiles \/SILENT "\$PLUGINSDIR\\\$\{PRODUCTNAME\}\.lnk" "\$DESKTOP"/);
  assert.match(script, /IPersistFile::Load[^\r\n]*i\.r6'\r?\n[ \t]+\$\{If\} \$6 = 0/);
  assert.match(script, /!macro NSIS_HOOK_POSTINSTALL[\s\S]*IShellLinkDataList::GetFlags[\s\S]*!insertmacro MclipWriteDesktopShortcut/);
});
