import {
  copyTextToClipboard,
  hideHistoryPreviewWindow,
  pasteClipboard,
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
};

// 选中条目与「复制路径」共用的粘贴管线，写入剪贴板的动作由调用方决定。
export async function restoreHistoryItem(options: RestoreOptions) {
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
    reportHistoryFailure(stage === "copyFailed" && error === "itemMissing" ? "itemMissing" : stage);
  }
}

// preview 家族窗口（单条详情与分组 hover 详情）共用的收尾配置：先让主窗口进入
// 选择收起态再隐藏 preview，避免隐藏过程中 hover 重新拉起预览。
export function restoreHistoryItemFromPreview(options: {
  autoPaste: boolean;
  writeClipboard: () => Promise<void>;
}) {
  return restoreHistoryItem({
    autoPaste: options.autoPaste,
    cancelDismissal: () => {
      void notifyHistoryPreviewSelectionCancelled().catch(() => {
        console.error("previewSelectionCancellationFailed");
      });
    },
    dismissPreview: async () => {
      await notifyHistoryPreviewSelectionStarted();
      await hideHistoryPreviewWindow();
    },
    hideMain: hideMainWindow,
    writeClipboard: options.writeClipboard,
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
