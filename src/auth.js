const crypto = require('crypto');
const { store, id, now } = require('./db');

const SESSION_DAYS = 30;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const test = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(test, 'hex'));
  } catch { return false; }
}

async function createUser({ email, name, password, role = 'user', dailyChars = 3000 }) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('بريد إلكتروني غير صالح');
  if (String(password || '').length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  if (await store.prepare('SELECT 1 AS x FROM users WHERE email = ?').get(clean)) throw new Error('هذا البريد مسجل بالفعل');
  const uid = id('u');
  await store.prepare('INSERT INTO users(id,email,name,pass_hash,role,daily_chars,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(uid, clean, String(name || '').trim() || clean.split('@')[0], hashPassword(password), role, dailyChars, now());
  return getUserById(uid);
}
async function getUserById(uid) {
  return store.prepare('SELECT id,email,name,role,daily_chars,can_clone,blocked,created_at FROM users WHERE id = ?').get(uid);
}
async function getUserByEmail(email) {
  return store.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
}
async function startSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await store.prepare('INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)')
    .run(token, userId, now(), expires);
  return { token, expires };
}
async function endSession(token) {
  if (token) await store.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}
async function userFromRequest(req) {
  const token = req.cookies && req.cookies.sawti_session;
  if (!token) return null;
  const row = await store.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await store.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const user = await getUserById(row.user_id);
  if (!user || user.blocked) return null;
  return user;
}
async function requireUser(req, res, next) {
  try {
    const user = await userFromRequest(req);
    if (!user) return res.status(401).json({ error: 'سجّل الدخول أولاً' });
    req.user = user;
    next();
  } catch (e) { next(e); }
}
async function requireAdmin(req, res, next) {
  try {
    const user = await userFromRequest(req);
    if (!user) return res.status(401).json({ error: 'سجّل الدخول أولاً' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'هذه الصفحة للمشرف فقط' });
    req.user = user;
    next();
  } catch (e) { next(e); }
}
module.exports = { hashPassword, verifyPassword, createUser, getUserById, getUserByEmail, startSession, endSession, userFromRequest, requireUser, requireAdmin };
