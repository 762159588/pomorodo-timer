/**
 * Preload script — the security boundary.
 * Exposes only the APIs the renderer needs via contextBridge.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('set-always-on-top', flag),
  getAlwaysOnTop: () => ipcRenderer.invoke('get-always-on-top'),
  showNotification: (title, body) => ipcRenderer.invoke('show-notification', { title, body }),
  updateTrayTooltip: (text) => ipcRenderer.invoke('update-tray-tooltip', text),
  minimizeToTray: () => ipcRenderer.invoke('minimize-to-tray'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
});
