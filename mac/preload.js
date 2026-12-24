// Gives the Better Fly page (and only that page) a small bridge to the Mac app.
const { contextBridge, ipcRenderer } = require('electron');
if (location.origin === 'https://moaz393.github.io') {
  let last = null, heard = null;
  ipcRenderer.on('bf:update', (e, d) => { last = d; if (heard) heard(d); });
  contextBridge.exposeInMainWorld('bfDesktop', {
    island: (d) => ipcRenderer.send('bf:island', d),
    onAction: (f) => ipcRenderer.on('bf:action', (e, a) => f(a)),
    onShow: (f) => ipcRenderer.on('bf:show', () => f()),
    onUpdate: (f) => { heard = f; if (last) f(last); },
    startUpdate: () => ipcRenderer.send('bf:update-start'),
    downloadUpdate: () => ipcRenderer.send('bf:update-download')
  });
}
