const path = require('path');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require('electron');
const { createStorage } = require('./storage');

const DATA_DIR = app.isPackaged
  ? path.join(app.getPath('userData'), 'data')
  : path.join(__dirname, '../../data');

const storage = createStorage(DATA_DIR);

let tray = null;
let settingsWindow = null;
let managerWindow = null;
let activeShortcut = null;
const noteWindows = new Set();
const openNotesById = new Map();

/**
 * Generates a 16x16 RGBA sticky-note icon for the Windows system tray.
 * @returns {Electron.NativeImage}
 */
function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4, 0);

  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  for (let y = 1; y <= 14; y++) {
    for (let x = 1; x <= 14; x++) {
      // Folded bottom-right corner
      if (x >= 11 && y >= 11 && x + y > 24) continue;
      if (x >= 11 && y >= 11 && x + y === 24) {
        setPixel(x, y, 212, 165, 42);
        continue;
      }
      if (x >= 11 && y >= 11) {
        setPixel(x, y, 245, 208, 92);
        continue;
      }
      // Border
      if (x === 1 || x === 14 || y === 1 || y === 14) {
        setPixel(x, y, 217, 170, 48);
      } else if (y <= 3) {
        // Slightly darker header strip
        setPixel(x, y, 250, 218, 105);
      } else {
        // Warm sticky note body
        setPixel(x, y, 255, 244, 179);
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

/**
 * Blocks the Escape key at the Chromium input level so pressing or holding Esc
 * never accidentally triggers discard or dismisses windows.
 * @param {Electron.BrowserWindow} win
 */
function blockEscapeKey(win) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'Escape') {
      event.preventDefault();
    }
  });
}

/**
 * Creates and displays a new always-on-top frameless sticky note window,
 * or focuses the existing window if reopening a saved note by id.
 * @param {{ id?: string, content?: string, createdAt?: string } | null} [initialNote]
 */
function createNoteWindow(initialNote = null) {
  if (initialNote && initialNote.id) {
    const existing = openNotesById.get(initialNote.id);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return existing;
    }
  }

  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { workArea } = display;

  const initialWidth = 340;
  const initialHeight = 340;
  const offset = (noteWindows.size % 6) * 24;

  // Spawn near cursor if convenient, otherwise centered with cascade offset
  let x = Math.round(cursor.x - initialWidth / 2 + offset);
  let y = Math.round(cursor.y - 40 + offset);

  x = Math.max(workArea.x, Math.min(x, workArea.x + workArea.width - initialWidth));
  y = Math.max(workArea.y, Math.min(y, workArea.y + workArea.height - initialHeight));

  const win = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  blockEscapeKey(win);
  const loadOptions = initialNote && initialNote.id ? { query: { noteId: initialNote.id } } : undefined;
  win.loadFile(path.join(__dirname, '../renderer/note.html'), loadOptions);

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  noteWindows.add(win);
  if (initialNote && initialNote.id) {
    openNotesById.set(initialNote.id, win);
  }
  win.on('closed', () => {
    noteWindows.delete(win);
    for (const [noteId, mappedWin] of openNotesById.entries()) {
      if (mappedWin === win) {
        openNotesById.delete(noteId);
      }
    }
  });

  return win;
}

/**
 * Opens or focuses the shortcut configuration window.
 */
function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 400,
    height: 310,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.setAlwaysOnTop(true, 'screen-saver');
  blockEscapeKey(settingsWindow);
  settingsWindow.loadFile(path.join(__dirname, '../renderer/settings.html'));

  settingsWindow.once('ready-to-show', () => {
    settingsWindow.show();
    settingsWindow.focus();
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

/**
 * Opens or focuses the Ant Design style saved-notes management window.
 */
function openManagerWindow() {
  if (managerWindow && !managerWindow.isDestroyed()) {
    if (managerWindow.isMinimized()) managerWindow.restore();
    managerWindow.show();
    managerWindow.focus();
    return;
  }

  managerWindow = new BrowserWindow({
    width: 920,
    height: 660,
    minWidth: 720,
    minHeight: 500,
    title: 'Stick Note · 便签管理',
    autoHideMenuBar: true,
    backgroundColor: '#f5f5f5',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  blockEscapeKey(managerWindow);
  managerWindow.loadFile(path.join(__dirname, '../renderer/manager.html'));

  managerWindow.once('ready-to-show', () => {
    managerWindow.show();
    managerWindow.focus();
  });

  managerWindow.on('closed', () => {
    managerWindow = null;
  });
}

/**
 * Applies Windows login auto-start setting and persists it to config.
 * @param {boolean} enabled
 * @returns {boolean}
 */
function applyAutoStart(enabled) {
  const next = Boolean(enabled);
  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({
        openAtLogin: next,
        path: app.getPath('exe'),
      });
    } catch {
      // Ignore OS login item error
    }
  }
  storage.updateConfig({ autoStart: next });
  updateTrayMenu();
  return next;
}

function notifyNotesUpdated() {
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.webContents.send('notes:updated');
  }
}

/**
 * Registers the global shortcut to create a new sticky note.
 * @param {string} shortcut
 * @returns {{ ok: boolean, shortcut?: string, error?: string }}
 */
function registerShortcut(shortcut) {
  const candidate = String(shortcut || '').trim();
  if (!candidate) {
    return { ok: false, error: '快捷键不能为空' };
  }

  if (activeShortcut) {
    globalShortcut.unregister(activeShortcut);
  }

  let registered = false;
  try {
    registered = globalShortcut.register(candidate, () => {
      createNoteWindow();
    });
  } catch {
    registered = false;
  }

  if (!registered) {
    if (activeShortcut) {
      try {
        globalShortcut.register(activeShortcut, () => {
          createNoteWindow();
        });
      } catch {
        // Ignore rollback failure
      }
    }
    return { ok: false, error: `快捷键 "${candidate}" 注册失败，可能已被其他程序占用` };
  }

  activeShortcut = candidate;
  storage.updateConfig({ shortcut: candidate });
  updateTrayMenu();

  for (const win of noteWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send('config:shortcut-updated', candidate);
    }
  }
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.webContents.send('config:shortcut-updated', candidate);
  }

  return { ok: true, shortcut: candidate };
}

