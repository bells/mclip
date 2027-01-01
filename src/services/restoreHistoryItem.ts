import {
  copyTextToClipboard,
  hideHistoryPreviewWindow,
  pasteClipboard,
  copyHistoryItem,
} from "./ipc/commands";
import {
  notifyHistoryPreviewSelectionCancelled,
  notifyHistoryPreviewSelectionStarted,
  reportHistoryFailure,
  type HistoryFailure,
} from "./ipc/events";
import { hideMainWindow } from "./ipc/windows";

type RestoreOptions = {
  autoPaste: boolean;
  cancelDismissal: () => void;
  dismissPreview: () => Promise<void>;
  hideMain: () => Promise<void>;
  writeClipboard: () => Promise<void>;
  // 失败通知默认发到主窗口；收起步骤关闭的不是主窗口时，由调用方决定在哪个窗口提示。
  reportFailure?: (code: HistoryFailure) => void;
};

// 选中条目、复制路径与查看器复制共用的粘贴管线，收起与写入剪贴板的动作由调用方决定。
export async function restoreHistoryItem(options: RestoreOptions) {
  const reportFailure = options.reportFailure ?? ((code: HistoryFailure) => reportHistoryFailure(code));
  let stage: HistoryFailure = "copyFailed";
  try {
    await options.dismissPreview();
    await options.writeClipboard();
    stage = "hideFailed";
    await options.hideMain();
    if (options.autoPaste) {
      stage = "pasteFailed";
      await pasteClipboard();
    }
  } catch (error) {
    if (stage !== "pasteFailed") options.cancelDismissal();
    reportFailure(stage === "copyFailed" && error === "itemMissing" ? "itemMissing" : stage);
  }
}

function notifySelectionCancelled() {
  void notifyHistoryPreviewSelectionCancelled().catch(() => {
    console.error("previewSelectionCancellationFailed");
  });
}

// preview 家族窗口（单条详情与分组 hover 详情）共用的收尾配置：先让主窗口进入
// 选择收起态再隐藏 preview，避免隐藏过程中 hover 重新拉起预览。
export function restoreHistoryItemFromPreview(options: {
  autoPaste: boolean;
  writeClipboard: () => Promise<void>;
}) {
  return restoreHistoryItem({
    autoPaste: options.autoPaste,
    cancelDismissal: notifySelectionCancelled,
    dismissPreview: async () => {
      await notifyHistoryPreviewSelectionStarted();
      await hideHistoryPreviewWindow();
    },
    hideMain: hideMainWindow,
    writeClipboard: options.writeClipboard,
  });
}

// 图片查看器内「复制」：以关闭查看器替代 preview 收起（close_image_viewer 已恢复主窗口层级并原位
// 显示主窗口），其余阶段与选中图片条目一致。主窗口收到 main-window-shown 会重置收起态，所以收起态
// 必须在关闭之后才进入，否则隐藏主窗口的瞬间 hover 会重新拉起预览。
// 查看器关闭后它已不可见，后续阶段的失败改在主窗口提示；只有关闭本身失败时才留在查看器提示。
export function copyHistoryItemFromImageViewer(options: {
  autoPaste: boolean;
  closeViewer: () => Promise<void>;
  id: string;
}) {
  let viewerClosed = false;
  return restoreHistoryItem({
    autoPaste: options.autoPaste,
    cancelDismissal: () => {
      if (viewerClosed) notifySelectionCancelled();
    },
    dismissPreview: async () => {
      await options.closeViewer();
      viewerClosed = true;
      await notifyHistoryPreviewSelectionStarted();
    },
    hideMain: hideMainWindow,
    reportFailure: (code) => reportHistoryFailure(code, viewerClosed ? "main" : "image-viewer"),
    writeClipboard: () => copyHistoryItem(options.id),
  });
}

// 路径按纯文本绝对路径写入：不加引号、不做 `file://` 包装，
// 否则采集侧的内容策略会把纯 `file://` 行重新记录为文件历史。
function filePathsClipboardText(filePaths: readonly string[]): string {
  return filePaths.join("\n");
}

export function copyHistoryFilePathsFromPreview(options: {
  autoPaste: boolean;
  filePaths: readonly string[];
}) {
  return restoreHistoryItemFromPreview({
    autoPaste: options.autoPaste,
    writeClipboard: () => copyTextToClipboard(filePathsClipboardText(options.filePaths)),
  });
}
