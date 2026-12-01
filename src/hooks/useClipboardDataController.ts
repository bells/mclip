import type { UnlistenFn } from "@tauri-apps/api/event";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { DEFAULT_SETTINGS } from "../constants";
import { getSettings, getVisibleHistoryRevision, queryHistoryPage } from "../services/ipc/commands";
import {
  listenToHistoryChanged,
  listenToMainWindowShown,
  listenToSensitiveHistoryRevealFailed,
  listenToSettingsUpdated,
} from "../services/ipc/events";
import { recordFrontendPerformanceAfterPaint } from "../services/performance";
import type {
  AppSettings,
  HistoryChange,
  HistoryPage,
  SensitiveHistoryRevealErrorCode,
} from "../types";
import { getHistoryGroups } from "../utils/history";
import { parseHistoryQuery, toHistoryListItems } from "../utils/historyQuery";
import { getSearchQueryAfterHistorySelection } from "../utils/searchInteraction";
import { normalizeSettings, requiresHistoryPresentationRefresh } from "../utils/settings";

type UseClipboardDataControllerArgs = {
  onLikelyClipboardInsert: () => void;
};

type QueryPage = { query: string; result: HistoryPage };

export function useClipboardDataController({ onLikelyClipboardInsert }: UseClipboardDataControllerArgs) {
  const [page, setPage] = useState<QueryPage | null>(null);
  const [searchQuery, setSearchQueryState] = useState("");
  const [historyReadFailed, setHistoryReadFailed] = useState(false);
  const [sensitiveRevealNotice, setSensitiveRevealNotice] =
    useState<SensitiveHistoryRevealErrorCode | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const pageRef = useRef<QueryPage | null>(null);
  const queryRef = useRef("");
  const settingsRef = useRef(settings);
  const initializedRef = useRef(false);
  const activeRef = useRef(true);
  const latestRevision = useRef(0);
  const nextRequest = useRef(0);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const onLikelyClipboardInsertRef = useRef(onLikelyClipboardInsert);
  const revealTimerRef = useRef<number | null>(null);

  const visibleHistory = useMemo(
    () => page?.query === searchQuery ? toHistoryListItems(page.result) : [],
    [page, searchQuery],
  );
  const matchedOrdinary = page?.query === searchQuery ? page.result.matchedOrdinaryCount : 0;
  const historyGroups = useMemo(
    () => getHistoryGroups(matchedOrdinary, settings.mainWindowItemCount, settings.historyGroupItemCount),
    [matchedOrdinary, settings.mainWindowItemCount, settings.historyGroupItemCount],
  );

  function refreshHistorySnapshot() {
    nextRequest.current++;
    if (refreshPromiseRef.current || !initializedRef.current || !activeRef.current) {
      return;
    }

    const request = nextRequest.current;
    const search = queryRef.current;
    const filters = parseHistoryQuery(search);
    const promise = queryHistoryPage({
      ...filters,
      offset: 0,
      limit: settingsRef.current.mainWindowItemCount,
    }).then((result) => {
      if (!activeRef.current || request !== nextRequest.current || result.revision < latestRevision.current) {
        return;
      }
      const firstPage = pageRef.current === null;
      latestRevision.current = result.revision;
      const next = { query: search, result };
      pageRef.current = next;
      setPage(next);
      setHistoryReadFailed(false);
      if (firstPage) {
        recordFrontendPerformanceAfterPaint("historyReady", {
          fixtureSize: result.totalCount, windowLabel: "main",
        });
      }
    }).catch(() => {
      if (activeRef.current && request === nextRequest.current) setHistoryReadFailed(true);
    }).finally(() => {
      if (refreshPromiseRef.current === promise) {
        refreshPromiseRef.current = null;
        if (activeRef.current && request !== nextRequest.current) void refreshHistorySnapshot();
      }
    });
    refreshPromiseRef.current = promise;
  }

  const setSearchQuery: Dispatch<SetStateAction<string>> = (action) => {
    const next = typeof action === "function" ? action(queryRef.current) : action;
    if (next !== queryRef.current) {
      queryRef.current = next;
      setSearchQueryState(next);
      void refreshHistorySnapshot();
    }
  };

  function clearSearchQueryAfterHistorySelection() {
    setSearchQuery(getSearchQueryAfterHistorySelection(queryRef.current));
  }

  function applyHistoryChange(change: HistoryChange | null) {
    if (!change || change.revision <= latestRevision.current) return;
    latestRevision.current = change.revision;
    if (change.kind === "upsert") onLikelyClipboardInsertRef.current();
    void refreshHistorySnapshot();
  }

  useEffect(() => {
    onLikelyClipboardInsertRef.current = onLikelyClipboardInsert;
  }, [onLikelyClipboardInsert]);

  useEffect(() => {
    activeRef.current = true;
    let active = true;
    let readingRevision = false;
    const listeners: UnlistenFn[] = [];
    const keepListener = (unsubscribe: UnlistenFn) => {
      if (active) listeners.push(unsubscribe);
      else unsubscribe();
    };

    const reconcileVisibleHistory = async () => {
      if (!active || readingRevision || !initializedRef.current) return;
      readingRevision = true;
      try {
        const revision = await getVisibleHistoryRevision();
        if (active && revision !== null && (
          pageRef.current === null || revision > (pageRef.current.result.revision)
        )) {
          if (!refreshPromiseRef.current) void refreshHistorySnapshot();
        }
      } catch {
        if (active && pageRef.current === null) setHistoryReadFailed(true);
      } finally {
        readingRevision = false;
      }
    };

    const start = async () => {
      const [loadedSettings] = await Promise.all([
        getSettings(),
        listenToHistoryChanged((change) => { if (active) applyHistoryChange(change); }).then(keepListener),
      ]);
      const initial = normalizeSettings(loadedSettings);
      if (!active) return;
      settingsRef.current = initial;
      setSettings(initial);
      initializedRef.current = true;
      void refreshHistorySnapshot();
      void listenToSettingsUpdated((updated) => {
        if (!active) return;
        const next = normalizeSettings(updated);
        const previous = settingsRef.current;
        const refresh = requiresHistoryPresentationRefresh(previous, next)
          || previous.mainWindowItemCount !== next.mainWindowItemCount;
        settingsRef.current = next;
        setSettings(next);
        if (refresh) {
          // Drop visible rows immediately when an unmasked page is invalidated.
          if (requiresHistoryPresentationRefresh(previous, next)) {
            pageRef.current = null;
            setPage(null);
          }
          void refreshHistorySnapshot();
        }
      }).then(keepListener);
      void listenToMainWindowShown(() => void reconcileVisibleHistory()).then(keepListener);
    };
    void start().catch(() => { if (active) setHistoryReadFailed(true); });

    void listenToSensitiveHistoryRevealFailed(({ code }) => {
      if (!active) return;
      setSensitiveRevealNotice(code);
      if (code === "itemNotFound" || code === "classificationStale") void refreshHistorySnapshot();
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = window.setTimeout(() => setSensitiveRevealNotice(null), 4000);
    }).then(keepListener);
    const timer = window.setInterval(() => void reconcileVisibleHistory(), 1500);

    return () => {
      active = false;
      activeRef.current = false;
      initializedRef.current = false;
      nextRequest.current++;
      listeners.forEach((unsubscribe) => unsubscribe());
      window.clearInterval(timer);
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    };
  }, []);

  return {
    applyHistoryChange,
    clearSearchQueryAfterHistorySelection,
    hasHistory: (page?.result.totalCount ?? 0) > 0,
    historyGroups,
    historyReadFailed,
    historyQuerySettled: page?.query === searchQuery,
    historyRevision: page?.result.revision ?? 0,
    pinnedHistoryCount: page?.result.pinnedCount ?? 0,
    searchQuery,
    sensitiveRevealNotice,
    setSearchQuery,
    settings,
    visibleHistory,
  };
}
