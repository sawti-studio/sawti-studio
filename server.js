const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');

const { store, id, now, getSetting, setSetting, seed, init, DATA_DIR } = require('./src/db');
const auth = require('./src/auth');
const providers = require('./src/providers');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_TEXT = 3000;
const OWNER_EMAILS = (process.env.OWNER_EMAILS || 'nodamohand1@gmail.com')
  .toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
async function promoteIfOwner(user) {
  if (!user) return user;
  if (OWNER_EMAILS.includes(String(user.email).toLowerCase()) && user.role !== 'admin') {
    await store.prepare("UPDATE users SET role='admin', daily_chars=? WHERE id=?").run(200000, user.id);
    return auth.getUserById(user.id);
  }
  return user;
}

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(async (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'microphone=(self)');
  next();
});
// same-origin guard for state-changing calls
app.use(async (req, res, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    if (new URL(origin).host === req.headers.host) return next();
  } catch {}
  return res.status(403).json({ error: 'طلب من مصدر غير معروف' });
});
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/audio/:file', async (req, res, next) => {
  if (!AUDIO_IN_DB) return next();
  try {
    const row = await store.prepare('SELECT mime, data FROM audio_files WHERE id = ?').get(req.params.file);
    if (!row) return res.status(404).json({ error: 'الملف غير موجود' });
    const buf = Buffer.from(row.data, 'base64');
    res.setHeader('Content-Type', row.mime || 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  } catch (e) { next(e); }
});
app.use('/audio', express.static(path.join(DATA_DIR, 'audio'), { maxAge: '1h' }));

/* ---------- bootstrap owner account ---------- */
async function bootstrapAdmin() {
  const existing = await store.prepare("SELECT 1 FROM users WHERE role = 'admin'").get();
  if (existing) return;
  const email = process.env.ADMIN_EMAIL || 'owner@sawti.app';
  if (!process.env.ADMIN_PASSWORD) {
    // no bootstrap admin: the owner's own address is promoted on signup (OWNER_EMAILS below)
    console.log('[sawti] ADMIN_PASSWORD not set: skipping bootstrap admin; the owner address becomes admin on signup');
    return;
  }
  const password = process.env.ADMIN_PASSWORD;
  await auth.createUser({ email, name: process.env.ADMIN_NAME || 'المالك', password, role: 'admin', dailyChars: 200000 });
  // never write the password to disk or to the log: it is the owner's secret, kept in the host's env only
  console.log(`[sawti] bootstrap admin created: ${email} (password taken from ADMIN_PASSWORD)`);
}


/* ---------- helpers ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

async function charsUsedToday(userId) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const row = await store.prepare('SELECT COALESCE(SUM(chars),0) c FROM generations WHERE user_id = ? AND status = ? AND created_at >= ?')
    .get(userId, 'ok', start.toISOString());
  return Number(row.c) || 0;
}
/* duration without ffprobe: WAV header, or an MP3 frame/bitrate estimate */
function audioDuration(buf) {
  try {
    if (!buf || buf.length < 44) return null;
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
      let off = 12;
      let byteRate = 0;
      while (off + 8 <= buf.length) {
        const id = buf.toString('ascii', off, off + 4);
        const size = buf.readUInt32LE(off + 4);
        if (id === 'fmt ') byteRate = buf.readUInt32LE(off + 16);
        if (id === 'data') {
          if (!byteRate) return null;
          return size / byteRate;
        }
        off += 8 + size + (size % 2);
      }
      return null;
    }
    const head = buf.toString('latin1', 0, Math.min(buf.length, 4096));
    if (head.startsWith('ID3') || buf[0] === 0xff) {
      // rough MP3 estimate: 128 kbps unless a frame header says otherwise
      let kbps = 128;
      for (let i = 0; i + 3 < Math.min(buf.length, 20000); i++) {
        if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
          const brIdx = (buf[i + 2] & 0xf0) >> 4;
          const table = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
          if (table[brIdx]) { kbps = table[brIdx]; break; }
        }
      }
      return (buf.length * 8) / (kbps * 1000);
    }
    return null;
  } catch { return null; }
}

