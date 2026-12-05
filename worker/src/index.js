/* Sawti Studio on Cloudflare Workers: same API, same schema, audio in Postgres. */
import { prepare as prep, q, id, now, ready, getSetting, setSetting } from './db.js';
import * as providers from './providers.js';
import { publicTags, normalizeTags, segment, proposeTags, parseInline, TAG_BY_ID } from './tags.js';

const MAX_TEXT = 3000;
const PBKDF2_ITER = 100000;

/* ---------------- helpers ---------------- */
const enc = new TextEncoder();
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$${PBKDF2_ITER}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  try {
    const [scheme, iter, saltB64, hashB64] = String(stored).split('$');
    if (scheme !== 'pbkdf2') return false;
    const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(saltB64), iterations: Number(iter), hash: 'SHA-256' }, key, 256);
    const a = new Uint8Array(bits), b = unb64(hashB64);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch { return false; }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });
}
function cookies(req) {
  const out = {};
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function publicUser(u) {
  if (!u) return null;
  return { id: u.id, email: u.email, name: u.name, role: u.role, dailyChars: u.daily_chars, canClone: !!u.can_clone };
}
const STYLE_EN = {
  'وثائقي قوي': 'Strong documentary',
  'إعلاني سريع': 'Fast commercial',
  'بودكاست هادئ': 'Calm podcast',
  'سرد دافئ': 'Warm storytelling',
  'راوي وقور': 'Dignified narrator',
  'أخبار رسمي': 'Formal news',
  'درامي عاطفي': 'Emotional drama',
  'حكاية للأطفال': 'Kids storytelling',
  'بودكاست قريب': 'Close podcast',
  'فصحى راوي': 'Standard Arabic narrator',
  'فصحى هادئة': 'Calm standard Arabic'
};

function voiceRow(v, owner) {
  return {
    id: v.id, name: v.name, nameAr: v.name_ar, dialect: v.dialect, gender: v.gender, style: v.style,
    styleEn: STYLE_EN[v.style] || v.style,
    provider: v.provider, fallbackProvider: v.fallback_provider || '', fallbackVoiceId: v.fallback_voice_id || '',
    sampleUrl: v.sample_url, mine: !!owner && v.owner_id === owner, library: !!v.is_library
  };
}
function ownerEmails(env) {
  return String(env.OWNER_EMAILS || 'nodamohand1@gmail.com').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}

/* ---------------- auth ---------------- */
async function createUser(env, { email, name, password, role = 'user', dailyChars = 3000, lang = 'ar' }) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('بريد إلكتروني غير صالح');
  if (String(password || '').length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  if (await prep(env, 'SELECT 1 AS x FROM users WHERE email = ?').get(clean)) throw new Error('هذا البريد مسجل بالفعل');
  const uid = id('u');
  await prep(env, 'INSERT INTO users(id,email,name,pass_hash,role,daily_chars,lang,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(uid, clean, String(name || '').trim() || clean.split('@')[0], await hashPassword(password), role, dailyChars, lang === 'en' ? 'en' : 'ar', now());
  return getUserById(env, uid);
}
function getUserById(env, uid) {
  return prep(env, 'SELECT id,email,name,role,daily_chars,can_clone,blocked,lang,created_at FROM users WHERE id = ?').get(uid);
}
function getUserByEmail(env, email) {
  return prep(env, 'SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
}
async function startSession(env, userId) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const expires = new Date(Date.now() + 30 * 864e5).toISOString();
  await prep(env, 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(token, userId, now(), expires);
  return token;
}
async function userFromRequest(env, req) {
  const token = cookies(req).sawti_session;
  if (!token) return null;
  const row = await prep(env, 'SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await prep(env, 'DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const user = await getUserById(env, row.user_id);
  if (!user || user.blocked) return null;
  return user;
}
function sessionCookie(token) {
  return `sawti_session=${token}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${30 * 86400}`;
}
async function promoteIfOwner(env, user) {
  if (!user) return user;
  if (ownerEmails(env).includes(String(user.email).toLowerCase()) && user.role !== 'admin') {
    await prep(env, "UPDATE users SET role='admin', daily_chars=? WHERE id=?").run(200000, user.id);
    return getUserById(env, user.id);
  }
  return user;
}

async function charsUsedToday(env, userId) {
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  const row = await prep(env, 'SELECT COALESCE(SUM(chars),0) c FROM generations WHERE user_id = ? AND status = ? AND created_at >= ?')
    .get(userId, 'ok', start.toISOString());
  return Number(row.c) || 0;
}
async function cloneEngine(env) {
  const k = providers.keys(env);
  const configured = await getSetting(env, 'clone_engine', 'auto');
  if (configured !== 'auto') return configured;
  if (k.elevenlabs) return 'elevenlabs';
  if (k.minimax) return 'minimax';
  return 'demo';
}
async function ownsVoice(env, user, voiceId) {
  const v = await prep(env, 'SELECT * FROM voices WHERE id = ? AND status = ?').get(voiceId, 'active');
  if (!v) return null;
  if (v.is_library) return v;
  return v.owner_id === user.id ? v : null;
}

function audioDuration(bytes) {
  try {
    if (!bytes || bytes.length < 44) return null;
    const tag = (o, n) => String.fromCharCode.apply(null, bytes.subarray(o, o + n));
    if (tag(0, 4) === 'RIFF' && tag(8, 4) === 'WAVE') {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let off = 12, byteRate = 0;
      while (off + 8 <= bytes.length) {
        const cid = tag(off, 4);
        const size = dv.getUint32(off + 4, true);
        if (cid === 'fmt ') byteRate = dv.getUint32(off + 16, true);
        if (cid === 'data') return byteRate ? size / byteRate : null;
        off += 8 + size + (size % 2);
      }
      return null;
    }
    if (bytes[0] === 0x49 || bytes[0] === 0xff) return (bytes.length * 8) / 128000;
    return null;
  } catch { return null; }
}

/* ---------------- router ---------------- */
async function route(env, req) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const m = (re) => path.match(re);

  if (path === '/api/health') return json({ ok: true, store: 'postgres', runtime: 'workers' });

  /* me */
  if (path === '/api/me' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ user: null, engine: providers.readiness(env), cloneEngine: await cloneEngine(env), defaultEngine: providers.defaultEngine(env), demo: true });
    const clone = await prep(env, 'SELECT c.*, v.name_ar, v.name FROM clones c JOIN voices v ON v.id = c.voice_id WHERE c.user_id = ?').get(user.id);
    return json({
      user: publicUser(user),
      used: await charsUsedToday(env, user.id),
      clone: clone ? { id: clone.id, name: clone.name_ar || clone.name, provider: clone.provider, createdAt: clone.created_at } : null,
      engine: providers.readiness(env),
      cloneEngine: await cloneEngine(env),
      lang: user.lang || 'ar',
      settings: { engine: await getSetting(env, 'engine', providers.defaultEngine(env)) }
    });
  }

  if (path === '/api/me/lang' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const body = await req.json().catch(() => ({}));
    const lang = body.lang === 'en' ? 'en' : 'ar';
    await prep(env, 'UPDATE users SET lang = ? WHERE id = ?').run(lang, user.id);
    return json({ ok: true, lang });
  }

  /* auth */
  if (path === '/api/auth/signup' && method === 'POST') {
    try {
      const body = await req.json().catch(() => ({}));
      const created = await createUser(env, body);
      const user = await promoteIfOwner(env, created);
      const token = await startSession(env, user.id);
      return json({ user: publicUser(user) }, 200, { 'set-cookie': sessionCookie(token) });
    } catch (e) { return json({ error: e.message }, 400); }
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const row = await getUserByEmail(env, body.email);
    if (!row || !(await verifyPassword(body.password, row.pass_hash))) return json({ error: 'البريد أو كلمة المرور غير صحيحة' }, 401);
    if (row.blocked) return json({ error: 'هذا الحساب موقوف' }, 403);
    const user = await promoteIfOwner(env, await getUserById(env, row.id));
    const token = await startSession(env, user.id);
    return json({ user: publicUser(user) }, 200, { 'set-cookie': sessionCookie(token) });
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    const token = cookies(req).sawti_session;
    if (token) await prep(env, 'DELETE FROM sessions WHERE token = ?').run(token);
    return json({ ok: true }, 200, { 'set-cookie': 'sawti_session=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0' });
  }

  /* emotion tags */
  if (path === '/api/tags' && method === 'GET') {
    return json({ tags: publicTags() });
  }
  if (path === '/api/tags/auto' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const body = await req.json().catch(() => ({}));
    const raw = String(body.text || '');
    const parsed = parseInline(raw);
    if (parsed.clean.trim().length < 2) return json({ error: 'اكتب نصاً أولاً' }, 400);
    if ([...parsed.clean].length > MAX_TEXT) return json({ error: `أقصى طول للنص ${MAX_TEXT} حرف` }, 400);
    const proposals = proposeTags(parsed.clean).map(p => {
      const tag = TAG_BY_ID[p.tagId];
      const rawPosition = p.position < parsed.map.length ? parsed.map[p.position] : raw.length;
      return { ...p, rawPosition, nameAr: tag.nameAr, hint: tag.hint, marker: `[${tag.nameAr}]` };
    });
    return json({ proposals, source: 'rules', note: 'اقتراحات تحليل النص — راجعها قبل التطبيق' });
  }

  /* library */
  if (path === '/api/voices' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const rows = await prep(env, "SELECT * FROM voices WHERE status = 'active' AND (is_library = 1 OR owner_id = ?) ORDER BY is_library DESC, sort ASC, name_ar ASC").all(user.id);
    return json({ voices: rows.map(v => voiceRow(v, user.id)) });
  }
  if (path === '/api/tones' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const rows = await prep(env, 'SELECT * FROM tones ORDER BY created_at ASC').all();
    return json({ tones: rows.map(t => ({
      id: t.id, nameAr: t.name_ar, name: t.name_en || t.name_ar,
      description: t.description, descriptionEn: t.description_en || t.description,
      stability: t.stability, style: t.style, speed: t.speed, pitch: t.pitch
    })) });
  }

  /* speech */
  if (path === '/api/tts' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const body = await req.json().catch(() => ({}));
    const parsed = parseInline(String(body.text || '').trim());
    const clean = parsed.clean;
    if (clean.trim().length < 2) return json({ error: 'اكتب نصاً أولاً' }, 400);
    if ([...clean].length > MAX_TEXT) return json({ error: `أقصى طول للنص ${MAX_TEXT} حرف` }, 400);
    const used = await charsUsedToday(env, user.id);
    const limit = user.daily_chars;
    if (used + clean.length > limit) {
      return json({ error: `انتهت حصتك اليومية (${limit} حرف). المتبقي: ${Math.max(0, limit - used)}` }, 429);
    }
    const voice = await ownsVoice(env, user, body.voiceId);
    if (!voice) return json({ error: 'اختر صوتاً من المكتبة أو صوتك المستنسخ' }, 400);
    const tone = body.toneId ? await prep(env, 'SELECT * FROM tones WHERE id = ?').get(body.toneId) : null;
    const appliedTags = normalizeTags([
      ...parsed.tags.map(t => ({ tagId: t.tagId, position: t.position })),
      ...(Array.isArray(body.tags) ? body.tags : [])
    ], clean.length);
    const parts = segment(clean, appliedTags);
    const started = Date.now();
    const gid = id('g');
    try {
      const out = await providers.synthesizeTagged(env, { voice, segments: parts, tone });
      const ext = out.contentType.includes('mpeg') ? 'mp3' : 'wav';
      const file = `${gid}.${ext}`;
      await prep(env, 'INSERT INTO audio_files(id,mime,data,created_at) VALUES(?,?,?,?)').run(file, out.contentType, providers.bytesToB64(out.bytes), now());
      const ms = Date.now() - started;
      const tagsJson = JSON.stringify(appliedTags);
      await prep(env, `INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,audio_file,status,ms,tags,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,'ok',?,?,?)`)
        .run(gid, user.id, voice.id, voice.name_ar, parsed.raw, [...clean].length, tone ? tone.id : null, out.provider, file, ms, tagsJson, now());
      return json({
        id: gid, url: `/audio/${file}`, chars: [...clean].length, provider: out.provider, ms,
        tags: appliedTags.map(t => ({ ...t, nameAr: TAG_BY_ID[t.tagId].nameAr })),
        segments: parts.length,
        failover: out.attempts && out.attempts.length ? out.attempts : undefined,
        remaining: Math.max(0, limit - used - [...clean].length)
      });
    } catch (e) {
      await prep(env, `INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,status,error,tags,created_at)
                  VALUES(?,?,?,?,?,?,?,?,'error',?,?,?)`)
        .run(gid, user.id, voice.id, voice.name_ar, parsed.raw, [...clean].length, tone ? tone.id : null, voice.provider, String(e.message).slice(0, 400), JSON.stringify(appliedTags), now());
      return json({ error: e.message }, 502);
    }
  }
  if (path === '/api/history' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const rows = await prep(env, 'SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(user.id);
    return json({
      items: rows.map(g => ({
        id: g.id, text: String(g.text).slice(0, 140), chars: g.chars, voiceName: g.voice_name, provider: g.provider,
        status: g.status, error: g.error, ms: g.ms, createdAt: g.created_at,
        tags: (() => { try { return JSON.parse(g.tags || '[]').map(t => ({ ...t, nameAr: (TAG_BY_ID[t.tagId] || {}).nameAr || t.tagId })); } catch { return []; } })(),
        url: g.audio_file ? `/audio/${g.audio_file}` : null
      }))
    });
  }

  /* cloning */
  if (path === '/api/clone' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    try {
      if (!user.can_clone) return json({ error: 'الاستنساخ غير متاح لحسابك' }, 403);
      const existing = await prep(env, 'SELECT 1 FROM clones WHERE user_id = ?').get(user.id);
      if (existing) return json({ error: 'لك صوت مستنسخ واحد بالفعل. الاستنساخ مرة واحدة لكل مستخدم.' }, 409);
      const form = await req.formData();
      if (String(form.get('consent')) !== 'true') return json({ error: 'يجب تأكيد أن الصوت صوتك وأنك توافق على استخدامه' }, 400);
      const file = form.get('sample');
      if (!file || typeof file === 'string') return json({ error: 'ارفع ملفاً صوتياً (wav أو mp3)' }, 400);
      if (file.size > 20 * 1024 * 1024) return json({ error: 'الملف أكبر من 20 ميجابايت' }, 413);
      const engine = await cloneEngine(env);
      if (engine === 'demo') return json({ error: 'الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. أضفه من لوحة التحكم أولاً.' }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const seconds = audioDuration(bytes);
      if (seconds === null) return json({ error: 'الملف ليس صوتاً صالحاً. ارفع WAV أو MP3.' }, 400);
      if (seconds < 10 || seconds > 300) return json({ error: `مدة العينة ${seconds.toFixed(1)} ثانية. المطلوب من 10 ثوانٍ إلى 5 دقائق.` }, 400);
      const voiceName = String(form.get('name') || user.name || 'صوتي').slice(0, 60);
      const result = await providers.cloneVoice(env, { bytes, filename: file.name || 'sample.wav', name: voiceName, engine });
      let fallback = { provider: '', providerVoiceId: '' };
      const k = providers.keys(env);
      const other = engine === 'elevenlabs' ? 'minimax' : engine === 'minimax' ? 'elevenlabs' : null;
      if (other && k[other] && (await getSetting(env, 'double_clone', '1')) === '1') {
        try {
          const second = await providers.cloneVoice(env, { bytes, filename: file.name || 'sample.wav', name: voiceName, engine: other });
          fallback = { provider: second.provider, providerVoiceId: second.providerVoiceId };
        } catch (e) { /* fallback clone is best effort */ }
      }
      const voiceId = id('v');
      await prep(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,fallback_provider,fallback_voice_id,is_library,owner_id,status,sort,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?,0,?,'active',1,?)`)
        .run(voiceId, voiceName, voiceName, String(form.get('dialect') || 'eg'), String(form.get('gender') || 'male'), 'صوت مستنسخ',
          result.provider, result.providerVoiceId, fallback.provider, fallback.providerVoiceId, user.id, now());
      await prep(env, `INSERT INTO clones(id,user_id,voice_id,provider,provider_voice_id,sample_path,sample_seconds,consent_at,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(id('c'), user.id, voiceId, result.provider, result.providerVoiceId, '', seconds, now(), now());
      return json({ ok: true, voice: { id: voiceId, nameAr: voiceName, provider: result.provider, fallback: fallback.provider || null } });
    } catch (e) {
      return json({ error: e.message }, 502);
    }
  }

  /* admin */
  if (path.startsWith('/api/admin/')) {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (user.role !== 'admin') return json({ error: 'هذه الصفحة للمشرف فقط' }, 403);

    if (path === '/api/admin/overview' && method === 'GET') {
      const users = Number((await prep(env, 'SELECT COUNT(*) c FROM users').get()).c) || 0;
      const clones = Number((await prep(env, 'SELECT COUNT(*) c FROM clones').get()).c) || 0;
      const gens = await prep(env, "SELECT COUNT(*) c, COALESCE(SUM(chars),0) s FROM generations WHERE status='ok'").get();
      const voices = Number((await prep(env, "SELECT COUNT(*) c FROM voices WHERE status = 'active'").get()).c) || 0;
      const start = new Date(); start.setUTCHours(0, 0, 0, 0);
      const today = await prep(env, "SELECT COUNT(*) c, COALESCE(SUM(chars),0) s FROM generations WHERE status='ok' AND created_at >= ?").get(start.toISOString());
      return json({
        users, clones, voices,
        generations: Number(gens.c) || 0, chars: Number(gens.s) || 0,
        todayCount: Number(today.c) || 0, todayChars: Number(today.s) || 0,
        engine: providers.readiness(env), cloneEngine: await cloneEngine(env),
        settings: {
          engine: await getSetting(env, 'engine', providers.defaultEngine(env)),
          defaultEngine: providers.defaultEngine(env),
          clone_engine: await getSetting(env, 'clone_engine', 'auto'),
          site_name: await getSetting(env, 'site_name', 'Sawti Studio')
        }
      });
    }
    if (path === '/api/admin/settings' && method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (b.engine) await setSetting(env, 'engine', b.engine);
      if (b.clone_engine) await setSetting(env, 'clone_engine', b.clone_engine);
      if (b.site_name) await setSetting(env, 'site_name', b.site_name);
      return json({ ok: true });
    }
    if (path === '/api/admin/users' && method === 'GET') {
      const rows = await prep(env, 'SELECT * FROM users ORDER BY created_at DESC').all();
      return json({ users: rows.map(u => ({ ...publicUser(u), blocked: !!u.blocked, createdAt: u.created_at })) });
    }
    let mm = m(/^\/api\/admin\/users\/([^/]+)$/);
    if (mm && method === 'PATCH') {
      const b = await req.json().catch(() => ({}));
      const u = await prep(env, 'SELECT * FROM users WHERE id = ?').get(mm[1]);
      if (!u) return json({ error: 'مستخدم غير موجود' }, 404);
      await prep(env, 'UPDATE users SET daily_chars = ?, can_clone = ?, blocked = ?, role = ? WHERE id = ?').run(
        Number.isFinite(+b.dailyChars) && +b.dailyChars >= 0 ? +b.dailyChars : u.daily_chars,
        b.canClone === undefined ? u.can_clone : (b.canClone ? 1 : 0),
        b.blocked === undefined ? u.blocked : (b.blocked ? 1 : 0),
        b.role === 'admin' || b.role === 'user' ? b.role : u.role,
        u.id
      );
      return json({ ok: true });
    }
    if (path === '/api/admin/voices' && method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (!b.nameAr) return json({ error: 'اسم الصوت مطلوب' }, 400);
      const provider = ['demo', 'gemini', 'elevenlabs', 'minimax'].includes(b.provider) ? b.provider : 'demo';
      const vid = id('v');
      await prep(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,fallback_provider,fallback_voice_id,sample_url,is_library,status,sort,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,1,'active',?,?)`)
        .run(vid, b.name || b.nameAr, b.nameAr, b.dialect || 'msa', b.gender || 'male', b.style || '', provider,
          b.providerVoiceId || 'demo-' + vid, b.fallbackProvider || '', b.fallbackVoiceId || '', b.sampleUrl || '', Number(b.sort) || 100, now());
      return json({ ok: true, id: vid });
    }
    mm = m(/^\/api\/admin\/voices\/([^/]+)$/);
    if (mm && method === 'PATCH') {
      const v = await prep(env, 'SELECT * FROM voices WHERE id = ?').get(mm[1]);
      if (!v) return json({ error: 'صوت غير موجود' }, 404);
      const b = await req.json().catch(() => ({}));
      await prep(env, `UPDATE voices SET name=?, name_ar=?, dialect=?, gender=?, style=?, provider=?, provider_voice_id=?, fallback_provider=?, fallback_voice_id=?, sample_url=?, status=?, sort=? WHERE id=?`)
        .run(b.name ?? v.name, b.nameAr ?? v.name_ar, b.dialect ?? v.dialect, b.gender ?? v.gender, b.style ?? v.style,
          b.provider ?? v.provider, b.providerVoiceId ?? v.provider_voice_id,
          b.fallbackProvider ?? v.fallback_provider, b.fallbackVoiceId ?? v.fallback_voice_id,
          b.sampleUrl ?? v.sample_url, b.status ?? v.status, Number.isFinite(+b.sort) ? +b.sort : v.sort, v.id);
      return json({ ok: true });
    }
    if (mm && method === 'DELETE') {
      const v = await prep(env, 'SELECT * FROM voices WHERE id = ?').get(mm[1]);
      if (!v) return json({ error: 'صوت غير موجود' }, 404);
      await prep(env, "UPDATE voices SET status='archived' WHERE id = ?").run(v.id);
      return json({ ok: true });
    }
    if (path === '/api/admin/voices/preset/gemini' && method === 'POST') {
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
        const exists = await prep(env, "SELECT 1 FROM voices WHERE provider='gemini' AND provider_voice_id = ?").get(vid);
        if (exists) continue;
        await prep(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,is_library,status,sort,created_at)
                    VALUES(?,?,?,?,?,?, 'gemini', ?,1,'active',10,?)`)
          .run(id('v'), vid, ar, dialect, gender, style, vid, now());
        added++;
      }
      return json({ ok: true, added });
    }
    if (path === '/api/admin/voices/preset/elevenlabs' && method === 'POST') {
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
      let added = 0;
      for (const [name, ar, dialect, gender, style, providerVoiceId] of presets) {
        const exists = await prep(env, "SELECT 1 FROM voices WHERE provider='elevenlabs' AND provider_voice_id = ?").get(providerVoiceId);
        if (exists) continue;
        await prep(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,is_library,status,sort,created_at)
                    VALUES(?,?,?,?,?,?, 'elevenlabs', ?,1,'active',20,?)`)
          .run(id('v'), name, ar, dialect, gender, style, providerVoiceId, now());
        added++;
      }
      return json({ ok: true, added });
    }
    if (path === '/api/admin/tones' && method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (!b.nameAr) return json({ error: 'اسم النبرة مطلوب' }, 400);
      const tid = id('tone');
      await prep(env, 'INSERT INTO tones(id,name_ar,description,stability,style,speed,pitch,created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(tid, b.nameAr, b.description || '', Number(b.stability ?? 0.5), Number(b.style ?? 0.4), Number(b.speed ?? 1), Number(b.pitch ?? 1), now());
      return json({ ok: true, id: tid });
    }
    mm = m(/^\/api\/admin\/tones\/([^/]+)$/);
    if (mm && method === 'PATCH') {
      const t = await prep(env, 'SELECT * FROM tones WHERE id = ?').get(mm[1]);
      if (!t) return json({ error: 'نبرة غير موجودة' }, 404);
      const b = await req.json().catch(() => ({}));
      await prep(env, 'UPDATE tones SET name_ar=?, description=?, stability=?, style=?, speed=?, pitch=? WHERE id=?')
        .run(b.nameAr ?? t.name_ar, b.description ?? t.description,
          Number.isFinite(+b.stability) ? +b.stability : t.stability,
          Number.isFinite(+b.style) ? +b.style : t.style,
          Number.isFinite(+b.speed) ? +b.speed : t.speed,
          Number.isFinite(+b.pitch) ? +b.pitch : t.pitch, t.id);
      return json({ ok: true });
    }
    if (mm && method === 'DELETE') {
      await prep(env, 'DELETE FROM tones WHERE id = ?').run(mm[1]);
      return json({ ok: true });
    }
    mm = m(/^\/api\/admin\/clones\/([^/]+)\/reset$/);
    if (mm && method === 'POST') {
      const row = await prep(env, 'SELECT * FROM clones WHERE user_id = ?').get(mm[1]);
      if (row) {
        await prep(env, 'DELETE FROM voices WHERE id = ?').run(row.voice_id);
        await prep(env, 'DELETE FROM clones WHERE user_id = ?').run(mm[1]);
      }
      return json({ ok: true });
    }
    if (path === '/api/admin/clones' && method === 'GET') {
      const rows = await prep(env, `SELECT c.*, u.email, u.name, v.name_ar FROM clones c
                           JOIN users u ON u.id = c.user_id JOIN voices v ON v.id = c.voice_id
                           ORDER BY c.created_at DESC`).all();
      return json({ clones: rows.map(c => ({ userId: c.user_id, email: c.email, name: c.name, voice: c.name_ar, provider: c.provider, createdAt: c.created_at })) });
    }
    return json({ error: 'مسار غير معروف' }, 404);
  }

  /* audio */
  const am = m(/^\/audio\/([^/]+)$/);
  if (am) {
    const row = await prep(env, 'SELECT mime, data FROM audio_files WHERE id = ?').get(am[1]);
    if (!row) return new Response('not found', { status: 404 });
    const bytes = unb64(row.data);
    return new Response(bytes, { headers: { 'content-type': row.mime || 'audio/wav', 'cache-control': 'public, max-age=3600' } });
  }

  return null;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio/')) {
        await ready(env);
        const res = await route(env, req);
        if (res) return res;
        return json({ error: 'مسار غير معروف' }, 404);
      }
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return new Response('Not found', { status: 404 });
  }
};
