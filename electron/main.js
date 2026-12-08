'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const os = require('os');

const PRODUCT = 'Sufra POS';
let mainWindow;
let dataFile;
let backupDir;
const sessions = new Map();
const failedLogins = new Map();
let mobileServer = null;
let remoteSyncTimer = null;
let remoteSyncRunning = false;
let mobilePort = 17777;
const mobileTokens = new Map();
const mobileLoginFailures = new Map();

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

function secureEmployeeCredentials(data) {
  if (!data || !Array.isArray(data.employees)) return;
  for (const employee of data.employees) {
    const legacyPassword = typeof employee.pin === 'string' ? employee.pin : (typeof employee.password === 'string' ? employee.password : '');
    if (legacyPassword) {
      const salt = crypto.randomBytes(16).toString('hex');
      employee.passwordSalt = salt;
      employee.passwordHash = crypto.scryptSync(legacyPassword, salt, 64).toString('hex');
      delete employee.pin;
      delete employee.password;
    }
  }
}
function writeData(data) {
  ensurePathOnly();
  secureEmployeeCredentials(data);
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

 
const REMOTE_LOG_TYPES = new Set(['manager-add','manager-password','product-add','product-edit','product-delete','order-edit','order-cancel']);
function readRemoteControlConfig() {
  try {
    const file = path.join(dataDirectory(), 'remote-control.json');
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    const serverUrl = String(config.serverUrl || '').trim().replace(/\/+$/, '');
    const clientToken = String(config.clientToken || '').trim();
    if (!serverUrl || !clientToken) return null;
    return { serverUrl, clientToken };
  } catch (_) { return null; }
}
function requestRemoteSync(serverUrl, clientToken, payload) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL('/api/client/sync', serverUrl); } catch (_) { return reject(new Error('رابط خادم التحكم غير صحيح')); }
    if (target.protocol !== 'https:') return reject(new Error('اتصال التحكم يجب أن يستخدم HTTPS'));
    const body = Buffer.from(JSON.stringify(payload));
    const request = https.request(target, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + clientToken,
        'Content-Type': 'application/json',
        'Content-Length': body.length
      },
      timeout: 12000
    }, response => {
      let text = '';
      response.on('data', chunk => { text += chunk.toString('utf8'); if (text.length > 1024 * 1024) request.destroy(new Error('استجابة خادم التحكم كبيرة جدًا')); });
      response.on('end', () => {
        let result;
        try { result = JSON.parse(text || '{}'); } catch (_) { return reject(new Error('استجابة خادم التحكم غير مفهومة')); }
        if (response.statusCode < 200 || response.statusCode >= 300) return reject(new Error(result.error || 'فشلت مزامنة التحكم (' + response.statusCode + ')'));
        resolve(result);
      });
    });
    request.on('timeout', () => request.destroy(new Error('انتهت مهلة الاتصال بخادم التحكم')));
    request.on('error', reject);
    request.end(body);
  });
}
function managerSnapshot(data) {
  const manager = (data.employees || []).find(item => item.id === 'e-admin') ||
    (data.employees || []).find(item => item.role === 'مدير' || item.role === 'manager');
  if (!manager || !manager.passwordHash || !manager.passwordSalt) return null;
  return {
    id: 'e-admin',
    name: String(manager.name || 'المدير'),
    code: String(manager.code || manager.login || 'admin'),
    active: manager.active !== false,
    passwordSalt: String(manager.passwordSalt),
    passwordHash: String(manager.passwordHash)
  };
}
function applyRemoteManager(data, remoteManager) {
  if (!remoteManager) return false;
  if (!Array.isArray(data.employees)) data.employees = [];
  let manager = data.employees.find(item => item.id === 'e-admin');
  if (!manager) {
    manager = { id: 'e-admin', role: 'مدير' };
    data.employees.unshift(manager);
  }
  const changed = manager.name !== remoteManager.name ||
    (manager.code || manager.login) !== remoteManager.code ||
    manager.active !== remoteManager.active ||
    manager.passwordSalt !== remoteManager.passwordSalt ||
    manager.passwordHash !== remoteManager.passwordHash;
  Object.assign(manager, {
    id: 'e-admin',
    name: remoteManager.name,
    code: remoteManager.code,
    role: 'مدير',
    active: remoteManager.active !== false,
    passwordSalt: remoteManager.passwordSalt,
    passwordHash: remoteManager.passwordHash
  });
  delete manager.pin;
  delete manager.password;
  delete manager.login;
  return changed;
}
async function syncRemoteControl() {
  if (remoteSyncRunning) return;
  const config = readRemoteControlConfig();
  if (!config) return;
  remoteSyncRunning = true;
  try {
    const data = readData();
    if (!Array.isArray(data.auditLog)) data.auditLog = [];
    const manager = managerSnapshot(data);
    if (!manager) return;
    const logs = data.auditLog.filter(item => item && REMOTE_LOG_TYPES.has(item.type)).slice(-100);
    const revision = Math.max(0, Math.trunc(Number(data.remoteManagerRevision || 0)));
    const result = await requestRemoteSync(config.serverUrl, config.clientToken, {
      managerRevision: revision,
      manager,
      logs
    });
    const latestData = readData();
    if (!Array.isArray(latestData.auditLog)) latestData.auditLog = [];
    const managerChanged = applyRemoteManager(latestData, result.manager);
    const previousRevision = Number(latestData.remoteManagerRevision || 0);
    latestData.remoteManagerRevision = Math.max(0, Math.trunc(Number(result.managerRevision || previousRevision)));
    const accepted = new Set(Array.isArray(result.acceptedLogIds) ? result.acceptedLogIds : []);
    let logsChanged = false;
    for (const item of latestData.auditLog) {
      if (accepted.has(item.id) && !item.remoteSynced) { item.remoteSynced = true; logsChanged = true; }
    }
    if (managerChanged || previousRevision !== latestData.remoteManagerRevision || logsChanged) writeData(latestData);
    if (managerChanged) {
      const primary = latestData.employees.find(item => item.id === 'e-admin');
      for (const [webContentsId, staffId] of sessions.entries()) if (staffId === 'e-admin') sessions.delete(webContentsId);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('remote:manager-updated', { active: !!(primary && primary.active !== false), name: primary && primary.name || 'المدير' });
      }
    }
  } catch (error) {
    console.warn('[remote-control] ' + (error.message || error));
  } finally {
    remoteSyncRunning = false;
  }
}

