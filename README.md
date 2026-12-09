<div align="center">

# YAWF

**Yet Another WhatsApp Fork**

An unofficial WhatsApp desktop client for Linux and Windows, built to outlive the page it wraps.

[![Build](https://github.com/Wahid7852/YAWF/actions/workflows/build.yml/badge.svg)](https://github.com/Wahid7852/YAWF/actions/workflows/build.yml)
[![Release](https://github.com/Wahid7852/YAWF/actions/workflows/release.yml/badge.svg)](https://github.com/Wahid7852/YAWF/actions/workflows/release.yml)
[![Latest release](https://img.shields.io/github/v/release/Wahid7852/YAWF)](https://github.com/Wahid7852/YAWF/releases/latest)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20Windows-lightgrey)

[Install](#install) · [Features](#features) · [Shortcuts](#keyboard-shortcuts) · [Automation API](docs/automation-api.md) · [Contributing](CONTRIBUTING.md)

<img src="screenshots/login.png" alt="YAWF showing the WhatsApp Web login screen" width="760" />

</div>

## Why YAWF

WhatsApp Web crashes, hangs and leaks memory regardless of the shell around it. Most wrappers are a webview and a tray icon. YAWF treats the page as the part that fails and builds the app around that.

- **Recovers on its own.** Reloads after renderer crashes and WhatsApp's own "something went wrong" screen, with backoff so it never loops.
- **Stays lean.** Idle heap reset after 4h, V8 capped at 40% of physical RAM, live resource monitor built in.
- **Built for power users.** Markdown shortcuts, image paste, screenshot straight into a chat, multiple isolated accounts, a local automation API.

Originally a C++/gtkmm/WebKitGTK app forked from [xeco23/WasIstLos](https://github.com/xeco23/WasIstLos). Rewritten from scratch on Electron as of 3.0.0.

## Install

### Windows

Grab one from [Releases](https://github.com/Wahid7852/YAWF/releases/latest):

| File | What it is |
|---|---|
| `YAWF-Setup-<version>.exe` | Per-user installer, no admin needed |
| `YAWF-<version>-portable.exe` | Single file, no install |

Builds aren't code-signed yet. SmartScreen will warn on first run: **More info**, then **Run anyway**.

### Linux

| Format | How |
|---|---|
| `.deb` `.rpm` `.AppImage` | Download from [Releases](https://github.com/Wahid7852/YAWF/releases/latest) |
| Arch (`.pacman`) | `sudo pacman -U yawf-*.pacman` |
| Arch (from source) | `makepkg -si` in [`packaging/aur`](packaging/aur) (AUR package not published yet) |
| Snap, Flatpak | Not published yet |

### From source

```sh
git clone https://github.com/Wahid7852/YAWF.git
cd YAWF
npm install
npm start
```

## Features

### Desktop integration

- Tray icon with unread count, system notifications, autostart
- Multiple accounts: `yawf --profile <name>`, one isolated session per profile
- Open a chat by phone number (dialog or `whatsapp:` deep link)
- CLI remote control: `yawf --show | --hide | --refresh | --quit`
- Custom CSS: `~/.config/yawf/user.css` (Linux), `%APPDATA%\yawf\user.css` (Windows)
- 16 UI languages, follows the OS locale
- Zoom, fullscreen, native Chromium spellcheck

### Reliability

- Auto-recovery on renderer crash and in-page error screens
- Idle heap reset (default 4h, configurable)
- V8 heap limit at 40% of physical RAM
- Resource monitor (`Ctrl+Shift+R`): live per-process CPU and RAM

### Automation API

Local HTTP API with API keys, webhooks and an audit log. See [`docs/automation-api.md`](docs/automation-api.md).

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+B` / `Ctrl+I` | Wrap selection in `*bold*` / `_italic_` |
| `Ctrl+Shift+X` / `Ctrl+Shift+M` | Wrap in `~strikethrough~` / monospace |
| `Ctrl+Shift+N` | Clear formatting from selection |
| `Ctrl+Shift+V` | Force image-only paste from clipboard |
| `Ctrl+Shift+S` | Capture a screen region into the chat |
| `Ctrl+Shift+P` | Open a chat by phone number |
| `Alt+↑` / `Alt+↓` | Previous / next chat |
| `Ctrl+F` | Search chats |
| `Ctrl+Shift+F` | Search within the open chat |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `F11` | Fullscreen |
| `Ctrl+/` | Shortcut list |

`Ctrl+Enter` to send (instead of `Enter`) is opt-in under Preferences.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="screenshots/preferences.png" alt="Preferences window" height="300" /><br /><sub>Preferences</sub></td>
    <td align="center"><img src="screenshots/shortcuts.png" alt="Keyboard shortcuts window" height="300" /><br /><sub>Shortcuts</sub></td>
    <td align="center"><img src="screenshots/phone-dialog.png" alt="Open chat by phone number dialog" height="300" /><br /><sub>Open by number</sub></td>
  </tr>
  <tr>
    <td colspan="3" align="center">
      <img src="screenshots/resource-monitor.png" alt="Live resource monitor" height="300" />
      <img src="screenshots/api-dashboard.png" alt="Automation API dashboard" height="300" />
      <br /><sub>Resource monitor · Automation API dashboard</sub>
    </td>
  </tr>
</table>

## Compared to elecwhat

Both are Electron, so the numbers compare engineering choices, not engines. Fresh launch, idle at the login screen, RSS summed across all processes, measured on a 16 GB machine:

| | RSS | CPU |
|---|---|---|
| YAWF (~45s uptime) | ~780 MB | settles to near-idle |
| [elecwhat](https://github.com/piec/elecwhat) (~90s uptime) | ~1785 MB | pinned at 85-92% |

## Known gaps

- Windows builds are cross-built and CI-tested, but haven't had a full manual pass on real hardware (calls, tray, notifications, screenshot-to-chat)
- No macOS build
- `.rpm` untested locally (no `rpmbuild` in dev), same pipeline as the verified `.deb` and `.pacman`
- The 16 translations are AI-generated, no native-speaker review yet
- Flatpak and PPA are unpublished

What has and hasn't been verified, and how, is in [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Building

```sh
npm run dist:linux   # .deb .AppImage .rpm .pacman
npm run dist:win     # NSIS installer + portable (needs wine on Linux)
```

Both go through electron-builder (`electron-builder.yml`). Snap needs the CI-only `snapcore/action-build` wrapper. Release process: [`RELEASING.md`](RELEASING.md).

## License

GPL-3.0, see [`LICENSE`](LICENSE). Not affiliated with WhatsApp or Meta.
