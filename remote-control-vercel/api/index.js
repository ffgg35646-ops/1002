'use strict';

const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const MAX_BODY = 1024 * 1024;
const ALLOWED_LOG_TYPES = new Set([
  'manager-add', 'manager-password', 'manager-action', 'product-add', 'product-edit',
  'product-delete', 'order-edit', 'order-cancel'
]);

// Reuse one small MongoDB pool across warm Vercel Function invocations.
// The pool is deliberately small because every serverless instance has its own pool.
let mongoClient;
let mongoConnectPromise;
let indexesPromise;

function json(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(value));
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function adminAllowed(req) {
  const configured = String(process.env.CONTROL_ADMIN_KEY || '');
  const supplied = String(req.headers['x-control-key'] || '');
  return configured.length >= 32 && safeEqual(supplied, configured);
}

function bearer(req) {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    try { return JSON.parse(req.body || '{}'); }
    catch (_) { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
  }

  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Request is too large.'), { status: 413 }));
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); }
      catch (_) { reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

async function getClientsCollection() {
  const uri = String(process.env.MONGODB_URI || '');
  const database = String(process.env.MONGODB_DB || 'sufra_pos_control');
  if (!uri) throw new Error('MONGODB_URI is not configured.');
  if (String(process.env.CONTROL_ADMIN_KEY || '').length < 32) throw new Error('CONTROL_ADMIN_KEY is not configured.');

  if (!mongoClient) {
    mongoClient = new MongoClient(uri, {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: 5000
    });
  }
  if (!mongoConnectPromise) {
    mongoConnectPromise = mongoClient.connect().catch(error => {
      mongoConnectPromise = null;
      throw error;
    });
  }
  await mongoConnectPromise;

  const collection = mongoClient.db(database).collection('clients');
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      collection.createIndex({ id: 1 }, { unique: true, name: 'client_id_unique' }),
      collection.createIndex({ tokenHash: 1 }, { unique: true, name: 'client_token_unique' })
    ]).catch(error => {
      indexesPromise = null;
      throw error;
    });
  }
  await indexesPromise;
  return collection;
}

function routePath(req) {
  const value = req.query && req.query.path;
  return (Array.isArray(value) ? value.join('/') : String(value || '')).replace(/^\/+|\/+$/g, '');
}

function managerAlgorithm(value) {
  if (value && value.passwordAlgorithm === 'plain') return 'plain';
  if (value && value.passwordAlgorithm === 'bcrypt') return 'bcrypt';
  if (value && value.passwordSalt) return 'scrypt';
  if (value && /^\$2[aby]\$\d\d\$/.test(String(value.passwordHash || ''))) return 'bcrypt';
  return 'scrypt';
}

function sanitizeManager(value) {
  if (!value || typeof value !== 'object') throw new Error('Manager account is missing.');
  const algorithm = managerAlgorithm(value);
  const manager = {
    id: 'e-admin',
    name: String(value.name || '').trim().slice(0, 120),
    code: String(value.code || '').trim().slice(0, 80),
    role: 'مدير',
    active: value.active !== false,
    passwordAlgorithm: algorithm,
    passwordSalt: String(value.passwordSalt || ''),
    passwordHash: String(value.passwordHash || '')
  };
  if (!manager.name || !manager.code) throw new Error('Manager name and login code are required.');
  const validBcrypt = /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(manager.passwordHash);
  const validScrypt = /^[a-f0-9]{128}$/i.test(manager.passwordHash) && /^[a-f0-9]{32}$/i.test(manager.passwordSalt);
  const validPlain = manager.passwordHash.length >= 4 && manager.passwordHash.length <= 128;
  if ((algorithm === 'bcrypt' && !validBcrypt) || (algorithm === 'scrypt' && !validScrypt) || (algorithm === 'plain' && !validPlain)) {
    throw new Error('The manager password value does not match the selected password mode.');
  }
  if (algorithm !== 'scrypt') delete manager.passwordSalt;
  return manager;
}

function sameManager(a, b) {
  return !!a && !!b &&
    a.name === b.name &&
    a.code === b.code &&
    a.active === b.active &&
    managerAlgorithm(a) === managerAlgorithm(b) &&
    (managerAlgorithm(a) !== 'scrypt' || a.passwordSalt === b.passwordSalt) &&
    a.passwordHash === b.passwordHash;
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

async function appendLog(collection, clientId, entry) {
  await collection.updateOne(
    { id: clientId, 'logs.id': { $ne: entry.id } },
    { $push: { logs: { $each: [entry], $slice: -2000 } } }
  );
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
    logCount: Array.isArray(client.logs) ? client.logs.length : 0
  };
}

