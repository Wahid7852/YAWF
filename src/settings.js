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
  externalBrowserDesktopId: '',
  externalBrowserPath: '',
};

const VALIDATORS = {
  idleReloadHours: (v) => Number.isInteger(v) && v >= 0 && v <= 24,
  zoomFactor: (v) => Number.isFinite(v) && v >= 0.5 && v <= 3,
  appLockIdleMinutes: (v) => Number.isInteger(v) && v >= 0 && v <= 240,
  apiPort: (v) => Number.isInteger(v) && v >= 1 && v <= 65535,
  apiBindAddress: (v) => typeof v === 'string' && v.length > 0 && v.length <= 255,
  apiRateLimitPerMin: (v) => Number.isInteger(v) && v >= 1 && v <= 10000,
  apiMessageRateLimitPerMin: (v) => Number.isInteger(v) && v >= 1 && v <= 1000,
  snippets: (v) => typeof v === 'string' && v.length <= 100000,
  windowState: (v) => v === null || (typeof v === 'object' && !Array.isArray(v) &&
    [v.x, v.y, v.width, v.height].every(Number.isFinite) && v.width >= 100 && v.height >= 100 && typeof v.maximized === 'boolean'),
};

class Settings {
  constructor(userDataDir) {
    this._file = path.join(userDataDir, 'settings.json');
    this._data = { ...DEFAULTS };
    for (const [key, value] of Object.entries(this._load() || {})) {
      try { this._validate(key, value); this._data[key] = value; } catch { /* use default */ }
    }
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
    this._validate(key, value);
    this._data[key] = value;
    this._save();
  }

  _validate(key, value) {
    if (!(key in DEFAULTS)) throw new Error(`unknown setting "${key}"`);
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`setting "${key}" must be finite`);
    if (value === null && DEFAULTS[key] !== null) throw new Error(`setting "${key}" cannot be null`);
    if (value !== null && DEFAULTS[key] !== null && typeof value !== typeof DEFAULTS[key]) throw new Error(`setting "${key}" must be a ${typeof DEFAULTS[key]}`);
    if (VALIDATORS[key] && !VALIDATORS[key](value)) throw new Error(`setting "${key}" is out of range`);
  }
}

module.exports = { Settings, DEFAULTS };
