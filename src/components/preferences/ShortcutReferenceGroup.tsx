import type { AppTranslations } from "../../i18n";
import { ui } from "../../uiStyles";
import { getShortcutCatalog } from "../../utils/shortcutCatalog";

type ShortcutReferenceGroupProps = {
  isMacOs: boolean;
  translations: AppTranslations["preferences"];
  windowShortcut: string;
};

// 只读快捷键目录，放在「行为」页 SettingsGroup 内部；不渲染任何保存或录制控件。
export function ShortcutReferenceGroup({
  isMacOs,
  translations: t,
  windowShortcut,
}: ShortcutReferenceGroupProps) {
  const catalog = getShortcutCatalog(isMacOs ? "macos" : "other", windowShortcut);

  return (
    <>
      {catalog.map((group) => (
        <div className={ui.shortcutReferenceScope} key={group.scope}>
          <div className={ui.shortcutReferenceScopeTitle}>{t[group.titleKey]}</div>
          <table className={ui.shortcutReferenceTable}>
            <thead className={ui.srOnly}>
              <tr>
                <th scope="col">{t.shortcutReferenceActionColumn}</th>
                <th scope="col">{t.shortcutReferenceKeyColumn}</th>
              </tr>
            </thead>
            <tbody>
              {group.entries.map((entry) => (
                <tr className={ui.shortcutReferenceRow} key={entry.id}>
                  <td className={ui.shortcutReferenceAction}>{t[entry.actionKey]}</td>
                  <td className={ui.shortcutReferenceKeys}>
                    <kbd className={ui.menuShortcut}>
                      {entry.keys.map((key, index) => (
                        <span className={ui.menuShortcutKey} key={`${key}-${index}`}>
                          {key}
                        </span>
                      ))}
                    </kbd>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
