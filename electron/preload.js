'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sufra', {
  login: credentials => ipcRenderer.invoke('auth:login', credentials),
  currentUser: () => ipcRenderer.invoke('auth:current'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  quit: () => ipcRenderer.invoke('app:quit'),
  load: () => ipcRenderer.invoke('data:load'),
  save: data => ipcRenderer.invoke('data:save', data),
  createBackup: password => ipcRenderer.invoke('backup:create', password),
  listBackups: () => ipcRenderer.invoke('backup:list'),
  restoreBackup: password => ipcRenderer.invoke('backup:restore', password),
  showDataFolder: () => ipcRenderer.invoke('app:show-data-folder'),
  onMobileOrderUpdated: callback => ipcRenderer.on('mobile:order-updated', (_event, payload) => callback(payload)),
  onRemoteManagerUpdated: callback => ipcRenderer.on('remote:manager-updated', (_event, payload) => callback(payload)),
  mobileStatus: () => ipcRenderer.invoke('mobile:status'),
  startMobile: port => ipcRenderer.invoke('mobile:start', port),
  stopMobile: () => ipcRenderer.invoke('mobile:stop'),
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  print: options => ipcRenderer.invoke('app:print', options || {})
});
