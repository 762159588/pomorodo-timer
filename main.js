/**
 * Electron main process.
 * Window management, tray, notifications, IPC handlers.
 */

const { app, BrowserWindow, Tray, Menu, ipcMain, Notification, nativeImage } = require('electron');
const path = require('path');

// ---- State ----
let win = null;
let tray = null;
let isQuitting = false;
let alwaysOnTop = false;

// ---- Single Instance Lock ----
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});

// ---- Icon Generation ----
function createIcon(size) {
  // Generate a simple tomato-colored circle icon programmatically
  const canvas = Buffer.alloc(size * size * 4);
  const center = size / 2;
  const radius = size * 0.42;
  const stemHeight = size * 0.3;
  const stemWidth = size * 0.08;
  const leafSize = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // Tomato body (red circle)
      const distFromCenter = Math.sqrt((x - center) ** 2 + (y - center + size * 0.06) ** 2);
      // Leaf (green triangle-ish at top)
      const inLeaf = y < center - radius + leafSize
        && x > center - leafSize / 2
        && x < center + leafSize / 2
        && y > center - radius - leafSize / 2
        && Math.abs(x - center) < (center - radius + leafSize - y) * 0.6;

      // Stem (brown thin rect at top center, connecting leaf to tomato)
      const inStem = Math.abs(x - center) < stemWidth * size / 2
        && y > center - radius
        && y < center - radius + stemHeight;

      if (distFromCenter <= radius) {
        // Tomato body: gradient from lighter red to darker red
        const t = distFromCenter / radius;
        const r = Math.floor(233 - t * 40);
        const g = Math.floor(69 - t * 30);
        const b = Math.floor(70 - t * 20);
        // Highlight on upper-left
        const highlight = Math.max(0, 1 - Math.sqrt((x - center + radius * 0.3) ** 2 + (y - center + radius * 0.3) ** 2) / (radius * 0.4));
        canvas[idx] = Math.min(255, r + Math.floor(highlight * 30));     // R
        canvas[idx + 1] = Math.min(255, g + Math.floor(highlight * 20)); // G
        canvas[idx + 2] = Math.min(255, b + Math.floor(highlight * 10)); // B
        canvas[idx + 3] = 255; // A
      } else if (inLeaf) {
        canvas[idx] = 46;   // R
        canvas[idx + 1] = 150; // G
        canvas[idx + 2] = 72;  // B
        canvas[idx + 3] = 255; // A
      } else if (inStem) {
        canvas[idx] = 101;  // R
        canvas[idx + 1] = 67; // G
        canvas[idx + 2] = 33; // B
        canvas[idx + 3] = 255; // A
      } else {
        // Transparent
        canvas[idx] = 0;
        canvas[idx + 1] = 0;
        canvas[idx + 2] = 0;
        canvas[idx + 3] = 0;
      }
    }
  }

  return nativeImage.createFromBuffer(canvas, { width: size, height: size });
}

// ---- Window Creation ----
function createWindow() {
  win = new BrowserWindow({
    width: 400,
    height: 560,
    minWidth: 360,
    minHeight: 520,
    resizable: true,
    title: '番茄钟',
    icon: createIcon(256),
    show: false, // Show after ready to avoid flash
    alwaysOnTop: alwaysOnTop,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
  });

  // Close to tray instead of quitting
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    win = null;
  });
}

// ---- Tray ----
function createTray() {
  const icon = createIcon(32);
  tray = new Tray(icon);
  tray.setToolTip('番茄钟 - 准备就绪');

  const updateContextMenu = () => {
    const contextMenu = Menu.buildFromTemplate([
      {
        label: win && win.isVisible() ? '隐藏窗口' : '显示窗口',
        click: () => {
          if (win) {
            if (win.isVisible()) {
              win.hide();
            } else {
              win.show();
              win.focus();
            }
          }
        },
      },
      { type: 'separator' },
      {
        label: '窗口置顶',
        type: 'checkbox',
        checked: alwaysOnTop,
        click: (menuItem) => {
          alwaysOnTop = menuItem.checked;
          if (win) win.setAlwaysOnTop(alwaysOnTop);
        },
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
  };

  updateContextMenu();
  tray.on('click', () => {
    if (win) {
      if (win.isVisible()) {
        win.hide();
      } else {
        win.show();
        win.focus();
      }
    }
  });

  // Update context menu periodically for checked states
  setInterval(updateContextMenu, 5000);
}

// ---- IPC Handlers ----
function registerIpcHandlers() {
  ipcMain.handle('set-always-on-top', (_event, flag) => {
    alwaysOnTop = !!flag;
    if (win) win.setAlwaysOnTop(alwaysOnTop);
    return alwaysOnTop;
  });

  ipcMain.handle('get-always-on-top', () => {
    return alwaysOnTop;
  });

  ipcMain.handle('show-notification', (_event, { title, body }) => {
    if (Notification.isSupported()) {
      const notification = new Notification({
        title,
        body,
        icon: createIcon(256),
        silent: false,
      });
      notification.show();
    }
  });

  ipcMain.handle('update-tray-tooltip', (_event, text) => {
    if (tray) {
      tray.setToolTip(text);
    }
  });

  ipcMain.handle('minimize-to-tray', () => {
    if (win) win.hide();
  });

  ipcMain.handle('get-app-version', () => {
    return app.getVersion();
  });
}

// ---- App Lifecycle ----
app.whenReady().then(() => {
  registerIpcHandlers();
  createTray();
  createWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  // On Windows, keep app running in tray
  // Don't quit unless explicitly quitting
});

app.on('activate', () => {
  if (win) {
    win.show();
  }
});
