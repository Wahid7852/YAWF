'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yawf', {
  unlock: (passphrase) => ipcRenderer.invoke('lock:unlock', passphrase),
  getI18n: () => ipcRenderer.invoke('i18n:get-dict'),
});
