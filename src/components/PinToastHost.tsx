import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Toaster, toast } from "sonner";

import { getTranslations } from "../i18n";
import {
  listenToHistoryFailure,
  listenToMainWindowShown,
  listenToPinFailureNotice,
  listenToSettingsUpdated,
  type HistoryFailure,
} from "../services/ipc/events";
import { createListenerScope } from "../services/ipc/listenerScope";
import type { AppLanguage } from "../types";
import { getPinFailureNotice } from "../utils/pinHistory";

const TOAST_ID = "history-failure";

export function PinToastHost({ language }: { language: AppLanguage }) {
  const [currentLanguage, setLanguage] = useState(language);
  const languageRef = useRef(currentLanguage);
  languageRef.current = currentLanguage;
  useEffect(() => setLanguage(language), [language]);
  useEffect(() => {
    const scope = createListenerScope();
    const current = getCurrentWindow();
    let pending: HistoryFailure | null = null;
    const show = (message: string) => {
      toast(message, { id: TOAST_ID, duration: 6000, dismissible: false });
    };
    const flush = () => {
      if (!scope.isActive() || !pending) return;
      show(getTranslations(languageRef.current).history[pending]);
      pending = null;
    };
    scope.subscribe(listenToSettingsUpdated, (settings) => setLanguage(settings.language));
    if (current.label === "main") {
      // Paste is dispatched after hiding main. Keep the failure until the user returns.
      scope.subscribe(listenToMainWindowShown, flush);
    }
    scope.subscribe(listenToHistoryFailure, (code) => {
      pending = code;
      void current.isVisible().then((visible) => {
        if (visible) flush();
      }).catch(flush);
    });
    scope.subscribe(listenToPinFailureNotice, (payload) => {
      void current.isVisible().then((visible) => {
        if (!scope.isActive() || !visible) return;
        const notice = getPinFailureNotice(payload);
        const t = getTranslations(languageRef.current).history;
        show(notice.code === "pinnedHistoryLimitReached"
          ? `${t.pinLimitTitle} (${notice.current}/${notice.max}) · ${notice.max < 20 ? t.pinLimitAdvice : t.pinLimitUnpinAdvice}`
          : t.pinMutationFailed);
      }).catch(() => console.error("pinNoticeVisibilityFailed"));
    });
    return () => {
      scope.dispose();
      toast.dismiss(TOAST_ID);
    };
  }, []);
  return <Toaster
    position="bottom-center" visibleToasts={1} duration={6000} hotkey={[]}
    closeButton={false} swipeDirections={[]} offset={8} mobileOffset={8}
    style={{ width: "min(360px, calc(100vw - 16px))" }}
    toastOptions={{ style: {
      background: "var(--mclip-surface)", color: "var(--mclip-ink)",
      border: "1px solid var(--mclip-line-strong)", fontFamily: "inherit",
      fontSize: "12px", padding: "12px", overflowWrap: "anywhere",
      pointerEvents: "none",
    } }}
  />;
}
