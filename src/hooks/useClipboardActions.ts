import type { Dispatch, SetStateAction } from "react";

import {
  clearHistory as clearHistoryCommand,
  clearHistoryKeepPinned,
  copyHistoryItem,
  deleteHistoryItem as deleteHistoryItemCommand,
  quitApp,
  showAboutWindow,
  showPreferencesWindow,
} from "../services/ipc/commands";
import { reportHistoryFailure } from "../services/ipc/events";
import { restoreHistoryItem } from "../services/restoreHistoryItem";
import { hideCurrentWindow } from "../services/ipc/windows";
import type { AppSettings, HistoryChange, HistoryListItem } from "../types";
import { shouldAutoPasteAfterHistorySelection } from "../utils/selectionBehavior";

type UseClipboardActionsArgs = {
  applyHistoryChange: (change: HistoryChange | null) => void;
  beginSelectionPreviewDismissal: () => void;
  clearPreviewState: () => void;
  clearSearchQueryAfterHistorySelection: () => void;
  hidePreviewWindow: () => Promise<void>;
  resetSelectionPreviewDismissal: () => void;
  selectedHistoryIndex: number;
  setSelectedHistoryIndex: Dispatch<SetStateAction<number>>;
  settings: AppSettings;
  visibleHistory: HistoryListItem[];
};

type UseClipboardActionsResult = {
  clearHistory: (keepPinned?: boolean) => Promise<void>;
  deleteHistoryItem: (id: string) => Promise<void>;
  hideWindow: () => Promise<void>;
  openAboutDialog: () => Promise<void>;
  openPreferencesDialog: () => Promise<void>;
  quit: () => Promise<void>;
  selectHighlightedHistoryItem: (copyOnly?: boolean) => Promise<void>;
  selectHistoryItem: (id: string, copyOnly?: boolean) => Promise<void>;
};

export function useClipboardActions({
  applyHistoryChange,
  beginSelectionPreviewDismissal,
  clearPreviewState,
  clearSearchQueryAfterHistorySelection,
  hidePreviewWindow,
  resetSelectionPreviewDismissal,
  selectedHistoryIndex,
  setSelectedHistoryIndex,
  settings,
  visibleHistory,
}: UseClipboardActionsArgs): UseClipboardActionsResult {
  const openAboutDialog = async () => {
    try {
      clearPreviewState();
      await hidePreviewWindow();
      await showAboutWindow();
    } catch (error) {
      console.error("打开关于窗口失败:", error);
    }
  };

  const openPreferencesDialog = async () => {
    try {
      clearPreviewState();
      await hidePreviewWindow();
      await showPreferencesWindow();
    } catch (error) {
      console.error("打开偏好设置窗口失败:", error);
    }
  };

  const selectHistoryItem = (id: string, copyOnly = false) =>
    restoreHistoryItem({
      autoPaste: shouldAutoPasteAfterHistorySelection(settings, copyOnly),
      cancelDismissal: resetSelectionPreviewDismissal,
      dismissPreview: () => {
        beginSelectionPreviewDismissal();
        return hidePreviewWindow();
      },
      hideMain: () => {
        clearSearchQueryAfterHistorySelection();
        return hideCurrentWindow();
      },
      writeClipboard: () => copyHistoryItem(id),
    });

  const clearHistory = async (keepPinned = false) => {
    try {
      applyHistoryChange(
        await (keepPinned ? clearHistoryKeepPinned() : clearHistoryCommand()),
      );
      clearPreviewState();
      setSelectedHistoryIndex(-1);
    } catch {
      reportHistoryFailure("clearFailed");
    }
  };

  const deleteHistoryItem = async (id: string) => {
    try {
      clearPreviewState();
      await hidePreviewWindow();

      applyHistoryChange(await deleteHistoryItemCommand(id));
    } catch {
      reportHistoryFailure("deleteFailed");
    }
  };

  const quit = async () => {
    try {
      await quitApp();
    } catch (error) {
      console.error("退出应用失败:", error);
    }
  };

  const hideWindow = async () => {
    try {
      clearPreviewState();
      await hidePreviewWindow();
      await hideCurrentWindow();
    } catch (error) {
      console.error("隐藏主窗口失败:", error);
    }
  };

  const selectHighlightedHistoryItem = async (copyOnly = false) => {
    if (selectedHistoryIndex < 0) {
      return;
    }

    const selectedItem = visibleHistory[selectedHistoryIndex];

    if (selectedItem) {
      await selectHistoryItem(selectedItem.id, copyOnly);
    }
  };

  return {
    clearHistory,
    deleteHistoryItem,
    hideWindow,
    openAboutDialog,
    openPreferencesDialog,
    quit,
    selectHighlightedHistoryItem,
    selectHistoryItem,
  };
}
