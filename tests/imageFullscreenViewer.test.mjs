import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { readTranslationSources } from "./helpers/translations.mjs";
import ts from "typescript";

async function readSource(sourcePath) {
  return readFile(sourcePath, "utf8");
}

async function importTypeScriptModule(sourcePath) {
  const absoluteSourcePath = path.resolve(sourcePath);
  const source = await readFile(absoluteSourcePath, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: absoluteSourcePath,
  });
  const compiledPath = path.join(
    tmpdir(),
    `mclip-${path.basename(sourcePath, ".ts")}-${Date.now()}.mjs`,
  );

  await writeFile(compiledPath, output.outputText, "utf8");
  return import(pathToFileURL(compiledPath).href);
}

const { createImageReadPromiseRegistry, resolveImageDataUrl } = await importTypeScriptModule(
  "src/utils/imageDataUrl.ts",
);

test("image data URL loader reports success", async () => {
  const state = await resolveImageDataUrl(
    "/tmp/image.png",
    async () => "encoded",
    () => false,
  );

  assert.deepEqual(state, {
    src: "data:image/png;base64,encoded",
    status: "ready",
  });
});

test("image data URL loader suppresses cancelled completions", async () => {
  let resolveRead;
  let cancelled = false;
  const statePromise = resolveImageDataUrl(
    "/tmp/image.png",
    () => new Promise((resolve) => {
      resolveRead = resolve;
    }),
    () => cancelled,
  );

  cancelled = true;
  resolveRead("encoded");

  assert.equal(await statePromise, null);
});

test("image data URL loader reports failures without a broken source", async () => {
  const state = await resolveImageDataUrl(
    "/tmp/missing.png",
    async () => {
      throw new Error("missing");
    },
    () => false,
  );

  assert.deepEqual(state, { status: "error" });
});

test("same-WebView image consumers share one in-flight IPC read", async () => {
  const registry = createImageReadPromiseRegistry();
  let resolveRead;
  let readCount = 0;
  const readImageBase64 = () => {
    readCount += 1;
    return new Promise((resolve) => {
      resolveRead = resolve;
    });
  };

  const first = registry.read("/tmp/shared.png", readImageBase64);
  const second = registry.read("/tmp/shared.png", readImageBase64);
  assert.strictEqual(first, second);
  assert.equal(readCount, 1);
  assert.equal(registry.pendingCount(), 1);

  resolveRead("encoded");
  assert.deepEqual(await Promise.all([first, second]), ["encoded", "encoded"]);
  await Promise.resolve();
  assert.equal(registry.pendingCount(), 0);
});

test("cancelled image consumer does not cancel another shared consumer", async () => {
  const registry = createImageReadPromiseRegistry();
  let resolveRead;
  let firstCancelled = false;
  const readImageBase64 = (imagePath) =>
    registry.read(
      imagePath,
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
  const first = resolveImageDataUrl(
    "/tmp/shared.png",
    readImageBase64,
    () => firstCancelled,
  );
  const second = resolveImageDataUrl(
    "/tmp/shared.png",
    readImageBase64,
    () => false,
  );

  firstCancelled = true;
  resolveRead("encoded");

  assert.equal(await first, null);
  assert.deepEqual(await second, {
    src: "data:image/png;base64,encoded",
    status: "ready",
  });
  await Promise.resolve();
  assert.equal(registry.pendingCount(), 0);
});

test("image viewer window is routed, permitted, focusable, and windowed", async () => {
  const [
    routeSource,
    auxiliaryContractSource,
    windowSource,
    libSource,
    defaultCapability,
    desktopCapability,
  ] = await Promise.all([
    readSource("src/windowRoutes.ts"),
    readSource("src-tauri/src/auxiliary_window_contract.rs"),
    readSource("src-tauri/src/window.rs"),
    readSource("src-tauri/src/lib.rs"),
    readSource("src-tauri/capabilities/default.json"),
    readSource("src-tauri/capabilities/desktop.json"),
  ]);
  const config = JSON.parse(await readSource("src-tauri/tauri.conf.json"));
  assert.deepEqual(config.app.windows.map((windowConfig) => windowConfig.label ?? "main"), ["main"]);
  assert.match(auxiliaryContractSource, /label: "image-viewer"/);
  assert.match(auxiliaryContractSource, /width: 720\.0,[\s\S]*height: 520\.0/);
  assert.match(auxiliaryContractSource, /transparent: false,[\s\S]*focusable: true/);
  assert.match(auxiliaryContractSource, /resizable: true,[\s\S]*maximizable: true/);
  assert.match(auxiliaryContractSource, /minimizable: false/);
  assert.match(routeSource, /"image-viewer": \(\) => import\("\.\/components\/FullscreenImageViewer"\)/);
  assert.match(defaultCapability, /"image-viewer"/);
  assert.match(desktopCapability, /"image-viewer"/);
  assert.match(
    windowSource,
    /for label in \[PREVIEW_WINDOW_LABEL, PREVIEW_DETAIL_WINDOW_LABEL\]/,
  );
  assert.doesNotMatch(
    windowSource,
    /for label in \[[^\]]*IMAGE_VIEWER_WINDOW_LABEL[^\]]*\]/,
  );
  assert.match(libSource, /WindowEvent::CloseRequested/);
});

