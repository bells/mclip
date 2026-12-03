import { useState } from "react";

import type { AppTranslations } from "../../i18n";
import { checkForUpdates, openProjectLink } from "../../services/ipc/commands";
import type { UpdateCheckResult } from "../../types";
import { ui } from "../../uiStyles";
import { PreferenceRow } from "./PreferenceControls";
import { preferenceFocusTargetId } from "./preferencesNavigation";

type UpdateCheckStatus = UpdateCheckResult | { kind: "idle" | "checking" | "error" };
type Translations = AppTranslations["preferences"];

function statusMessage(status: UpdateCheckStatus, t: Translations): string {
  switch (status.kind) {
    case "idle":
      return "";
    case "checking":
      return t.updateChecking;
    case "error":
      return t.updateCheckError;
    case "notFound":
      return t.updateNotFound;
    case "available":
      return t.updateAvailable(status.latestVersion);
    case "upToDate":
      return t.updateUpToDate(status.currentVersion);
  }
}

export function UpdateCheckRow({ translations: t }: { translations: Translations }) {
  const [status, setStatus] = useState<UpdateCheckStatus>({ kind: "idle" });
  const [openFailed, setOpenFailed] = useState(false);

  const check = async () => {
    setOpenFailed(false);
    setStatus({ kind: "checking" });
    try {
      setStatus(await checkForUpdates());
    } catch {
      setStatus({ kind: "error" });
    }
  };

  const openDownload = async () => {
    setOpenFailed(false);
    try {
      await openProjectLink("latestRelease");
    } catch {
      setOpenFailed(true);
    }
  };

  return (
    <PreferenceRow
      description={t.updateCheckDescription}
      focusTargetId={preferenceFocusTargetId("general.check-updates")}
      label={t.updateCheckLabel}
      note={
        <span
          aria-live="polite"
          className={status.kind === "error" || openFailed ? ui.preferenceFeedbackError : undefined}
        >
          {openFailed ? t.updateOpenReleaseError : statusMessage(status, t)}
        </span>
      }
    >
      <button
        className={ui.settingsActionButton}
        disabled={status.kind === "checking"}
        onClick={check}
        type="button"
      >
        {t.updateCheck}
      </button>
      {status.kind === "available" ? (
        <button className={ui.settingsActionButton} onClick={openDownload} type="button">
          {t.updateOpenRelease}
        </button>
      ) : null}
    </PreferenceRow>
  );
}
