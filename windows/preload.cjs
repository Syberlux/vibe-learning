const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibeDesktop', {
  state: () => ipcRenderer.invoke('vibe:window', 'state'),
  minimize: () => ipcRenderer.invoke('vibe:window', 'minimize'),
  maximize: () => ipcRenderer.invoke('vibe:window', 'maximize'),
  close: () => ipcRenderer.invoke('vibe:window', 'close'),
});
