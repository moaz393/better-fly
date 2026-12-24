// Better Fly for Mac: a menu bar icon that opens today's list, and a capsule under the
// top of the screen that reminds you when an item is due. The list itself is the web app.
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const HOME = 'https://moaz393.github.io/better-fly/';
let tray = null, win = null, island = null, queue = [], current = null, timer = null;

if (!app.requestSingleInstanceLock()) app.quit();

const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const external = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };

function createWin() {
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 402, minHeight: 620, show: false, titleBarStyle: 'hiddenInset', backgroundColor: '#050506', title: 'Better Fly',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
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
    webPreferences: { preload: path.join(__dirname, 'island-preload.js'), contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' }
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

// ---------- updates ----------
// The app is not signed by Apple, so the system updater cannot be used. Instead: read the
// version published with the latest build, download it, check it, and swap the app in place.
const RELEASE = 'https://github.com/moaz393/better-fly/releases/download/mac-latest/';
let updating = false;
const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, (err) => (err ? no(err) : ok())));

// The offer, the progress bar and the restart notice are all shown inside the app's own window.
let offer = null;
const tell = (d) => { if (win) win.webContents.send('bf:update', d); };

async function checkUpdate(manual) {
  if (updating) return;
  try {
    const res = await net.fetch(RELEASE + 'version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('no version file');
    const info = await res.json();
    if (!/^\d+\.\d+\.\d+$/.test(info.version || '') || !/^[0-9a-f]{64}$/.test(info.sha256 || '')) throw new Error('bad version file');
    if (!newer(info.version, app.getVersion())) { if (manual) { showWin(); tell({ state: 'latest', version: app.getVersion() }); } return; }
    offer = info;
    if (manual) showWin();
    tell({ state: 'available', version: info.version });
  } catch (err) {
    if (manual) { showWin(); tell({ state: 'failed' }); }
  }
}

async function installUpdate(info) {
  updating = true;
  const fail = () => { updating = false; tell({ state: 'failed' }); };
  try {
    const cur = path.resolve(process.execPath, '..', '..', '..');
    if (!cur.endsWith('.app') || cur.includes('/AppTranslocation/')) { updating = false; tell({ state: 'move' }); return; }
    try { fs.accessSync(path.dirname(cur), fs.constants.W_OK); } catch (e) { updating = false; tell({ state: 'move' }); return; }
    tell({ state: 'progress', pct: 0 });
    const res = await net.fetch(RELEASE + 'Better-Fly-mac.zip?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok || !res.body) return fail();
    const total = Number(res.headers.get('content-length')) || 0, parts = [], reader = res.body.getReader();
    let got = 0, shown = -1;
    for (;;) {
      const step = await reader.read(); if (step.done) break;
      parts.push(Buffer.from(step.value)); got += step.value.length;
      const pct = total ? Math.min(99, Math.floor(got / total * 100)) : 0;
      if (pct !== shown) { shown = pct; tell({ state: 'progress', pct }); }
    }
    const data = Buffer.concat(parts);
    if (crypto.createHash('sha256').update(data).digest('hex') !== info.sha256) return fail();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betterfly-update-'));
    const zip = path.join(dir, 'app.zip'), fresh = path.join(dir, 'Better Fly.app');
    fs.writeFileSync(zip, data);
    await run('/usr/bin/ditto', ['-x', '-k', zip, dir]);
    if (!fs.existsSync(path.join(fresh, 'Contents', 'MacOS'))) return fail();
    const script = path.join(dir, 'swap.sh');
    fs.writeFileSync(script, [
      '#!/bin/sh',
      'while kill -0 "$1" 2>/dev/null; do sleep 0.3; done',
      'rm -rf "$2.old"',
      'if mv "$2" "$2.old" && mv "$3" "$2"; then rm -rf "$2.old"; else [ -d "$2.old" ] && [ ! -d "$2" ] && mv "$2.old" "$2"; fi',
      'open "$2"', ''].join('\n'), { mode: 0o755 });
    tell({ state: 'restarting' });
    setTimeout(() => {
      spawn('/bin/sh', [script, String(process.pid), cur, fresh], { detached: true, stdio: 'ignore' }).unref();
      app.isQuitting = true; app.quit();
    }, 900);
  } catch (err) { fail(); }
}
ipcMain.on('bf:update-start', (e) => { if (win && e.sender === win.webContents && offer && !updating) installUpdate(offer); });
ipcMain.on('bf:update-download', (e) => { if (win && e.sender === win.webContents) external(RELEASE + 'Better-Fly-mac.zip'); });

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
    { label: 'Check for updates (' + app.getVersion() + ')', click: () => checkUpdate(true) },
    { type: 'separator' },
    { label: 'Quit Better Fly', click: () => { app.isQuitting = true; app.quit(); } }
  ]);
  tray.on('click', toggleWin);
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
  createWin(); createIsland();
  win.webContents.once('did-finish-load', showWin);
  setTimeout(() => checkUpdate(false), 8000);
  setInterval(() => checkUpdate(false), 6 * 3600 * 1000);
});
app.on('second-instance', showWin);
app.on('activate', showWin);
app.on('before-quit', () => { app.isQuitting = true; });
app.on('window-all-closed', (e) => e.preventDefault());