test("typed image viewer IPC carries the complete image history detail", async () => {
  const [typesSource, eventsSource, commandsSource, serviceSource] =
    await Promise.all([
      readSource("src/types.ts"),
      readSource("src/services/ipc/events.ts"),
      readSource("src/services/ipc/commands.ts"),
      readSource("src/services/imageViewer.ts"),
    ]);

  assert.match(typesSource, /export type ImageViewerPayload/);
  assert.match(
    typesSource,
    /ImageViewerPayload = \{[\s\S]*autoPaste: boolean;[\s\S]*item: Extract<HistoryListItem, \{ kind: "image" \}>/,
  );
  assert.match(typesSource, /export type ImageSaveOutcome = "saved" \| "cancelled"/);
  assert.match(
    typesSource,
    /"imageSaveUnavailable"\s*\|\s*"imageSaveBusy"\s*\|\s*"imageSaveFailed"\s*\|\s*"imageSourceMissing"/,
  );
  assert.match(eventsSource, /IMAGE_VIEWER_UPDATED_EVENT = "image-viewer-updated"/);
  assert.match(eventsSource, /listenToImageViewerUpdated/);
  assert.match(eventsSource, /"imageSaveFailed", "imageSourceMissing"/);
  assert.match(commandsSource, /invoke<void>\("show_image_viewer", \{ interactionId \}\)/);
  assert.match(commandsSource, /invoke<void>\("close_image_viewer"\)/);
  assert.match(commandsSource, /invoke<boolean>\("toggle_image_viewer_maximize"\)/);
  assert.match(commandsSource, /invoke<ImageSaveOutcome>\("save_image_viewer_item", \{ id \}\)/);
  assert.match(serviceSource, /toggleImageViewerMaximizeWindow/);
  assert.ok(
    serviceSource.indexOf('ensureAuxiliaryWindowReady("image-viewer")') <
      serviceSource.indexOf("updateImageViewerWindow(measuredPayload)"),
  );
  assert.ok(
    serviceSource.indexOf("notifyHistoryPreviewSelectionStarted") <
      serviceSource.indexOf("updateImageViewerWindow(measuredPayload)"),
  );
  assert.ok(
    serviceSource.indexOf("updateImageViewerWindow(measuredPayload)") <
      serviceSource.indexOf("showImageViewerWindow(performanceInteractionId)"),
  );
});

test("fullscreen actions are image-only in both detail shells", async () => {
  const [itemSource, detailSource, actionSource, iconSource] = await Promise.all([
    readSource("src/components/HistoryItemPreviewWindow.tsx"),
    readSource("src/components/HistoryPreviewDetailWindow.tsx"),
    readSource("src/components/HistoryDetailFullscreenButton.tsx"),
    readSource("src/components/UiIcons.tsx"),
  ]);

  assert.match(itemSource, /preview\.item\.kind === "image"/);
  assert.match(detailSource, /preview\.item\.kind === "image"/);
  assert.match(itemSource, /HistoryDetailFullscreenButton[\s\S]*HistoryDetailDeleteButton/);
  assert.match(detailSource, /HistoryDetailFullscreenButton[\s\S]*HistoryDetailDeleteButton/);
  assert.match(actionSource, /aria-label=\{label\}/);
  assert.match(actionSource, /title=\{label\}/);
  assert.match(iconSource, /export function ExpandIcon/);
  assert.match(iconSource, /m20 4-6\.5 6\.5/);
  assert.match(iconSource, /m4 20 6\.5-6\.5/);
  assert.match(detailSource, /openImageViewer\(\{[\s\S]*item: imageItem/);
  assert.match(itemSource, /onViewFullscreen/);
});

test("viewer reuses the complete history detail and keeps guarded window actions", async () => {
  const [viewerSource, panelSource, contentSource, stylesSource, i18nSource] = await Promise.all([
    readSource("src/components/FullscreenImageViewer.tsx"),
    readSource("src/components/HistoryDetailPanel.tsx"),
    readSource("src/components/HistoryPreviewDetailContent.tsx"),
    readSource("src/uiStyles.ts"),
    readTranslationSources(),
  ]);

  assert.match(viewerSource, /useApplyAppTheme\(payload\?\.appearanceTheme/);
  assert.match(viewerSource, /HistoryDetailPanel/);
  assert.match(viewerSource, /HistoryDetailDeleteButton/);
  assert.match(viewerSource, /item=\{payload\.item\}/);
  assert.match(viewerSource, /presentation="viewer"/);
  assert.match(viewerSource, /deleteHistoryItem\(payload\.item\.id\)/);
  assert.match(viewerSource, /setIsMaximized\(true\)/);
  assert.doesNotMatch(viewerSource, /useImageDataUrl/);
  assert.doesNotMatch(viewerSource, /imageViewerToolbar/);
  assert.match(viewerSource, /if \(event\.key === "Escape"\) \{[\s\S]*void requestClose\(\);/);
  assert.match(viewerSource, /event\.stopPropagation\(\)/);
  assert.match(viewerSource, /isClosingRef\.current/);
  assert.match(viewerSource, /toggleImageViewerMaximize/);
  assert.match(viewerSource, /const t = translations\.imageViewer;/);
  assert.match(viewerSource, /t\.restoreAriaLabel/);
  assert.match(viewerSource, /t\.maximizeAriaLabel/);
  assert.match(viewerSource, /window\.addEventListener\("keydown", handleKeyDown, true\)/);
  assert.match(viewerSource, /window\.removeEventListener\("keydown", handleKeyDown, true\)/);
  assert.match(panelSource, /presentation/);
  assert.match(contentSource, /presentation === "viewer"/);
  assert.match(stylesSource, /historyDetailImageViewer:[\s\S]*object-contain/);
  assert.match(stylesSource, /historyDetailImageViewerLoading:[\s\S]*animate-pulse/);
  assert.match(i18nSource, /viewImageFullscreenAriaLabel: "在图片查看器中打开"/);
  assert.match(i18nSource, /viewImageFullscreenAriaLabel: "Open in image viewer"/);
  assert.match(i18nSource, /maximizeAriaLabel: "最大化图片窗口"/);
  assert.match(i18nSource, /restoreAriaLabel: "恢复图片窗口"/);
  assert.match(i18nSource, /maximizeAriaLabel: "Maximize image window"/);
  assert.match(i18nSource, /restoreAriaLabel: "Restore image window"/);
});

test("native viewer toggles maximize without changing preview focus ownership", async () => {
  const [windowSource, libSource] = await Promise.all([
    readSource("src-tauri/src/window.rs"),
    readSource("src-tauri/src/lib.rs"),
  ]);

  assert.match(windowSource, /pub fn toggle_image_viewer_maximize/);
  assert.match(windowSource, /viewer\.is_maximized\(\)/);
  assert.match(windowSource, /viewer\.maximize\(\)/);
  assert.match(windowSource, /viewer\.unmaximize\(\)/);
  assert.doesNotMatch(windowSource, /set_simple_fullscreen\(true\)/);
  assert.match(
    windowSource,
    /for label in \[PREVIEW_WINDOW_LABEL, PREVIEW_DETAIL_WINDOW_LABEL\]/,
  );
  assert.match(libSource, /toggle_image_viewer_maximize/);
});

test("normal image details expose compact loading and error fallbacks only", async () => {
  const [contentSource, imageSource, stylesSource, i18nSource] = await Promise.all([
    readSource("src/components/HistoryPreviewDetailContent.tsx"),
    readSource("src/components/ImageThumb.tsx"),
    readSource("src/uiStyles.ts"),
    readTranslationSources(),
  ]);

  assert.match(imageSource, /loadingFallback\?: ReactNode/);
  assert.match(imageSource, /errorFallback\?: ReactNode/);
  assert.match(contentSource, /loadingFallback=/);
  assert.match(contentSource, /errorFallback=/);
  assert.match(stylesSource, /historyDetailImageLoading:/);
  assert.match(stylesSource, /historyDetailImageError:/);
  assert.match(i18nSource, /imageLoading:/);
  assert.match(i18nSource, /imageLoadError:/);
});

test("Rust viewer lifecycle opens maximized while preserving the main window", async () => {
  const [source, libSource] = await Promise.all([
    readSource("src-tauri/src/window.rs"),
    readSource("src-tauri/src/lib.rs"),
  ]);
  const showViewerSource = source.slice(
    source.indexOf("pub async fn show_image_viewer"),
    source.indexOf("pub fn close_image_viewer"),
  );
  const closeViewerSource = source.slice(
    source.indexOf("pub fn close_image_viewer"),
    source.indexOf("pub fn show_main_window"),
  );

  assert.match(source, /pub async fn show_image_viewer/);
  assert.match(source, /main_window[\s\S]*current_monitor\(\)/);
  assert.match(source, /fn set_image_viewer_windowed_frame/);
  assert.match(source, /IMAGE_VIEWER_DEFAULT_WIDTH: f64 = 720\.0/);
  assert.match(source, /IMAGE_VIEWER_DEFAULT_HEIGHT: f64 = 520\.0/);
  assert.match(source, /set_position\(Position::Physical\(PhysicalPosition::new\(x, y\)\)\)/);
  assert.match(source, /set_size\(Size::Physical\(PhysicalSize::new\(width, height\)\)\)/);
  assert.match(showViewerSource, /hide_history_preview_window\(app_handle\.clone\(\)\)\?/);
  assert.match(
    source,
    /pub fn hide_history_preview_window[\s\S]*hide_history_preview_detail_window\(app_handle\)/,
  );
  assert.doesNotMatch(showViewerSource, /hide_main_window/);
  assert.doesNotMatch(source, /set_simple_fullscreen\(true\)/);
  assert.ok(
    showViewerSource.indexOf("set_image_viewer_windowed_frame") <
      showViewerSource.indexOf("viewer.show()"),
  );
  assert.ok(
    showViewerSource.indexOf("viewer.show()") <
      showViewerSource.indexOf("viewer.maximize()"),
  );
  assert.match(
    showViewerSource,
    /set_main_window_always_on_top\(&app_handle, false\)/,
  );
  assert.match(
    source,
    /if let Err\(error\) = show_result[\s\S]*set_main_window_always_on_top\(&app_handle, true\)/,
  );
  assert.match(source, /#\[cfg\(target_os = "macos"\)\][\s\S]*fn reinforce_image_viewer_focus/);
  assert.match(source, /for delay_ms in \[50, 100, 200\]/);
  assert.match(source, /!viewer\.is_visible\(\)\.unwrap_or\(false\)/);
  assert.doesNotMatch(source, /viewer\.is_focused\(\)\.unwrap_or\(false\)/);
  assert.match(source, /fn focus_image_viewer/);
  assert.match(source, /viewer\.set_focus\(\)/);
  assert.match(
    source,
    /#\[cfg\(target_os = "macos"\)\][\s\S]*viewer[\s\S]*\.as_ref\(\)[\s\S]*\.set_focus\(\)/,
  );
  assert.match(source, /let _ = focus_image_viewer\(&viewer\)/);
  assert.match(showViewerSource, /reinforce_image_viewer_focus\(viewer\)/);
  assert.match(showViewerSource, /let was_maximized = viewer\.is_maximized\(\)/);
  assert.match(showViewerSource, /if !was_maximized[\s\S]*set_image_viewer_windowed_frame/);
  assert.doesNotMatch(showViewerSource, /set_focusable|set_decorations|set_shadow/);
  assert.match(source, /pub fn close_image_viewer/);
  assert.match(source, /IMAGE_VIEWER_CLOSE_IN_PROGRESS\.swap\(true, Ordering::AcqRel\)/);
  assert.doesNotMatch(closeViewerSource, /viewer\.unmaximize\(\)/);
  assert.match(
    source,
    /pub fn close_image_viewer[\s\S]*set_main_window_always_on_top\(&app_handle, true\)[\s\S]*show_main_window_in_place\(&app_handle\)/,
  );
  assert.match(source, /show_main_window_in_place\(&app_handle\)/);
  assert.match(
    source,
    /show_main_window_in_place[\s\S]*emit\(MAIN_WINDOW_SHOWN_EVENT, \(\)\)/,
  );
  assert.match(source, /pub fn is_image_viewer_visible/);
  assert.match(libSource, /should_hide_main_window_on_focus_loss/);
  assert.match(libSource, /is_image_viewer_visible\(window\.app_handle\(\)\)/);
  assert.match(
    libSource,
    /should_hide_main_window_on_focus_loss\([\s\S]*is_image_viewer_visible/,
  );
});

test("viewer copy reuses the selection pipeline and save-as stays behind a Rust command", async () => {
  const [
    viewerSource,
    restoreSource,
    exportSource,
    iconSource,
    stylesSource,
    itemSource,
    detailSource,
  ] = await Promise.all([
    readSource("src/components/FullscreenImageViewer.tsx"),
    readSource("src/services/restoreHistoryItem.ts"),
    readSource("src/utils/imageExport.ts"),
    readSource("src/components/UiIcons.tsx"),
    readSource("src/uiStyles.ts"),
    readSource("src/components/HistoryItemPreviewWindow.tsx"),
    readSource("src/components/HistoryPreviewDetailWindow.tsx"),
  ]);
  const previewSource = await readSource("src/components/HistoryPreviewWindow.tsx");

  // 查看器 payload 携带 autoPaste：三处 openImageViewer 调用都从 preview payload 透传。
  assert.match(previewSource, /openImageViewer\(\{[\s\S]*autoPaste: currentPreview\.autoPaste/);
  assert.match(previewSource, /openImageViewer\(\{[\s\S]*autoPaste: preview\.autoPaste/);
  assert.match(detailSource, /openImageViewer\(\{[\s\S]*autoPaste: preview\.autoPaste/);
  assert.doesNotMatch(itemSource, /openImageViewer/);

  // 复制：与列表选中同一管线，关闭步骤由组件提供并清空 payload。
  assert.match(viewerSource, /copyHistoryItemFromImageViewer/);
  assert.match(viewerSource, /closeViewer: closeViewerWindow/);
  assert.match(viewerSource, /shouldAutoPasteAfterHistorySelection\(payload, copyOnly\)/);
  assert.match(viewerSource, /requestCopy\(event\.shiftKey\)/);
  assert.match(viewerSource, /const requestCopy = useCallback\(async \(copyOnly: boolean\)/);
  assert.match(viewerSource, /await closeImageViewer\(\);[\s\S]*applyPayload\(null\)/);
  assert.match(restoreSource, /copyHistoryItemFromImageViewer/);
  assert.match(restoreSource, /writeClipboard: \(\) => copyHistoryItem\(options\.id\)/);
  assert.match(restoreSource, /reportFailure\?: \(code: HistoryFailure\) => void/);
  assert.match(
    restoreSource,
    /options\.reportFailure \?\? \(\(code: HistoryFailure\) => reportHistoryFailure\(code\)\)/,
  );
  // 查看器关闭后才进入收起态，且关闭后失败改在主窗口提示。
  assert.match(
    restoreSource,
    /await options\.closeViewer\(\);\s*viewerClosed = true;\s*await notifyHistoryPreviewSelectionStarted\(\);/,
  );
  assert.match(
    restoreSource,
    /reportHistoryFailure\(code, viewerClosed \? "main" : "image-viewer"\)/,
  );

  // 另存为：前端只调用命令并按 reason code 提示，不接触目标路径。
  assert.match(viewerSource, /await saveImageViewerItem\(payload\.item\.id\)/);
  assert.match(viewerSource, /const notice = getImageSaveFailureNotice\(error\)/);
  assert.match(viewerSource, /reportHistoryFailure\(notice, "image-viewer"\)/);
  // `role="dialog"` 是 ARIA 角色；这里禁止的是 dialog 插件与任何图片路径。
  assert.doesNotMatch(viewerSource, /plugin-dialog|filePath|imagePath|set_file_name|save_file/);
  assert.match(exportSource, /code === "imageSaveBusy"\) \{\s*return null;/);
  assert.match(exportSource, /code === "imageSourceMissing" \? "imageSourceMissing" : "imageSaveFailed"/);

  // 保存进行中：复制、另存为、最大化、删除、关闭全部禁用，置顶不受影响。
  assert.match(viewerSource, /const exportDisabled = isClosing \|\| isCopying \|\| isSaving \|\| isDeleting;/);
  assert.match(viewerSource, /aria-label=\{t\.copyAriaLabel\}[\s\S]*className=\{ui\.historyDetailExportButton\}[\s\S]*disabled=\{exportDisabled\}/);
  assert.match(viewerSource, /aria-label=\{t\.saveAriaLabel\}[\s\S]*className=\{ui\.historyDetailExportButton\}[\s\S]*disabled=\{exportDisabled\}/);
  assert.match(viewerSource, /disabled=\{isChangingSize \|\| isClosing \|\| isDeleting \|\| isSaving \|\| isCopying\}/);
  assert.match(viewerSource, /disabled=\{isDeleting \|\| isClosing \|\| isSaving \|\| isCopying\}/);
  assert.match(viewerSource, /disabled=\{isClosing \|\| isDeleting \|\| isPinPending \|\| isCopying\}/);
  // header 顺序：置顶 · 复制 · 另存为 · 最大化 · 删除 · 关闭。
  const header = viewerSource.slice(viewerSource.indexOf("headerAction={"));
  assert.ok(header.indexOf("HistoryPinButton") < header.indexOf("t.copyAriaLabel"));
  assert.ok(header.indexOf("t.copyAriaLabel") < header.indexOf("t.saveAriaLabel"));
  assert.ok(header.indexOf("t.saveAriaLabel") < header.indexOf("t.maximizeAriaLabel"));
  assert.ok(header.indexOf("t.maximizeAriaLabel") < header.indexOf("HistoryDetailDeleteButton"));
  assert.ok(header.indexOf("HistoryDetailDeleteButton") < header.indexOf("t.closeAriaLabel"));

  // 按钮宽度：六个动作为 size-7（12px 根字号下实测 21px）、间隔 gap-2（6px），共约 156px，远小于 720 宽的恢复帧。
  assert.match(stylesSource, /historyDetailActionButton =\s*`inline-flex size-7 shrink-0/);
  assert.match(stylesSource, /historyDetailExportButton:/);
  assert.match(stylesSource, /historyPreviewHeaderActions: "flex shrink-0 items-center gap-2"/);
  assert.ok(6 * 21 + 5 * 6 < 720 - 24);

  assert.match(iconSource, /export function CopyIcon/);
  assert.match(iconSource, /export function SaveIcon/);
});

test("save-as is a viewer-only Rust command whose destination comes from the native dialog", async () => {
  const [
    exportSource,
    libSource,
    cargoSource,
    defaultCapability,
    desktopCapability,
  ] = await Promise.all([
    readSource("src-tauri/src/image_export.rs"),
    readSource("src-tauri/src/lib.rs"),
    readSource("src-tauri/Cargo.toml"),
    readSource("src-tauri/capabilities/default.json"),
    readSource("src-tauri/capabilities/desktop.json"),
  ]);

  assert.match(libSource, /^mod image_export;/m);
  assert.match(libSource, /image_export::save_image_viewer_item,/);

  // 命令只接受 image-viewer 调用，并以原子标志拒绝并发对话框。
  assert.match(exportSource, /pub async fn save_image_viewer_item\(/);
  assert.match(exportSource, /ensure_image_viewer_window\(window\.label\(\)\)\?;/);
  assert.match(exportSource, /if label == IMAGE_VIEWER_WINDOW_LABEL/);
  assert.match(exportSource, /Err\("imageSaveUnavailable"\)/);
  assert.match(exportSource, /static SAVE_DIALOG_OPEN: AtomicBool = AtomicBool::new\(false\);/);
  assert.match(exportSource, /fn try_acquire_dialog\(flag: &AtomicBool\) -> Option<DialogGuard<'_>>/);
  assert.match(exportSource, /flag\.swap\(true, Ordering::AcqRel\)/);
  assert.match(exportSource, /try_acquire_dialog\(&SAVE_DIALOG_OPEN\)\.ok_or\("imageSaveBusy"\)\?/);
  assert.match(exportSource, /impl Drop for DialogGuard<'_>/);

  // 资源缺失在弹对话框之前失败；对话框在 spawn_blocking 中打开并以查看器为父窗口。
  assert.match(exportSource, /let source = resolve_image_source\(entry\)\?;/);
  assert.match(
    exportSource,
    /resolve_image_source\(entry\)\?;[\s\S]*blocking_save_file\(\)/,
  );
  assert.match(exportSource, /tauri::async_runtime::spawn_blocking\(move \|/);
  assert.match(exportSource, /\.set_parent\(&window\)/);
  assert.match(exportSource, /\.set_file_name\(file_name\.as_str\(\)\)/);
  assert.match(exportSource, /\.add_filter\("PNG", &\["png"\]\)/);
  assert.match(exportSource, /\.blocking_save_file\(\)/);
  assert.match(exportSource, /else \{\s*return Ok\(ImageSaveOutcome::Cancelled\);/);
  assert.match(exportSource, /std::fs::copy\(&source, destination\)/);

  // 默认文件名按本地时间生成，不新增时间库：unix 用 libc，Windows 用 GetLocalTime。
  assert.match(exportSource, /"MClip-\{:04\}\{:02\}\{:02\}-\{:02\}\{:02\}\{:02\}\.png"/);
  assert.match(exportSource, /#\[cfg\(unix\)\]\s*fn local_time_now\(\)/);
  assert.match(exportSource, /libc::localtime_r\(&seconds, &mut tm\)/);
  assert.match(exportSource, /#\[cfg\(windows\)\]\s*fn local_time_now\(\)/);
  assert.match(exportSource, /GetLocalTime\(&mut system_time\)/);
  assert.match(cargoSource, /\[target\.'cfg\(unix\)'\.dependencies\]\n(?:#[^\n]*\n)*libc = "0\.2"/);
  assert.match(cargoSource, /"Win32_System_SystemInformation"/);
  assert.doesNotMatch(cargoSource, /^chrono\s*=/m);

  // 日志只含 outcome 与 reason code：log_* 调用的实参里不出现路径或文件名。
  const logCalls = exportSource.match(/log_(?:info|error)\([\s\S]*?\),?\n/g) ?? [];
  assert.ok(logCalls.length >= 1);
  for (const call of logCalls) {
    assert.doesNotMatch(call, /destination|source|file_name|image_path|\{:\?\}/);
  }
  assert.match(exportSource, /Err\(code\) => log_error\(&app_handle, LOG_TARGET, code\)/);

  // 前端不获得 dialog 插件权限，两个 capability 文件不需要变更。
  assert.doesNotMatch(defaultCapability, /dialog/);
  assert.doesNotMatch(desktopCapability, /dialog/);
});

test("save-as failure notices distinguish a missing source from other failures", async () => {
  const { getImageSaveFailureNotice, parseImageSaveErrorCode } = await importTypeScriptModule(
    "src/utils/imageExport.ts",
  );
  assert.equal(getImageSaveFailureNotice("imageSourceMissing"), "imageSourceMissing");
  assert.equal(getImageSaveFailureNotice("imageSaveFailed"), "imageSaveFailed");
  assert.equal(getImageSaveFailureNotice("imageSaveUnavailable"), "imageSaveFailed");
  assert.equal(getImageSaveFailureNotice("private-path-or-unknown"), "imageSaveFailed");
  assert.equal(getImageSaveFailureNotice(new Error("imageSourceMissing")), "imageSourceMissing");
  assert.equal(getImageSaveFailureNotice({ code: "imageSaveFailed" }), "imageSaveFailed");
  assert.equal(getImageSaveFailureNotice(undefined), "imageSaveFailed");
  // 并发拒绝说明对话框已经打开，不提示。
  assert.equal(getImageSaveFailureNotice("imageSaveBusy"), null);
  assert.equal(parseImageSaveErrorCode("imageSaveBusy"), "imageSaveBusy");
  assert.equal(parseImageSaveErrorCode("copyFailed"), null);
});

test("viewer copy and save-as copy exists in three languages without promising the original bitmap", async () => {
  const i18nSource = await readTranslationSources();
  assert.match(i18nSource, /copyAriaLabel: "复制图片"/);
  assert.match(i18nSource, /saveAriaLabel: "另存为 PNG…"/);
  assert.match(i18nSource, /copyAriaLabel: "Copy image"/);
  assert.match(i18nSource, /saveAriaLabel: "Save as PNG…"/);
  assert.match(i18nSource, /copyAriaLabel: "画像をコピー"/);
  assert.match(i18nSource, /saveAriaLabel: "PNG で保存…"/);
  assert.match(i18nSource, /imageSaveFailed: "另存为失败，请重试。"/);
  assert.match(i18nSource, /imageSourceMissing: "图片文件已不存在，无法另存为。"/);
  assert.match(i18nSource, /imageSaveFailed: "Could not save the image\. Try again\."/);
  assert.match(i18nSource, /imageSourceMissing: "The image file is no longer available\."/);
  assert.match(i18nSource, /imageSaveFailed: "保存できませんでした。再試行してください。"/);
  assert.match(i18nSource, /imageSourceMissing: "画像ファイルが見つからないため、保存できません。"/);
  assert.match(i18nSource, /shortcutActionCopyImageViewer: "复制图片，遵循自动粘贴设置"/);
  assert.match(i18nSource, /shortcutActionCopyImageViewerCopyOnly: "仅复制图片，本次跳过自动粘贴"/);
  assert.match(i18nSource, /shortcutActionSaveImageViewer: "另存为 PNG"/);
  assert.match(i18nSource, /shortcutActionCopyImageViewer: "Copy the image, following Auto Paste"/);
  assert.match(i18nSource, /shortcutActionCopyImageViewerCopyOnly: "Copy the image only, skipping Auto Paste this once"/);
  assert.match(i18nSource, /shortcutActionSaveImageViewer: "Save the image as PNG"/);
  assert.match(i18nSource, /shortcutActionCopyImageViewer: "画像をコピー（自動貼り付け設定に従う）"/);
  assert.match(i18nSource, /shortcutActionSaveImageViewer: "画像を PNG で保存"/);
  // 保存的是应用已编码的 PNG：另存为文案不得承诺「原图」。
  const saveLabels = i18nSource.match(/saveAriaLabel: "[^"]*"/g) ?? [];
  assert.equal(saveLabels.length, 3);
  for (const label of saveLabels) {
    assert.doesNotMatch(label, /原图|原始|original/i);
  }
});
