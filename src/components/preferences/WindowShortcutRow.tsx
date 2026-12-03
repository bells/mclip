import { useState, type KeyboardEvent } from "react";

import { DEFAULT_SETTINGS } from "../../constants";
import type { AppTranslations } from "../../i18n";
import { ui } from "../../uiStyles";
import { formatWindowShortcut, recordWindowShortcut } from "../../utils/windowShortcut";
import { PreferenceRow } from "./PreferenceControls";
import type { PreferenceFeedbackState } from "./preferenceSaveController";
import { preferenceFocusTargetId } from "./preferencesNavigation";

export const WINDOW_SHORTCUT_SETTING_ID = "general.window-shortcut";

type WindowShortcutRowProps = {
  feedback?: PreferenceFeedbackState;
  hasRegistrationError: boolean;
  isMacOs: boolean;
  isUnavailable: boolean;
  onChange: (value: string) => void;
  translations: AppTranslations["preferences"];
  value: string;
};

export function WindowShortcutRow({
  feedback,
  hasRegistrationError,
  isMacOs,
  isUnavailable,
  onChange,
  translations: t,
  value,
}: WindowShortcutRowProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [invalidInput, setInvalidInput] = useState(false);
  const pending = feedback === "pending";
  const cancelRecording = () => {
    setIsRecording(false);
    setInvalidInput(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isRecording || event.key === "Tab") return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === "Escape") {
      cancelRecording();
      return;
    }
    if (event.repeat || event.nativeEvent.isComposing ||
        ["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(event.key)) return;

    const shortcut = event.getModifierState("AltGraph")
      ? null
      : recordWindowShortcut(event, isMacOs);
    if (!shortcut) {
      setInvalidInput(true);
      return;
    }
    cancelRecording();
    if (shortcut !== value) onChange(shortcut);
  };

  const errorLabel = hasRegistrationError ? t.windowShortcutConflict : t.error;
  const displayedShortcut = formatWindowShortcut(value, isMacOs);
  const changeLabel = isRecording ? t.windowShortcutPressKeys : formatWindowShortcut(value, isMacOs, false);

  return (
    <PreferenceRow
      description={t.windowShortcutDescription}
      feedback={isRecording ? "idle" : feedback}
      feedbackLabels={{ error: errorLabel, pending: t.saving, saved: t.saved }}
      focusTargetId={preferenceFocusTargetId(WINDOW_SHORTCUT_SETTING_ID)}
      label={t.windowShortcutLabel}
      note={isRecording ? (
        <span aria-live="polite">
          {invalidInput ? t.windowShortcutInvalid : t.windowShortcutRecording}
        </span>
      ) : isUnavailable && feedback !== "error" ? t.windowShortcutInactive : undefined}
    >
      <button
        aria-disabled={pending}
        aria-label={`${t.windowShortcutLabel} (${changeLabel})`}
        aria-pressed={isRecording}
        className={`${ui.settingsActionButton} aria-disabled:opacity-45 aria-pressed:border-[var(--mclip-accent-cool)]`}
        onBlur={cancelRecording}
        onClick={(event) => {
          if (pending) return;
          if (isRecording) {
            cancelRecording();
          } else {
            event.currentTarget.focus();
            setIsRecording(true);
          }
        }}
        onKeyDown={handleKeyDown}
        type="button"
      >
        {isRecording ? t.windowShortcutPressKeys : (
          <kbd className="font-mono whitespace-nowrap">{displayedShortcut}</kbd>
        )}
      </button>
      <button
        className={ui.settingsActionButton}
        disabled={pending || value === DEFAULT_SETTINGS.windowShortcut}
        onClick={() => onChange(DEFAULT_SETTINGS.windowShortcut)}
        type="button"
      >
        {t.windowShortcutReset}
      </button>
    </PreferenceRow>
  );
}
