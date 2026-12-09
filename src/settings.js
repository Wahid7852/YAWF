'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic } = require('./jsonFile');

const DEFAULTS = {
  ctrlEnterToSend: false,
  closeToTray: true,
  startMinimized: false,
  autostart: false,
  idleReloadHours: 4,
  zoomFactor: 1.0,
  windowState: null, // { x, y, width, height, maximized } of the main window
  privacyBlur: false, // blur chat names, previews and messages until hovered
  privacyBlurOnFocusLoss: false, // blur the whole window while it is not focused
  appLock: '', // "salt:hash" of the passphrase, '' = no lock. Set only via the lock:set IPC.
  appLockIdleMinutes: 0, // lock after this many idle minutes, 0 = off
  lockOnHide: false, // lock when the window is hidden to the tray or minimized
  snippets: '', // one ";trigger = text" per line, see snippets.js
  apiEnabled: false,
  apiBridgeEnabled: false,
  apiPort: 7862,
  apiBindAddress: '127.0.0.1',
  apiRateLimitPerMin: 60,
  apiMessageRateLimitPerMin: 20,
  apiAuditLogBodies: false,
};

class Settings {
  constructor(userDataDir) {
    this._file = path.join(userDataDir, 'settings.json');
    this._data = { ...DEFAULTS, ...this._load() };
  }

  _load() {
    try {
      const raw = fs.readFileSync(this._file, 'utf8');
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  _save() {
    writeJsonAtomic(this._file, this._data);
  }

  get(key) {
    return this._data[key];
  }

  getAll() {
    return { ...this._data };
  }

  set(key, value) {
    if (!(key in DEFAULTS)) throw new Error(`unknown setting "${key}"`);
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`setting "${key}" must be finite`);
    if (value !== null && DEFAULTS[key] !== null && typeof value !== typeof DEFAULTS[key]) throw new Error(`setting "${key}" must be a ${typeof DEFAULTS[key]}`);
    this._data[key] = value;
    this._save();
  }
}

module.exports = { Settings, DEFAULTS };
