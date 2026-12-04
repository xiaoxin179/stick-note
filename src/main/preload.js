const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stickNoteAPI', {
  resizeWindow: (size) => ipcRenderer.send('note:resize', size),
  saveNote: (payload) => ipcRenderer.invoke('note:save', payload),
  listNotes: () => ipcRenderer.invoke('notes:list'),
  getNote: (id) => ipcRenderer.invoke('notes:get', id),
  deleteNote: (id) => ipcRenderer.invoke('notes:delete', id),
  openNote: (id) => ipcRenderer.send('note:open', id),
  closeWindow: () => ipcRenderer.send('note:close'),
  createNote: () => ipcRenderer.send('note:create'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setShortcut: (shortcut) => ipcRenderer.invoke('config:set-shortcut', shortcut),
  setAutoStart: (enabled) => ipcRenderer.invoke('config:set-auto-start', enabled),
  openSettings: () => ipcRenderer.send('app:open-settings'),
  openManager: () => ipcRenderer.send('app:open-manager'),
  openDataDir: () => ipcRenderer.send('app:open-data-dir'),
  onShortcutUpdated: (callback) => {
    const listener = (_event, shortcut) => callback(shortcut);
    ipcRenderer.on('config:shortcut-updated', listener);
    return () => ipcRenderer.removeListener('config:shortcut-updated', listener);
  },
  onNotesUpdated: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('notes:updated', listener);
    return () => ipcRenderer.removeListener('notes:updated', listener);
  },
});
