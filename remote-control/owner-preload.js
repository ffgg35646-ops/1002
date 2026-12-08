'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ownerControl', {
  getConfig: () => ipcRenderer.invoke('owner:get-config'),
  connect: value => ipcRenderer.invoke('owner:connect', value),
  onSetupError: callback => ipcRenderer.on('owner:setup-error', (_event, message) => callback(message))
});
