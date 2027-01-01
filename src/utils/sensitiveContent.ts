import type {
  HistoryEntry,
  HistoryListItem,
  SensitiveHistoryRevealErrorCode,
  TextHistoryEntry,
} from "../types";

export const SENSITIVE_CONTENT_MASK = "••••••••";

export function isSensitiveTextEntry(
  entry: HistoryEntry,
): entry is TextHistoryEntry {
  return entry.kind === "text" && entry.secretType != null;
}

export function maskSensitiveHistoryEntry<T extends HistoryEntry>(
  entry: T,
  maskingEnabled: boolean,
): T {
  if (!maskingEnabled || !isSensitiveTextEntry(entry)) {
    return entry;
  }

  return {
    ...entry,
    displayText: SENSITIVE_CONTENT_MASK,
    text: SENSITIVE_CONTENT_MASK,
  };
}

export function maskSensitiveHistoryItems(
  entries: HistoryListItem[],
  maskingEnabled: boolean,
): HistoryListItem[] {
  return entries.map((entry) =>
    maskSensitiveHistoryEntry(entry, maskingEnabled),
  );
}

export function isSensitiveTextMasked(entry: HistoryEntry): boolean {
  return (
    isSensitiveTextEntry(entry) && entry.text === SENSITIVE_CONTENT_MASK
  );
}

// 字符数、行数和大小都是原文元信息，会泄露被遮罩内容的长度。
// 只有未被遮罩的文本才返回可用于统计的文本；面板传入揭示后的 displayItem，
// 所以揭示后自然放行，揭示状态重置后立即返回 null。
export function getDisplayTextForStats(entry: HistoryEntry): string | null {
  if (entry.kind !== "text" || isSensitiveTextMasked(entry)) {
    return null;
  }

  return entry.text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSensitiveRevealErrorCode(
  value: string,
): value is SensitiveHistoryRevealErrorCode {
  return (
    value === "itemNotFound" ||
    value === "classificationStale" ||
    value === "historyUnavailable"
  );
}

function parseSensitiveRevealErrorCode(
  value: unknown,
): SensitiveHistoryRevealErrorCode | null {
  if (typeof value === "string" && isSensitiveRevealErrorCode(value)) {
    return value;
  }

  if (isRecord(value) && typeof value.code === "string") {
    return parseSensitiveRevealErrorCode(value.code);
  }

  if (value instanceof Error) {
    return parseSensitiveRevealErrorCode(value.message);
  }

  if (typeof value === "string") {
    try {
      return parseSensitiveRevealErrorCode(JSON.parse(value) as unknown);
    } catch {
      return null;
    }
  }

  return null;
}

export class SensitiveHistoryRevealCommandError extends Error {
  readonly code: SensitiveHistoryRevealErrorCode;

  constructor(code: SensitiveHistoryRevealErrorCode) {
    super(code);
    this.name = "SensitiveHistoryRevealCommandError";
    this.code = code;
  }
}

export function normalizeSensitiveHistoryRevealError(
  error: unknown,
): SensitiveHistoryRevealCommandError {
  if (error instanceof SensitiveHistoryRevealCommandError) {
    return error;
  }

  return new SensitiveHistoryRevealCommandError(
    parseSensitiveRevealErrorCode(error) ?? "historyUnavailable",
  );
}
