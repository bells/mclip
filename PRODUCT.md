# Product

## Register

product

## Users

MClip is for people who copy text, screenshots, and files during normal desktop work and need to recover or reuse recent clipboard items without switching into a full application. They are usually in the middle of another task, so the UI must open quickly, scan quickly, and get out of the way.

## Product Purpose

MClip is a tray-first clipboard history tool for macOS and Windows, with a Linux x86_64 preview implementation pending native desktop verification. It keeps local clipboard history for text, images, and files, deduplicates repeated content, and lets users search, preview, copy, delete, and configure history behavior from compact desktop windows. File history should restore files as files rather than as path-only text. Success means the user can restore the right clipboard item with minimal reading and minimal interruption.

## Current Release Baseline

[MClip v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) was published on December 13, 2026. See the [verification record](openspec/changes/prepare-v1-0-0-release/verification.md) for release assets, native coverage and rollback.

MClip v1.0.0 已于 2026-12-13 发布，提供 macOS ARM64、Windows x64 和 Linux x86_64 预览包，另有对应的 CLI 和 SHA-256 校验文件。

The desktop shell provides:

- System, light, and dark appearance across every Tauri window.
- New installs retain 200 ordinary history items by default, configurable from 10 to 5,000. The main list defaults to 10 items and can show up to 1,000 within the retention limit. Archive groups default to 50 items and can contain 5–100. Row numbers and main-window branding are configurable.
- Pinned items (default admission limit 10, configurable from 5 to 20 in History settings) appear before ordinary history, ordered by most recent pin time. Lowering the cap preserves existing pins. Passive Pin icons occupy their number slot; ordinary rows start at 1 and unmodified 1–9/0 select the first ten outside text editing. They do not consume ordinary retention or main/archive count limits; repeated copying preserves the pin time.
- A bounded main-window history scroller that keeps search and footer actions available.
- Compact text/file rows and taller image rows that preserve useful thumbnails in the main list and archive previews.
- Archive previews measured from rendered content, with a separate hover-detail window and one canonical active target shared by search, keyboard, and pointer input.
- A dedicated image viewer that opens maximized, restores to a 720×520 frame, and supports pinning, copy, Save as PNG, deletion, and Escape-to-close. Copy (Cmd/Ctrl+C, Shift skips Auto Paste) runs the same pipeline as selecting the image in the list: close the viewer and restore the main window layer, write the clipboard, hide the main window, then follow Auto Paste. Save as (Cmd/Ctrl+S) opens the native save dialog with a default name of `MClip-YYYYMMDD-HHMMSS.png` in local time and copies the PNG the app already stored (bounded and re-encoded on capture, not the original clipboard bitmap). While the dialog is open the viewer stays open with copy, save, maximize, delete, and close disabled, and a pending Escape close is deferred until the save ends. The destination path comes only from the native dialog; the frontend receives only saved, cancelled, or a reason code.
- Consistent detail-owned deletion, color-code and emoji affordances, and complete file-path details. File details offer Copy path, which writes plain absolute paths (one per line for several files) through the same dismiss and auto-paste pipeline as selection; the copied path then enters history as ordinary text.
- Text details show character count (Unicode code points), line count (editor semantics), and UTF-8 size in the metadata footer. Statistics are withheld while a sensitive item is masked and appear only after an explicit reveal. Text over 64 KiB renders a leading fragment with Show all; copying and statistics always use the full text, including records that predate any capture limit.
- A startup tier that creates only `main` eagerly, warms the preview family, and creates About, Preferences, the image viewer, and quick actions on demand.
- Revisioned snapshot/delta history updates and a bounded 32 MiB single-flight image cache, reducing work in hidden windows without changing the local-only data boundary.
- A local `mclip-cli` Agent Mode plus version-aware, SHA-256-verified, recoverable desktop and public installation.
- A searchable Preferences Settings Center with Behavior, Appearance, History, Privacy, Text Actions, and Agent CLI destinations. Language, theme, tray icon, branding and row numbers live in Appearance; History contains save types, retention limits and main/group display counts. Controls save immediately, serialize pending changes, and show failures with rollback.
- Behavior offers manual checks and opt-in daily background checks for stable GitHub releases. A new version can be downloaded from the release page.
- Behavior lets users record or reset the global shortcut that shows and hides the main window. The default is `CommandOrControl+Shift+V`. A failed registration keeps the previous shortcut.
- Behavior ends with a read-only Shortcuts reference grouped by global, main window, and other windows. Footer action keycaps come from the same source as the main window footer; the remaining keys are declared in `src/utils/shortcutCatalog.ts` and checked against the key handlers by contract tests. Settings search reaches the group by name or by key such as `Shift+Enter` and focuses its heading; nothing in the group is editable.
- The tray can pause and resume clipboard capture. The pause state persists across restarts and existing history stays accessible. A Timed pause submenu (flat items on Linux) pauses for 5, 15, or 30 minutes and then resumes by itself; the deadline survives a restart, resuming never records what was copied while paused, and the main window shows the local time capture will resume.
- Search accepts short Chinese terms, partial identifiers, and content-type and pin filters. The search menu combines type and pin filters with keywords. Clearing the field restores the full list. Keyboard navigation yields to IME composition. Older history loads by page. Starting with v1.0.0, the desktop app and CLI share a local SQLite store. First access imports legacy JSON history and available images and keeps the original files for rollback.
- While a keyword is active, every match is highlighted in the main list rows, the group preview rows, and the detail body. Matching is a case-insensitive substring match over text the frontend already holds; type and pin prefixes are not highlighted. A hit outside the visible part of a truncated row is not marked. Highlighting never changes row height, and masked sensitive items only ever highlight the mask until they are revealed.
- Shift-click and Shift+Enter in the main or group list skip auto-paste for one selection. History action failures use localized notices. A detected paste failure after hiding the window is shown when it reopens. Dispatch success cannot confirm insertion in another application.
- The CLI can return the latest item of a requested kind, for example `mclip-cli get --latest --kind text --raw`.
- Local sensitive-text classification and fixed display masking, explicit reveal/copy of originals, and capture exclusion by stable source identity. Ignored applications are managed with a native picker and removable list; pure Wayland source exclusion remains unavailable. Masking is not encryption at rest.
- Bounded JSON, Base64, and URL-component transformations in an independent quick-action window and CLI pipelines. Desktop results stay in memory until explicitly copied or confirmed for replacement; CLI transforms emit their result for pipeline use.
- Chinese, English, and Japanese desktop and website copy. Follow System resolves Chinese and Japanese locales accordingly, and otherwise falls back to English; CLI commands/help/output remain English-first.
- Compact footer actions with visible platform-specific shortcut keycaps; clearing history still requires confirmation. The native tray context menu also opens Preferences.
- Text detail actions use compact JSON / Base64 / URL-component rows; result windows prioritize Copy and confirm Replace. Light/dark/system settings update open windows.

