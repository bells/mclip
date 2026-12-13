import { copyHistoryItem, pasteClipboard } from "./ipc/commands";
import { reportHistoryFailure, type HistoryFailure } from "./ipc/events";

type RestoreOptions = {
  id: string;
  autoPaste: boolean;
  dismissPreview: () => Promise<void>;
  hideMain: () => Promise<void>;
  cancelDismissal: () => void;
};

export async function restoreHistoryItem(options: RestoreOptions) {
  let stage: HistoryFailure = "copyFailed";
  try {
    await options.dismissPreview();
    await copyHistoryItem(options.id);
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
