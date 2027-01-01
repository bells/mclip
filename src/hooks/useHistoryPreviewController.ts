import { createListenerScope } from "../services/ipc/listenerScope";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  GROUP_PREVIEW_WIDTH,
  GROUP_PREVIEW_WITH_DETAIL_WIDTH,
  ITEM_PREVIEW_WIDTH,
} from "../constants";
import {
  getHistoryDetail,
  hideHistoryPreviewWindow,
  queryHistoryPage,
  isPointerOverHistoryPreviewWindow,
  resizeHistoryPreviewWindow,
  showHistoryPreviewWindow,
  type PreviewWindowSide,
} from "../services/ipc/commands";
import {
  listenToHistoryPreviewCloseRequested,
  listenToHistoryPreviewMeasured,
  listenToHistoryPreviewPlacementUpdated,
  listenToHistoryPreviewPointerEntered,
  listenToHistoryPreviewSelectionCancelled,
  listenToHistoryPreviewSelectionStarted,
  listenToMainWindowShown,
  listenToPreferencesOpening,
  updateHistoryPreviewConnectorRow,
  updateHistoryPreviewWindow,
} from "../services/ipc/events";
import type { AppSettings, HistoryGroupInfo, HistoryListItem } from "../types";
import { parseHistoryQuery, toHistoryListItems } from "../utils/historyQuery";
import { normalizeHighlightQuery } from "../utils/searchHighlight";
import { createPerformanceInteractionId } from "../services/performance";
import { ensureAuxiliaryWindowReady } from "../services/auxiliaryWindows";
import {
  getGroupPreviewAnchorTop,
  getGroupPreviewHeight,
  getItemPreviewAnchorTop,
  getItemPreviewHeight,
  observePreviewRowCenter,
  shouldApplyMeasuredPreviewHeight,
} from "../utils/preview";
import {
  beginPreviewOpenRequest,
  cancelPreviewOpenRequests,
  canCompletePreviewOpenRequest,
  canStartPreviewOpenRequest,
  createPreviewDismissalState,
  dismissPreviewForSelection,
  resetPreviewSelectionDismissal,
} from "../utils/previewDismissal";

const PREVIEW_CLOSE_DELAY_MS = 500;

type UseHistoryPreviewControllerArgs = {
  visibleHistory: HistoryListItem[];
  searchQuery: string;
  historyGroups: HistoryGroupInfo[];
  historyRevision: number;
  onMainWindowShown: () => void;
  settings: AppSettings;
};

type UseHistoryPreviewControllerResult = {
  beginSelectionPreviewDismissal: () => void;
  clearPreviewState: () => void;
  closeHistoryGroupPreview: () => void;
  hidePreviewWindow: () => Promise<void>;
  openHistoryGroupPreview: (groupIndex: number, anchorRow: HTMLElement) => void;
  openHistoryItemPreview: (item: HistoryListItem, anchorRow: HTMLElement) => void;
  previewHistoryGroupIndex: number | null;
  previewWindowSide: PreviewWindowSide | null;
  resetSelectionPreviewDismissal: () => void;
  scheduleHistoryGroupPreviewClose: () => void;
};