/**
 * Builds or refreshes the system tray context menu.
 */
function updateTrayMenu() {
  if (!tray) return;
  const config = storage.getConfig();
  const shortcutLabel = activeShortcut || config.shortcut;
  const menu = Menu.buildFromTemplate([
    {
      label: `新建便签 (${shortcutLabel})`,
      click: () => createNoteWindow(),
    },
    {
      label: '便签管理',
      click: () => openManagerWindow(),
    },
    {
      label: '快捷键设置...',
      click: () => openSettingsWindow(),
    },
    {
      label: '开机自启动',
      type: 'checkbox',
      checked: Boolean(config.autoStart),
      click: (item) => applyAutoStart(item.checked),
    },
    {
      label: '打开数据目录 (JSON)',
      click: () => {
        storage.getNotes(); // Ensure directory exists if needed
        shell.openPath(storage.dataDir);
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setToolTip(`Stick Note · 全局快捷键: ${shortcutLabel}`);
  tray.setContextMenu(menu);
}

function setupIpc() {
  ipcMain.on('note:resize', (event, { width, height }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;

    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const { workArea } = display;

    const nextWidth = Math.max(300, Math.min(Math.round(width), 520, workArea.width));
    const nextHeight = Math.max(320, Math.min(Math.round(height), 650, workArea.height));

    const nextX = Math.max(
      workArea.x,
      Math.min(bounds.x, workArea.x + workArea.width - nextWidth)
    );
    const nextY = Math.max(
      workArea.y,
      Math.min(bounds.y, workArea.y + workArea.height - nextHeight)
    );

    win.setBounds({
      x: nextX,
      y: nextY,
      width: nextWidth,
      height: nextHeight,
    });
  });

  ipcMain.handle('note:save', (event, payload) => {
    try {
      const saved = storage.saveNote(payload || {});
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && !win.isDestroyed() && saved && saved.id) {
        openNotesById.set(saved.id, win);
      }
      notifyNotesUpdated();
      return { ok: true, note: saved };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '保存失败' };
    }
  });

  ipcMain.handle('notes:list', () => {
    return storage.getNotes().slice().reverse();
  });

  ipcMain.handle('notes:get', (_event, id) => {
    return storage.getNoteById(id);
  });

  ipcMain.on('note:open', (_event, id) => {
    const note = storage.getNoteById(id);
    if (note) {
      createNoteWindow(note);
    }
  });

  ipcMain.handle('notes:delete', (_event, id) => {
    const deleted = storage.deleteNote(id);
    if (deleted) {
      notifyNotesUpdated();
    }
    return { ok: deleted };
  });

  ipcMain.on('note:create', () => {
    createNoteWindow();
  });

  ipcMain.on('note:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
      win.close();
    }
  });

  ipcMain.handle('config:get', () => {
    return storage.getConfig();
  });

  ipcMain.handle('config:set-shortcut', (_event, shortcut) => {
    return registerShortcut(shortcut);
  });

  ipcMain.handle('config:set-auto-start', (_event, enabled) => {
    const autoStart = applyAutoStart(enabled);
    return { ok: true, autoStart };
  });

  ipcMain.on('app:open-settings', () => {
    openSettingsWindow();
  });

  ipcMain.on('app:open-manager', () => {
    openManagerWindow();
  });

  ipcMain.on('app:open-data-dir', () => {
    storage.getNotes();
    shell.openPath(storage.dataDir);
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    createNoteWindow();
  });

  app.whenReady().then(() => {
    setupIpc();

    tray = new Tray(createTrayIcon());
    tray.on('double-click', () => createNoteWindow());

    const config = storage.getConfig();
    applyAutoStart(config.autoStart);
    const res = registerShortcut(config.shortcut);
    if (!res.ok) {
      updateTrayMenu();
    }

    createNoteWindow();
  });

  app.on('window-all-closed', () => {
    // Keep app resident in the system tray so the global shortcut remains active.
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
}