The recorded [v0.1.1 performance protocol](performance/final-v0.1.1-runtime-performance.md) on an Apple M2 macOS release build measured tray-ready median improving from 449.12 ms to 218.51 ms (51.3%) and repeated image-viewer shell median improving from 384.62 ms to 49.37 ms (87.2%). These are historical macOS measurements, not benchmarks of every later commit. Windows artifact/device benchmarks and complete native smoke remain separate evidence requirements.

The app has no accounts, cloud sync, remote clipboard storage, or uploaded usage telemetry. Diagnostics and opt-in performance measurements are local. Manual checks, opt-in automatic update checks, and explicit CLI installation may contact GitHub.

## Platform And Delivery Boundaries

- macOS uses ad-hoc signing and is not notarized; Windows installers are unsigned and may need the WebView2 bootstrapper.
- Linux x86_64 preview assets include DEB, AppImage, CLI, and checksum files. Installation, clipboard ownership, tray positioning and compositor behavior are covered by the [Linux native smoke protocol](docs/linux-support.md#native-smoke-protocol).
- Linux capabilities are reported independently as available, degraded, or unavailable. X11/XWayland and each named Wayland compositor require their own native evidence; Linux signature-first polling remains an open implementation task.
- The v1.0.0 workflow verified all three CLI binaries against their SHA-256 companions and checked Linux package availability. Packaged desktop behavior and public installer tests are tracked separately.

## Brand Personality

Quiet, precise, local-first. The interface should feel like a focused desktop utility: dense enough for repeated use, calm enough for everyday background work, and trustworthy with private clipboard data.

## Anti-references

This should not look like a marketing page, a permanent large-window productivity suite, a decorative glass panel, or a theme experiment. Avoid ornamental effects that compete with the clipboard content, oversized typography, loud color fields, vague empty states, and any preview behavior that makes the main window feel wider or less predictable.

## Design Principles

1. Preserve task focus: content, search, preview, and copy actions take priority over decoration.
2. Keep the tray-tool footprint: windows stay compact, predictable, and fast to dismiss.
3. Separate preview intent: group previews and item detail previews are different surfaces, even when they share renderers.
4. Make state visible: selection, hover, focus, disabled, errors, and saving states must be readable without relying on motion alone.
5. Respect local trust: copy, diagnostics, and settings language should be specific about local behavior and avoid remote-service assumptions.
6. Keep configuration reversible: display counts, theme, row numbers, and branding change presentation without changing stored clipboard content.
7. Treat platform parity as a release requirement: macOS and Windows should expose the same core workflows even when their native implementations differ. Advertise Linux workflows only to the level supported by recorded session evidence.

## Interaction Model

- The main window is a fixed-width, tray-anchored utility surface.
- Search and footer actions remain fixed; only history and archive navigation scroll.
- `preview` owns either one item detail or an archive list. In archive mode, `preview-detail` owns the active row’s independent detail.
- Preview windows stay non-focusable and use native pointer hit testing so moving between related windows does not dismiss them.
- `image-viewer` is a focusable, resizable detail surface. It opens maximized while the main window remains visible below it, then restores the main window’s previous layering and dismissal behavior when closed.
- About and Preferences are separate fixed-size dialogs with an explicit title-bar drag region.
- `quick-action` is a separate, focusable 560×420 result window with copy and confirmed replacement actions.
- Theme and language apply consistently to all seven window labels: `main`, `preview`, `preview-detail`, `image-viewer`, `about`, `quick-action`, and `preferences`.

## Accessibility & Inclusion

Target practical WCAG AA readability for text and controls. Preserve keyboard workflows for search, selection, confirmation, settings, and dismissal. Keep focus states visible, support reduced motion, avoid color-only state communication, and keep Chinese, English, and Japanese UI copy aligned.