export function useHistoryPreviewController({
  visibleHistory,
  searchQuery,
  historyGroups,
  historyRevision,
  onMainWindowShown,
  settings,
}: UseHistoryPreviewControllerArgs): UseHistoryPreviewControllerResult {
  const [previewHistoryGroupIndex, setPreviewHistoryGroupIndex] =
    useState<number | null>(null);
  const [previewHistoryItemId, setPreviewHistoryItemId] = useState<string | null>(null);
  const [previewAnchorRow, setPreviewAnchorRow] = useState<HTMLElement | null>(null);
  const [previewWindowSide, setPreviewWindowSide] =
    useState<PreviewWindowSide | null>(null);
  const [measuredGroupPreview, setMeasuredGroupPreview] = useState<{
    groupIndex: number;
    height: number;
  } | null>(null);
  const previewCloseTimerRef = useRef<number | null>(null);
  const previewDismissalStateRef = useRef(createPreviewDismissalState());
  const activePreviewTargetRef = useRef<string | null>(null);
  const onMainWindowShownRef = useRef(onMainWindowShown);

  const previewHistoryItem = useMemo(
    () =>
      previewHistoryItemId === null
        ? null
        : visibleHistory.find((item) => item.id === previewHistoryItemId) ?? null,
    [visibleHistory, previewHistoryItemId],
  );

  function clearScheduledPreviewClose() {
    if (previewCloseTimerRef.current !== null) {
      window.clearTimeout(previewCloseTimerRef.current);
      previewCloseTimerRef.current = null;
    }
  }

  function cancelPendingPreviewOpenRequests() {
    previewDismissalStateRef.current = cancelPreviewOpenRequests(
      previewDismissalStateRef.current,
    );
  }

  function clearPreviewState() {
    cancelPendingPreviewOpenRequests();
    clearScheduledPreviewClose();
    activePreviewTargetRef.current = null;
    setPreviewHistoryGroupIndex(null);
    setPreviewHistoryItemId(null);
    setPreviewAnchorRow(null);
    setPreviewWindowSide(null);
    setMeasuredGroupPreview(null);
  }

  function beginSelectionPreviewDismissal() {
    previewDismissalStateRef.current = dismissPreviewForSelection(
      previewDismissalStateRef.current,
    );
    clearScheduledPreviewClose();
    activePreviewTargetRef.current = null;
    setPreviewHistoryGroupIndex(null);
    setPreviewHistoryItemId(null);
    setPreviewAnchorRow(null);
    setPreviewWindowSide(null);
    setMeasuredGroupPreview(null);
  }

  function resetSelectionPreviewDismissal() {
    previewDismissalStateRef.current = resetPreviewSelectionDismissal(
      previewDismissalStateRef.current,
    );
  }

  function preparePreviewTarget(target: string) {
    if (activePreviewTargetRef.current === target) {
      return;
    }

    activePreviewTargetRef.current = target;
    setPreviewWindowSide(null);
    setMeasuredGroupPreview(null);
  }

  function openHistoryGroupPreview(groupIndex: number, anchorRow: HTMLElement) {
    if (!canStartPreviewOpenRequest(previewDismissalStateRef.current)) {
      return;
    }

    clearScheduledPreviewClose();
    preparePreviewTarget(`group:${groupIndex}`);
    setPreviewHistoryGroupIndex(groupIndex);
    setPreviewHistoryItemId(null);
    setPreviewAnchorRow(anchorRow);
  }

  function openHistoryItemPreview(item: HistoryListItem, anchorRow: HTMLElement) {
    if (!canStartPreviewOpenRequest(previewDismissalStateRef.current)) {
      return;
    }

    clearScheduledPreviewClose();
    preparePreviewTarget(`item:${item.id}`);
    setPreviewHistoryGroupIndex(null);
    setPreviewHistoryItemId(item.id);
    setPreviewAnchorRow(anchorRow);
  }

  function closeHistoryGroupPreview() {
    clearPreviewState();
  }

  function scheduleHistoryGroupPreviewClose() {
    clearScheduledPreviewClose();
    previewCloseTimerRef.current = window.setTimeout(() => {
      previewCloseTimerRef.current = null;

      // Keep polling while the pointer stays inside the preview. This lets the
      // user inspect and click grouped items without the preview disappearing
      // under the cursor.
      void isPointerOverHistoryPreviewWindow()
        .then((isPointerOverPreview) => {
          if (isPointerOverPreview) {
            scheduleHistoryGroupPreviewClose();
            return;
          }

          closeHistoryGroupPreview();
        })
        .catch((error) => {
          console.error("检测历史分组预览鼠标位置失败:", error);
          closeHistoryGroupPreview();
        });
    }, PREVIEW_CLOSE_DELAY_MS);
  }

  useEffect(() => {
    onMainWindowShownRef.current = onMainWindowShown;
  }, [onMainWindowShown]);

  useEffect(() => {
    const scope = createListenerScope();
    scope.subscribe(listenToPreferencesOpening, () => clearPreviewState());
    scope.subscribe(listenToHistoryPreviewCloseRequested, () => {
      void isPointerOverHistoryPreviewWindow()
        .then((isPointerOverPreview) => {
          if (!scope.isActive()) return;
          if (isPointerOverPreview) {
            scheduleHistoryGroupPreviewClose();
            return;
          }

          closeHistoryGroupPreview();
        })
        .catch((error) => {
          if (!scope.isActive()) return;
          console.error("检测历史预览鼠标位置失败:", error);
          closeHistoryGroupPreview();
        });
    });

    scope.subscribe(listenToHistoryPreviewPointerEntered, () => {
      scheduleHistoryGroupPreviewClose();
    });

    scope.subscribe(listenToHistoryPreviewSelectionStarted, () => {
      beginSelectionPreviewDismissal();
      void hideHistoryPreviewWindow().catch((error) => {
        console.error("隐藏历史预览失败:", error);
      });
    });

    scope.subscribe(listenToHistoryPreviewSelectionCancelled, () => {
      resetSelectionPreviewDismissal();
    });

    scope.subscribe(listenToMainWindowShown, () => {
      resetSelectionPreviewDismissal();
      clearPreviewState();
      onMainWindowShownRef.current();
    });

    scope.subscribe(listenToHistoryPreviewMeasured, (measurement) => {
      setMeasuredGroupPreview((currentMeasurement) => {
        if (
          currentMeasurement?.groupIndex === measurement.groupIndex &&
          !shouldApplyMeasuredPreviewHeight(
            currentMeasurement.height,
            measurement.height,
          )
        ) {
          return currentMeasurement;
        }

        return measurement;
      });
    });

    scope.subscribe(listenToHistoryPreviewPlacementUpdated, (placement) => {
      setPreviewWindowSide(placement.side);
    });

    return scope.dispose;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledPreviewClose();
    };
  }, []);

  useEffect(() => {
    if (previewHistoryItemId !== null && !previewHistoryItem) {
      clearPreviewState();
    }
  }, [previewHistoryItem, previewHistoryItemId]);

  useEffect(() => {
    if (
      previewHistoryGroupIndex !== null &&
      previewHistoryGroupIndex >= historyGroups.length
    ) {
      clearPreviewState();
    }
  }, [historyGroups.length, previewHistoryGroupIndex]);

  useEffect(() => {
    let stopTrackingRow: (() => void) | undefined;
    const stopTracking = () => stopTrackingRow?.();
    // 搜索词随 payload 进入 preview 家族供独立窗口高亮；只多传一个已发给 Rust 的查询词。
    const highlight = normalizeHighlightQuery(searchQuery);
    const trackRow = (row: HTMLElement, interactionId: string) => {
      stopTrackingRow = observePreviewRowCenter(row, (centerY) => {
        void updateHistoryPreviewConnectorRow("preview", interactionId, centerY).catch(() => {
          console.error("更新预览来源行位置失败");
        });
      });
    };

    if (previewAnchorRow && previewHistoryItem) {
      if (!canStartPreviewOpenRequest(previewDismissalStateRef.current)) {
        return;
      }

      const request = beginPreviewOpenRequest(previewDismissalStateRef.current);
      const performanceInteractionId = createPerformanceInteractionId("preview");

      let detailItem: HistoryListItem | undefined;
      void Promise.all([
        ensureAuxiliaryWindowReady("preview"),
        getHistoryDetail(previewHistoryItem.id, historyRevision),
      ]).then(async ([, detail]) => {
          if (!detail) {
            if (canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
              clearPreviewState();
            }
            return;
          }
          detailItem = { ...detail, position: previewHistoryItem.position, renderId: previewHistoryItem.renderId };
          if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
            return;
          }
          await updateHistoryPreviewWindow({
            autoPaste: settings.autoPaste,
            appearanceTheme: settings.appearanceTheme,
            highlight,
            historyRevision,
            item: detailItem,
            kind: "item",
            language: settings.language,
            maskSensitiveContent: settings.maskSensitiveContent,
            performanceInteractionId,
            textQuickActions: settings.textQuickActions,
          });
        })
        .then(async () => {
          if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
            return;
          }

          if (!detailItem) return;
          const placement = await showHistoryPreviewWindow(
            getItemPreviewAnchorTop(previewAnchorRow.getBoundingClientRect().top),
            getItemPreviewHeight(detailItem, settings.textQuickActions),
            ITEM_PREVIEW_WIDTH,
            ITEM_PREVIEW_WIDTH,
            performanceInteractionId,
          );

          if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
            await hideHistoryPreviewWindow();
            return;
          }

          setPreviewWindowSide(placement.side);
          trackRow(previewAnchorRow, performanceInteractionId);
        })
        .catch((error) => {
          if (canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
            clearPreviewState();
          }
          if (error !== "historyRevisionStale") console.error("显示历史条目预览失败");
        });
      return stopTracking;
    }

    const previewGroup = historyGroups.find(
      (group) => group.index === previewHistoryGroupIndex,
    );

    if (!previewAnchorRow || !previewGroup) {
      cancelPendingPreviewOpenRequests();
      void hideHistoryPreviewWindow().catch((error) => {
        console.error("隐藏历史分组预览失败:", error);
      });
      return;
    }

    if (!canStartPreviewOpenRequest(previewDismissalStateRef.current)) {
      return;
    }

    const request = beginPreviewOpenRequest(previewDismissalStateRef.current);
    let previewHeight: number | undefined;
    const performanceInteractionId = createPerformanceInteractionId("preview");

    void Promise.all([
      ensureAuxiliaryWindowReady("preview"),
      queryHistoryPage({
        ...parseHistoryQuery(searchQuery),
        pinned: false,
        offset: previewGroup.startPosition - 1,
        limit: previewGroup.endPosition - previewGroup.startPosition + 1,
        expectedRevision: historyRevision,
      }),
    ]).then(async ([, page]) => {
        if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
          return;
        }
        const items = toHistoryListItems(page);
        if (items.length === 0) {
          clearPreviewState();
          return;
        }
        previewHeight = getGroupPreviewHeight(items);
        await updateHistoryPreviewWindow({
          autoPaste: settings.autoPaste,
          appearanceTheme: settings.appearanceTheme,
          group: previewGroup,
          highlight,
          historyRevision,
          items,
          kind: "group",
          language: settings.language,
          maskSensitiveContent: settings.maskSensitiveContent,
          performanceInteractionId,
          showHistoryItemNumbers: settings.showHistoryItemNumbers,
          textQuickActions: settings.textQuickActions,
        });
      })
      .then(async () => {
        if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
          return;
        }

        if (previewHeight === undefined) return;
        const placement = await showHistoryPreviewWindow(
          getGroupPreviewAnchorTop(previewAnchorRow.getBoundingClientRect().top),
          previewHeight,
          GROUP_PREVIEW_WIDTH,
          GROUP_PREVIEW_WITH_DETAIL_WIDTH,
          performanceInteractionId,
        );

        if (!canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
          await hideHistoryPreviewWindow();
          return;
        }

        setPreviewWindowSide(placement.side);
        trackRow(previewAnchorRow, performanceInteractionId);
      })
      .catch((error) => {
        if (canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)) {
          clearPreviewState();
        }
        if (error !== "historyRevisionStale") console.error("显示历史分组预览失败");
      });
    return stopTracking;
  }, [
    historyGroups,
    historyRevision,
    previewAnchorRow,
    searchQuery,
    previewHistoryItem,
    previewHistoryGroupIndex,
    settings.appearanceTheme,
    settings.autoPaste,
    settings.language,
    settings.maskSensitiveContent,
    settings.showHistoryItemNumbers,
    settings.textQuickActions,
  ]);

  useEffect(() => {
    if (
      previewWindowSide === null ||
      previewHistoryItemId !== null ||
      previewHistoryGroupIndex === null ||
      measuredGroupPreview?.groupIndex !== previewHistoryGroupIndex ||
      !canStartPreviewOpenRequest(previewDismissalStateRef.current)
    ) {
      return;
    }

    const request = beginPreviewOpenRequest(previewDismissalStateRef.current);
    const requestedGroupIndex = previewHistoryGroupIndex;
    let isCancelled = false;

    void resizeHistoryPreviewWindow(measuredGroupPreview.height)
      .then((placement) => {
        if (
          isCancelled ||
          requestedGroupIndex !== measuredGroupPreview.groupIndex ||
          !canCompletePreviewOpenRequest(previewDismissalStateRef.current, request)
        ) {
          return;
        }

        setPreviewWindowSide(placement.side);
      })
      .catch((error) => {
        console.error("调整历史分组预览高度失败:", error);
      });

    return () => {
      isCancelled = true;
    };
  }, [
    measuredGroupPreview,
    previewHistoryGroupIndex,
    previewHistoryItemId,
    previewWindowSide,
  ]);

  return {
    beginSelectionPreviewDismissal,
    clearPreviewState,
    closeHistoryGroupPreview,
    hidePreviewWindow: hideHistoryPreviewWindow,
    openHistoryGroupPreview,
    openHistoryItemPreview,
    previewHistoryGroupIndex,
    previewWindowSide,
    resetSelectionPreviewDismissal,
    scheduleHistoryGroupPreviewClose,
  };
}
