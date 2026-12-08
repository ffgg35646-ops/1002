'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sufra', {
  login: credentials => ipcRenderer.invoke('auth:login', credentials),
  currentUser: () => ipcRenderer.invoke('auth:current'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  load: () => ipcRenderer.invoke('data:load'),
  save: data => ipcRenderer.invoke('data:save', data),
  createBackup: () => ipcRenderer.invoke('backup:create'),
  listBackups: () => ipcRenderer.invoke('backup:list'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  showDataFolder: () => ipcRenderer.invoke('app:show-data-folder'),
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  print: options => ipcRenderer.invoke('app:print', options || {})
});
