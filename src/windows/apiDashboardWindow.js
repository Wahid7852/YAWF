'use strict';

const { BrowserWindow } = require('electron');
const path = require('node:path');
const { windowBackground } = require('./theme');

let win = null;

function createApiDashboard(parent, i18n) {
  if (win && !win.isDestroyed()) {
    win.focus();
    return win;
  }

  win = new BrowserWindow({
    width: 640,
    height: 600,
    resizable: true,
    parent,
    backgroundColor: windowBackground(),
    title: i18n.t('apiDashboard.title'),
    webPreferences: {
      preload: path.join(__dirname, 'apiDashboardPreload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'apiDashboard.html'));
  win.on('closed', () => {
    win = null;
  });

  return win;
}

module.exports = { createApiDashboard };
