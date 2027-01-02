'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yawf', {
  getSettings: () => ipcRenderer.invoke('settings:get-all'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  setLock: (current, next) => ipcRenderer.invoke('lock:set', { current, next }),
  removeLock: (current) => ipcRenderer.invoke('lock:remove', { current }),
  getI18n: () => ipcRenderer.invoke('i18n:get-dict'),
  makeDefault: () => ipcRenderer.invoke('links:make-default'),
});
