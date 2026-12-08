'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PRODUCT = 'Sufra POS';
let mainWindow;
let dataFile;
let backupDir;
const sessions = new Map();
const failedLogins = new Map();

function dataDirectory() {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableDir && fs.existsSync(portableDir)) return path.join(portableDir, 'Sufra POS Data');
  return path.join(app.getPath('documents'), PRODUCT + ' Data');
}

function initialData() {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    settings: { restaurantName: 'مطعمي', currency: 'ج.م', taxRate: 0, serviceRate: 0, receiptFooter: 'شكرًا لزيارتكم', allowNegativeStock: false },
    categories: [
      { id: 'cat-main', name: 'الوجبات الرئيسية' },
      { id: 'cat-sides', name: 'المقبلات' },
      { id: 'cat-drinks', name: 'المشروبات' }
    ],
    products: [
      { id: 'p-1', name: 'وجبة دجاج مشوي', categoryId: 'cat-main', price: 125, cost: 72, stock: 30, active: true },
      { id: 'p-2', name: 'برجر لحم', categoryId: 'cat-main', price: 95, cost: 51, stock: 25, active: true },
      { id: 'p-3', name: 'بطاطس', categoryId: 'cat-sides', price: 35, cost: 12, stock: 50, active: true },
      { id: 'p-4', name: 'سلطة خضراء', categoryId: 'cat-sides', price: 30, cost: 10, stock: 35, active: true },
      { id: 'p-5', name: 'مياه', categoryId: 'cat-drinks', price: 10, cost: 3, stock: 100, active: true },
      { id: 'p-6', name: 'عصير برتقال', categoryId: 'cat-drinks', price: 28, cost: 11, stock: 40, active: true }
    ],
    tables: Array.from({ length: 12 }, (_, i) => ({ id: 't-' + (i + 1), name: 'طاولة ' + (i + 1), seats: 4, status: 'available' })),
    orders: [], customers: [], reservations: [], inventory: [], expenses: [], employees: [
      { id: 'e-admin', code: 'admin', name: 'المدير', role: 'مدير', pin: '1001', active: true }
    ],
    movements: [], createdAt: now, updatedAt: now
  };
}

function ensureStorage() {
  const dir = dataDirectory();
  fs.mkdirSync(dir, { recursive: true });
  backupDir = path.join(dir, 'Backups');
  fs.mkdirSync(backupDir, { recursive: true });
  dataFile = path.join(dir, 'sufra-data.json');
  if (!fs.existsSync(dataFile)) writeData(initialData());
}

function readData() {
  ensureStorage();
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    const seed = initialData();
    for (const key of Object.keys(seed)) if (parsed[key] === undefined) parsed[key] = seed[key];
    return parsed;
  } catch (error) {
    const damaged = dataFile + '.damaged-' + Date.now();
    try { fs.copyFileSync(dataFile, damaged); } catch (_) {}
    const fresh = initialData();
    writeData(fresh);
    return fresh;
  }
}

function writeData(data) {
  ensurePathOnly();
  data.updatedAt = new Date().toISOString();
  const temp = dataFile + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(temp, dataFile);
  return { ok: true, updatedAt: data.updatedAt };
}
function ensurePathOnly() {
  if (!dataFile) {
    const dir = dataDirectory();
    fs.mkdirSync(dir, { recursive: true });
    backupDir = path.join(dir, 'Backups');
    fs.mkdirSync(backupDir, { recursive: true });
    dataFile = path.join(dir, 'sufra-data.json');
  }
}


