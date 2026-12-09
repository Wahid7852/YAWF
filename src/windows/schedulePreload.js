'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yawf', {
  getContext: () => ipcRenderer.invoke('schedule:context'),
  list: () => ipcRenderer.invoke('schedule:list'),
  add: (item) => ipcRenderer.invoke('schedule:add', item),
  cancel: (id) => ipcRenderer.invoke('schedule:cancel', id),
  getI18n: () => ipcRenderer.invoke('i18n:get-dict'),
});
