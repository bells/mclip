// 历史选择后的附加行为。保持纯函数，方便在不启动 Tauri 的情况下测试。

export function shouldAutoPasteAfterHistorySelection(settings: { autoPaste: boolean }, copyOnly = false) {
  return settings.autoPaste && !copyOnly;
}

export function shouldAutoPasteAfterHistoryPreviewSelection(
  preview: { autoPaste: boolean } | null,
  copyOnly = false,
) {
  return !!preview && shouldAutoPasteAfterHistorySelection(preview, copyOnly);
}