function permissionsFor(staff, data) {
  if (!staff) return [];
  if (staff.id === 'e-admin' || staff.role === 'مدير' || staff.role === 'manager') return ['all'];
  const role = (data.roles || []).find(item => item.name === staff.role || item.id === staff.roleId);
  const list = Array.isArray(staff.permissions) ? staff.permissions : (role && Array.isArray(role.permissions) ? role.permissions : []);
  return list.includes('all') ? ['all'] : list;
}
function sessionUser(event) {
  const staffId = sessions.get(event.sender.id);
  if (!staffId) return null;
  const data = readData();
  const staff = (data.employees || []).find(item => item.id === staffId && item.active !== false);
  if (!staff) { sessions.delete(event.sender.id); return null; }
  return {
    id: staff.id, code: staff.code || staff.login || staff.id,
    name: staff.name, role: staff.role || '',
    permissions: permissionsFor(staff, data),
    isManager: staff.id === 'e-admin' || staff.role === 'مدير' || staff.role === 'manager'
  };
}
function verifyStaffPassword(staff, supplied) {
  const password = String(supplied || '');
  if (staff.passwordHash && staff.passwordSalt) {
    const actual = crypto.scryptSync(password, staff.passwordSalt, 64);
    const expected = Buffer.from(staff.passwordHash, 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  const saved = String(staff.pin || staff.password || '');
  if (!saved) return false;
  const left = Buffer.from(saved);
  const right = Buffer.from(password);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480, height: 940, minWidth: 1080, minHeight: 700,
    backgroundColor: '#f4f7fb',
    title: PRODUCT,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'web', 'index.html'));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('auth:current', event => sessionUser(event));
ipcMain.handle('auth:login', (event, credentials) => {
  const code = String(credentials && credentials.code || '').trim().toLowerCase();
  const password = String(credentials && credentials.password || '');
  if (!code || !password) throw new Error('اكتب كود الدخول وكلمة المرور');
  const lockedUntil = failedLogins.get(event.sender.id) || 0;
  if (lockedUntil > Date.now()) throw new Error('محاولات الدخول كثيرة؛ انتظر دقيقة ثم حاول مرة أخرى');
  const data = readData();
  const staff = (data.employees || []).find(item => {
    if (item.active === false) return false;
    const aliases = [item.code, item.login, item.username, item.id, item.name].filter(Boolean).map(value => String(value).trim().toLowerCase());
    if (item.id === 'e-admin') aliases.push('admin');
    return aliases.includes(code);
  });
  if (!staff || !verifyStaffPassword(staff, password)) {
    const failed = (failedLogins.get(event.sender.id + ':count') || 0) + 1;
    if (failed >= 5) { failedLogins.set(event.sender.id, Date.now() + 60_000); failedLogins.delete(event.sender.id + ':count'); }
    else failedLogins.set(event.sender.id + ':count', failed);
    throw new Error('كود الدخول أو كلمة المرور غير صحيحة');
  }
  failedLogins.delete(event.sender.id); failedLogins.delete(event.sender.id + ':count');
  sessions.set(event.sender.id, staff.id);
  return sessionUser(event);
});
ipcMain.handle('auth:logout', event => { sessions.delete(event.sender.id); return { ok: true }; });
ipcMain.handle('data:load', () => readData());
ipcMain.handle('data:save', (event, data) => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً قبل حفظ البيانات');
  if (!data || typeof data !== 'object' || !Array.isArray(data.products) || !Array.isArray(data.orders)) throw new Error('بيانات غير صالحة');
  return writeData(data);
});
ipcMain.handle('backup:create', event => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  const data = readData();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(backupDir, 'sufra-backup-' + stamp + '.json');
  fs.copyFileSync(dataFile, target);
  return { ok: true, path: target, name: path.basename(target) };
});
ipcMain.handle('backup:list', event => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  ensureStorage();
  return fs.readdirSync(backupDir).filter(n => n.endsWith('.json')).sort().reverse().map(name => ({ name, path: path.join(backupDir, name), size: fs.statSync(path.join(backupDir, name)).size }));
});
ipcMain.handle('backup:restore', async event => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  const result = await dialog.showOpenDialog(mainWindow, { title: 'استعادة نسخة احتياطية', properties: ['openFile'], filters: [{ name: 'نسخة Sufra', extensions: ['json'] }] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
  if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.orders)) throw new Error('ملف النسخة الاحتياطية غير صالح');
  writeData(parsed);
  return { ok: true };
});
ipcMain.handle('app:show-data-folder', event => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً'); ensureStorage(); shell.openPath(path.dirname(dataFile)); return { ok: true }; });
ipcMain.handle('printers:list', async event => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  if (!mainWindow) return [];
  const printers = await mainWindow.webContents.getPrintersAsync();
  return printers.map(printer => ({ name: printer.name, displayName: printer.displayName || printer.name, isDefault: !!printer.isDefault, status: printer.status }));
});
ipcMain.handle('app:print', (event, options = {}) => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  return new Promise(resolve => {
    if (!mainWindow) return resolve({ ok: false, reason: 'نافذة البرنامج غير متاحة' });
    const printerName = String(options.printerName || '').trim();
    const copies = Math.max(1, Math.min(10, Math.trunc(Number(options.copies) || 1)));
    const settings = { silent: !!options.silentPrint && !!printerName, printBackground: true, copies };
    if (settings.silent) settings.deviceName = printerName;
    if (['A4', 'A5', 'Letter', 'Legal', 'Tabloid'].includes(options.paperSize)) settings.pageSize = options.paperSize;
    mainWindow.webContents.print(settings, (success, failureReason) => resolve({ ok: success, reason: failureReason || '' }));
  });
});

app.whenReady().then(() => {
  ensureStorage();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
