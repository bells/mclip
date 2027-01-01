import { invoke } from "@tauri-apps/api/core";

import type {
  AppSettings,
  AuxiliaryWindowLabel,
  AutoPastePermissionStatus,
  CaptureStatus,
  CliInstallStatus,
  DesktopCapabilities,
  HistoryChange,
  HistoryEntry,
  HistoryPage,
  HistoryQuery,
  HistorySnapshot,
  ImageCacheStats,
  ImageSaveOutcome,
  SourceAppDetectionStatus,
  SourceApplicationOption,
  TextTransformAction,
  TextTransformRequest,
  TextTransformResult,
  UpdateCheckResult,
} from "../../types";
import { normalizeSensitiveHistoryRevealError } from "../../utils/sensitiveContent";

export function ensureAuxiliaryWindow(label: AuxiliaryWindowLabel) {
  return invoke<number>("ensure_auxiliary_window", { label });
}

export function markAuxiliaryWindowReady(generation: number) {
  return invoke<boolean>("mark_auxiliary_window_ready", { generation });
}

export type PreviewWindowSide = "left" | "right";

export type PreviewWindowPosition = {
  x: number;
  y: number;
  side: PreviewWindowSide;
};

export type PreviewFamilyPosition = {
  group: PreviewWindowPosition;
  detail: PreviewWindowPosition;
};

export type ProjectLinkTarget = "github" | "homepage" | "latestRelease";

export type WindowPointerPosition = {
  x: number;
  y: number;
};

export function getSettings() {
  return invoke<AppSettings>("get_settings");
}

export function pickIgnoredSourceApps() {
  return invoke<SourceApplicationOption[]>("pick_ignored_source_apps");
}

export function resolveIgnoredSourceApps(identifiers: string[]) {
  return invoke<SourceApplicationOption[]>("resolve_ignored_source_apps", { identifiers });
}

export function saveSettings(settings: AppSettings) {
  return invoke<AppSettings>("save_settings", { settings });
}

export function checkForUpdates() {
  return invoke<UpdateCheckResult>("check_for_updates");
}

export function getCliInstallStatus() {
  return invoke<CliInstallStatus>("get_cli_install_status");
}

export function installCli() {
  return invoke<CliInstallStatus>("install_cli");
}

export function getHistorySnapshot() {
  return invoke<HistorySnapshot>("get_history_snapshot");
}

export function getVisibleHistoryRevision() {
  return invoke<number | null>("get_visible_history_revision");
}

export function queryHistoryPage(query: HistoryQuery) {
  return invoke<HistoryPage>("query_history_page", { query });
}

export function getHistoryDetail(id: string, expectedRevision?: number) {
  return invoke<HistoryEntry | null>("get_history_detail", { id, expectedRevision });
}

export function getCaptureStatus() {
  return invoke<CaptureStatus>("get_capture_status");
}

export async function revealSensitiveHistoryText(id: string) {
  try {
    return await invoke<string>("reveal_sensitive_history_text", { id });
  } catch (error: unknown) {
    throw normalizeSensitiveHistoryRevealError(error);
  }
}

export function reclassifySensitiveHistory() {
  return invoke<HistoryChange | null>("reclassify_sensitive_history");
}

export function clearHistory() {
  return invoke<HistoryChange | null>("clear_history");
}

export function clearHistoryKeepPinned() {
  return invoke<HistoryChange | null>("clear_history_keep_pinned");
}

export function setHistoryItemPinned(id: string, isPinned: boolean) {
  return invoke<HistoryChange | null>("set_history_item_pinned", {
    id,
    isPinned,
  });
}

export function toggleHistoryItemPinned(id: string) {
  return invoke<HistoryChange | null>("toggle_history_item_pinned", { id });
}

export function deleteHistoryItem(id: string) {
  return invoke<HistoryChange | null>("delete_history_item", { id });
}

export function transformText(request: TextTransformRequest) {
  return invoke<TextTransformResult>("transform_text", { request });
}

export function getApplicableTextTransformActions(input: string) {
  return invoke<TextTransformAction[]>("get_applicable_text_transform_actions", {
    input,
  });
}

export function replaceHistoryText(id: string, text: string) {
  return invoke<HistoryChange | null>("replace_history_text", { id, text });
}

export function copyTextToClipboard(text: string) {
  return invoke<void>("copy_text_to_clipboard", { text });
}

