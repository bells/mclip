import type { AppLanguage, CaptureStatus } from "../types";
import { getDisplayLocale } from "./language";

type CaptureTranslations = {
  paused: string;
  pausedTimed: (time: string) => string;
};

// The resume time is formatted once per status update; the footer carries no countdown, so
// no timer or re-render is needed while the pause runs.
export function formatCaptureResumeTime(resumeAt: number, language: AppLanguage): string {
  return new Intl.DateTimeFormat(getDisplayLocale(language), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(resumeAt);
}

// Only a timed pause carries a resume time; an indefinite pause keeps its existing message.
export function getCapturePausedMessage(
  status: CaptureStatus,
  language: AppLanguage,
  capture: CaptureTranslations,
): string | null {
  if (!status.paused) return null;
  if (status.resumeAt === null) return capture.paused;
  return capture.pausedTimed(formatCaptureResumeTime(status.resumeAt, language));
}
