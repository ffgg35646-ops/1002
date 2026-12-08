'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Math.max(1, Number(process.env.PORT || 8787));
const ADMIN_KEY = String(process.env.CONTROL_ADMIN_KEY || '');
const DATA_DIR = path.resolve(process.env.CONTROL_DATA_DIR || path.join(__dirname, 'data'));
const DATA_FILE = path.join(DATA_DIR, 'control-data.json');
const ALLOWED_LOG_TYPES = new Set([
  'manager-add', 'manager-password', 'product-add', 'product-edit',
  'product-delete', 'order-edit', 'order-cancel'
]);
const MAX_BODY = 1024 * 1024;

if (ADMIN_KEY.length < 32) {
  console.error('Set CONTROL_ADMIN_KEY to a random secret of at least 32 characters.');
  process.exit(1);
}

function initialData() { return { version: 1, clients: [] }; }
function readData() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) return initialData();
  try {
    const value = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!value || !Array.isArray(value.clients)) return initialData();
    return value;
  } catch (_) {
    throw new Error('Control database is invalid; refusing to overwrite it.');
  }
}
function writeData(value) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(temp, DATA_FILE);
}
function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(value));
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Request is too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch (_) { reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
function adminAllowed(req) {
  const key = String(req.headers['x-control-key'] || '');
  return safeEqual(key, ADMIN_KEY);
}
function bearer(req) {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function findClient(data, id) { return data.clients.find(client => client.id === id); }
function sanitizeManager(value) {
  if (!value || typeof value !== 'object') throw new Error('Manager account is missing.');
  const manager = {
    id: 'e-admin',
    name: String(value.name || '').trim().slice(0, 120),
    code: String(value.code || '').trim().slice(0, 80),
    role: 'مدير',
    active: value.active !== false,
    passwordSalt: String(value.passwordSalt || ''),
    passwordHash: String(value.passwordHash || '')
  };
  if (!manager.name || !manager.code) throw new Error('Manager name and login code are required.');
  if (!/^[a-f0-9]{32}$/i.test(manager.passwordSalt) || !/^[a-f0-9]{128}$/i.test(manager.passwordHash)) {
    throw new Error('The manager password must be stored as a salted scrypt hash.');
  }
  return manager;
}
function sameManager(a, b) {
  return !!a && !!b &&
    a.name === b.name && a.code === b.code && a.active === b.active &&
    a.passwordSalt === b.passwordSalt && a.passwordHash === b.passwordHash;
}
function cleanLog(value) {
  if (!value || !ALLOWED_LOG_TYPES.has(value.type)) return null;
  const id = String(value.id || '').slice(0, 120);
  if (!id) return null;
  return {
    id,
    type: value.type,
    label: String(value.label || value.type).slice(0, 220),
    actor: String(value.actor || 'المدير').slice(0, 80),
    source: 'client',
    createdAt: String(value.createdAt || new Date().toISOString()).slice(0, 40)
  };
}
function addLog(client, entry) {
  if (!Array.isArray(client.logs)) client.logs = [];
  if (client.logs.some(item => item.id === entry.id)) return;
  client.logs.push(entry);
  if (client.logs.length > 2000) client.logs = client.logs.slice(-2000);
}
function adminClientView(client) {
  return {
    id: client.id,
    name: client.name,
    managerRevision: client.managerRevision,
    managerName: client.manager ? client.manager.name : '',
    managerCode: client.manager ? client.manager.code : '',
    managerActive: client.manager ? client.manager.active : null,
    lastSeen: client.lastSeen || null,
    logCount: (client.logs || []).length
  };
}
function routeError(res, error) {
  json(res, error.status || 400, { error: error.message || 'Request failed.' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true });
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/control')) {
      const file = fs.readFileSync(path.join(__dirname, 'control.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(file);
    }

    if (url.pathname.startsWith('/api/admin/')) {
      if (!adminAllowed(req)) return json(res, 401, { error: 'بيانات دخول لوحة التحكم غير صحيحة' });
      const data = readData();

      if (req.method === 'GET' && url.pathname === '/api/admin/clients') {
        return json(res, 200, { clients: data.clients.map(adminClientView) });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/clients') {
        const body = await readBody(req);
        const name = String(body.name || '').trim().slice(0, 120);
        if (!name) return json(res, 400, { error: 'اكتب اسم العميل أو المطعم' });
        const token = crypto.randomBytes(32).toString('base64url');
        const client = {
          id: crypto.randomBytes(12).toString('hex'),
          name,
          tokenHash: hashToken(token),
          managerRevision: 0,
          manager: null,
          logs: [],
          createdAt: new Date().toISOString(),
          lastSeen: null
        };
        data.clients.push(client);
        writeData(data);
        return json(res, 201, { client: adminClientView(client), clientToken: token });
      }

      const tokenMatch = url.pathname.match(/^\\/api\\/admin\\/clients\\/([a-f0-9]+)\\/token$/i);
      if (req.method === 'POST' && tokenMatch) {
        const client = findClient(data, tokenMatch[1]);
        if (!client) return json(res, 404, { error: 'العميل غير موجود' });
        const token = crypto.randomBytes(32).toString('base64url');
        client.tokenHash = hashToken(token);
        writeData(data);
        return json(res, 200, { client: adminClientView(client), clientToken: token });
      }

      const managerMatch = url.pathname.match(/^\/api\/admin\/clients\/([a-f0-9]+)\/manager$/i);
      if (req.method === 'PUT' && managerMatch) {
        const body = await readBody(req);
        const client = findClient(data, managerMatch[1]);
        if (!client) return json(res, 404, { error: 'العميل غير موجود' });
        const name = String(body.name || '').trim().slice(0, 120);
        const code = String(body.code || '').trim().slice(0, 80);
        const active = body.active !== false;
        if (!name || !code) return json(res, 400, { error: 'اسم المدير وكود الدخول مطلوبان' });
        let passwordSalt = client.manager && client.manager.passwordSalt;
        let passwordHash = client.manager && client.manager.passwordHash;
        if (body.password) {
          const password = String(body.password);
          if (password.length < 4 || password.length > 128) return json(res, 400, { error: 'كلمة المرور يجب أن تكون من 4 إلى 128 حرفًا' });
          passwordSalt = crypto.randomBytes(16).toString('hex');
          passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
        }
        if (!passwordSalt || !passwordHash) return json(res, 400, { error: 'أدخل كلمة مرور المدير لأول مرة' });
        client.manager = { id: 'e-admin', name, code, role: 'مدير', active, passwordSalt, passwordHash };
        client.managerRevision = Number(client.managerRevision || 0) + 1;
        const now = new Date().toISOString();
        addLog(client, {
          id: 'control-' + client.managerRevision,
          type: 'manager-password',
          label: 'تعديل بيانات المدير من لوحة المالك',
          actor: 'المالك',
          source: 'control',
          createdAt: now
        });
        writeData(data);
        return json(res, 200, { client: adminClientView(client), managerRevision: client.managerRevision });
      }

      const logsMatch = url.pathname.match(/^\/api\/admin\/clients\/([a-f0-9]+)\/logs$/i);
      if (req.method === 'GET' && logsMatch) {
        const client = findClient(data, logsMatch[1]);
        if (!client) return json(res, 404, { error: 'العميل غير موجود' });
        return json(res, 200, { logs: [...(client.logs || [])].reverse().slice(0, 300) });
      }
      return json(res, 404, { error: 'Not found' });
    }

    if (req.method === 'POST' && url.pathname === '/api/client/sync') {
      const token = bearer(req);
      if (!token) return json(res, 401, { error: 'Client token is missing.' });
      const data = readData();
      const tokenHash = hashToken(token);
      const client = data.clients.find(item => safeEqual(item.tokenHash, tokenHash));
      if (!client) return json(res, 401, { error: 'Client token is invalid.' });
      const body = await readBody(req);
      const localRevision = Math.max(0, Math.trunc(Number(body.managerRevision || 0)));
      const incomingManager = sanitizeManager(body.manager);

      for (const value of Array.isArray(body.logs) ? body.logs.slice(-100) : []) {
        const log = cleanLog(value);
        if (log) addLog(client, log);
      }

      if (localRevision > Number(client.managerRevision || 0)) {
        return json(res, 409, { error: 'Client revision is ahead of the control server.' });
      }
      if (localRevision === Number(client.managerRevision || 0) && !sameManager(incomingManager, client.manager)) {
        client.manager = incomingManager;
        client.managerRevision = Number(client.managerRevision || 0) + 1;
      }
      client.lastSeen = new Date().toISOString();
      writeData(data);
      return json(res, 200, {
        managerRevision: client.managerRevision,
        manager: client.manager,
        acceptedLogIds: (Array.isArray(body.logs) ? body.logs : []).map(item => String(item.id || '')).filter(Boolean),
        serverTime: client.lastSeen
      });
    }

    return json(res, 404, { error: 'Not found' });
  } catch (error) {
    return routeError(res, error);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Sufra remote control listening on port ' + PORT);
  console.log('Expose this service through HTTPS before connecting POS clients.');
});
