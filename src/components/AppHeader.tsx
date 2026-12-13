// 主窗口顶部：应用名与搜索输入框。

import type { RefObject } from "react";

import appIconUrl from "../../src-tauri/icons/128x128@2x.png";
import { APP_NAME } from "../constants";
import type { AppTranslations } from "../i18n";
import { ui } from "../uiStyles";
import { MAIN_SEARCH_TARGET_ID } from "../utils/keyboardNavigation";
import { parseHistoryQuery, updateHistoryFilter } from "../utils/historyQuery";
import { ChevronRightIcon, CloseIcon, SearchIcon } from "./UiIcons";

// Props 类型描述父组件必须传入哪些数据和回调；TypeScript 会在使用组件时检查。
type AppHeaderProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  isActive: boolean;
  searchQuery: string;
  showBrand: boolean;
  translations: AppTranslations["header"];
  kindLabels: AppTranslations["history"]["kindLabels"];
  onSearchTargetActivate?: (
    targetId: string,
    source: "focus" | "pointer",
  ) => void;
  onSearchQueryChange: (value: string) => void;
};

export function AppHeader({
  inputRef,
  isActive,
  searchQuery,
  showBrand,
  translations,
  kindLabels,
  onSearchTargetActivate,
  onSearchQueryChange,
}: AppHeaderProps) {
  const { kind, pinned } = parseHistoryQuery(searchQuery);
  const applyQuery = (query: string) => {
    onSearchQueryChange(query);
    inputRef.current?.focus();
  };

  return (
    <header className={ui.header}>
      {showBrand ? (
        <div className={ui.brand} aria-label={APP_NAME}>
          <img
            alt=""
            aria-hidden="true"
            className={ui.brandIcon}
            draggable={false}
            src={appIconUrl}
          />
          <span className={ui.kicker}>{APP_NAME}</span>
        </div>
      ) : (
        <div aria-hidden="true" className={ui.brandHidden} />
      )}
      <div className={ui.searchShell}>
        <label className={ui.searchFilter} title={translations.filter}>
          <SearchIcon className="size-4" />
          <ChevronRightIcon className="size-2.5 rotate-90" />
          <select
            aria-label={translations.filter}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={kind ?? "all"}
            onFocus={() => onSearchTargetActivate?.(MAIN_SEARCH_TARGET_ID, "focus")}
            onChange={(event) => applyQuery(updateHistoryFilter(searchQuery, event.currentTarget.value))}
          >
            <option value="all">{translations.allKinds}</option>
            <option value="text">{kindLabels.text}</option>
            <option value="image">{kindLabels.image}</option>
            <option value="files">{kindLabels.files}</option>
            <option value="pinned">{pinned ? translations.includeUnpinned : translations.onlyPinned}</option>
          </select>
        </label>
        <input
          aria-label={translations.searchPlaceholder}
          autoComplete="off"
          className={ui.search(isActive)}
          data-main-keyboard-target={MAIN_SEARCH_TARGET_ID}
          // 受控组件：输入框的值来自 React state，用户输入后通过回调更新 state。
          onChange={(event) => onSearchQueryChange(event.target.value)}
          onFocus={() => onSearchTargetActivate?.(MAIN_SEARCH_TARGET_ID, "focus")}
          onPointerMove={() => onSearchTargetActivate?.(MAIN_SEARCH_TARGET_ID, "pointer")}
          placeholder={translations.searchPlaceholder}
          ref={inputRef}
          type="text"
          value={searchQuery}
        />
        {searchQuery && (
          <button
            aria-label={translations.clearSearch}
            title={translations.clearSearch}
            className={ui.searchClear}
            onClick={() => applyQuery("")}
            type="button"
          >
            <CloseIcon className="size-3.5" />
          </button>
        )}
      </div>
    </header>
  );
}
