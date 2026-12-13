# Linux desktop support

This document defines the v1.0.0 Linux x86_64 preview and its native
verification protocol. The [December 13, 2026 release](https://github.com/bells/mclip/releases/tag/v1.0.0) includes
`MClip_1.0.0_amd64.deb` and `MClip_1.0.0_amd64.AppImage`. See the [v1.0.0 verification record](../openspec/changes/prepare-v1-0-0-release/verification.md)
for candidate builds and session evidence.

## Build target and prerequisites

- Architecture: `x86_64-unknown-linux-gnu` on Ubuntu 24.04.
- Node.js: 24, installed through `actions/setup-node`.
- Package manager: pnpm 10.33.0, installed through `pnpm/action-setup` with a frozen workspace lockfile.
- Rust: stable with `rustfmt`.
- Native packages: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`,
  `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, and `libfuse2`.
- Configured desktop bundles: Debian package (`.deb`) and AppImage, built with `pnpm run tauri:build --bundles deb,appimage`.
- Configured CLI assets: `mclip-cli-linux-x64` and
  `mclip-cli-linux-x64.sha256`.

Tauri derives the Debian package name `m-clip` from the v1.0.0 display name
MClip. The package declares that it replaces, conflicts with, and provides the
older `mclip` package. Both versions use the same app configuration directory.

A successful CI run can establish source compatibility and package production only; workflow configuration alone establishes neither. It does not prove
clipboard ownership, tray activation, global shortcuts, transparent window
behavior, panel anchoring, or launch-at-login in a real desktop session.

## Session capability tiers

| Session | Clipboard | Source app identity | Notes |
| --- | --- | --- | --- |
| X11 | In-process `arboard` X11 backend | Best-effort `WM_CLASS` | Native smoke required |
| XWayland | Wayland data-control first, X11 fallback | Best-effort X11 identity | A fallback is reported as degraded |
| Pure Wayland with data-control | In-process `arboard` data-control backend | Unavailable | Compositor-specific smoke required |
| Pure Wayland without data-control | Unavailable | Unavailable | Never reported as successful monitoring |

Clipboard, clipboard writes, tray activation, global shortcut, source-app
identity, launch at login, and auto paste are reported independently. A failure
in one capability must not make another capability appear unavailable.

The runtime must not invoke `wl-copy`, `wl-paste`, `xclip`, or `xsel`. Linux
clipboard access stays inside the graphical MClip process. The process owns one
bounded, serialized clipboard broker so desktop writes remain serviceable under
Linux selection ownership rules. Short-lived CLI writes use arboard's bounded
two-second ownership handoff; a real-session paste-after-exit smoke remains
required because clipboard-manager behavior differs between desktops.

Linux polls the broker every 500 ms. As of 2026-12-12, an image read
compares the dimensions and raw RGBA digest with the capture baseline or
last committed signature before alpha correction, resizing and PNG encoding.
A failed write can retry the same image. This still reads pixels through
arboard. File-list and text reads also continue on each poll, including
image probes for single files. Full signature-first polling remains open in
[`add-linux-desktop-support`](../openspec/changes/add-linux-desktop-support/tasks.md).

## Launch at login

Linux uses the official Tauri autostart plugin as a backend-only adapter. It
writes the user-scoped XDG autostart `.desktop` entry used by the graphical
session. Preferences continues to call MClip's typed `save_settings` command;
it does not call plugin commands directly and therefore does not receive
autostart or shell permissions. A failed enable/disable operation aborts the
settings write, so the immediate-save UI rolls back instead of persisting a
false value.

No systemd user service, root write, shell profile edit, or second history
writer is installed.

## Tray activation

The pinned `tray-icon` 0.21.3 Linux backend uses AppIndicator. It does not
emit `TrayIconEvent` clicks, supply icon geometry, or honor
`show_menu_on_left_click(false)`. Whether a left click opens the menu depends
on the panel/desktop host; the macOS native-menu repair does not change this.

The Linux tray menu therefore includes a localized **Open MClip** entry before
Preferences. It explicitly shows the main window at the centered fallback
placement without relying on tray click events or the global shortcut. Language
changes update the existing menu item. `CommandOrControl+Shift+V` remains another
entrypoint when shortcut registration succeeds.

Native smoke must check opening through this menu with the shortcut unavailable,
and the actual left/right-click behavior on each supported desktop. A successful
menu-based opening does not establish icon-adjacent positioning.

## Native smoke protocol

For every supported row, record the distribution, desktop environment,
compositor, display protocol, package format, and architecture. Install the
release-mode package and verify each item independently:

1. Text, PNG image, and URI file-list capture and restoration.
2. Clipboard content remains pasteable after desktop and CLI writes.
3. Tray **Open MClip**, actual left/right-click behavior, and
   `CommandOrControl+Shift+V`, including opening through the menu when the
   shortcut is unavailable.
4. Main-window anchoring for top, bottom, left, and right panels on the clicked
   monitor, including negative coordinates and mixed scaling.
5. Fixed-width main window, lazy auxiliary windows, and non-focusable
   `preview`/`preview-detail` behavior.
6. Search, copy, auto paste, delete, clear, image viewer, About, and the current
   Preferences Settings Center.
7. XDG launch-at-login enable, relaunch, disable, and write-failure rollback.

Record unverified cells as unverified, and failed cells with the observed failure.
Runtime capability states (`available`, `degraded`, `unavailable`) are separate
from evidence status: an untested session is not automatically a runtime failure.
Results from X11,
XWayland, or one Wayland compositor must not be generalized to another.

## v1.0.0 preview scope

The preview excludes the following.

- Linux ARM64 prebuilt desktop or CLI assets.
- AUR, Flatpak, Snap, RPM, or distro-repository publication.
- External clipboard executables.
- A background daemon or systemd user service.
- Universal Wayland, portal, tray, shortcut, or source-identity claims.
