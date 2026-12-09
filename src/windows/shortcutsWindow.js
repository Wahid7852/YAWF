'use strict';

const { BrowserWindow } = require('electron');
const path = require('node:path');
const { windowBackground } = require('./theme');

let win = null;

function createShortcutsWindow(parent, i18n) {
  if (win && !win.isDestroyed()) {
    win.focus();
    return win;
  }

  win = new BrowserWindow({
    width: 420,
    height: 520,
    resizable: false,
    parent,
    backgroundColor: windowBackground(),
    title: i18n.t('shortcuts.title'),
    webPreferences: {
      preload: path.join(__dirname, 'shortcutsPreload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'shortcuts.html'));
  win.on('closed', () => {
    win = null;
  });

  return win;
}

module.exports = { createShortcutsWindow };
