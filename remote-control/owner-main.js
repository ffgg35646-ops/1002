'use strict';
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PRODUCT = 'Sufra Owner Control';
let mainWindow;
const configPath = () => path.join(app.getPath('userData'), 'owner-control.json');

function readConfig() {
  try {
    const value = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return { serverUrl: validateServerUrl(value.serverUrl) };
  } catch (_) {
    return { serverUrl: '' };
  }
}
function validateServerUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || '').trim()); }
  catch (_) { throw new Error('اكتب رابط خادم التحكم بشكل صحيح'); }
  if (parsed.protocol !== 'https:') throw new Error('رابط لوحة التحكم يجب أن يبدأ بـ https://');
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('الرابط يجب أن يكون عنوان الخادم فقط بدون بيانات دخول أو معاملات');
  return parsed.origin;
}
function saveConfig(serverUrl) {
  const clean = validateServerUrl(serverUrl);
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const target = configPath();
  const temp = target + '.tmp';
  fs.writeFileSync(temp, JSON.stringify({ serverUrl: clean }, null, 2), { mode: 0o600 });
  fs.renameSync(temp, target);
  return clean;
}
function checkServer(serverUrl) {
  return new Promise((resolve, reject) => {
    const target = new URL('/health', serverUrl);
    const request = https.get(target, { timeout: 8000 }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        if (response.statusCode !== 200) return reject(new Error('خادم التحكم رد برمز ' + response.statusCode));
        try {
          const result = JSON.parse(body);
          if (!result.ok) return reject(new Error('خادم التحكم غير جاهز'));
          resolve(true);
        } catch (_) { reject(new Error('استجابة خادم التحكم غير صحيحة')); }
      });
    });
    request.on('timeout', () => request.destroy(new Error('انتهت مهلة الاتصال بالخادم')));
    request.on('error', reject);
  });
}
function showSetup(errorText = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.loadFile(path.join(__dirname, 'owner-start.html'));
  mainWindow.webContents.once('did-finish-load', () => {
    mainWindow.webContents.send('owner:setup-error', errorText);
  });
}
async function connectToServer(rawUrl) {
  const serverUrl = saveConfig(rawUrl);
  await checkServer(serverUrl);
  await mainWindow.loadURL(serverUrl + '/control');
  return { ok: true, serverUrl };
}
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 900,
    minHeight: 650,
    backgroundColor: '#f3f6fb',
    title: PRODUCT,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'owner-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const configured = readConfig().serverUrl;
    if (!url.startsWith('file:') && configured && !url.startsWith(configured + '/')) event.preventDefault();
  });
  const menu = Menu.buildFromTemplate([
    {
      label: 'التحكم',
      submenu: [
        { label: 'تغيير خادم لوحة التحكم', click: () => showSetup() },
        { type: 'separator' },
        { role: 'quit', label: 'خروج' }
      ]
    },
    { label: 'عرض', submenu: [{ role: 'reload', label: 'تحديث' }, { role: 'toggleDevTools', label: 'أدوات المطور' }] }
  ]);
  Menu.setApplicationMenu(menu);
  const config = readConfig();
  if (config.serverUrl) {
    checkServer(config.serverUrl)
      .then(() => mainWindow && !mainWindow.isDestroyed() && mainWindow.loadURL(config.serverUrl + '/control'))
      .catch(error => showSetup(error.message));
  } else {
    showSetup();
  }
}

ipcMain.handle('owner:get-config', () => readConfig());
ipcMain.handle('owner:connect', async (_event, value) => {
  if (!mainWindow || mainWindow.isDestroyed()) throw new Error('نافذة البرنامج غير متاحة');
  try { return await connectToServer(value); }
  catch (error) { showSetup(error.message); throw error; }
});

app.whenReady().then(createWindow);
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