const AUDIO_IN_DB = process.env.AUDIO_IN_DB ? process.env.AUDIO_IN_DB === '1' : !!process.env.VERCEL;
async function saveAudio(file, buffer, mime) {
  if (!AUDIO_IN_DB) {
    fs.writeFileSync(path.join(DATA_DIR, 'audio', file), buffer);
    return;
  }
  await store.prepare('INSERT INTO audio_files(id,mime,data,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
    .run(file, mime || 'audio/wav', buffer.toString('base64'), now());
}
function publicUser(u) {
  if (!u) return null;
  return { id: u.id, email: u.email, name: u.name, role: u.role, dailyChars: u.daily_chars, canClone: !!u.can_clone };
}
function voiceRow(v, owner) {
  return {
    id: v.id, name: v.name, nameAr: v.name_ar, dialect: v.dialect, gender: v.gender, style: v.style,
    provider: v.provider, fallbackProvider: v.fallback_provider || '', fallbackVoiceId: v.fallback_voice_id || '',
    sampleUrl: v.sample_url, mine: !!owner && v.owner_id === owner, library: !!v.is_library
  };
}
async function cloneEngine() {
  const k = providers.keys();
  const configured = await getSetting('clone_engine', 'auto');
  if (configured !== 'auto') return configured;
  if (k.elevenlabs) return 'elevenlabs';
  if (k.minimax) return 'minimax';
  return 'demo';
}
async function ownsVoice(user, voiceId) {
  const v = await store.prepare('SELECT * FROM voices WHERE id = ? AND status = ?').get(voiceId, 'active');
  if (!v) return null;
  if (v.is_library) return v;
  return v.owner_id === user.id ? v : null;
}

/* ---------- session ---------- */
app.get('/api/me', async (req, res) => {
  const user = await auth.userFromRequest(req);
  if (!user) return res.json({ user: null, engine: providers.readiness(), cloneEngine: await cloneEngine(), demo: true });
  const clone = await store.prepare('SELECT c.*, v.name_ar, v.name FROM clones c JOIN voices v ON v.id = c.voice_id WHERE c.user_id = ?').get(user.id);
  res.json({
    user: publicUser(user),
    used: await charsUsedToday(user.id),
    clone: clone ? { id: clone.id, name: clone.name_ar || clone.name, provider: clone.provider, createdAt: clone.created_at } : null,
    engine: providers.readiness(),
    cloneEngine: await cloneEngine(),
    settings: { engine: await getSetting('engine', 'demo') }
  });
});

app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const created = await auth.createUser({ name, email, password });
    const user = await promoteIfOwner(created);
    const { token } = await auth.startSession(user.id);
    res.cookie('sawti_session', token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 864e5, secure: req.secure });
    res.json({ user: publicUser(user) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

const loginHits = new Map();
app.post('/api/auth/login', async (req, res) => {
  const ip = req.ip || 'x';
  const nowMs = Date.now();
  const hits = (loginHits.get(ip) || []).filter(t => nowMs - t < 10 * 60000);
  if (hits.length >= 12) return res.status(429).json({ error: 'محاولات دخول كثيرة. حاول بعد عشر دقائق.' });
  hits.push(nowMs); loginHits.set(ip, hits);
  const { email, password } = req.body || {};
  const row = await auth.getUserByEmail(email);
  if (!row || !auth.verifyPassword(password, row.pass_hash)) return res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' });
  if (row.blocked) return res.status(403).json({ error: 'هذا الحساب موقوف' });
  const user = await promoteIfOwner(await auth.getUserById(row.id));
  const { token } = await auth.startSession(user.id);
  res.cookie('sawti_session', token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 864e5, secure: req.secure });
  res.json({ user: publicUser(user) });
});

app.post('/api/auth/logout', async (req, res) => {
  await auth.endSession(req.cookies?.sawti_session);
  res.clearCookie('sawti_session');
  res.json({ ok: true });
});

/* ---------- library ---------- */
app.get('/api/voices', auth.requireUser, async (req, res) => {
  const rows = await store.prepare(`SELECT * FROM voices WHERE status = 'active' AND (is_library = 1 OR owner_id = ?) ORDER BY is_library DESC, sort ASC, name_ar ASC`)
    .all(req.user.id);
  res.json({ voices: rows.map(v => voiceRow(v, req.user.id)) });
});

app.get('/api/tones', auth.requireUser, async (req, res) => {
  const rows = await store.prepare('SELECT * FROM tones ORDER BY created_at ASC').all();
  res.json({ tones: rows.map(t => ({ id: t.id, nameAr: t.name_ar, description: t.description, stability: t.stability, style: t.style, speed: t.speed, pitch: t.pitch })) });
});

/* ---------- speech ---------- */
const ttsHits = new Map();
app.post('/api/tts', auth.requireUser, async (req, res) => {
  const { text, voiceId, toneId } = req.body || {};
  const clean = String(text || '').trim();
  if (clean.length < 2) return res.status(400).json({ error: 'اكتب نصاً أولاً' });
  if ([...clean].length > MAX_TEXT) return res.status(400).json({ error: `أقصى طول للنص ${MAX_TEXT} حرف` });

  const nowMs = Date.now();
  const hits = (ttsHits.get(req.user.id) || []).filter(t => nowMs - t < 60000);
  if (hits.length >= 20) return res.status(429).json({ error: 'محاولات كثيرة، انتظر دقيقة' });
  hits.push(nowMs); ttsHits.set(req.user.id, hits);

  const used = await charsUsedToday(req.user.id);
  const limit = req.user.daily_chars;
  if (used + clean.length > limit) {
    return res.status(429).json({ error: `انتهت حصتك اليومية (${limit} حرف). المتبقي: ${Math.max(0, limit - used)}` });
  }

  const voice = await ownsVoice(req.user, voiceId);
  if (!voice) return res.status(400).json({ error: 'اختر صوتاً من المكتبة أو صوتك المستنسخ' });
  const tone = toneId ? await store.prepare('SELECT * FROM tones WHERE id = ?').get(toneId) : null;

  const started = Date.now();
  const gid = id('g');
  try {
    const out = await providers.synthesizeChain({ voice, text: clean, tone });
    const ext = out.contentType.includes('mpeg') ? 'mp3' : 'wav';
    const file = `${gid}.${ext}`;
    await saveAudio(file, out.buffer, out.contentType);
    const ms = Date.now() - started;
    await store.prepare(`INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,audio_file,status,ms,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,'ok',?,?)`)
      .run(gid, req.user.id, voice.id, voice.name_ar, clean, clean.length, tone ? tone.id : null, out.provider, file, ms, now());
    res.json({
      id: gid, url: `/audio/${file}`, chars: clean.length, provider: out.provider, ms,
      failover: out.attempts && out.attempts.length ? out.attempts : undefined,
      remaining: Math.max(0, limit - used - clean.length)
    });
  } catch (e) {
    await store.prepare(`INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,status,error,created_at)
                VALUES(?,?,?,?,?,?,?,?,'error',?,?)`)
      .run(gid, req.user.id, voice.id, voice.name_ar, clean, clean.length, tone ? tone.id : null, voice.provider, String(e.message).slice(0, 400), now());
    res.status(502).json({ error: e.message });
  }
});

app.get('/api/history', auth.requireUser, async (req, res) => {
  const rows = await store.prepare('SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  res.json({
    items: rows.map(g => ({
      id: g.id, text: g.text.slice(0, 140), chars: g.chars, voiceName: g.voice_name, provider: g.provider,
      status: g.status, error: g.error, ms: g.ms, createdAt: g.created_at,
      url: g.audio_file ? `/audio/${g.audio_file}` : null
    }))
  });
});

