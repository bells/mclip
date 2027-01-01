// 应用根组件。根据 Tauri 当前窗口 label，在主界面和独立 preview 窗口之间切换渲染。

import { useCaptureStatus } from "./hooks/useCaptureStatus";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { PinToastHost } from "./components/PinToastHost";
import { getNumericHistoryTargetId } from "./utils/pinHistory";
import { AppFooter } from "./components/AppFooter";
import { AppHeader } from "./components/AppHeader";
import { HistoryGroupNav } from "./components/HistoryGroupNav";
import { HistoryList } from "./components/HistoryList";
import { Modal } from "./components/Modal";
import { AlertIcon } from "./components/UiIcons";
import { useApplyAppTheme } from "./hooks/useApplyAppTheme";
import { useClipboardApp } from "./hooks/useClipboardApp";
import { getTranslations } from "./i18n";
import {
  listenToHistoryPreviewGroupItemActivated,
  listenToMainWindowShown,
  sendHistoryPreviewKeyboardNavigation,
} from "./lib/tauri";
import { reportHistoryFailure } from "./services/ipc/events";
import { createListenerScope } from "./services/ipc/listenerScope";
import { adjustWindowHeightToContent } from "./services/ipc/commands";
import { recordFrontendPerformanceAfterPaint } from "./services/performance";
import { getCapturePausedMessage } from "./utils/captureStatus";
import {
  getGroupPreviewEntryKey,
  getGroupPreviewReturnKey,
  getMainHistoryDeleteTargetId,
  getMainPointerActivatedTargetId,
  getNextMainKeyboardNavigationTarget,
  hasMainPointerMoved,
  isCompositionKey,
  MAIN_SEARCH_TARGET_ID,
  type MainPointerPosition,
  parseMainKeyboardNavigationTarget,
  reconcileMainKeyboardNavigationTargetId,
  serializeMainKeyboardNavigationTarget,
  shouldClearPreviewForMainKeyboardTarget,
} from "./utils/keyboardNavigation";
import { getMainWindowShortcutAction } from "./utils/mainWindowShortcuts";
import { ui } from "./uiStyles";

const MAIN_SCROLL_CONSTRAINT_EPSILON = 1;

function isTextEditingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

