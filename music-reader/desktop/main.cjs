// אפליקציית שולחן עבודה: מפעילה את השרת המקומי בתוך התהליך ופותחת אותו בחלון.
// הספרייה נשמרת בתיקיית הנתונים של המשתמש (userData/library) ולא יוצאת מהמחשב.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const userData = app.getPath('userData');
const settingsFile = path.join(userData, 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { return {}; } };
const writeSettings = s => { fs.mkdirSync(userData, { recursive: true }); fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2)); };

// מציאת Audiveris מותקן במקומות מקובלים
function findAudiveris(saved) {
  if (saved && fs.existsSync(saved)) return saved;
  const c = process.platform === 'win32'
    ? ['C:\\Program Files\\Audiveris\\Audiveris.exe', 'C:\\Program Files\\Audiveris\\bin\\Audiveris.bat', path.join(process.env.LOCALAPPDATA || '', 'Audiveris', 'Audiveris.exe')]
    : process.platform === 'darwin'
      ? ['/Applications/Audiveris.app/Contents/MacOS/Audiveris', '/usr/local/bin/audiveris', '/opt/homebrew/bin/audiveris']
      : ['/usr/bin/audiveris', '/usr/local/bin/audiveris', '/opt/audiveris/bin/Audiveris', '/opt/Audiveris/bin/Audiveris'];
  return c.find(p => p && fs.existsSync(p)) || '';
}

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, serverInfo = null;

async function startServer() {
  const settings = readSettings();
  const omr = findAudiveris(settings.audiveris);
  process.env.DATA_DIR = path.join(userData, 'library');
  process.env.PORT = '0';
  if (omr) process.env.AUDIVERIS_CMD = omr;
  const mod = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'server', 'index.js')).href);
  serverInfo = await mod.start(0);
  return { port: serverInfo.srv.address().port, omr };
}

async function createWindow() {
  const { port, omr } = await startServer();
  win = new BrowserWindow({
    width: 1200, height: 860, minWidth: 420, minHeight: 600,
    title: 'לומדים תווים', backgroundColor: '#14161c', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'public', 'icons', 'icon-512.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${port}`)) { e.preventDefault(); shell.openExternal(url); } });
  // מצלמה/מיקרופון לא נחוצים; הרשאות שמע נדרשות רק להשמעה
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  await win.loadURL(`http://127.0.0.1:${port}/`);
  if (process.env.MR_SMOKE) {                       // בדיקת עשן: צילום מסך ויציאה
    await new Promise(r => setTimeout(r, 1500));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.env.MR_SMOKE, img.toPNG());
    console.log('SMOKE_OK', port); app.exit(0); return;
  }
  if (!omr) {
    dialog.showMessageBox(win, {
      type: 'info', title: 'זיהוי תווים מתמונה', message: 'מנוע הזיהוי (Audiveris) לא נמצא במחשב',
      detail: 'אפשר להעלות קובצי MusicXML ולתרגל. כדי לזהות תווים מ-PDF או מתמונה, התקינו Audiveris (audiveris.com) ובחרו אותו מהתפריט: קובץ ← בחירת מנוע זיהוי.',
    });
  }
}

function buildMenu() {
  const tpl = [
    { label: 'קובץ', submenu: [
      { label: 'בחירת מנוע זיהוי (Audiveris)…', click: async () => {
        const r = await dialog.showOpenDialog(win, { title: 'בחירת קובץ ההפעלה של Audiveris', properties: ['openFile'] });
        if (r.canceled || !r.filePaths[0]) return;
        writeSettings({ ...readSettings(), audiveris: r.filePaths[0] });
        app.relaunch(); app.exit(0);
      } },
      { label: 'פתיחת תיקיית הספרייה', click: () => shell.openPath(path.join(userData, 'library')) },
      { type: 'separator' },
      { role: 'quit', label: 'יציאה' },
    ] },
    { label: 'תצוגה', submenu: [{ role: 'reload', label: 'רענון' }, { role: 'togglefullscreen', label: 'מסך מלא' }, { role: 'zoomIn', label: 'הגדלה' }, { role: 'zoomOut', label: 'הקטנה' }, { role: 'resetZoom', label: 'איפוס זום' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => { buildMenu(); await createWindow(); }).catch(e => { dialog.showErrorBox('שגיאה בהפעלה', String(e && e.stack || e)); app.exit(1); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { try { serverInfo && serverInfo.srv.close(); } catch {} });