function permissionsFor(staff, data) {
  if (!staff) return [];
  if (staff.id === 'e-admin' || staff.role === 'مدير' || staff.role === 'manager') return ['all'];
  const role = (data.roles || []).find(item => item.name === staff.role || item.id === staff.roleId);
  const defaults = {
    'مشرف': ['dashboard','pos','kitchen','orders','tables','products','inventory','reservations','customers','accounts','purchases','materials','couriers','returns','payments','shifts','reports','expenses','captains'],
    'كاشير': ['pos','orders','customers'],
    'مطبخ': ['kitchen'],
    'كابتن': ['pos','orders','tables','captains']
  };
  const list = Array.isArray(staff.permissions) ? staff.permissions : (role && Array.isArray(role.permissions) ? role.permissions : (defaults[staff.role] || []));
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


function mobileUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const address of (entries || [])) {
      const family = typeof address.family === 'string' ? address.family : (address.family === 4 ? 'IPv4' : '');
      if (family === 'IPv4' && !address.internal) urls.push('http://' + address.address + ':' + port + '/mobile');
    }
  }
  return [...new Set(urls)];
}
function mobileStatus() {
  return { running: !!(mobileServer && mobileServer.listening), port: mobilePort, urls: mobileServer && mobileServer.listening ? mobileUrls(mobilePort) : [] };
}
function jsonResponse(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(data));
}
function readRequestJson(request) {
  return new Promise((resolve, reject) => {
    let raw = '';
    request.on('data', chunk => {
      raw += chunk.toString('utf8');
      if (raw.length > 20000) { reject(new Error('حجم الطلب أكبر من المسموح')); request.destroy(); }
    });
    request.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); }
      catch (_) { reject(new Error('بيانات الطلب غير صحيحة')); }
    });
    request.on('error', reject);
  });
}
function mobileStaffForToken(request) {
  const header = String(request.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const record = mobileTokens.get(token);
  if (!record || record.expiresAt < Date.now()) { if (token) mobileTokens.delete(token); return null; }
  const data = readData();
  const staff = (data.employees || []).find(item => item.id === record.staffId && item.active !== false);
  if (!staff) { mobileTokens.delete(token); return null; }
  return { token, staff, data, permissions: permissionsFor(staff, data) };
}
function authenticateMobileStaff(code, password, data) {
  const normalized = String(code || '').trim().toLowerCase();
  return (data.employees || []).find(item => {
    if (item.active === false) return false;
    const aliases = [item.code, item.login, item.username, item.id, item.name].filter(Boolean).map(value => String(value).trim().toLowerCase());
    if (item.id === 'e-admin') aliases.push('admin');
    return aliases.includes(normalized) && verifyStaffPassword(item, password);
  });
}
async function handleMobileRequest(request, response) {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/mobile' || url.pathname === '/mobile/')) {
    try {
      const html = fs.readFileSync(path.join(app.getAppPath(), 'web', 'mobile.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(html); return;
    } catch (error) { jsonResponse(response, 500, { message: 'ملف واجهة الموبايل غير موجود' }); return; }
  }
  if (request.method === 'POST' && url.pathname === '/api/login') {
    const ip = String(request.socket.remoteAddress || 'unknown');
    const failure = mobileLoginFailures.get(ip) || { count: 0, lockedUntil: 0 };
    if (failure.lockedUntil > Date.now()) { jsonResponse(response, 429, { message: 'محاولات دخول كثيرة من هذا الجهاز؛ انتظر 5 دقائق' }); return; }
    const input = await readRequestJson(request);
    const data = readData();
    const staff = authenticateMobileStaff(input.code, input.password, data);
    if (!staff) {
      failure.count += 1;
      if (failure.count >= 5) { failure.count = 0; failure.lockedUntil = Date.now() + 5 * 60_000; }
      mobileLoginFailures.set(ip, failure);
      jsonResponse(response, 401, { message: 'كود الدخول أو كلمة المرور غير صحيحة' }); return;
    }
    mobileLoginFailures.delete(ip);
    const permissions = permissionsFor(staff, data);
    if (!(staff.id === 'e-admin' || permissions.includes('all') || permissions.some(key => ['orders', 'kitchen', 'pos'].includes(key)))) {
      jsonResponse(response, 403, { message: 'لا توجد لديك صلاحية لاستخدام شاشة الطلبات من الموبايل' }); return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    mobileTokens.set(token, { staffId: staff.id, expiresAt: Date.now() + 8 * 60 * 60_000 });
    jsonResponse(response, 200, { token, user: { name: staff.name, role: staff.role || '' } }); return;
  }
  if (request.method === 'POST' && url.pathname === '/api/logout') {
    const header = String(request.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    mobileTokens.delete(token);
    jsonResponse(response, 200, { ok: true }); return;
  }
  const session = mobileStaffForToken(request);
  if (!session) { jsonResponse(response, 401, { message: 'انتهت الجلسة؛ سجّل الدخول مرة أخرى' }); return; }
  if (request.method === 'GET' && url.pathname === '/api/orders') {
    if (!(session.staff.id === 'e-admin' || session.permissions.includes('all') || session.permissions.some(key => ['orders', 'kitchen', 'pos'].includes(key)))) {
      jsonResponse(response, 403, { message: 'لا تملك صلاحية عرض الطلبات' }); return;
    }
    const tables = new Map((session.data.tables || []).map(table => [table.id, table.name]));
    const orders = [...(session.data.orders || [])].filter(order => order.status !== 'canceled' && order.status !== 'served').sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0,100).map(order => ({
      id: order.id, number: order.number, typeName: order.type === 'dinein' ? (tables.get(order.tableId) || 'صالة') : (order.type === 'delivery' ? 'دليفري' : 'سفري'),
      createdAt: order.createdAt ? new Date(order.createdAt).toLocaleString('ar-EG') : '',
      totalText: Number(order.total || 0).toLocaleString('ar-EG') + ' ' + String(session.data.settings.currency || 'ج.م'),
      status: order.status, items: (order.items || []).map(item => ({ name: item.name, qty: item.qty }))
    }));
    jsonResponse(response, 200, { orders }); return;
  }
  if (request.method === 'POST' && url.pathname === '/api/order/status') {
    if (!(session.staff.id === 'e-admin' || session.permissions.includes('all') || session.permissions.some(key => ['orders', 'kitchen'].includes(key)))) {
      jsonResponse(response, 403, { message: 'لا تملك صلاحية تحديث حالة الطلبات' }); return;
    }
    const input = await readRequestJson(request);
    const allowed = { new: 'preparing', preparing: 'ready', ready: 'served' };
    const data = session.data;
    const order = (data.orders || []).find(item => item.id === input.orderId);
    if (!order || allowed[order.status] !== input.status) { jsonResponse(response, 409, { message: 'حالة الطلب تغيرت أو لم يعد متاحًا' }); return; }
    order.status = input.status;
    if (input.status === 'served' && order.tableId) {
      const table = (data.tables || []).find(item => item.id === order.tableId);
      if (table) table.status = 'available';
    }
    writeData(data);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mobile:order-updated', { orderId: order.id, status: order.status, tableId: order.tableId || '' });
    jsonResponse(response, 200, { ok: true }); return;
  }
  jsonResponse(response, 404, { message: 'المسار غير موجود' });
}
async function startMobileServer(port) {
  const chosen = Math.trunc(Number(port) || 17777);
  if (chosen < 1024 || chosen > 65535) throw new Error('رقم المنفذ يجب أن يكون بين 1024 و65535');
  if (mobileServer && mobileServer.listening && mobilePort === chosen) return mobileStatus();
  if (mobileServer) await new Promise(resolve => mobileServer.close(resolve));
  mobileServer = http.createServer((request, response) => {
    handleMobileRequest(request, response).catch(error => {
      if (!response.headersSent) jsonResponse(response, 400, { message: error.message || 'حدث خطأ في الطلب' });
      else response.destroy();
    });
  });
  mobilePort = chosen;
  await new Promise((resolve, reject) => {
    const onError = error => { mobileServer.removeListener('listening', onListening); mobileServer = null; reject(error); };
    const onListening = () => { mobileServer.removeListener('error', onError); resolve(); };
    mobileServer.once('error', onError); mobileServer.once('listening', onListening);
    mobileServer.listen(chosen, '0.0.0.0');
  });
  return mobileStatus();
}
async function stopMobileServer() {
  mobileTokens.clear();
  if (mobileServer) {
    const server = mobileServer; mobileServer = null;
    await new Promise(resolve => server.close(resolve));
  }
  return mobileStatus();
}
function canManageMobile(user) {
  return !!user && (user.isManager || (user.permissions || []).includes('all') || (user.permissions || []).includes('settings'));
}


const backupMagic = Buffer.from('RPOSBK1');
function encryptBackupBytes(plain, password) {
  const pass = String(password || '');
  if (pass.length < 12 || pass.length > 128) throw new Error('كلمة مرور النسخة يجب أن تكون من 12 إلى 128 حرفًا');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(pass, salt, 310000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([backupMagic, salt, iv, cipher.getAuthTag(), encrypted]);
}
function decryptBackupBytes(file, password) {
  const headerLength = backupMagic.length + 16 + 12 + 16;
  if (file.length <= headerLength || !file.subarray(0, backupMagic.length).equals(backupMagic)) throw new Error('صيغة النسخة غير معروفة أو الملف تالف');
  const pass = String(password || '');
  if (pass.length < 12 || pass.length > 128) throw new Error('كلمة مرور النسخة يجب أن تكون من 12 إلى 128 حرفًا');
  const saltStart = backupMagic.length, ivStart = saltStart + 16, tagStart = ivStart + 12;
  const key = crypto.pbkdf2Sync(pass, file.subarray(saltStart, ivStart), 310000, 32, 'sha256');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, file.subarray(ivStart, tagStart));
    decipher.setAuthTag(file.subarray(tagStart, headerLength));
    return Buffer.concat([decipher.update(file.subarray(headerLength)), decipher.final()]);
  } catch (_) { throw new Error('كلمة مرور النسخة غير صحيحة أو الملف تم تعديله'); }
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
  const requestedRole = String(credentials && credentials.role || '').trim().toLowerCase();
  const staff = (data.employees || []).find(item => {
    if (item.active === false) return false;
    const role = String(item.role || '').trim().toLowerCase();
    const roleMatches = !requestedRole ||
      (requestedRole === 'manager' && (item.id === 'e-admin' || ['manager', 'مدير'].includes(role))) ||
      (requestedRole === 'cashier' && ['cashier', 'كاشير'].includes(role)) ||
      (requestedRole === 'waiter' && ['waiter', 'ويتر', 'نادل', 'كابتن', 'captain'].includes(role));
    if (!roleMatches) return false;
    const aliases = [item.code, item.login, item.username].filter(Boolean).map(value => String(value).trim().toLowerCase());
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
ipcMain.handle('app:quit', () => { app.quit(); return { ok: true }; });

ipcMain.handle('mobile:status', event => {
  if (!canManageMobile(sessionUser(event))) throw new Error('إعداد الدخول من الموبايل للمدير فقط');
  return mobileStatus();
});
ipcMain.handle('mobile:start', async (event, port) => {
  if (!canManageMobile(sessionUser(event))) throw new Error('إعداد الدخول من الموبايل للمدير فقط');
  return startMobileServer(port);
});
ipcMain.handle('mobile:stop', async event => {
  if (!canManageMobile(sessionUser(event))) throw new Error('إعداد الدخول من الموبايل للمدير فقط');
  return stopMobileServer();
});

ipcMain.handle('data:load', event => { if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً'); return readData(); });
ipcMain.handle('data:save', (event, data) => {
  const user = sessionUser(event);
  if (!user) throw new Error('سجّل الدخول أولاً قبل حفظ البيانات');
  if (!data || typeof data !== 'object' || !Array.isArray(data.products) || !Array.isArray(data.orders)) throw new Error('بيانات غير صالحة');
  if (!user.isManager) {
    const previous = readData();
    const permissionMap = {
      settings: ['settings'],
      categories: ['products'],
      products: ['products','inventory','pos'],
      combos: ['products'],
      orders: ['orders','pos','kitchen'],
      tables: ['tables','pos'],
      halls: ['tables'],
      reservations: ['reservations'],
      customers: ['customers','pos','orders'],
      inventory: ['inventory','pos','purchases'],
      movements: ['inventory','pos','purchases','materials'],
      expenses: ['expenses'],
      employees: ['manager-only'],
      roles: ['manager-only'],
      captains: ['captains'],
      suppliers: ['purchases'],
      purchases: ['purchases'],
      rawMaterials: ['materials','purchases','pos'],
      recipes: ['materials'],
      couriers: ['couriers'],
      returns: ['returns','orders'],
      shifts: ['shifts'],
      paymentMethods: ['payments','pos'],
      wallets: ['payments','pos','purchases','expenses'],
      walletTransactions: ['payments','pos','purchases','expenses'],
      attendance: ['payroll'],
      payroll: ['payroll'],
      discounts: ['discounts'],
      customerReceipts: ['accounts','pos'],
      supplierPayments: ['purchases'],
      installments: ['accounts','pos','orders'],
      deletedRecords: ['products','customers','reservations','expenses','roles']
    };
    for (const [key, allowed] of Object.entries(permissionMap)) {
      const before = previous[key] === undefined && Array.isArray(data[key]) && data[key].length === 0 ? [] : previous[key];
      const after = data[key] === undefined && Array.isArray(before) && before.length === 0 ? [] : data[key];
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      if (key === 'halls' && (!previous.halls || previous.halls.length === 0) && JSON.stringify(after) === JSON.stringify([{ id: 'hall-main', name: 'الصالة الرئيسية' }])) continue;
      if (key === 'roles' && (!previous.roles || previous.roles.length === 0)) {
        const bootstrapRoles = [
          { id: 'r-manager', name: 'مدير', permissions: ['all'] },
          { id: 'r-supervisor', name: 'مشرف', permissions: ['dashboard','pos','kitchen','orders','tables','products','inventory','reservations','customers','accounts','purchases','materials','couriers','returns','payments','shifts','reports','expenses','captains'] },
          { id: 'r-cashier', name: 'كاشير', permissions: ['pos','orders','customers'] },
          { id: 'r-kitchen', name: 'مطبخ', permissions: ['kitchen'] }
        ];
        if (JSON.stringify(after) === JSON.stringify(bootstrapRoles)) continue;
      }
      if (allowed.includes('manager-only') || !allowed.some(permission => user.permissions.includes('all') || user.permissions.includes(permission))) {
        throw new Error('لا تملك صلاحية تعديل بيانات: ' + key);
      }
    }
  }
  const latest = readData();
  const latestRevision = Number(latest.remoteManagerRevision || 0);
  const incomingRevision = Number(data.remoteManagerRevision || 0);
  if (latestRevision > incomingRevision) {
    const latestManager = latest.employees.find(item => item.id === 'e-admin');
    const incomingIndex = (data.employees || []).findIndex(item => item.id === 'e-admin');
    if (latestManager) {
      if (incomingIndex >= 0) data.employees[incomingIndex] = latestManager;
      else data.employees.unshift(latestManager);
    }
    data.remoteManagerRevision = latestRevision;
  }
  const saved = writeData(data);
  setTimeout(() => syncRemoteControl().catch(() => {}), 0);
  return saved;
});
ipcMain.handle('backup:create', async (event, password) => {
  if (!canManageMobile(sessionUser(event))) throw new Error('النسخ الاحتياطي للمدير أو من لديه صلاحية الإعدادات');
  ensurePathOnly(); fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const result = await dialog.showSaveDialog(mainWindow, { title: 'حفظ نسخة سفرة المشفرة', defaultPath: path.join(backupDir, 'restaurant-pos-' + stamp + '.posbak'), filters: [{ name: 'نسخة سفرة المشفرة', extensions: ['posbak'] }] });
  if (result.canceled || !result.filePath) return { canceled: true };
  const bytes = encryptBackupBytes(fs.readFileSync(dataFile), password);
  fs.writeFileSync(result.filePath, bytes);
  return { ok: true, path: result.filePath, name: path.basename(result.filePath) };
});
ipcMain.handle('backup:list', event => {
  if (!canManageMobile(sessionUser(event))) throw new Error('قائمة النسخ الاحتياطية للمدير أو من لديه صلاحية الإعدادات');
  ensureStorage();
  return fs.readdirSync(backupDir).filter(n => n.endsWith('.posbak') || n.endsWith('.json')).sort().reverse().map(name => ({ name, path: path.join(backupDir, name), size: fs.statSync(path.join(backupDir, name)).size }));
});
ipcMain.handle('backup:restore', async (event, password) => {
  if (!canManageMobile(sessionUser(event))) throw new Error('استعادة النسخ الاحتياطية للمدير أو من لديه صلاحية الإعدادات');
  const result = await dialog.showOpenDialog(mainWindow, { title: 'استعادة نسخة احتياطية', properties: ['openFile'], filters: [{ name: 'نسخة سفرة', extensions: ['posbak','json'] }] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const sourcePath=result.filePaths[0], fileBytes=fs.readFileSync(sourcePath);
  const isEncrypted=fileBytes.subarray(0,backupMagic.length).equals(backupMagic);
  const plainBytes=isEncrypted?decryptBackupBytes(fileBytes,password):fileBytes;
  const parsed=JSON.parse(plainBytes.toString('utf8'));
  if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.orders)) throw new Error('ملف النسخة الاحتياطية غير صالح');
  ensurePathOnly(); fs.mkdirSync(backupDir,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const safetyPath=path.join(backupDir,'before-restore-'+stamp+(isEncrypted?'.posbak':'.json'));
  const currentBytes=fs.readFileSync(dataFile);
  if(isEncrypted)fs.writeFileSync(safetyPath,encryptBackupBytes(currentBytes,password));
  else fs.writeFileSync(safetyPath,currentBytes);
  try { writeData(parsed); }
  catch(error) { fs.writeFileSync(dataFile,currentBytes); throw error; }
  return { ok: true, safetyCopy: path.basename(safetyPath) };
});
ipcMain.handle('app:show-data-folder', event => {
  if (!canManageMobile(sessionUser(event))) throw new Error('فتح مجلد البيانات للمدير أو من لديه صلاحية الإعدادات'); ensureStorage(); shell.openPath(path.dirname(dataFile)); return { ok: true }; });
ipcMain.handle('printers:list', async event => {
  if (!canManageMobile(sessionUser(event))) throw new Error('إدارة الطابعات للمدير أو من لديه صلاحية الإعدادات');
  if (!mainWindow) return [];
  const printers = await mainWindow.webContents.getPrintersAsync();
  return printers.map(printer => ({ name: printer.name, displayName: printer.displayName || printer.name, isDefault: !!printer.isDefault, status: printer.status }));
});
ipcMain.handle('app:print', async (event, options = {}) => {
  if (!sessionUser(event)) throw new Error('سجّل الدخول أولاً');
  const printerName = String(options.printerName || '').trim();
  const copies = Math.max(1, Math.min(10, Math.trunc(Number(options.copies) || 1)));
  const html = typeof options.html === 'string' ? options.html : '';
  const paperSize = String(options.paperSize || (html ? '80mm' : ''));
  const width = paperSize === '58mm' ? 232 : paperSize === '80mm' ? 320 : Math.max(210, Math.min(1100, Math.trunc(Number(options.width) || 800)));
  const target = html ? new BrowserWindow({
    show: false, frame: false, parent: mainWindow || undefined, width, height: 1200,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  }) : mainWindow;
  if (!target) return { ok: false, reason: 'نافذة البرنامج غير متاحة' };
  const settings = { silent: !!options.silentPrint && !!printerName, printBackground: true, copies, margins: { marginType: html ? 'none' : 'default' } };
  if (settings.silent) settings.deviceName = printerName;
  if (paperSize === '58mm') settings.pageSize = { width: 58000, height: 1000000 };
  else if (paperSize === '80mm') settings.pageSize = { width: 80000, height: 1000000 };
  else if (['A4', 'A5', 'Letter', 'Legal', 'Tabloid'].includes(paperSize)) settings.pageSize = paperSize;
  try {
    if (html) await target.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await new Promise(resolve => {
      target.webContents.print(settings, (success, failureReason) => {
        if (html && !target.isDestroyed()) target.close();
        resolve({ ok: success, reason: failureReason || '' });
      });
    });
  } catch (error) {
    if (html && !target.isDestroyed()) target.close();
    return { ok: false, reason: error.message || 'تعذرت تهيئة الفاتورة للطباعة' };
  }
});

app.whenReady().then(() => {
  ensureStorage();
  createWindow();
  setTimeout(() => syncRemoteControl().catch(() => {}), 1500);
  remoteSyncTimer = setInterval(() => syncRemoteControl().catch(() => {}), 60_000);
  const savedSettings = readData().settings || {};
  if (savedSettings.mobileEnabled) startMobileServer(savedSettings.mobilePort || 17777).catch(() => {});
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { if (remoteSyncTimer) clearInterval(remoteSyncTimer); if (mobileServer) { try { mobileServer.close(); } catch (_) {} mobileServer = null; } mobileTokens.clear(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
