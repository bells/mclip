// 独立关于窗口：从隐藏 Tauri 窗口中渲染，不再遮挡主窗口内容。

import { useEffect, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import appIconUrl from "../../src-tauri/icons/128x128.png";

import {
  APP_NAME,
  DEFAULT_APP_VERSION,
  DEFAULT_SETTINGS,
} from "../constants";
import { useApplyAppTheme } from "../hooks/useApplyAppTheme";
import { DialogStatusBar } from "./DialogStatusBar";
import { DialogWindowFrame } from "./DialogWindowFrame";
import { getTranslations } from "../i18n";
import {
  getAppVersion,
  getSettings,
  hideCurrentWindow,
  listenToSettingsUpdated,
  copyDiagnosticReport,
  openIssueReport,
  openLogsDir,
  openProjectLink,
  type ProjectLinkTarget,
} from "../lib/tauri";
import type { AppSettings } from "../types";
import { ui } from "../uiStyles";
import { normalizeSettings } from "../utils/settings";
import { reportAuxiliaryListenerReady } from "../services/auxiliaryWindows";

export function AboutWindow() {
  const [appVersion, setAppVersion] = useState(DEFAULT_APP_VERSION);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [diagnosticMessage, setDiagnosticMessage] = useState("");
  // 根据当前语言取文案；settings 更新后组件会重新渲染，t 也会跟着切换语言。
  const translations = getTranslations(settings.language);
  useApplyAppTheme(settings.appearanceTheme);
  const t = translations.about;

  useEffect(() => {
    let isActive = true;
    let unlisten: UnlistenFn | undefined;

    const loadAboutData = async () => {
      try {
        // Promise.all 并行读取设置和版本号，比顺序 await 少一次等待。
        const [loadedSettings, version] = await Promise.all([
          getSettings(),
          getAppVersion(),
        ]);

        if (!isActive) {
          return;
        }

        setSettings(normalizeSettings(loadedSettings));
        setAppVersion(version);
      } catch (error) {
        console.error("加载关于窗口失败:", error);
      }
    };

    void loadAboutData();
    void listenToSettingsUpdated((updatedSettings) => {
      setSettings(normalizeSettings(updatedSettings));
    }).then((unsubscribe) => {
      unlisten = unsubscribe;
      reportAuxiliaryListenerReady("settingsUpdated");
    });

    return () => {
      isActive = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void hideCurrentWindow();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleOpenLogs = async () => {
    try {
      setDiagnosticMessage("");
      await openLogsDir();
    } catch (error) {
      console.error("打开日志目录失败:", error);
      setDiagnosticMessage(t.openLogsError);
    }
  };

  const handleCopyDiagnostics = async () => {
    try {
      await copyDiagnosticReport();
      setDiagnosticMessage(t.copyDiagnosticsSuccess);
    } catch (error) {
      console.error("复制诊断信息失败:", error);
      setDiagnosticMessage(t.copyDiagnosticsError);
    }
  };

  const handleReportIssue = async () => {
    try {
      setDiagnosticMessage("");
      await openIssueReport();
    } catch (error) {
      console.error("打开问题反馈页面失败:", error);
      setDiagnosticMessage(t.reportIssueError);
    }
  };

  const handleOpenProjectLink = async (target: ProjectLinkTarget) => {
    try {
      setDiagnosticMessage("");
      await openProjectLink(target);
    } catch (error) {
      console.error("打开项目链接失败:", error);
      setDiagnosticMessage(t.openLinkError);
    }
  };

  return (
    <DialogWindowFrame className={ui.aboutWindowFrame}>
      <div className={ui.dialogPanel}>
        <DialogStatusBar
          centerTitle
          controlsLabels={translations.windowControls}
          title={t.title}
        />

        <div className={ui.aboutContent}>
          <section className={ui.aboutHero} aria-labelledby="about-app-name">
            <div className={ui.aboutHeroIdentity}>
              <img
                className={ui.aboutHeroIcon}
                src={appIconUrl}
                alt=""
                aria-hidden="true"
              />
              <h2 className={ui.aboutHeroName} id="about-app-name">
                {APP_NAME}
              </h2>
              <span className={ui.aboutHeroVersion}>{t.version(appVersion)}</span>
            </div>
            <p className={ui.aboutDescription}>{t.description}</p>
          </section>

          <div className={ui.aboutPrimaryActions} aria-label={t.linksLabel}>
            {([
              ["github", t.githubLabel],
              ["homepage", t.homepageLabel],
            ] as const).map(([target, label]) => (
              <button
                className={ui.aboutAccentButton}
                key={target}
                onClick={() => {
                  void handleOpenProjectLink(target);
                }}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className={ui.aboutDiagnosticsActions}>
            <button
              className={ui.aboutDiagnosticsButton}
              onClick={handleOpenLogs}
              type="button"
            >
              {t.openLogs}
            </button>
            <button
              className={ui.aboutDiagnosticsButton}
              onClick={handleCopyDiagnostics}
              type="button"
            >
              {t.copyDiagnostics}
            </button>
            <button
              className={ui.aboutDiagnosticsButton}
              onClick={handleReportIssue}
              type="button"
            >
              {t.reportIssue}
            </button>
          </div>
          <p className={ui.aboutStatus} aria-live="polite">
            {diagnosticMessage}
          </p>
        </div>
      </div>
    </DialogWindowFrame>
  );
}
