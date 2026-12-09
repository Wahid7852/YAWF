'use strict';

const { BrowserWindow } = require('electron');
const path = require('node:path');

let win = null;

function createPreferencesWindow(parent, i18n) {
  if (win && !win.isDestroyed()) {
    win.focus();
    return win;
  }

  win = new BrowserWindow({
    width: 480,
    height: 420,
    resizable: true, // longer translations scroll instead of clipping
    minWidth: 400,
    minHeight: 320,
    parent,
    backgroundColor: '#1e1e1e', // matches the pages' dark background: no white flash while loading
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
