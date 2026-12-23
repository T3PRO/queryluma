// QueryLuma main process: window, ql:// app protocol, profile storage, file dialogs and remote database connections.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, net, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const remote = require('./src/main/remote');

const SMOKE = process.env.QL_SMOKE === '1';
if (SMOKE) app.setPath('userData', process.env.QL_SMOKE_PROFILE || path.join(app.getPath('temp'), 'queryluma-smoke'));

protocol.registerSchemesAsPrivileged([{ scheme: 'ql', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

const ROOT = path.join(__dirname, 'bundle');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' };

function serve(req) {
  const url = new URL(req.url);
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString()).then(r => new Response(r.body, { status: r.status, headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' } }));
}

const store = name => path.join(app.getPath('userData'), `${name.replace(/[^a-z0-9_-]/gi, '')}.json`);
ipcMain.handle('store:read', (_e, name) => {
  try { return JSON.parse(fs.readFileSync(store(name), 'utf8')); } catch { return null; }
});
ipcMain.handle('store:write', (_e, name, data) => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const file = store(name);
  fs.writeFileSync(file + '.tmp', JSON.stringify(data));
  fs.renameSync(file + '.tmp', file);
  return true;
});

const FILTERS = {
  sqlite: [{ name: 'SQLite database', extensions: ['db', 'sqlite', 'sqlite3', 'db3', 's3db'] }, { name: 'Any file', extensions: ['*'] }],
  csv: [{ name: 'CSV / TSV', extensions: ['csv', 'tsv', 'txt'] }],
  sql: [{ name: 'SQL script', extensions: ['sql'] }],
};
ipcMain.handle('dialog:open', async (e, kind) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS[kind] || FILTERS.sqlite });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const stat = fs.statSync(file);
  if (stat.size > 512 * 1024 * 1024) throw new Error('File is larger than 512 MB.');
  const buf = fs.readFileSync(file);
  return { name: path.basename(file), path: file, size: stat.size, bytes: kind === 'sqlite' ? new Uint8Array(buf) : null, text: kind === 'sqlite' ? null : buf.toString('utf8') };
});
ipcMain.handle('dialog:save', async (e, { name, bytes, text }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: name });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, bytes ? Buffer.from(bytes) : text);
  return r.filePath;
});

const wrap = fn => async (_e, ...args) => {
  try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
};
ipcMain.handle('remote:connect', wrap(cfg => remote.connect(cfg)));
ipcMain.handle('remote:run', wrap((id, sql, opts) => remote.run(id, sql, opts)));
ipcMain.handle('remote:schema', wrap(id => remote.schema(id)));
ipcMain.handle('remote:close', wrap(id => remote.close(id)));
ipcMain.handle('open:external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1560, height: 960, minWidth: 1100, minHeight: 680, backgroundColor: '#02060b', title: 'QueryLuma', show: SMOKE ? false : false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, offscreen: SMOKE, backgroundThrottling: !SMOKE },
  });
  win.loadURL('ql://app/index.html');
  win.once('ready-to-show', () => { if (!SMOKE) win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
  if (SMOKE) smoke(win);
}

async function smoke(w) {
  const errors = [];
  w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) errors.push(e.message); });
  w.webContents.on('render-process-gone', (_e, d) => { console.log('[smoke] renderer gone', d.reason); app.exit(2); });
  await new Promise(r => w.webContents.once('did-finish-load', r));
  w.setSize(Number(process.env.QL_SMOKE_W) || 1560, Number(process.env.QL_SMOKE_H) || 960);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(1500);
  let code = 0;
  try {
    const script = process.env.QL_SMOKE_SCRIPT ? fs.readFileSync(process.env.QL_SMOKE_SCRIPT, 'utf8') : 'return "loaded"';
    const steps = script.split(/\n\/\/ ---- step\n/);
    for (let i = 0; i < steps.length; i++) {
      const out = await w.webContents.executeJavaScript(`(async () => { ${steps[i]} })()`, true);
      console.log(`[smoke] step ${i + 1}:`, typeof out === 'string' ? out : JSON.stringify(out));
      await wait(400);
      if (process.env.QL_SMOKE_SHOTS) {
        const img = await w.webContents.capturePage();
        const scale = Number(process.env.QL_SMOKE_SCALE) || 0.5;
        const sized = img.resize({ width: Math.round(img.getSize().width * scale) });
        fs.writeFileSync(path.join(process.env.QL_SMOKE_SHOTS, `step-${String(i + 1).padStart(2, '0')}.png`), sized.toPNG());
      }
    }
  } catch (err) {
    console.log('[smoke] FAILED', err && err.message);
    code = 1;
  }
  console.log('[smoke] console errors:', errors.length ? errors.join(' || ') : 'none');
  app.exit(errors.length ? Math.max(code, 3) : code);
}

app.whenReady().then(() => {
  protocol.handle('ql', serve);
  Menu.setApplicationMenu(null);
  createWindow();
});
app.on('window-all-closed', async () => { await remote.closeAll(); app.quit(); });