function routeError(res, error) {
  const status = Number(error && error.status) || 500;
  if (status >= 500) console.error('[sufra-control]', error && error.message ? error.message : 'Server error');
  json(res, status, {
    error: status >= 500 ? 'حدث خطأ داخلي في خدمة التحكم' : (error.message || 'Request failed.')
  });
}

async function handleAdmin(req, res, route, collection) {
  if (!adminAllowed(req)) return json(res, 401, { error: 'بيانات دخول لوحة التحكم غير صحيحة' });

  if (req.method === 'GET' && route === 'admin/clients') {
    const clients = await collection.find({}, {
      projection: { _id: 0, id: 1, name: 1, managerRevision: 1, manager: 1, lastSeen: 1, logs: 1 }
    }).sort({ createdAt: -1 }).limit(500).toArray();
    return json(res, 200, { clients: clients.map(adminClientView) });
  }

  if (req.method === 'POST' && route === 'admin/clients') {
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
    await collection.insertOne(client);
    return json(res, 201, { client: adminClientView(client), clientToken: token });
  }

  const tokenMatch = route.match(/^admin\/clients\/([a-f0-9]+)\/token$/i);
  if (req.method === 'POST' && tokenMatch) {
    const client = await collection.findOne({ id: tokenMatch[1] });
    if (!client) return json(res, 404, { error: 'العميل غير موجود' });
    const token = crypto.randomBytes(32).toString('base64url');
    await collection.updateOne({ id: client.id }, { $set: { tokenHash: hashToken(token) } });
    return json(res, 200, { client: adminClientView(client), clientToken: token });
  }

  const managerMatch = route.match(/^admin\/clients\/([a-f0-9]+)\/manager$/i);
  if (req.method === 'PUT' && managerMatch) {
    const body = await readBody(req);
    const client = await collection.findOne({ id: managerMatch[1] });
    if (!client) return json(res, 404, { error: 'العميل غير موجود' });

    const name = String(body.name || '').trim().slice(0, 120);
    const code = String(body.code || '').trim().slice(0, 80);
    const active = body.active !== false;
    if (!name || !code) return json(res, 400, { error: 'اسم المدير وكود الدخول مطلوبان' });
    if (Number(client.managerStorageVersion || 0) !== 1) {
      return json(res, 409, { error: 'يجب تشغيل نسخة الكاشير المحدّثة والاتصال بها أولاً لمزامنة حساب المدير الحقيقي.' });
    }
    if (!client.manager) return json(res, 409, { error: 'شغّل برنامج الكاشير وضع ملف الربط أولًا حتى يسجل حساب المدير.' });

    let algorithm = managerAlgorithm(client.manager);
    let passwordSalt = client.manager.passwordSalt || '';
    let passwordHash = client.manager.passwordHash || '';
    if (body.password) {
      const password = String(body.password);
      if (password.length < 4 || password.length > 128) return json(res, 400, { error: 'كلمة المرور يجب أن تكون من 4 إلى 128 حرفًا' });
      algorithm = 'plain';
      passwordHash = password;
      passwordSalt = '';
    }
    if (!passwordHash || (algorithm === 'scrypt' && !passwordSalt)) return json(res, 400, { error: 'تعذر تحديد طريقة كلمة مرور برنامج العميل' });

    const revision = Number(client.managerRevision || 0);
    const nextRevision = revision + 1;
    const now = new Date().toISOString();
    const log = {
      id: 'control-' + nextRevision,
      type: 'manager-password',
      label: 'تعديل بيانات المدير من لوحة المالك',
      actor: 'المالك',
      source: 'control',
      createdAt: now
    };
    const update = await collection.updateOne(
      { id: client.id, managerRevision: revision },
      {
        $set: {
          manager: { id: 'e-admin', name, code, role: 'مدير', active, passwordAlgorithm: algorithm, ...(algorithm === 'scrypt' ? { passwordSalt } : {}), passwordHash }
        },
        $inc: { managerRevision: 1 },
        $push: { logs: { $each: [log], $slice: -2000 } }
      }
    );
    if (update.modifiedCount !== 1) return json(res, 409, { error: 'تم تعديل حساب المدير في نفس الوقت. حدّث الصفحة وحاول مرة أخرى.' });
    const updated = await collection.findOne({ id: client.id });
    return json(res, 200, { client: adminClientView(updated), managerRevision: updated.managerRevision });
  }

  const logsMatch = route.match(/^admin\/clients\/([a-f0-9]+)\/logs$/i);
  if (req.method === 'GET' && logsMatch) {
    const client = await collection.findOne({ id: logsMatch[1] });
    if (!client) return json(res, 404, { error: 'العميل غير موجود' });
    return json(res, 200, { logs: [...(client.logs || [])].reverse().slice(0, 300) });
  }

  return json(res, 404, { error: 'Not found' });
}

