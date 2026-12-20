const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');

const [url, dataDir] = process.argv.slice(-2);
const start = new URL(url);
if (start.protocol !== 'http:' || start.hostname !== '127.0.0.1' || start.username || start.password) {
  throw new Error('Expected a local Vibe Learning URL');
}

app.setName('Vibe Learning');
app.setAppUserModelId('VibeLearning.Desktop');
const profile = path.join(dataDir, '_window');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);

if (!app.requestSingleInstanceLock({ url: start.href })) app.quit();
else {
  let window;
  let restoreBounds;

  function isLocal(value) {
    try { return new URL(value).origin === start.origin; } catch { return false; }
  }

  function focus(url) {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    // 双击快捷方式只唤回窗口，保留正在看的页面或输入中的问题。
    if (isLocal(url) && new URL(url).pathname !== '/' && window.webContents.getURL() !== url) void window.loadURL(url);
    window.show();
    window.focus();
  }

  function setBounds(bounds) {
    window.setBounds(bounds);
    const actual = window.getBounds();
    // 分数缩放下，Windows 的物理像素舍入会让窗口来回还原时逐步变大。
    if (actual.width !== bounds.width || actual.height !== bounds.height) {
      window.setBounds({ ...bounds, width: 2 * bounds.width - actual.width, height: 2 * bounds.height - actual.height });
    }
  }

  function toggleMaximize() {
    if (restoreBounds) {
      setBounds(restoreBounds);
      restoreBounds = undefined;
    } else {
      const bounds = window.getBounds();
      setBounds(screen.getDisplayMatching(bounds).workArea);
      restoreBounds = bounds;
    }
    return Boolean(restoreBounds);
  }

  ipcMain.handle('vibe:window', (event, action) => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame || !isLocal(event.senderFrame.url)) return;
    if (action === 'state') return Boolean(restoreBounds);
    if (action === 'minimize') window.minimize();
    if (action === 'maximize') return toggleMaximize();
    if (action === 'close') window.close();
  });

  app.on('second-instance', (_event, _args, _cwd, data) => focus(data?.url));
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    window = new BrowserWindow({
      title: 'Vibe Learning', width: 1280, height: 880, minWidth: 680, minHeight: 460,
      frame: false, transparent: true, backgroundColor: '#00000000', show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
        nodeIntegration: false, devTools: false,
      },
    });
    for (const name of ['will-navigate', 'will-redirect']) {
      window.webContents.on(name, (event, url) => { if (!isLocal(url)) event.preventDefault(); });
    }
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (isLocal(url)) void window.loadURL(url);
      else if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    await window.loadURL(start.href);
    window.show();
  }).catch((error) => {
    console.error(error.message);
    app.exit(1);
  });
}
