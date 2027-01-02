<div align="center">

# YAWF

**Yet Another WhatsApp Fork**

An unofficial WhatsApp desktop client for Linux and Windows, built on Electron.

[![Build](https://github.com/Wahid7852/YAWF/actions/workflows/build.yml/badge.svg)](https://github.com/Wahid7852/YAWF/actions/workflows/build.yml)
[![Release](https://github.com/Wahid7852/YAWF/actions/workflows/release.yml/badge.svg)](https://github.com/Wahid7852/YAWF/actions/workflows/release.yml)
[![Latest release](https://img.shields.io/github/v/release/Wahid7852/YAWF)](https://github.com/Wahid7852/YAWF/releases/latest)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20Windows-lightgrey)

[Install](#install) · [Features](#features) · [Shortcuts](#keyboard-shortcuts) · [Contributing](CONTRIBUTING.md)
</div>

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
- Open WhatsApp Web chats and group invites inside the app from links in the page, context menus, or URL command-line arguments (`web.whatsapp.com`, `chat.whatsapp.com`, `wa.me`, `api.whatsapp.com/send`, `whatsapp:`)
- In newly built Linux packages, Preferences can make YAWF the system handler for web links; non-WhatsApp links open in the browser that was previously the default. Windows still requires selecting YAWF for HTTP and HTTPS in Default apps after registration.
- CLI remote control: `yawf --show | --hide | --refresh | --quit`
- Custom CSS: `~/.config/yawf/user.css` (Linux), `%APPDATA%\yawf\user.css` (Windows)
- 16 UI languages, follows the OS locale
- Zoom, fullscreen, native Chromium spellcheck

### Privacy

See the [YAWF privacy policy](PRIVACY.md) for data storage, sharing, and deletion.

- App lock: passphrase overlay on launch, on idle, on hide/minimize, or on `Ctrl+L`. Wrong guesses are throttled
- Blur mode: chat names, previews, avatars and messages blur until hovered
- Optional blur of the whole window while it is not focused

### Productivity

- Send later: `Ctrl+Shift+L` schedules a message for any chat, with a queue you can cancel from
- Snippets: type `;addr` then Space or Tab to expand saved text (define them in Preferences)
- Scriptable: `POST /api/v1/messages` sends or schedules through the [local API](docs/automation-api.md)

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
| `Ctrl+Shift+L` | Send a message later |
| `Ctrl+L` | Lock the app (after setting a passphrase in Preferences) |
| `Ctrl+/` | Shortcut list |

`Ctrl+Enter` to send (instead of `Enter`) is opt-in under Preferences.

## License

GPL-3.0, see [`LICENSE`](LICENSE). Not affiliated with WhatsApp or Meta.
