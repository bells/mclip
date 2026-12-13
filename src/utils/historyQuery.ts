import type { HistoryListItem, HistoryPage, HistoryQuery } from "../types";

export function parseHistoryQuery(input: string): Pick<HistoryQuery, "text" | "kind" | "pinned"> {
  let text = input.trim();
  let kind: HistoryQuery["kind"];
  let pinned: boolean | undefined;
  for (;;) {
    const type = /^type:(text|image|files)(?:\s+|$)/i.exec(text);
    const pin = /^is:pinned(?:\s+|$)/i.exec(text);
    if (type && kind === undefined) {
      const [, value] = type;
      const lowered = value.toLowerCase();
      if (lowered === "text" || lowered === "image" || lowered === "files") {
        kind = lowered;
      }
      text = text.slice(type[0].length);
    } else if (pin && pinned === undefined) {
      pinned = true;
      text = text.slice(pin[0].length);
    } else {
      return { text, kind, pinned };
    }
  }
}

export function updateHistoryFilter(input: string, value: string): string {
  const query = parseHistoryQuery(input);
  switch (value) {
    case "text":
    case "image":
    case "files":
      query.kind = value;
      break;
    case "all":
      query.kind = undefined;
      break;
    case "pinned":
      query.pinned = !query.pinned;
      break;
    default:
      return input;
  }
  const prefix = [
    query.kind && `type:${query.kind}`,
    query.pinned && "is:pinned",
  ].filter(Boolean).join(" ");
  return prefix ? `${prefix} ${query.text}` : query.text;
}

export function toHistoryListItems(page: HistoryPage): HistoryListItem[] {
  return page.entries.map((entry) => ({
    ...entry,
    renderId: `${entry.id}:${entry.lastCopiedAt}`,
  }));
}
