type ShortcutKeyEvent = Pick<KeyboardEvent, "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

export function recordWindowShortcut(event: ShortcutKeyEvent, isMacOs: boolean): string | null {
  const { code, altKey, ctrlKey, metaKey, shiftKey } = event;
  if (!ctrlKey && !metaKey && !altKey) {
    return null;
  }

  const key = /^(Key[A-Z]|Digit[0-9])$/.test(code)
    ? code.slice(-1)
    : /^(Space|F[1-9]|F1[0-2])$/.test(code) ? code : null;
  if (!key) {
    return null;
  }

  const parts: string[] = [];
  if (isMacOs ? metaKey : ctrlKey) parts.push("CommandOrControl");
  if (isMacOs && ctrlKey) parts.push("Ctrl");
  if (!isMacOs && metaKey) parts.push("Super");
  if (altKey) parts.push("Alt");
  if (shiftKey) parts.push("Shift");
  return [...parts, key].join("+");
}

export function formatWindowShortcut(value: string, isMacOs: boolean, symbols = true): string {
  const useSymbols = isMacOs && symbols;
  const labels: Record<string, string> = useSymbols
    ? { CommandOrControl: "⌘", Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Super: "⌘" }
    : isMacOs ? { CommandOrControl: "Command", Ctrl: "Control", Alt: "Option", Super: "Command" }
      : { CommandOrControl: "Ctrl" };
  return value.split("+").map((part) => labels[part] ?? part).join(useSymbols ? "\u2002" : "+");
}