/* ---------- cloning ---------- */
app.post('/api/clone', auth.requireUser, upload.single('sample'), async (req, res) => {
  try {
    if (!req.user.can_clone) return res.status(403).json({ error: 'الاستنساخ غير متاح لحسابك' });
    const existing = await store.prepare('SELECT 1 FROM clones WHERE user_id = ?').get(req.user.id);
    if (existing) return res.status(409).json({ error: 'لك صوت مستنسخ واحد بالفعل. الاستنساخ مرة واحدة لكل مستخدم.' });
    if (String(req.body?.consent) !== 'true') return res.status(400).json({ error: 'يجب تأكيد أن الصوت صوتك وأنك توافق على استخدامه' });
    if (!req.file) return res.status(400).json({ error: 'ارفع ملفاً صوتياً (wav أو mp3)' });

    const engine = await cloneEngine();
    if (engine === 'demo') return res.status(400).json({ error: 'الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. أضفه من لوحة التحكم أولاً.' });

    const samplePath = path.join(DATA_DIR, 'samples', `${id('s')}.wav`);
    try { fs.writeFileSync(samplePath, req.file.buffer); } catch (e) { /* read-only fs: provider gets the buffer path below */ }
    const seconds = audioDuration(req.file.buffer);
    if (seconds === null) {
      fs.unlink(samplePath, () => {});
      return res.status(400).json({ error: 'الملف ليس صوتاً صالحاً. ارفع WAV أو MP3.' });
    }
    if (seconds < 10 || seconds > 300) {
      fs.unlink(samplePath, () => {});
      return res.status(400).json({ error: `مدة العينة ${seconds.toFixed(1)} ثانية. المطلوب من 10 ثوانٍ إلى 5 دقائق.` });
    }

    const voiceName = String(req.body?.name || req.user.name || 'صوتي').slice(0, 60);
    const result = await providers.cloneVoice({ filePath: samplePath, name: voiceName, engine });

    // mirror the clone on the other engine so the fallback path has a real voice to use
    let fallback = { provider: '', providerVoiceId: '' };
    const k = providers.keys();
    const other = engine === 'elevenlabs' ? 'minimax' : engine === 'minimax' ? 'elevenlabs' : null;
    if (other && k[other] && (await getSetting('double_clone', '1')) === '1') {
      try {
        const second = await providers.cloneVoice({ filePath: samplePath, name: voiceName, engine: other });
        fallback = { provider: second.provider, providerVoiceId: second.providerVoiceId };
      } catch (e) {
        console.warn('[sawti] fallback clone failed:', e.message);
      }
    }

    const voiceId = id('v');
    await store.prepare(`INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,fallback_provider,fallback_voice_id,is_library,owner_id,status,sort,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,0,?,'active',1,?)`)
      .run(voiceId, voiceName, voiceName, String(req.body?.dialect || 'eg'), String(req.body?.gender || 'male'), 'صوت مستنسخ',
        result.provider, result.providerVoiceId, fallback.provider, fallback.providerVoiceId, req.user.id, now());
    await store.prepare(`INSERT INTO clones(id,user_id,voice_id,provider,provider_voice_id,sample_path,sample_seconds,consent_at,created_at)
                VALUES(?,?,?,?,?,?,?,?,?)`)
      .run(id('c'), req.user.id, voiceId, result.provider, result.providerVoiceId, path.basename(samplePath), seconds, now(), now());
    res.json({ ok: true, voice: { id: voiceId, nameAr: voiceName, provider: result.provider, fallback: fallback.provider || null } });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

/* ---------- admin ---------- */
app.get('/api/admin/overview', auth.requireAdmin, async (req, res) => {
  const users = Number((await store.prepare('SELECT COUNT(*) c FROM users').get()).c) || 0;
  const clones = Number((await store.prepare('SELECT COUNT(*) c FROM clones').get()).c) || 0;
  const gens = await store.prepare("SELECT COUNT(*) c, COALESCE(SUM(chars),0) s FROM generations WHERE status='ok'").get();
  const voices = Number((await store.prepare('SELECT COUNT(*) c FROM voices WHERE status = \'active\'').get()).c) || 0;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = await store.prepare("SELECT COUNT(*) c, COALESCE(SUM(chars),0) s FROM generations WHERE status='ok' AND created_at >= ?").get(start.toISOString());
  res.json({
    users, clones, voices,
    generations: Number(gens.c) || 0, chars: Number(gens.s) || 0,
    todayCount: Number(today.c) || 0, todayChars: Number(today.s) || 0,
    engine: providers.readiness(), cloneEngine: await cloneEngine(),
    settings: { engine: await getSetting('engine', 'demo'), clone_engine: await getSetting('clone_engine', 'auto'), site_name: await getSetting('site_name', 'Sawti Studio') }
  });
});

app.post('/api/admin/settings', auth.requireAdmin, async (req, res) => {
  const { engine, clone_engine, site_name } = req.body || {};
  if (engine) await setSetting('engine', engine);
  if (clone_engine) await setSetting('clone_engine', clone_engine);
  if (site_name) await setSetting('site_name', site_name);
  res.json({ ok: true });
});

app.get('/api/admin/users', auth.requireAdmin, async (req, res) => {
  const rows = await store.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
  res.json({ users: rows.map(u => ({ ...publicUser(u), blocked: !!u.blocked, createdAt: u.created_at })) });
});

app.patch('/api/admin/users/:id', auth.requireAdmin, async (req, res) => {
  const { dailyChars, canClone, blocked, role } = req.body || {};
  const u = await store.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'مستخدم غير موجود' });
  await store.prepare('UPDATE users SET daily_chars = ?, can_clone = ?, blocked = ?, role = ? WHERE id = ?').run(
    Number.isFinite(+dailyChars) && +dailyChars >= 0 ? +dailyChars : u.daily_chars,
    canClone === undefined ? u.can_clone : (canClone ? 1 : 0),
    blocked === undefined ? u.blocked : (blocked ? 1 : 0),
    role === 'admin' || role === 'user' ? role : u.role,
    u.id
  );
  res.json({ ok: true });
});

app.post('/api/admin/voices', auth.requireAdmin, async (req, res) => {
  const b = req.body || {};
  if (!b.nameAr) return res.status(400).json({ error: 'اسم الصوت مطلوب' });
  const provider = ['demo', 'gemini', 'elevenlabs', 'minimax'].includes(b.provider) ? b.provider : 'demo';
  const vid = id('v');
  await store.prepare(`INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,fallback_provider,fallback_voice_id,sample_url,is_library,status,sort,created_at)
              VALUES(?,?,?,?,?,?,?,?,?,?,?,1,'active',?,?)`)
    .run(vid, b.name || b.nameAr, b.nameAr, b.dialect || 'msa', b.gender || 'male', b.style || '', provider,
      b.providerVoiceId || 'demo-' + vid, b.fallbackProvider || '', b.fallbackVoiceId || '', b.sampleUrl || '', Number(b.sort) || 100, now());
  res.json({ ok: true, id: vid });
});

app.patch('/api/admin/voices/:id', auth.requireAdmin, async (req, res) => {
  const v = await store.prepare('SELECT * FROM voices WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'صوت غير موجود' });
  const b = req.body || {};
  await store.prepare(`UPDATE voices SET name=?, name_ar=?, dialect=?, gender=?, style=?, provider=?, provider_voice_id=?, fallback_provider=?, fallback_voice_id=?, sample_url=?, status=?, sort=? WHERE id=?`)
    .run(b.name ?? v.name, b.nameAr ?? v.name_ar, b.dialect ?? v.dialect, b.gender ?? v.gender, b.style ?? v.style,
      b.provider ?? v.provider, b.providerVoiceId ?? v.provider_voice_id,
      b.fallbackProvider ?? v.fallback_provider, b.fallbackVoiceId ?? v.fallback_voice_id,
      b.sampleUrl ?? v.sample_url, b.status ?? v.status, Number.isFinite(+b.sort) ? +b.sort : v.sort, v.id);
  res.json({ ok: true });
});

app.delete('/api/admin/voices/:id', auth.requireAdmin, async (req, res) => {
  const v = await store.prepare('SELECT * FROM voices WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'صوت غير موجود' });
  await store.prepare("UPDATE voices SET status='archived' WHERE id = ?").run(v.id);
  res.json({ ok: true });
});

app.post('/api/admin/voices/preset/gemini', auth.requireAdmin, async (req, res) => {
  const presets = [
    ['Puck', 'بَكّ', 'msa', 'male', 'حيوي ومشرق'],
    ['Charon', 'شارون', 'msa', 'male', 'عميق ورزين'],
    ['Kore', 'كوري', 'msa', 'female', 'هادئ وواضح'],
    ['Fenrir', 'فنرير', 'msa', 'male', 'قوي ووثائقي'],
    ['Zephyr', 'زفير', 'msa', 'female', 'خفيف ومشرق'],
    ['Enzo', 'إنزو', 'msa', 'male', 'إعلاني حديث']
  ];
  let added = 0;
  for (const [vid, ar, dialect, gender, style] of presets) {
    const exists = await store.prepare("SELECT 1 FROM voices WHERE provider='gemini' AND provider_voice_id = ?").get(vid);
    if (exists) continue;
    await store.prepare(`INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,is_library,status,sort,created_at)
                VALUES(?,?,?,?,?,?, 'gemini', ?,1,'active',10,?)`)
      .run(id('v'), vid, ar, dialect, gender, style, vid, now());
    added++;
  }
  res.json({ ok: true, added });
});

app.post('/api/admin/voices/preset/elevenlabs', auth.requireAdmin, async (req, res) => {
  const presets = [
    ['Adam', 'آدم', 'msa', 'male', 'عميق وواثق', 'pNInz6obpgDQGcFmaJgB'],
    ['Antoni', 'أنطوني', 'msa', 'male', 'دافئ وودود', 'ErXwobaYiN019PkySvjV'],
    ['Rachel', 'راشيل', 'msa', 'female', 'هادئة وواضحة', '21m00Tcm4TlvDq8ikWAM'],
    ['Bella', 'بيلا', 'msa', 'female', 'دافئة وسردية', 'EXAVITQu4vr4xnSDxMaL'],
    ['Josh', 'جوش', 'msa', 'male', 'شبابي وحيوي', 'TxGEqnHWrfWFTfGW9XjX'],
    ['Lily', 'ليلي', 'msa', 'female', 'مشرقة وإعلانية', 'pFZP5JQG7iQjIQuC4Bku'],
    ['George', 'جورج', 'msa', 'male', 'راوي وثائقي', 'JBFqnCBsd6RMkjVDRZzb'],
    ['Charlie', 'تشارلي', 'msa', 'male', 'طبيعي وقريب', 'IKne3meq5aSn9XLyUdCD']
  ];
  const key = providers.keys().elevenlabs;
  const added = [];
  const skipped = [];
  for (const [name, ar, dialect, gender, style, vid] of presets) {
    if (await store.prepare("SELECT 1 FROM voices WHERE provider='elevenlabs' AND provider_voice_id = ?").get(vid)) continue;
    if (key) {
      try {
        const check = await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(vid)}`, { headers: { 'xi-api-key': key } });
        if (!check.ok) { skipped.push(name); continue; }
      } catch { skipped.push(name); continue; }
    }
    await store.prepare(`INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,is_library,status,sort,created_at)
                VALUES(?,?,?,?,?,?, 'elevenlabs', ?,1,'active',5,?)`)
      .run(id('v'), name, ar, dialect, gender, style, vid, now());
    added.push(ar);
  }
  res.json({ ok: true, added: added.length, names: added, skipped });
});

app.post('/api/admin/tones', auth.requireAdmin, async (req, res) => {
  const b = req.body || {};
  if (!b.nameAr) return res.status(400).json({ error: 'اسم النبرة مطلوب' });
  const tid = id('tone');
  await store.prepare('INSERT INTO tones(id,name_ar,description,stability,style,speed,pitch,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(tid, b.nameAr, b.description || '', Number(b.stability ?? 0.5), Number(b.style ?? 0.4), Number(b.speed ?? 1), Number(b.pitch ?? 1), now());
  res.json({ ok: true, id: tid });
});

app.patch('/api/admin/tones/:id', auth.requireAdmin, async (req, res) => {
  const t = await store.prepare('SELECT * FROM tones WHERE id = ?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'نبرة غير موجودة' });
  const b = req.body || {};
  await store.prepare('UPDATE tones SET name_ar=?, description=?, stability=?, style=?, speed=?, pitch=? WHERE id=?')
    .run(b.nameAr ?? t.name_ar, b.description ?? t.description, Number(b.stability ?? t.stability), Number(b.style ?? t.style),
      Number(b.speed ?? t.speed), Number(b.pitch ?? t.pitch), t.id);
  res.json({ ok: true });
});

app.delete('/api/admin/tones/:id', auth.requireAdmin, async (req, res) => {
  await store.prepare('DELETE FROM tones WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/clones/:userId/reset', auth.requireAdmin, async (req, res) => {
  const clone = await store.prepare('SELECT * FROM clones WHERE user_id = ?').get(req.params.userId);
  if (!clone) return res.status(404).json({ error: 'لا يوجد استنساخ لهذا المستخدم' });
  await store.prepare("UPDATE voices SET status='archived' WHERE id = ?").run(clone.voice_id);
  await store.prepare('DELETE FROM clones WHERE user_id = ?').run(req.params.userId);
  res.json({ ok: true });
});

app.get('/api/admin/clones', auth.requireAdmin, async (req, res) => {
  const rows = await store.prepare(`SELECT c.*, u.email, u.name, v.name_ar FROM clones c
                           JOIN users u ON u.id = c.user_id JOIN voices v ON v.id = c.voice_id
                           ORDER BY c.created_at DESC`).all();
  res.json({ clones: rows.map(c => ({ userId: c.user_id, email: c.email, name: c.name, voice: c.name_ar, provider: c.provider, createdAt: c.created_at })) });
});

/* ---------- spa ---------- */
app.get('*', async (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/audio/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'الملف أكبر من 20 ميجابايت' });
  console.error(err);
  res.status(500).json({ error: 'خطأ في الخادم' });
});

let bootstrapped = null;
function ensureReady() {
  if (!bootstrapped) {
    bootstrapped = (async () => {
      await init();
      await seed();
      await bootstrapAdmin();
    })().catch(err => { bootstrapped = null; throw err; });
  }
  return bootstrapped;
}
app.use(async (req, res, next) => {
  try { await ensureReady(); next(); } catch (e) { next(e); }
});

async function main() {
  await ensureReady();
  await store.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  for (const e of OWNER_EMAILS) {
    const row = await store.prepare('SELECT * FROM users WHERE email = ?').get(e);
    if (row && !row.blocked && row.role !== 'admin') await store.prepare("UPDATE users SET role='admin', daily_chars=? WHERE id=?").run(200000, row.id);
  }
  app.listen(PORT, () => console.log(`[sawti] listening on http://localhost:${PORT} (store: ${store.mode})`));
}

if (require.main === module) {
  main().catch(err => { console.error('[sawti] failed to start:', err); process.exit(1); });
}

module.exports = app;