async function handleClientSync(req, res, collection) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const token = bearer(req);
  if (!token) return json(res, 401, { error: 'Client token is missing.' });

  const client = await collection.findOne({ tokenHash: hashToken(token) });
  if (!client) return json(res, 401, { error: 'Client token is invalid.' });

  const body = await readBody(req);
  if (Number(body.managerStorageVersion) !== 1) {
    return json(res, 426, { error: 'نسخة الكاشير قديمة؛ حدّث موصل المالك لاستخدام سجلات Staff قبل المزامنة.' });
  }
  const parsedRevision = Number(body.managerRevision || 0);
  if (!Number.isSafeInteger(parsedRevision) || parsedRevision < 0) return json(res, 400, { error: 'Invalid manager revision.' });
  const localRevision = parsedRevision;
  const incomingManager = sanitizeManager(body.manager);
  let current = client;

  if (localRevision > Number(current.managerRevision || 0)) {
    return json(res, 409, { error: 'Client revision is ahead of the control server.' });
  }

  const rawLogs = Array.isArray(body.logs) ? body.logs.slice(-100) : [];
  for (const value of rawLogs) {
    const log = cleanLog(value);
    if (log) await appendLog(collection, current.id, log);
  }

  // First sync from the Staff-backed POS deliberately replaces any manager snapshot
  // collected by the previous connector from the unrelated SQL users table.
  // Once version 1 is registered, normal revision conflict handling applies.
  if (Number(current.managerStorageVersion || 0) !== 1) {
    const revision = Number(current.managerRevision || 0);
    const migrated = await collection.updateOne(
      { id: current.id, managerRevision: revision },
      {
        $set: { manager: incomingManager, managerStorageVersion: 1 },
        $inc: { managerRevision: 1 }
      }
    );
    current = await collection.findOne({ id: current.id });
    if (migrated.modifiedCount !== 1 && Number(current.managerStorageVersion || 0) !== 1) {
      return json(res, 409, { error: 'تعذرت تهيئة ربط المدير؛ أعد المحاولة.' });
    }
  } else if (localRevision === Number(current.managerRevision || 0) && !sameManager(incomingManager, current.manager)) {
    const revision = Number(current.managerRevision || 0);
    const update = await collection.updateOne(
      { id: current.id, managerRevision: revision },
      {
        $set: { manager: incomingManager },
        $inc: { managerRevision: 1 }
      }
    );
    current = await collection.findOne({ id: current.id });
    if (update.modifiedCount !== 1 && !current) {
      return json(res, 409, { error: 'تعذرت قراءة حالة المدير بعد المزامنة؛ أعد المحاولة.' });
    }
  }

  if (localRevision > Number(current.managerRevision || 0)) {
    return json(res, 409, { error: 'Client revision is ahead of the control server.' });
  }

  const now = new Date().toISOString();
  await collection.updateOne({ id: current.id }, { $set: { lastSeen: now } });
  current = await collection.findOne({ id: current.id });

  return json(res, 200, {
    managerStorageVersion: Number(current.managerStorageVersion || 0),
    managerRevision: current.managerRevision,
    manager: current.manager,
    acceptedLogIds: rawLogs.map(item => String(item && item.id || '')).filter(Boolean),
    serverTime: now
  });
}

module.exports = async function handler(req, res) {
  try {
    const route = routePath(req);

    if (req.method === 'GET' && route === 'health') {
      const collection = await getClientsCollection();
      await mongoClient.db(String(process.env.MONGODB_DB || 'sufra_pos_control')).command({ ping: 1 });
      return json(res, 200, { ok: true });
    }

    if (route.startsWith('admin/')) {
      const collection = await getClientsCollection();
      return await handleAdmin(req, res, route, collection);
    }

    if (route === 'client/sync') {
      const collection = await getClientsCollection();
      return await handleClientSync(req, res, collection);
    }

    return json(res, 404, { error: 'Not found' });
  } catch (error) {
    return routeError(res, error);
  }
};