export function adjustWindowHeight(itemCount: number, groupCount: number) {
  return invoke<void>("adjust_window_height", {
    groupCount,
    itemCount,
  });
}

export function adjustWindowHeightToContent(contentHeight: number) {
  return invoke<void>("adjust_window_height_to_content", {
    contentHeight,
  });
}

export function copyHistoryItem(id: string) {
  return invoke<void>("copy_history_item", { id });
}

export function pasteClipboard() {
  return invoke<void>("paste_current_clipboard");
}

export function openAutoPastePermissionSettings() {
  return invoke<void>("open_auto_paste_permission_settings");
}

export function getAutoPastePermissionStatus() {
  return invoke<AutoPastePermissionStatus>(
    "get_auto_paste_permission_status",
  );
}

export function getSourceAppDetectionStatus() {
  return invoke<SourceAppDetectionStatus>("get_source_app_detection_status");
}

export function getDesktopCapabilities() {
  return invoke<DesktopCapabilities>("get_desktop_capabilities");
}

export function getImageBase64(path: string) {
  return invoke<string>("get_image_base64", { path });
}

export function getImageCacheStats() {
  return invoke<ImageCacheStats>("get_image_cache_stats");
}

export function showHistoryPreviewWindow(
  anchorTop: number,
  previewHeight: number,
  previewWidth: number,
  requiredPreviewWidth = previewWidth,
  interactionId: string | null = null,
) {
  return invoke<PreviewWindowPosition>("show_history_preview_window", {
    anchorTop,
    previewHeight,
    previewWidth,
    requiredPreviewWidth,
    interactionId,
  });
}

export function resizeHistoryDetailWindow(previewHeight: number) {
  return invoke<PreviewWindowPosition>("resize_history_detail_window", { previewHeight });
}

export function resizeHistoryPreviewWindow(previewHeight: number) {
  return invoke<PreviewWindowPosition>("resize_history_preview_window", {
    previewHeight,
  });
}

export function hideHistoryPreviewWindow() {
  return invoke<void>("hide_history_preview_window");
}

export function hideHistoryPreviewDetailWindow() {
  return invoke<void>("hide_history_preview_detail_window");
}

export function showImageViewerWindow(interactionId: string | null = null) {
  return invoke<void>("show_image_viewer", { interactionId });
}

export function closeImageViewerWindow() {
  return invoke<void>("close_image_viewer");
}

export function toggleImageViewerMaximizeWindow() {
  return invoke<boolean>("toggle_image_viewer_maximize");
}

// 目标路径只来自 Rust 弹出的原生保存对话框；前端只收到 saved / cancelled 或稳定 reason code。
export function saveImageViewerItem(id: string) {
  return invoke<ImageSaveOutcome>("save_image_viewer_item", { id });
}

export function showHistoryPreviewDetailWindow(
  detailAnchorTop: number,
  detailHeight: number,
  detailWidth: number,
  interactionId: string | null = null,
) {
  return invoke<PreviewFamilyPosition>("show_history_preview_detail_window", {
    detailAnchorTop,
    detailHeight,
    detailWidth,
    interactionId,
  });
}

export function showAboutWindow() {
  return invoke<void>("show_about_window");
}

export function showPreferencesWindow() {
  return invoke<void>("show_preferences_window");
}

export function showQuickActionWindow() {
  return invoke<void>("show_quick_action_window");
}

export function openLogsDir() {
  return invoke<void>("open_logs_dir");
}

export function copyDiagnosticReport() {
  return invoke<void>("copy_diagnostic_report");
}

export function openIssueReport() {
  return invoke<void>("open_issue_report");
}

export function openProjectLink(target: ProjectLinkTarget) {
  return invoke<void>("open_project_link", { target });
}

export function writeClientLog(
  level: "info" | "warn" | "error",
  message: string,
  context?: string,
) {
  return invoke<void>("write_client_log", {
    context,
    level,
    message,
  });
}

export function isPointerOverHistoryPreviewWindow() {
  return invoke<boolean>("is_pointer_over_history_preview_window");
}

export function getHistoryPreviewPointerPosition() {
  return invoke<WindowPointerPosition | null>(
    "get_history_preview_pointer_position",
  );
}

export function quitApp() {
  return invoke<void>("quit_app");
}