function App() {
  const captureStatus = useCaptureStatus();
  // 主窗口负责管理完整应用状态；preview 窗口只接收主窗口发过去的展示数据。
  // useRef 保存 DOM 节点引用；改变 ref.current 不会触发组件重新渲染。
  const searchInputRef = useRef<HTMLInputElement>(null);
  // useState 适合保存会影响界面的状态。这里的 boolean 控制确认弹窗是否显示。
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [keyboardPreviewGroupIndex, setKeyboardPreviewGroupIndex] =
    useState<number | null>(null);
  const [activeMainTargetId, setActiveMainTargetId] =
    useState(MAIN_SEARCH_TARGET_ID);
  const [isKeyboardNavigating, setIsKeyboardNavigating] = useState(false);
  const [isMainScrollConstrained, setIsMainScrollConstrained] = useState(false);
  const activeMainTargetIdRef = useRef<string>(MAIN_SEARCH_TARGET_ID);
  const isKeyboardNavigatingRef = useRef(false);
  const lastMainPointerPositionRef = useRef<MainPointerPosition | null>(null);
  const mainPointerMovedRef = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const headerMeasureRef = useRef<HTMLDivElement | null>(null);
  const contentMeasureRef = useRef<HTMLDivElement | null>(null);
  const footerMeasureRef = useRef<HTMLDivElement | null>(null);
  const lastMeasuredWindowHeightRef = useRef<number | null>(null);
  // 自定义 Hook 把剪贴板历史、设置、窗口命令等逻辑集中起来，组件只负责组装界面。
  const {
    visibleHistory,
    pinnedHistoryCount,
    historyGroups,
    hasHistory,
    historyReadFailed,
    historyQuerySettled,
    previewHistoryGroupIndex,
    previewWindowSide,
    searchQuery,
    sensitiveRevealNotice,
    settings,
    clearHistory,
    closeHistoryGroupPreview,
    deleteHistoryItem,
    hideWindow,
    openAboutDialog,
    openHistoryGroupPreview,
    openHistoryItemPreview,
    openPreferencesDialog,
    quit,
    selectHighlightedHistoryItem,
    selectHistoryItem,
    setSearchQuery,
    scheduleHistoryGroupPreviewClose,
  } = useClipboardApp();
  useApplyAppTheme(settings.appearanceTheme);
  const t = getTranslations(settings.language);
  const capturePausedMessage = captureStatus
    ? getCapturePausedMessage(captureStatus, settings.language, t.capture)
    : null;
  const mainNavigationContext = useMemo(
    () => ({
      canClearHistory: hasHistory,
      historyGroupCount: historyGroups.length,
      visibleHistoryItemIds: visibleHistory.map((item) => item.id),
    }),
    [hasHistory, historyGroups.length, visibleHistory],
  );

  const measureAndApplyMainWindowHeight = useCallback((force = false) => {
    const panel = panelRef.current;
    if (!panel) return;

    // 子区域的高度不含面板上下边框，漏算会让底栏裁掉末行高亮。
    const panelBorderHeight = panel.offsetHeight - panel.clientHeight;
    const headerHeight = headerMeasureRef.current?.getBoundingClientRect().height ?? 0;
    // scrollHeight can report a stretched viewport after moving monitors. The
    // max-content grid rect tracks only rendered history and archive rows.
    const contentHeight =
      contentMeasureRef.current?.getBoundingClientRect().height ?? 0;
    const footerHeight = footerMeasureRef.current?.getBoundingClientRect().height ?? 0;
    const contentWindowHeight = Math.ceil(headerHeight + contentHeight + footerHeight + panelBorderHeight);

    if (contentWindowHeight <= 0) {
      return;
    }

    const currentWindowHeight = Math.ceil(window.innerHeight);
    const nextIsMainScrollConstrained =
      contentWindowHeight >
      currentWindowHeight + MAIN_SCROLL_CONSTRAINT_EPSILON;
    setIsMainScrollConstrained((currentValue) =>
      currentValue === nextIsMainScrollConstrained
        ? currentValue
        : nextIsMainScrollConstrained,
    );

    if (!force && lastMeasuredWindowHeightRef.current === contentWindowHeight) {
      return;
    }

    lastMeasuredWindowHeightRef.current = contentWindowHeight;
    void adjustWindowHeightToContent(contentWindowHeight).catch((error) => {
      console.error("按内容调整窗口高度失败:", error);
    });
  }, []);

  useLayoutEffect(() => {
    let animationFrameId: number | null = null;
    const observedElements = [
      headerMeasureRef.current,
      contentMeasureRef.current,
      footerMeasureRef.current,
    ].filter((element): element is HTMLDivElement => element !== null);
    const scheduleMeasurement = () => {
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }

      animationFrameId = window.requestAnimationFrame(() => {
        animationFrameId = null;
        measureAndApplyMainWindowHeight();
      });
    };

    scheduleMeasurement();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", scheduleMeasurement);

      return () => {
        window.removeEventListener("resize", scheduleMeasurement);

        if (animationFrameId !== null) {
          window.cancelAnimationFrame(animationFrameId);
        }
      };
    }

    const resizeObserver = new ResizeObserver(scheduleMeasurement);
    observedElements.forEach((element) => resizeObserver.observe(element));
    window.addEventListener("resize", scheduleMeasurement);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", scheduleMeasurement);

      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }
    };
  }, [
    hasHistory,
    historyGroups.length,
    measureAndApplyMainWindowHeight,
    searchQuery,
    sensitiveRevealNotice,
    settings.showMainWindowBrand,
    settings.showHistoryItemNumbers,
    visibleHistory.length,
  ]);

  const updateActiveMainTarget = useCallback((targetId: string) => {
    activeMainTargetIdRef.current = targetId;
    setActiveMainTargetId((currentTargetId) =>
      currentTargetId === targetId ? currentTargetId : targetId,
    );
  }, []);

  const setKeyboardNavigationMode = useCallback((isActive: boolean) => {
    isKeyboardNavigatingRef.current = isActive;

    if (isActive) {
      mainPointerMovedRef.current = false;
    }

    setIsKeyboardNavigating((currentValue) =>
      currentValue === isActive ? currentValue : isActive,
    );
  }, []);

  const handleMainPointerMoveCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const currentPosition: MainPointerPosition = {
        clientX: event.clientX,
        clientY: event.clientY,
      };
      const pointerMoved = hasMainPointerMoved({
        currentPosition,
        movementX: event.movementX,
        movementY: event.movementY,
        previousPosition: lastMainPointerPositionRef.current,
      });

      lastMainPointerPositionRef.current = currentPosition;
      mainPointerMovedRef.current = pointerMoved;

      if (pointerMoved && isKeyboardNavigatingRef.current) {
        setKeyboardNavigationMode(false);
      }
    },
    [setKeyboardNavigationMode],
  );

  const activateMainTarget = useCallback(
    (
      targetId: string,
      source: "focus" | "pointer",
      isDisabled = false,
    ) => {
      const nextTargetId =
        source === "pointer"
          ? getMainPointerActivatedTargetId({
              ...mainNavigationContext,
              currentTargetId: activeMainTargetIdRef.current,
              hasPointerMoved:
                !isKeyboardNavigatingRef.current || mainPointerMovedRef.current,
              isDisabled,
              pointerTargetId: targetId,
            })
          : reconcileMainKeyboardNavigationTargetId(
              targetId,
              mainNavigationContext,
            );

      updateActiveMainTarget(nextTargetId);

      return nextTargetId;
    },
    [mainNavigationContext, updateActiveMainTarget],
  );

  const focusKeyboardNavigationTarget = useCallback((targetId: string) => {
    activateMainTarget(targetId, "focus");

    const targetElement = Array.from(
      document.querySelectorAll<HTMLElement>("[data-main-keyboard-target]"),
    ).find((element) => element.dataset.mainKeyboardTarget === targetId);

    targetElement?.focus();
    targetElement?.scrollIntoView({ block: "nearest" });
  }, [activateMainTarget]);

  const clearKeyboardPreviewGroup = useCallback((groupIndex: number | null) => {
    setKeyboardPreviewGroupIndex(null);

    if (groupIndex !== null) {
      void sendHistoryPreviewKeyboardNavigation({
        groupIndex,
        kind: "clear-group-item",
      });
    }
  }, []);

  const activePreviewSide = previewWindowSide;

  const enterKeyboardPreviewGroup = useCallback((groupIndex: number) => {
    setKeyboardPreviewGroupIndex(groupIndex);
    void sendHistoryPreviewKeyboardNavigation({
      groupIndex,
      kind: "activate-first-group-item",
    });
  }, []);

  const moveKeyboardPreviewGroupItem = useCallback(
    (groupIndex: number, offset: -1 | 1) => {
      void sendHistoryPreviewKeyboardNavigation({
        groupIndex,
        kind: "move-group-item",
        offset,
      });
    },
    [],
  );

  const selectKeyboardPreviewGroupItem = useCallback((groupIndex: number, copyOnly: boolean) => {
    void sendHistoryPreviewKeyboardNavigation({
      groupIndex,
      kind: "select-group-item",
      copyOnly,
    }).catch(() => reportHistoryFailure("copyFailed"));
  }, []);

  const handleSearchTargetActivate = useCallback(
    (targetId: string, source: "focus" | "pointer") => {
      const nextTargetId = activateMainTarget(targetId, source);

      if (!shouldClearPreviewForMainKeyboardTarget(nextTargetId)) {
        return;
      }

      clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
      closeHistoryGroupPreview();
    },
    [
      clearKeyboardPreviewGroup,
      closeHistoryGroupPreview,
      keyboardPreviewGroupIndex,
      activateMainTarget,
    ],
  );

  const moveKeyboardNavigationFocus = useCallback(
    (direction: -1 | 1) => {
      setKeyboardNavigationMode(true);

      const nextTarget = getNextMainKeyboardNavigationTarget(
        activeMainTargetIdRef.current,
        direction,
        mainNavigationContext,
      );

      if (nextTarget === null) {
        return;
      }

      focusKeyboardNavigationTarget(
        serializeMainKeyboardNavigationTarget(nextTarget),
      );
    },
    [
      focusKeyboardNavigationTarget,
      mainNavigationContext,
      setKeyboardNavigationMode,
    ],
  );

  const openClearHistoryConfirm = useCallback(() => {
    if (!hasHistory) {
      return;
    }

    closeHistoryGroupPreview();
    // 打开模态框前先关闭右侧 preview，避免两个浮层同时响应鼠标事件。
    setIsClearConfirmOpen(true);
  }, [closeHistoryGroupPreview, hasHistory]);

  useEffect(() => {
    // 第二个参数是空数组，表示这个 effect 只在组件首次挂载后执行一次。
    updateActiveMainTarget(MAIN_SEARCH_TARGET_ID);
    searchInputRef.current?.focus();
  }, [updateActiveMainTarget]);

  useEffect(() => {
    const scope = createListenerScope();
    scope.subscribe(listenToMainWindowShown, (interactionId) => {
      updateActiveMainTarget(MAIN_SEARCH_TARGET_ID);
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
      // The tray can move the hidden window onto another monitor without
      // changing its content. Re-apply the same measured height so Rust caps
      // it against the work area of the monitor it now occupies.
      measureAndApplyMainWindowHeight(true);
      recordFrontendPerformanceAfterPaint("mainPainted", {
        interactionId,
        windowLabel: "main",
      });
    });
    return scope.dispose;
  }, [measureAndApplyMainWindowHeight, updateActiveMainTarget]);

  useEffect(() => {
    const reconciledTargetId = reconcileMainKeyboardNavigationTargetId(
      activeMainTargetIdRef.current,
      mainNavigationContext,
    );

    if (reconciledTargetId === activeMainTargetIdRef.current) {
      return;
    }

    updateActiveMainTarget(reconciledTargetId);
    clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
    closeHistoryGroupPreview();
    searchInputRef.current?.focus();
  }, [
    clearKeyboardPreviewGroup,
    closeHistoryGroupPreview,
    keyboardPreviewGroupIndex,
    mainNavigationContext,
    updateActiveMainTarget,
  ]);

  useEffect(() => {
    if (previewHistoryGroupIndex === null) {
      setKeyboardPreviewGroupIndex(null);
    }
  }, [previewHistoryGroupIndex]);

  useEffect(() => {
    const scope = createListenerScope();
    scope.subscribe(listenToHistoryPreviewGroupItemActivated, ({ groupIndex }) => {
      if (previewHistoryGroupIndex === groupIndex) {
        setKeyboardPreviewGroupIndex(groupIndex);
      }
    });
    return scope.dispose;
  }, [previewHistoryGroupIndex]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isCompositionKey(event) || event.target instanceof HTMLSelectElement) {
        return;
      }
      const hasMetaModifier = event.metaKey || event.ctrlKey;
      const hasAnyModifier =
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
      const normalizedKey = event.key.toLowerCase();
      const shortcutAction = getMainWindowShortcutAction(event);
      const activeTarget = parseMainKeyboardNavigationTarget(
        activeMainTargetIdRef.current,
      );

      if (event.key === "Escape") {
        event.preventDefault();

        if (isClearConfirmOpen) {
          setIsClearConfirmOpen(false);
          return;
        }

        // 主窗口内只保留分组 preview 这一层浮层；偏好设置和关于已拆到独立窗口。
        if (previewHistoryGroupIndex !== null) {
          clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
          closeHistoryGroupPreview();
          return;
        }

        void hideWindow();
        return;
      }

      if (shortcutAction === "clearHistory") {
        event.preventDefault();
        openClearHistoryConfirm();
        return;
      }

      if (shortcutAction === "preferences") {
        event.preventDefault();
        openPreferencesDialog();
        return;
      }

      if (shortcutAction === "quit") {
        event.preventDefault();
        void quit();
        return;
      }

      if (hasMetaModifier && normalizedKey === "f") {
        event.preventDefault();
        handleSearchTargetActivate(MAIN_SEARCH_TARGET_ID, "focus");
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const numericTargetId = getNumericHistoryTargetId(visibleHistory, {
        key: event.key,
        hasModifier: hasAnyModifier,
        isEditing: isTextEditingTarget(event.target),
        isComposing: event.isComposing,
        repeat: event.repeat,
        blocked: isClearConfirmOpen || keyboardPreviewGroupIndex !== null,
      });
      if (numericTargetId !== null) {
        event.preventDefault();
        void selectHistoryItem(numericTargetId);
        return;
      }

      const deleteTargetId = getMainHistoryDeleteTargetId({
        activeTarget,
        hasModifier: hasAnyModifier,
        isClearConfirmOpen,
        isEditingText: isTextEditingTarget(event.target),
        isKeyboardPreviewGroupActive: keyboardPreviewGroupIndex !== null,
        key: event.key,
      });

      if (deleteTargetId !== null) {
        event.preventDefault();

        void deleteHistoryItem(deleteTargetId);

        return;
      }

      if (keyboardPreviewGroupIndex !== null) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          moveKeyboardPreviewGroupItem(keyboardPreviewGroupIndex, 1);
          return;
        }

        if (event.key === "ArrowUp") {
          event.preventDefault();
          moveKeyboardPreviewGroupItem(keyboardPreviewGroupIndex, -1);
          return;
        }

        if (
          activePreviewSide !== null &&
          event.key === getGroupPreviewReturnKey(activePreviewSide)
        ) {
          event.preventDefault();
          clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
          focusKeyboardNavigationTarget(
            serializeMainKeyboardNavigationTarget({
              groupIndex: keyboardPreviewGroupIndex,
              kind: "history-group",
            }),
          );
          return;
        }

        if (event.key === "Enter") {
          event.preventDefault();
          selectKeyboardPreviewGroupItem(keyboardPreviewGroupIndex, event.shiftKey);
          return;
        }
      }

      if (
        activeTarget?.kind === "history-group" &&
        activePreviewSide !== null &&
        previewHistoryGroupIndex === activeTarget.groupIndex &&
        event.key === getGroupPreviewEntryKey(activePreviewSide)
      ) {
        event.preventDefault();
        enterKeyboardPreviewGroup(activeTarget.groupIndex);
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveKeyboardNavigationFocus(1);
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveKeyboardNavigationFocus(-1);
        return;
      }

      if (event.key === "Enter") {
        if (event.target instanceof HTMLButtonElement) {
          // A keyboard-generated click may not carry Shift in every WebView.
          const focused = parseMainKeyboardNavigationTarget(event.target.dataset.mainKeyboardTarget);
          if (event.shiftKey && focused?.kind === "history-item") {
            event.preventDefault();
            void selectHistoryItem(focused.itemId, true);
          }
          return;
        }

        event.preventDefault();
        void selectHighlightedHistoryItem(event.shiftKey);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    visibleHistory,
    selectHistoryItem,
    isClearConfirmOpen,
    closeHistoryGroupPreview,
    clearKeyboardPreviewGroup,
    activePreviewSide,
    deleteHistoryItem,
    enterKeyboardPreviewGroup,
    focusKeyboardNavigationTarget,
    hideWindow,
    handleSearchTargetActivate,
    isClearConfirmOpen,
    keyboardPreviewGroupIndex,
    moveKeyboardPreviewGroupItem,
    moveKeyboardNavigationFocus,
    openClearHistoryConfirm,
    openPreferencesDialog,
    previewHistoryGroupIndex,
    quit,
    selectKeyboardPreviewGroupItem,
    selectHighlightedHistoryItem,
    visibleHistory,
  ]);

  const confirmClearHistory = (keepPinned = false) => {
    setIsClearConfirmOpen(false);
    void clearHistory(keepPinned);
  };

  const activeMainTarget = parseMainKeyboardNavigationTarget(
    activeMainTargetId,
  );
  const activeHistoryItemId =
    activeMainTarget?.kind === "history-item"
      ? activeMainTarget.itemId
      : null;
  const activeHistoryGroupIndex =
    activeMainTarget?.kind === "history-group"
      ? activeMainTarget.groupIndex
      : null;
  const activeFooterAction =
    activeMainTarget?.kind === "footer-action"
      ? activeMainTarget.action
      : undefined;
  const sensitiveRevealNoticeMessage =
    sensitiveRevealNotice === "itemNotFound"
      ? t.history.revealSensitiveItemNotFound
      : sensitiveRevealNotice === "classificationStale"
        ? t.history.revealSensitiveClassificationStale
        : t.history.revealSensitiveHistoryUnavailable;

  const openHistoryItemPreviewFromTarget = (
    item: (typeof visibleHistory)[number],
    anchorRow: HTMLButtonElement,
    targetId: string,
    source: "focus" | "pointer",
  ) => {
    const activatedTargetId = activateMainTarget(targetId, source);

    if (activatedTargetId !== targetId) {
      return;
    }

    clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
    openHistoryItemPreview(item, anchorRow);
  };

  const openHistoryGroupPreviewFromTarget = (
    groupIndex: number,
    anchorRow: HTMLButtonElement,
    targetId: string,
    source: "focus" | "pointer",
  ) => {
    const activatedTargetId = activateMainTarget(targetId, source);

    if (activatedTargetId !== targetId) {
      return;
    }

    clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
    openHistoryGroupPreview(groupIndex, anchorRow);
  };

  const handleFooterTargetActivate = (
    targetId: string,
    source: "focus" | "pointer",
  ) => {
    const activatedTargetId = activateMainTarget(targetId, source);

    if (activatedTargetId !== targetId) {
      return;
    }

    clearKeyboardPreviewGroup(keyboardPreviewGroupIndex);
    closeHistoryGroupPreview();
  };

  return (
    <div
      className={ui.appFrame}
      onPointerMoveCapture={handleMainPointerMoveCapture}
    >
      <PinToastHost language={settings.language} />
      <div className={ui.appPanel} ref={panelRef}>
        <div className={ui.mainHeaderMeasure} ref={headerMeasureRef}>
          <AppHeader
            inputRef={searchInputRef}
            isActive={activeMainTarget?.kind === "search"}
            searchQuery={searchQuery}
            showBrand={settings.showMainWindowBrand}
            translations={t.header}
            kindLabels={t.history.kindLabels}
            onSearchTargetActivate={handleSearchTargetActivate}
            onSearchQueryChange={setSearchQuery}
          />
        </div>

        <div className={ui.mainScrollRegion(isMainScrollConstrained)} data-preview-source-scroll>
          <div className={ui.mainScrollContent} ref={contentMeasureRef}>
            {captureStatus?.paused || captureStatus?.saveFailed ? (
              <div className={ui.historyStatusNotice} role="status">
                {capturePausedMessage ? <div>{capturePausedMessage}</div> : null}
                {captureStatus.saveFailed ? <div>{t.capture.saveFailed}</div> : null}
              </div>
            ) : null}
            {sensitiveRevealNotice ? (
              <div className={ui.historyStatusNotice} role="status">
                {sensitiveRevealNoticeMessage}
              </div>
            ) : null}
            {historyReadFailed ? (
              <div className={ui.historyStatusNotice} role="status">{t.history.readFailed}</div>
            ) : null}
            <div className={ui.appBody} data-history-query-settled={historyQuerySettled}>
              <HistoryList
                hasHistory={hasHistory}
                isKeyboardNavigating={isKeyboardNavigating}
                items={visibleHistory}
                translations={t.history}
                onOpenItemPreview={openHistoryItemPreviewFromTarget}
                onScheduleClosePreview={scheduleHistoryGroupPreviewClose}
                onSelectItem={selectHistoryItem}
                searchQuery={searchQuery}
                showItemNumbers={settings.showHistoryItemNumbers}
                selectedItemId={activeHistoryItemId ?? undefined}
              />
            </div>

            <HistoryGroupNav
              activeGroupIndex={activeHistoryGroupIndex}
              groups={historyGroups}
              previewGroupIndex={previewHistoryGroupIndex}
              translations={t.history}
              onOpenPreview={openHistoryGroupPreviewFromTarget}
              onScheduleClosePreview={scheduleHistoryGroupPreviewClose}
            />
          </div>
        </div>

        <div className={ui.mainFooterMeasure} ref={footerMeasureRef}>
          <AppFooter
            canClearHistory={hasHistory}
            selectedAction={activeFooterAction}
            translations={t.footer}
            onClearHistory={openClearHistoryConfirm}
            onTargetActivate={handleFooterTargetActivate}
            onOpenAbout={openAboutDialog}
            onOpenPreferences={openPreferencesDialog}
            onPreviewDismissRequest={closeHistoryGroupPreview}
            onQuit={quit}
          />
        </div>

        {/* JSX 里用三元表达式做条件渲染；不显示时返回 null。 */}
        {isClearConfirmOpen ? (
          <Modal
            className={ui.clearConfirmModal}
            footer={
              <>
                <button
                  className={`${ui.modalButton} ${ui.modalSecondaryButton}`}
                  onClick={() => setIsClearConfirmOpen(false)}
                  type="button"
                >
                  {t.clearHistoryConfirm.cancel}
                </button>
                <button
                  className={`${ui.modalButton} ${ui.modalDangerButton}`}
                  onClick={() => confirmClearHistory(false)}
                  type="button"
                >
                  {t.clearHistoryConfirm.confirm}
                </button>
                {pinnedHistoryCount > 0 ? (
                  <button
                    className={`${ui.modalButton} ${ui.modalPrimaryButton}`}
                    onClick={() => confirmClearHistory(true)}
                    type="button"
                  >
                    {t.clearHistoryConfirm.keepPinned}
                  </button>
                ) : null}
              </>
            }
            onRequestClose={() => setIsClearConfirmOpen(false)}
            title={t.clearHistoryConfirm.title}
          >
            <div className={ui.clearConfirm}>
              <span className={ui.clearConfirmMark} aria-hidden="true">
                <AlertIcon className="size-4" />
              </span>
              <p className={ui.clearConfirmMessage}>
                {t.clearHistoryConfirm.message(pinnedHistoryCount)}
              </p>
            </div>
          </Modal>
        ) : null}
      </div>
    </div>
  );
}

export default App;
