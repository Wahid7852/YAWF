'use strict';

const { BrowserWindow } = require('electron');
const path = require('node:path');
const { windowBackground } = require('./theme');

let win = null;

function createPreferencesWindow(parent, i18n) {
  if (win && !win.isDestroyed()) {
    win.focus();
    return win;
  }

  win = new BrowserWindow({
    width: 480,
    height: 720,
    resizable: true, // longer translations scroll instead of clipping
    minWidth: 400,
    minHeight: 320,
    parent,
    backgroundColor: windowBackground(),
    title: i18n.t('prefs.title'),
    webPreferences: {
      preload: path.join(__dirname, 'preferencesPreload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'preferences.html'));
  win.on('closed', () => {
    win = null;
  });

  return win;
}

module.exports = { createPreferencesWindow };
