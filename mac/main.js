// Better Fly for Mac: a menu bar icon that opens today's list, and a capsule under the
// top of the screen that reminds you when an item is due. The list itself is the web app.
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');

const HOME = 'https://moaz393.github.io/better-fly/';
let tray = null, win = null, island = null, queue = [], current = null, timer = null;

if (!app.requestSingleInstanceLock()) app.quit();

const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const external = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };

function createWin() {
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 402, minHeight: 620, show: false, titleBarStyle: 'hiddenInset', backgroundColor: '#050506', title: 'Better Fly',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.loadURL(HOME);
  // Closing the window keeps the app running in the menu bar, so reminders keep coming.
  win.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) { e.preventDefault(); external(url); } });
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain) setTimeout(() => { if (win) win.loadURL(HOME); }, 15000); });
}

function showWin() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  win.webContents.send('bf:show');
}
function toggleWin() { if (win.isVisible() && win.isFocused()) win.hide(); else showWin(); }

function createIsland() {
  island = new BrowserWindow({
    width: 480, height: 150, show: false, frame: false, transparent: true, resizable: false, movable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, focusable: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'island-preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  island.setAlwaysOnTop(true, 'screen-saver');
  island.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  island.loadFile(path.join(__dirname, 'island.html'));
}

function showNext() {
  if (current || !queue.length || !island) return;
  current = queue.shift();
  const d = screen.getPrimaryDisplay();
  island.setBounds({ x: Math.round(d.bounds.x + (d.bounds.width - 480) / 2), y: d.workArea.y, width: 480, height: 150 });
  island.webContents.send('island:show', current);
  island.showInactive();
  shell.beep();
  timer = setTimeout(() => finish('timeout'), 45000);
}

function finish(action) {
  if (!current) return;
  clearTimeout(timer);
  const item = current; current = null;
  if (win && (action === 'done' || action === 'later')) win.webContents.send('bf:action', { id: item.id, key: item.key, action });
  if (action === 'open') showWin();
  island.webContents.send('island:hide');
  setTimeout(() => { if (!current) island.hide(); showNext(); }, 420);
}

ipcMain.on('bf:island', (e, d) => {
  if (!win || e.sender !== win.webContents || !d) return;
  const item = { id: text(d.id, 80), key: text(d.key, 90), color: /^#[0-9A-Fa-f]{6}$/.test(d.color) ? d.color : '#8B7CFF',
    kind: d.kind === 'summary' ? 'summary' : 'item', open: text(d.open, 20), title: text(d.title, 80), sub: text(d.sub, 120), done: text(d.done, 20), later: text(d.later, 24), close: text(d.close, 20), dir: d.dir === 'ltr' ? 'ltr' : 'rtl' };
  if (!item.id || !item.title) return;
  if ((current && current.key === item.key) || queue.some((q) => q.key === item.key)) return;
  queue.push(item); showNext();
});
ipcMain.on('island:action', (e, action) => {
  if (!island || e.sender !== island.webContents) return;
  if (action === 'done' || action === 'later' || action === 'close' || action === 'open') finish(action);
});

app.whenReady().then(() => {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'trayTemplate.png'));
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Better Fly');
  const menu = () => Menu.buildFromTemplate([
    { label: 'Open Better Fly', click: showWin },
    { label: 'Open when the Mac starts', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { label: 'Reload', click: () => win.loadURL(HOME) },
    { type: 'separator' },
    { label: 'Quit Better Fly', click: () => { app.isQuitting = true; app.quit(); } }
  ]);
  tray.on('click', toggleWin);
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
  createWin(); createIsland();
  win.webContents.once('did-finish-load', showWin);
});
app.on('second-instance', showWin);
app.on('activate', showWin);
app.on('before-quit', () => { app.isQuitting = true; });
app.on('window-all-closed', (e) => e.preventDefault());
