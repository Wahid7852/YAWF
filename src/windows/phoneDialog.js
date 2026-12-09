'use strict';

const { BrowserWindow } = require('electron');
const path = require('node:path');
const { windowBackground } = require('./theme');

let win = null;

function createPhoneDialog(parent, i18n) {
  if (win && !win.isDestroyed()) {
    win.focus();
    return win;
  }

  win = new BrowserWindow({
    width: 380,
    height: 170,
    resizable: false,
    parent,
    modal: true,
    backgroundColor: windowBackground(),
    title: i18n.t('phoneDialog.title'),
    webPreferences: {
      preload: path.join(__dirname, 'phoneDialogPreload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'phoneDialog.html'));
  win.on('closed', () => {
    win = null;
  });

  return win;
}

module.exports = { createPhoneDialog };
