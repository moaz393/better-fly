const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('island', {
  onShow: (f) => ipcRenderer.on('island:show', (e, d) => f(d)),
  onHide: (f) => ipcRenderer.on('island:hide', () => f()),
  action: (a) => ipcRenderer.send('island:action', a)
});
