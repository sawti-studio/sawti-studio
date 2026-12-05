/* Sawti Studio on Cloudflare Workers: same API, same schema, audio in Postgres. */
import { prepare as prep, q, id, now, ready, getSetting, setSetting } from './db.js';
import { AZURE_VOICES, AZURE_LOCALES, AZURE_PREVIEW_LINES } from './azure.js';
import * as providers from './providers.js';
import * as keysmod from './keys.js';
import { publicTags, normalizeTags, segment, proposeTags, parseInline, TAG_BY_ID } from './tags.js';
import { tuneForEngine } from './tashkeel.js';

const MAX_TEXT = 20000;
const SEGMENT_CHARS = 3000;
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
/* ---------------- error language ----------------
   The interface can run in Arabic or English, so an API error has to arrive in
   the reader's language. Messages are written once in Arabic at the throw site;
   this table is the English side, applied at the response boundary so every
   route (including helpers deep in the file) is covered in one place. */
const ERR_EN = {
  'Google sign-in غير مهيأ بعد': 'Google sign-in is not set up yet',
  'أزور لسه مقفول: المفتاح والمنطقة والفلاج لازم يكونوا جاهزين الأول.': 'Azure is not enabled yet: the key, region and flag must be set first.',
  'أضف مفتاح محرك من الإعدادات أولًا، وبعدها يعمل التوليد.': 'Add an engine key in Settings first, then generation works.',
  'اختر صوتاً من المكتبة أو صوتك المستنسخ': 'Pick a voice from the library or your cloned voice',
  'ارفع ملفاً صوتياً (wav أو mp3)': 'Upload an audio file (wav or mp3)',
  'اسم الصوت مطلوب': 'A voice name is required',
  'اسم النبرة مطلوب': 'A tone name is required',
  'اكتب نصاً أطول شوية الأول': 'Write a slightly longer text first',
  'اكتب نصاً أولاً': 'Write some text first',
  'الاستنساخ غير متاح لحسابك': 'Cloning is not available for your account',
  'الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. أضفه من لوحة التحكم أولاً.': 'Cloning needs an ElevenLabs or MiniMax key. Add it in the admin panel first.',
  'البريد أو كلمة المرور غير صحيحة': 'The email or password is incorrect',
  'الصوت ده محتاج مفتاح من الإعدادات قبل ما يشتغل.': 'This voice needs a key in Settings before it works.',
  'المحرّك رجّع نسخة ناقصة. جرّب تاني، أو قسّم النص لأجزاء أقصر.': 'The engine returned an incomplete copy. Try again, or split the text into shorter parts.',
  'المفاتيح تُدار من حساب المالك فقط': 'Keys are managed from the owner account only',
  'المفتاح أطول من المتوقع': 'The key is longer than expected',
  'المفتاح قصير جدًا، تأكد أنك نسخته كاملًا': 'The key is too short. Make sure you copied all of it.',
  'المفتاح مرفوض من المحرك. حدّثه من الإعدادات.': 'The engine rejected the key. Update it in Settings.',
  'الملف أكبر من 20 ميجابايت': 'The file is larger than 20 MB',
  'الملف ليس صوتاً صالحاً. ارفع WAV أو MP3.': 'The file is not valid audio. Upload WAV or MP3.',
  'النص أطول من 8000 حرف. اختصره قبل ضبط النص.': 'The text is longer than 8,000 characters. Shorten it before enhancing.',
  'تعذر توليد الصوت الآن. جرّب تاني بعد لحظات، ولو استمر الخطأ كلّمنا.': 'Could not generate the audio right now. Try again in a moment; if it keeps failing, contact us.',
  'سجّل الدخول أولاً': 'Sign in first',
  'سيبت طلبات Gemini الباقية النهارده للتوليد. المعاينات تكمل بكرة بعد التجديد.': 'The remaining Gemini requests today are kept for generation. Previews resume tomorrow after the reset.',
  'صوت غير موجود': 'Voice not found',
  'ضبط النص يحتاج مفتاح Gemini. أضفه من الإعدادات.': 'Text enhancing needs a Gemini key. Add it in Settings.',
  'عينة صوتك المستنسخ غير موجودة. أعد الاستنساخ.': 'Your cloned voice sample is missing. Clone again.',
  'غير متاح': 'Not available',
  'غير مصرح': 'Not allowed',
  'لا يوجد مفتاح محفوظ لهذا المحرك': 'No saved key for this engine',
  'لا يوجد نص للتوليد': 'There is no text to generate',
  'لك صوت مستنسخ واحد بالفعل. الاستنساخ مرة واحدة لكل مستخدم.': 'You already have one cloned voice. Cloning is once per user.',
  'محرك الصوت بيرجع حالياً. النص محفوظ والتوليد هيكمل لوحده أول ما يرجع.': 'The voice engine is coming back. Your text is saved and generation resumes on its own.',
  'محرك غير معروف': 'Unknown engine',
  'مسار غير معروف': 'Unknown route',
  'مستخدم غير موجود': 'User not found',
  'مش بنحذف حساب المالك': 'The owner account cannot be deleted',
  'مفتاحك محفوظ بالفعل ولا يمكن تغييره من داخل الحساب': 'Your key is already saved and cannot be changed from inside the account',
  'نبرة غير موجودة': 'Tone not found',
  'هذا الحساب موقوف': 'This account is suspended',
  'هذه الصفحة للمشرف فقط': 'This page is for the admin only',
  'يجب تأكيد أن الصوت صوتك وأنك توافق على استخدامه': 'You must confirm the voice is yours and that you agree to its use',
  'بريد إلكتروني غير صالح': 'Invalid email address',
  'كلمة المرور يجب أن تكون 8 أحرف على الأقل': 'The password must be at least 8 characters',
  'هذا البريد مسجل بالفعل': 'This email is already registered',
  'حدث خطأ غير متوقع. جرّب تاني بعد لحظات.': 'Something went wrong. Try again in a moment.'
};
/* messages that carry a value after a colon or a count */
const ERR_EN_PREFIX = [
  ['المفتاح لم يعمل: ', 'The key did not work: '],
  ['وصلت لحد ', 'You reached the limit of ']
];

function wantsEnglish(req) {
  const h = (req && req.headers && req.headers.get('x-lang')) || '';
  return String(h).toLowerCase().startsWith('en');
}

function localizeError(message, req) {
  if (!message || !wantsEnglish(req)) return message;
  if (ERR_EN[message]) return ERR_EN[message];
  for (const [ar, en] of ERR_EN_PREFIX) if (message.startsWith(ar)) return en + message.slice(ar.length);
  return message;
}

async function localizeResponse(res, req) {
  if (!res || !wantsEnglish(req)) return res;
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return res;
  let body;
  try { body = await res.clone().json(); } catch { return res; }
  if (!body || typeof body.error !== 'string') return res;
  const en = localizeError(body.error, req);
  if (en === body.error) return res;
  return new Response(JSON.stringify({ ...body, error: en }), { status: res.status, headers: res.headers });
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

function voiceRow(v, owner, engineHint) {
  const engine = engineHint || v.provider;
  return {
    id: v.id, name: v.name, nameAr: v.name_ar, dialect: v.dialect, gender: v.gender, style: v.style,
    styleEn: v.style_en || STYLE_EN[v.style] || v.style,
    provider: engine, ownProvider: v.provider, fallbackProvider: v.fallback_provider || '', fallbackVoiceId: v.fallback_voice_id || '',
    geminiVoiceId: v.gemini_voice_id || '',
    sampleUrl: v.sample_url, mine: !!owner && v.owner_id === owner, library: !!v.is_library, scoped: !!v.owner_id,
    hasPreview: !!(v.preview_audio || v.clone_sample)
  };
}
function ownerEmails(env) {
  return String(env.OWNER_EMAILS || 'nodamohand1@gmail.com').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}

/* ---------------- auth ---------------- */
function clientIp(req) {
  return String(req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || '').trim().slice(0, 60);
}
async function touchSeen(env, userId, ip) {
  if (!userId) return;
  try { await prep(env, 'UPDATE users SET last_seen_ip = ?, last_seen_at = ? WHERE id = ?').run(ip || '', now(), userId); } catch { /* older rows */ }
}
async function createUser(env, { email, name, password, role = 'user', dailyChars = 3000, lang = 'ar', ip = '' }) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('بريد إلكتروني غير صالح');
  if (String(password || '').length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  if (await prep(env, 'SELECT 1 AS x FROM users WHERE email = ?').get(clean)) throw new Error('هذا البريد مسجل بالفعل');
  const uid = id('u');
  await prep(env, 'INSERT INTO users(id,email,name,pass_hash,role,daily_chars,lang,created_at,signup_ip,last_seen_ip,last_seen_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(uid, clean, String(name || '').trim() || clean.split('@')[0], await hashPassword(password), role, dailyChars, lang === 'en' ? 'en' : 'ar', now(), ip || '', ip || '', now());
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

/* Daily quota window: resets 10:00 Africa/Cairo (UTC+2) = 08:00 UTC, the same
   moment the free Gemini key's request quota refills. */
const QUOTA_GENS = 10;
const QUOTA_CHARS = 10000;
const QUOTA_SHIFT_MS = 8 * 3600 * 1000;
function quotaWindow() {
  const day = new Date(Date.now() - QUOTA_SHIFT_MS).toISOString().slice(0, 10);
  const start = new Date(Date.parse(day + 'T00:00:00.000Z') + QUOTA_SHIFT_MS);
  return { day, start: start.toISOString(), reset: new Date(start.getTime() + 86400000).toISOString() };
}
async function usageToday(env, user) {
  const w = quotaWindow();
  const row = await prep(env,
    "SELECT COALESCE(SUM(chars),0) AS chars, COUNT(*) AS gens, COALESCE(SUM(CASE WHEN provider = 'gemini' THEN 1 ELSE 0 END),0) AS gem FROM generations WHERE user_id = ? AND status = 'ok' AND created_at >= ?")
    .get(user.id, w.start);
  return { day: w.day, start: w.start, reset: w.reset, chars: Number(row.chars) || 0, gens: Number(row.gens) || 0, gem: Number(row.gem) || 0 };
}
function quotaFor(user, u) {
  const admin = user.role === 'admin';
  return {
    day: u.day,
    resetAt: u.reset,
    unlimited: admin,
    chars: { used: u.chars, limit: admin ? 0 : QUOTA_CHARS, left: admin ? null : Math.max(0, QUOTA_CHARS - u.chars) },
    gens: { used: u.gens, limit: admin ? 0 : QUOTA_GENS, left: admin ? null : Math.max(0, QUOTA_GENS - u.gens) },
    gemini: { used: u.gem, limit: 10, left: Math.max(0, 10 - u.gem) }
  };
}
async function charsUsedToday(env, userId) {
  const row = await prep(env, 'SELECT COALESCE(SUM(chars),0) c FROM generations WHERE user_id = ? AND status = ? AND created_at >= ?')
    .get(userId, 'ok', quotaWindow().start);
  return Number(row.c) || 0;
}
function randomToken(bytes = 16) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeJwt(token) {
  const part = String(token).split('.')[1] || '';
  const b64str = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64str + '='.repeat((4 - (b64str.length % 4)) % 4);
  return JSON.parse(new TextDecoder().decode(unb64(padded)));
}
const GOOGLE_REDIRECT = 'https://sawti-studio.0exjcf.workers.dev/api/auth/google/callback';
async function googleConfig(env) {
  const clientId = await getSetting(env, 'google_client_id_plain', '');
  const raw = await getSetting(env, 'google_client_secret', '');
  let clientSecret = '';
  if (raw) {
    try { const s = JSON.parse(raw); clientSecret = await keysmod.open(env, s.enc, s.iv); } catch { clientSecret = ''; }
  }
  return { clientId: clientId || '', clientSecret };
}

async function cloneEngine(env, kk) {
  const k = providers.keys(env, kk);
  const configured = await getSetting(env, 'clone_engine', 'auto');
  if (configured !== 'auto') return configured;
  /* The self-hosted engine only becomes the clone path once it is switched on
     explicitly (CLONE_ENGINE=voicetut), so a configured-but-silent URL never
     takes the place of a working engine. */
  if (k.voicetut && String(env.CLONE_ENGINE || '').toLowerCase() === 'voicetut') return 'voicetut';
  if (k.elevenlabs) return 'elevenlabs';
  if (k.minimax) return 'minimax';
  return 'demo';
}

/* The account's own keys; the server keys are a fallback for the admin only. */
async function previewsLeft(env) {
  const r = await prep(env, `SELECT COUNT(*) c FROM voices v LEFT JOIN voice_previews p ON p.voice_id = v.id
    WHERE v.status = 'active' AND v.is_library = 1 AND p.voice_id IS NULL`).get();
  return Number(r.c) || 0;
}

async function withAzure(env) {
  if (env.AZURE_TTS_ENABLED !== undefined) return env;
  return { ...env, AZURE_TTS_ENABLED: await getSetting(env, 'azure_enabled', '0') };
}

async function keyringFor(env, user) {
  if (!user) return { gemini: '', elevenlabs: '', minimax: '' };
  const kk = await keysmod.keyring(env, user.id);
  if (user.role !== 'admin') kk.no_engine = true;
  if (user.role === 'admin') {
    const server = providers.envKeys(env);
    for (const e of ['gemini', 'elevenlabs', 'minimax']) if (!kk[e] && server[e]) kk[e] = server[e];
  }
  return kk;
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


const PRIVACY_AR = `
<h2>ما نحفظه</h2>
<p>بريد حسابك واسمه كما يصل من Google، ومفاتيح محركات الصوت التي تضيفها أنت، والصوت الذي تولده ويظهر في سجلك.</p>
<h2>عنوان IP</h2>
<p>نسجّل عنوان IP الذي أنشأت به الحساب، وآخر عنوان IP ظهر منه الحساب مع وقته، لأجل أمان الحساب ومنع إساءة الاستخدام. تظهر هذه البيانات للمالك فقط في لوحة التحكم، ولا تُعرض لأي مستخدم آخر ولا تُشارك مع أي طرف.</p>
<h2>المفاتيح</h2>
<p>كل مفتاح يُشفَّر قبل تخزينه بمفتاح سري على الخادم (AES-256-GCM). لا يُعاد إلى المتصفح ولا يُعرض كاملاً ولا يُكتب في السجلات. نستخدمه فقط لتنفيذ التوليد الذي تطلبه أنت.</p>
<h2>الصوت</h2>
<p>التعليقات التي تولدها تبقى في سجلك 30 يوماً ثم تُحذف تلقائياً مع ملفاتها. صوتك المستنسخ وعينة التسجيل التي بنيت عليها يبقيان طالما الصوت موجود، ولا يُحذفان مع السجل. لا نستخدم صوتك لتدريب نماذج ولا نشاركه مع أي طرف.</p>
<h2>الاستخدام والدفع</h2>
<p>كل مستخدم يستخدم مفتاحه الخاص، وحدود الاستخدام والفاتورة تقع على حسابه عند مزوّد المحرك. لا نبيع بياناتك ولا نشاركها لأغراض تسويقية.</p>
<h2>الحذف</h2>
<p>لحذف حسابك وكل ما فيه اكتب إلى nodamohand1@gmail.com من نفس بريد الحساب.</p>`;
const PRIVACY_EN = `
<h2>What we store</h2>
<p>Your account email and name as they arrive from Google, the voice-engine keys you add, and the audio you generate, which appears in your history.</p>
<h2>IP address</h2>
<p>We record the IP address the account was created from, and the last IP address the account was seen from with the time, for account security and abuse prevention. Only the owner can see this, in the admin panel. It is not shown to other users and not shared with anyone.</p>
<h2>Keys</h2>
<p>Every key is encrypted before it is stored, using a server-side secret (AES-256-GCM). It is never returned to the browser, never shown in full, and never written to logs. It is used only to run the generation you asked for.</p>
<h2>Audio</h2>
<p>Your audio stays in your history until you delete it. We do not use it to train models and do not share it with third parties.</p>
<h2>Usage and payment</h2>
<p>Each user brings their own key, so usage limits and billing sit on that user's own provider account. We do not sell your data or share it for marketing.</p>
<h2>Deletion</h2>
<p>To delete your account and everything in it, write to nodamohand1@gmail.com from the same address.</p>`;
const TERMS_AR = `
<h2>الخدمة</h2>
<p>Vela Voice Studio يحوّل النص إلى تعليق صوتي بأصوات جاهزة أو بصوتك المستنسخ. التوليد يعمل بمفتاح المحرك الذي تضيفه أنت، وأنت المسؤول عن حدود حسابك عند المزوّد.</p>
<h2>الاستنساخ</h2>
<p>لا تستنسخ إلا صوتك أو صوتاً لديك إذن صريح من صاحبه. مطلوب تسجيل الموافقة بصوت صاحب الصوت قبل الاستنساخ.</p>
<h2>المحتوى</h2>
<p>أنت مسؤول عن النص الذي تولده وعن استخدامك للصوت الناتج. لا تستخدم الخدمة في انتحال شخصية أو محتوى مضلل أو مخالف للقانون.</p>
<h2>التوفر</h2>
<p>الخدمة تعتمد على مزوّدي المحركات، وقد تتوقف أو تتغير حدودهم. نبذل جهدنا لإبقائها تعمل، ولا نضمن استمرار أي محرك بعينه.</p>
<h2>الحساب</h2>
<p>يمكن إيقاف أي حساب يسيء الاستخدام. تحذف حسابك وقتما تشاء كما هو موضح في سياسة الخصوصية.</p>`;
const TERMS_EN = `
<h2>The service</h2>
<p>Vela Voice Studio (Sawti) turns text into voice-over with ready-made voices or your own cloned voice. Generation runs on the engine key you add, and you are responsible for your limits with that provider.</p>
<h2>Cloning</h2>
<p>Clone only your own voice, or a voice you have explicit permission to use. A consent recording in the voice owner's own voice is required before cloning.</p>
<h2>Content</h2>
<p>You are responsible for the text you generate and how you use the resulting audio. Do not use the service for impersonation, misleading content, or anything unlawful.</p>
<h2>Availability</h2>
<p>The service depends on engine providers, whose availability and limits can change. We work to keep it running and do not guarantee any single engine.</p>
<h2>Accounts</h2>
<p>Accounts that abuse the service can be suspended. You can delete your account at any time, as described in the privacy policy.</p>`;

/* split a script on sentence boundaries so no chunk exceeds the segment size */
function splitSentences(text, max) {
  const chars = [...text];
  if (chars.length <= max) return [text];
  const out = [];
  let buf = '';
  const push = () => { if (buf.trim()) out.push(buf.trim()); buf = ''; };
  for (const sentence of text.split(/(?<=[.!?؟…۔])\s+|\n+/)) {
    if ([...buf].length + [...sentence].length > max && buf) push();
    if ([...sentence].length > max) {
      // a single huge sentence: cut on the last space that fits
      let rest = sentence;
      while ([...rest].length > max) {
        const slice = [...rest].slice(0, max).join('');
        const cut = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf('،'), slice.lastIndexOf(','));
        const at = cut > max * 0.6 ? cut : max;
        out.push([...rest].slice(0, at).join('').trim());
        rest = [...rest].slice(at).join('').trim();
      }
      buf = rest;
    } else buf += (buf ? ' ' : '') + sentence;
  }
  push();
  return out.length ? out : [text];
}

/* ---------------- router ---------------- */
async function route(env, req) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const m = (re) => path.match(re);

  /* the app lives at /studio; / is the landing page */
  if ((path === '/studio' || path === '/studio/') && method === 'GET') {
    const r = await env.ASSETS.fetch(new Request(new URL('/studio', url.origin).toString(), req));
    const out = new Response(r.body, r);
    out.headers.set('cache-control', 'no-cache');
    return out;
  }

  if (path === '/api/health') return json({ ok: true, store: 'postgres', runtime: 'workers' });

  if (path === '/privacy' || path === '/terms') {
    const isPriv = path === '/privacy';
    const title = isPriv ? 'سياسة الخصوصية — Vela Voice Studio' : 'شروط الاستخدام — Vela Voice Studio';
    return new Response(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#0B0E1D;color:#F5F1EA;font-family:system-ui,'Tajawal',sans-serif;line-height:1.85}
.wrap{max-width:760px;margin:0 auto;padding:48px 22px 80px}h1{font-size:26px;margin:0 0 6px;color:#D4A853}
h2{font-size:17px;margin:26px 0 6px;color:#D4A853}p,li{color:#c9c2b4;font-size:15px}
a{color:#B388FF}hr{border:0;border-top:1px solid rgba(168,134,58,.28);margin:40px 0}
.en{direction:ltr;text-align:left}</style></head>
<body><div class="wrap"><h1>${title}</h1>
<p><a href="/">Vela Voice Studio</a> · <a href="${isPriv ? '/terms' : '/privacy'}">${isPriv ? 'شروط الاستخدام' : 'سياسة الخصوصية'}</a></p>
${isPriv ? PRIVACY_AR : TERMS_AR}<hr><div class="en">${isPriv ? PRIVACY_EN : TERMS_EN}</div></div></body></html>`,
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
  }

  /* Live engine state for the studio. One cheap probe, cached for a few seconds
     so a page that is polling cannot turn into a flood against the tunnel. */
  if (path === '/api/engine/health' && method === 'GET') {
    const base = String(env.SAWTI_TTS_URL || '').replace(/\/+$/, '');
    if (!base) return json({ up: false, configured: false }, 200);
    const t = Date.now();
    if (engineProbe.at && t - engineProbe.at < 6000) return json({ up: engineProbe.up, cached: true }, 200);
    let up = false;
    try {
      const r = await fetch(base + '/health', { signal: AbortSignal.timeout(5000) });
      up = r.ok;
    } catch { up = false; }
    engineProbe = { at: t, up };
    return json({ up, checkedAt: t }, 200);
  }

  /* the clone engine on a tunnel: it re-registers its URL here whenever the
     tunnel restarts, so nobody has to touch a Worker secret by hand. */
  if (path === '/api/engine/url' && method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const key = req.headers.get('x-engine-key') || body.key || '';
    const expected = env.SAWTI_TTS_KEY || '';
    if (!expected || key !== expected) return json({ error: 'unauthorized' }, 401);
    const u = String(body.url || '').trim();
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(u)) return json({ error: 'bad url' }, 400);
    let health = false;
    try {
      const r = await fetch(u.replace(/\/$/, '') + '/health', { signal: AbortSignal.timeout(8000) });
      health = r.ok;
    } catch { health = false; }
    if (!health) return json({ error: 'engine did not answer /health', url: u }, 502);
    await setSetting(env, 'tts_url', u);
    return json({ ok: true, url: u });
  }

  /* the script enhancer: same text, better delivery, in the user's own dialect and tone */
  if (path === '/api/enhance' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const body = await req.json().catch(() => ({}));
    const text = String(body.text || '').trim();
    const n = [...text].length;
    if (n < 10) return json({ error: 'اكتب نصاً أطول شوية الأول' }, 400);
    if (n > 8000) return json({ error: 'النص أطول من 8000 حرف. اختصره قبل ضبط النص.' }, 400);
    const kk = await keyringFor(env, user);
    const key = kk.gemini || '';
    if (!key) return json({ error: 'ضبط النص يحتاج مفتاح Gemini. أضفه من الإعدادات.', code: 'no_key' }, 409);
    const dialectLabel = String(body.dialectLabel || '').slice(0, 40);
    const toneLabel = String(body.toneLabel || '').slice(0, 40);
    const prompt = [
      'أنت محرر نصوص محترف للتعليق الصوتي بالعربية.',
      dialectLabel ? `اكتب بنفس لهجة النص (${dialectLabel}) ولا تحوّلها إلى الفصحى.` : 'حافظ على لهجة النص كما هي.',
      toneLabel ? `النبرة المطلوبة: ${toneLabel}.` : '',
      'حسّن النص: وضوح، إيقاع، جمل أقصر، كلمات تنطق بسهولة عند القراءة بصوت عالٍ.',
      'لا تضف معلومات جديدة، ولا تغيّر المعنى، ولا تكتب أي شرح أو مقدمة.',
      /* Wrong harakat are worse than none: the owner confirmed by ear that the
         undiacritized take pronounces better. So the rewrite never adds tashkeel
         across the text; only a word whose reading is genuinely ambiguous, and
         only when the model is sure. */
      'لا تشكّل النص كله. اترك النص بدون تشكيل كما هو.',
      'أضف حركات لكلمة واحدة فقط لو كان لها أكثر من قراءة والمعنى يتغير بها، وفقط لو أنت متأكد من القراءة الصح. لو مش متأكد ١٠٠٪ سيب الكلمة بدون أي تشكيل. تشكيل غلط أسوأ من عدم التشكيل.',
      'اكتب الأرقام والتواريخ والوقت والمبالغ بالحروف في مكانها (مثال: 2026 ← ألفين وستة وعشرين، 10:30 ← عشرة ونص، 1500 جنيه ← ألف وخمسمية جنيه)، من غير ما تغيّر أي رقم أو تفصيلة.',
      'أعد النص المضبوط فقط، بنفس علامات الأداء الموجودة بين الأقواس المربعة إن وجدت.',
      '', 'النص:', text
    ].filter(Boolean).join('\n');
    /* model names age out: Gemini retires dated ids for new keys (gemini-2.5-flash
       now answers "no longer available to new users"), so the first attempt is the
       moving alias and the rest are current fallbacks, not dated ids. */
    const models = [env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
    let improved = '', lastErr = '', truncated = false;
    const errs = [];
    /* a rewrite that comes back much shorter than the script, or that the model
       stopped mid-way, is not a rewrite: retry on the fallback model instead of
       handing the user half a script */
    const shortEnough = (out) => [...out].length >= Math.max(20, Math.floor(n * 0.55));
    for (const model of models) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
          }),
          signal: AbortSignal.timeout(25000)
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { lastErr = (d.error && d.error.message) || ('HTTP ' + r.status); errs.push(model + ': ' + lastErr); continue; }
        const cand = (d.candidates || [])[0] || {};
        const out = ((cand.content && cand.content.parts) || []).map(x => x.text || '').join('').trim();
        if (!out) { lastErr = 'رد فارغ'; continue; }
        if (cand.finishReason === 'MAX_TOKENS' || !shortEnough(out)) {
          truncated = true; lastErr = 'النسخة رجعت ناقصة'; continue;
        }
        improved = out; truncated = false;
        break;
      } catch (e) { lastErr = String(e.message || e); errs.push(model + ': ' + lastErr); }
    }
    if (!improved) {
      if (truncated) return json({ error: 'المحرّك رجّع نسخة ناقصة. جرّب تاني، أو قسّم النص لأجزاء أقصر.', code: 'enhance_truncated' }, 502);
      const quota = /quota|RESOURCE_EXHAUSTED|rate limit|429/i.test(errs.join(' '));
      return json({ error: quota
        ? 'حصة Gemini خلصت دلوقتي. جرّب تاني بعد شوية أو استخدم مفتاح تاني من الإعدادات.'
        : 'ضبط النص مش شغال دلوقتي: ' + errs.slice(-2).join(' | ').slice(0, 200), code: quota ? 'enhance_quota' : 'enhance_failed' }, 502);
    }
    return json({ text: improved, original: text });
  }

  /* a voice preview: cached audio, never a fresh generation, never the user's quota */
  if (path.startsWith('/api/voice/') && path.endsWith('/preview') && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    const vid = decodeURIComponent(path.slice('/api/voice/'.length, -'/preview'.length));
    const v = await prep(env, 'SELECT * FROM voices WHERE id = ? AND status = ?').get(vid, 'active');
    if (!v) return json({ error: 'صوت غير موجود' }, 404);
    if (!v.is_library && v.owner_id !== user.id) return json({ error: 'غير متاح' }, 403);
    if (v.owner_id) {
      const c = await prep(env, 'SELECT sample_path FROM clones WHERE voice_id = ?').get(vid);
      if (c && c.sample_path) {
        const su = String(c.sample_path);
        return json({ url: su.startsWith('/') ? su : '/audio/' + su, cached: true });
      }
    }
    const pr = await prep(env, 'SELECT audio_id FROM voice_previews WHERE voice_id = ?').get(vid);
    if (pr && pr.audio_id) return json({ url: '/audio/' + pr.audio_id, cached: true });
    return json({ missing: true }, 404);
  }

  /* Azure: status + the one-switch seeding of the 32 Arabic voices (owner only).
     Nothing is created until the owner's key is in the Worker secrets and
     `azure_enabled` is '1'. */
  /* temporary diagnostic: which Gemini models this account's key can actually use */
  if (path === '/api/admin/gemini/models' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user || user.role !== 'admin') return json({ error: 'غير مصرح' }, 403);
    const kk = await keyringFor(env, user);
    if (!kk.gemini) return json({ error: 'no key' }, 409);
    const probe = url.searchParams.get('model');
    if (probe) {
      const pr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${probe}:generateContent?key=` + encodeURIComponent(kk.gemini), {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'قل: تم' }] }], generationConfig: { maxOutputTokens: 20 } })
      });
      const pd = await pr.json().catch(() => ({}));
      return json({ model: probe, status: pr.status, err: pd.error ? pd.error.message : null, out: JSON.stringify(pd).slice(0, 400) });
    }
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(kk.gemini));
    const d = await r.json().catch(() => ({}));
    const list = (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => ({ id: m.name.replace('models/', ''), display: m.displayName }));
    return json({ status: r.status, count: list.length, models: list, err: d.error ? d.error.message : null });
  }

  if (path === '/api/admin/azure' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user || user.role !== 'admin') return json({ error: 'غير مصرح' }, 403);
    const e2 = await withAzure(env);
    const flag = String(e2.AZURE_TTS_ENABLED) === '1';
    const hasKey = !!env.AZURE_SPEECH_KEY;
    const region = env.AZURE_SPEECH_REGION || '';
    const seeded = await prep(env, `SELECT COUNT(*) c FROM voices WHERE provider = 'azure' AND is_library = 1`).get();
    const covered = await prep(env, `SELECT COUNT(*) c FROM voices v JOIN voice_previews p ON p.voice_id = v.id WHERE v.provider = 'azure'`).get();
    return json({
      ready: flag && hasKey && !!region, flag, hasKey, region,
      seeded: Number(seeded.c) || 0, previews: Number(covered.c) || 0,
      voices: AZURE_VOICES.map(([locale, shortName, gender, nameAr]) => ({ locale, shortName, gender, nameAr })),
      locales: AZURE_LOCALES
    });
  }
  if (path === '/api/admin/azure/seed' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user || user.role !== 'admin') return json({ error: 'غير مصرح' }, 403);
    const e2 = await withAzure(env);
    if (String(e2.AZURE_TTS_ENABLED) !== '1' || !env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_REGION) {
      return json({ error: 'أزور لسه مقفول: المفتاح والمنطقة والفلاج لازم يكونوا جاهزين الأول.', code: 'azure_off' }, 409);
    }
    let added = 0;
    for (const [locale, shortName, gender, nameAr] of AZURE_VOICES) {
      const d = (AZURE_LOCALES.find(l => l.locale === locale) || {}).dialect || 'eg';
      const vid = 'v_az_' + shortName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const exists = await prep(env, 'SELECT id FROM voices WHERE id = ?').get(vid);
      if (exists) continue;
      await prep(env, `INSERT INTO voices(id,owner_id,name_ar,name_en,provider,provider_voice_id,gender,dialect,style,is_library,status,sort,created_at)
        VALUES(?,NULL,?,?, 'azure', ?, ?, ?, ?, 1, 'active', 100, ?)`)
        .run(vid, nameAr, shortName.replace('Neural', ''), shortName, gender, d, 'خبر', now());
      added++;
    }
    return json({ added, note: 'الأصوات اتضافت من غير معاينات. شغّل /api/admin/previews لبناء عيناتها.' });
  }

  /* build previews for library voices, a few at a time (owner only) */
  if (path === '/api/admin/previews' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user || user.role !== 'admin') return json({ error: 'غير مصرح' }, 403);
    const body = await req.json().catch(() => ({}));
    const n = Math.max(1, Math.min(3, Number(body.limit) || 2));
    const kk = await keyringFor(env, user);
    /* Priority: one voice from every dialect first (Egyptian leading that round),
       then the Egyptian set, then the rest, so every dialect is represented in
       the first fourteen samples and the busiest cards play soonest.
       Generation wins over previews: leave the day's remaining Gemini requests
       for the owner instead of spending them here. */
    const uu = await usageToday(env, user);
    const builtToday = await prep(env, 'SELECT COUNT(*) c FROM voice_previews WHERE created_at >= ?').get(uu.start);
    const gemUsed = uu.gem + (Number(builtToday.c) || 0);
    if (gemUsed >= 7) {
      return json({
        error: 'سيبت طلبات Gemini الباقية النهارده للتوليد. المعاينات تكمل بكرة بعد التجديد.',
        code: 'quota_reserved', gem: gemUsed, remaining: await previewsLeft(env)
      }, 409);
    }
    const pending = await prep(env, `WITH ranked AS (
        SELECT v.*, ROW_NUMBER() OVER (PARTITION BY v.dialect ORDER BY v.sort ASC, v.name_ar ASC) AS rn
        FROM voices v LEFT JOIN voice_previews p ON p.voice_id = v.id
        WHERE v.status = 'active' AND v.is_library = 1 AND p.voice_id IS NULL
      )
      SELECT * FROM ranked
      ORDER BY rn ASC, CASE WHEN dialect = 'eg' THEN 0 ELSE 1 END ASC, dialect ASC
      LIMIT ?`).all(n);
    const rows = pending.results || pending || [];
    if (body.dry) {
      return json({ next: rows.map(v => ({ id: v.id, name: v.name_ar, dialect: v.dialect, rn: Number(v.rn) })), remaining: await previewsLeft(env) });
    }
    const sentence = 'أهلاً بيك، ده صوتي في ڤيلا فويس ستوديو.';
    const built = [];
    for (const v of rows) {
      try {
        const line = v.provider === 'azure'
          ? (AZURE_PREVIEW_LINES[String(v.provider_voice_id || '').split('-').slice(0, 2).join('-')] || sentence)
          : sentence;
        const out = await providers.synthesizeTagged(env, { voice: v, segments: [{ text: line, tag: null }], tone: null, kk });
        const ext = out.contentType.includes('mpeg') ? 'mp3' : 'wav';
        const file = id('p') + '.' + ext;
        await prep(env, 'INSERT INTO audio_files(id,mime,data,created_at) VALUES(?,?,?,?)').run(file, out.contentType, providers.bytesToB64(out.bytes), now());
        await prep(env, 'INSERT INTO voice_previews(voice_id,audio_id,created_at) VALUES(?,?,?) ON CONFLICT (voice_id) DO UPDATE SET audio_id = excluded.audio_id').run(v.id, file, now());
        built.push(v.name_ar);
      } catch (e) { built.push('FAIL:' + v.name_ar + ':' + String(e.message).slice(0, 50)); }
    }
    const left = await prep(env, `SELECT COUNT(*) c FROM voices v LEFT JOIN voice_previews p ON p.voice_id = v.id WHERE v.status='active' AND v.is_library=1 AND p.voice_id IS NULL`).get();
    return json({ built, remaining: Number(left.c) || 0 });
  }

  /* me */
  if (path === '/api/me' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ user: null, engine: providers.readiness(env), keys: keysmod.ENGINES.map(engine => ({ engine, exists: false })), cloneEngine: 'demo', defaultEngine: 'demo', demo: true });
    const kk = await keyringFor(env, user);
    const uq = await usageToday(env, user);
    const clone = await prep(env, 'SELECT c.*, v.name_ar, v.name FROM clones c JOIN voices v ON v.id = c.voice_id WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 1').get(user.id);
    return json({
      user: publicUser(user),
      used: uq.chars,
      quota: quotaFor(user, uq),
      clone: clone ? { id: clone.id, name: clone.name_ar || clone.name, provider: clone.provider, createdAt: clone.created_at,
        sampleUrl: clone.sample_path
          ? (String(clone.sample_path).startsWith('/audio/') ? String(clone.sample_path) : '/audio/' + String(clone.sample_path))
          : null } : null,
      engine: providers.readiness(env, kk),
      /* key metadata is owner-only; an ordinary account only learns whether it has one */
      keys: user.role === 'admin' ? await keysmod.listKeys(env, user.id) : [],
      hasKeys: !!(kk.gemini || kk.elevenlabs || kk.minimax),
      keyOnboarded: !!Number(user.key_onboarded || 0),
      cloneEngine: await cloneEngine(env, kk),
      lang: user.lang || 'ar',
      settings: { engine: await getSetting(env, 'engine', providers.defaultEngine(env, kk)) }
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

  /* per-user engine keys — owner only after onboarding. An ordinary account
     supplies its key once, at signup, and can never read or change it again. */
  const keysOwnerOnly = (user) => user.role === 'admin';
  if (path === '/api/me/keys' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (!keysOwnerOnly(user)) return json({ error: 'المفاتيح تُدار من حساب المالك فقط' }, 403);
    return json({ keys: await keysmod.listKeys(env, user.id), engines: keysmod.ENGINES });
  }
  if (path === '/api/me/keys/test' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (!keysOwnerOnly(user)) return json({ error: 'المفاتيح تُدار من حساب المالك فقط' }, 403);
    const body = await req.json().catch(() => ({}));
    const engine = String(body.engine || '');
    if (!keysmod.ENGINES.includes(engine)) return json({ error: 'محرك غير معروف' }, 400);
    let key = keysmod.cleanKey(body.key);
    const fromForm = !!key;
    if (!key) {
      const kk = await keysmod.keyring(env, user.id);
      key = kk[engine] || '';
      if (!key) return json({ error: 'لا يوجد مفتاح محفوظ لهذا المحرك', code: 'no_key' }, 404);
    }
    const result = await keysmod.testKey(engine, key);
    if (!fromForm) await keysmod.markTest(env, user.id, engine, result.ok, result.detail);
    return json(result);
  }
  if (path === '/api/me/keys' && method === 'POST') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (!keysOwnerOnly(user)) {
      const existing = await prep(env, 'SELECT 1 AS x FROM user_keys WHERE user_id = ? LIMIT 1').get(user.id);
      if (existing) return json({ error: 'مفتاحك محفوظ بالفعل ولا يمكن تغييره من داخل الحساب' }, 403);
    }
    const body = await req.json().catch(() => ({}));
    const engine = String(body.engine || '');
    if (!keysmod.ENGINES.includes(engine)) return json({ error: 'محرك غير معروف' }, 400);
    const key = keysmod.cleanKey(body.key);
    if (key.length < 12) return json({ error: 'المفتاح قصير جدًا، تأكد أنك نسخته كاملًا', code: 'key_short' }, 400);
    if (key.length > 400) return json({ error: 'المفتاح أطول من المتوقع', code: 'key_long' }, 400);
    const test = await keysmod.testKey(engine, key);
    if (!test.ok) return json({ error: 'المفتاح لم يعمل: ' + test.detail, code: 'key_invalid', detail: test.detail, status: test.status }, 400);
    await keysmod.saveKey(env, user.id, engine, key);
    await keysmod.markTest(env, user.id, engine, true, test.detail);
    try { await prep(env, 'UPDATE users SET key_onboarded = 1 WHERE id = ?').run(user.id); } catch { /* older rows */ }
    return json({ ok: true, engine, test });
  }
  if (path.startsWith('/api/me/keys/') && method === 'DELETE') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (!keysOwnerOnly(user)) return json({ error: 'المفاتيح تُدار من حساب المالك فقط' }, 403);
    const engine = path.slice('/api/me/keys/'.length);
    if (!keysmod.ENGINES.includes(engine)) return json({ error: 'محرك غير معروف' }, 400);
    await keysmod.deleteKey(env, user.id, engine);
    return json({ ok: true, engine });
  }

  /* Google sign-in: openid, email and profile only. */
  if (path === '/api/auth/google/start' && method === 'GET') {
    const cfg = await googleConfig(env);
    if (!cfg.clientId) return json({ error: 'Google sign-in غير مهيأ بعد' }, 500);
    const state = randomToken(16);
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: GOOGLE_REDIRECT,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account'
    });
    return new Response(null, {
      status: 302,
      headers: {
        location: 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString(),
        'set-cookie': `sawti_oauth=${state}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=600`
      }
    });
  }
  if (path === '/api/auth/google/callback' && method === 'GET') {
    const url = new URL(req.url);
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    const expected = cookies(req).sawti_oauth || '';
    const back = (q) => new Response(null, { status: 302, headers: { location: '/' + (q || ''), 'set-cookie': 'sawti_oauth=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0' } });
    if (!code) return back('?google=cancelled');
    if (!expected || state !== expected) return back('?google=state');
    try {
      const cfg = await googleConfig(env);
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code, client_id: cfg.clientId, client_secret: cfg.clientSecret,
          redirect_uri: GOOGLE_REDIRECT, grant_type: 'authorization_code'
        }).toString()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.id_token) return back('?google=token');
      const claims = decodeJwt(data.id_token);
      const email = String(claims.email || '').toLowerCase();
      const verified = claims.email_verified === true || claims.email_verified === 'true';
      if (!email || !verified) return back('?google=email');
      let user = await getUserByEmail(env, email);
      if (!user) {
        const created = await createUser(env, { email, name: claims.name || email.split('@')[0], password: randomToken(24), lang: 'ar', ip: clientIp(req) });
        user = created;
      }
      await promoteIfOwner(env, user);
      user = await getUserByEmail(env, email);
      await touchSeen(env, user.id, clientIp(req));
      await prep(env, 'UPDATE user_keys SET user_id = ? WHERE user_id = ?').run(user.id, 'email:' + email);
      const token = await startSession(env, user.id);
      const hasKeys = await prep(env, 'SELECT 1 AS x FROM user_keys WHERE user_id = ? LIMIT 1').get(user.id);
      const h = new Headers();
      h.set('location', '/?google=ok#/studio');
      h.append('set-cookie', sessionCookie(token));
      h.append('set-cookie', 'sawti_oauth=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0');
      return new Response(null, { status: 302, headers: h });
    } catch (e) {
      return back('?google=error');
    }
  }

  /* auth */
  if (path === '/api/auth/signup' && method === 'POST') {
    try {
      const body = await req.json().catch(() => ({}));
      const created = await createUser(env, { ...body, ip: clientIp(req) });
      const user = await promoteIfOwner(env, created);
      /* A key added for this address before the account existed now belongs to it. */
      await prep(env, 'UPDATE user_keys SET user_id = ? WHERE user_id = ?').run(user.id, 'email:' + String(user.email || '').toLowerCase());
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
    await touchSeen(env, user.id, clientIp(req));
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
    /* the account's own voice (its clone) sits at the top of its own library */
    const rows = await prep(env, "SELECT v.*, (SELECT p.audio_id FROM voice_previews p WHERE p.voice_id = v.id) AS preview_audio, (SELECT c.sample_path FROM clones c WHERE c.voice_id = v.id) AS clone_sample FROM voices v WHERE v.status = 'active' AND (v.is_library = 1 OR v.owner_id = ?) ORDER BY CASE WHEN v.owner_id = ? THEN 0 ELSE 1 END ASC, v.is_library DESC, v.sort ASC, v.name_ar ASC").all(user.id, user.id);
    const kk = await keyringFor(env, user);
    return json({
      voices: rows.map(v => voiceRow(v, user.id, (providers.enginePlan(env, v, kk)[0]) || 'demo')),
      engines: providers.availableEngines(env, kk)
    });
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
    const u = await usageToday(env, user);
    const charCount = [...clean].length;
    if (user.role !== 'admin') {
      if (u.gens >= QUOTA_GENS) {
        return json({
          error: `وصلت حد التوليدات اليومي: ${QUOTA_GENS} توليدات. يتجدد الرصيد الساعة 10:00 صباحاً بتوقيت القاهرة.`,
          code: 'gen_limit', resetAt: u.reset, quota: quotaFor(user, u)
        }, 429);
      }
      if (u.chars + charCount > QUOTA_CHARS) {
        return json({
          error: `رصيد الحروف اليومي لا يكفي: متبقٍ ${Math.max(0, QUOTA_CHARS - u.chars)} حرف من ${QUOTA_CHARS}، والنص ${charCount} حرفاً. يتجدد الرصيد الساعة 10:00 صباحاً بتوقيت القاهرة.`,
          code: 'char_limit', resetAt: u.reset, quota: quotaFor(user, u)
        }, 429);
      }
    }
    const voice = await ownsVoice(env, user, body.voiceId);
    if (!voice) return json({ error: 'اختر صوتاً من المكتبة أو صوتك المستنسخ' }, 400);
    if (voice.provider === 'voicetut' || voice.fallback_provider === 'voicetut') {
      const ref = await prep(env, 'SELECT b64 FROM ref_audio WHERE user_id = ?').get(voice.owner_id || user.id);
      if (!ref) return json({ error: 'عينة صوتك المستنسخ غير موجودة. أعد الاستنساخ.' }, 409);
      voice.ref_b64 = ref.b64;
    }
    const kk = await keyringFor(env, user);
    if (!kk.gemini && !kk.elevenlabs && !kk.minimax && !env.SAWTI_TTS_URL) {
      return json({ error: 'أضف مفتاح محرك من الإعدادات أولًا، وبعدها يعمل التوليد.', code: 'no_key' }, 409);
    }
    if (kk.gemini && !kk.elevenlabs && !kk.minimax && u.gem >= 10) {
      return json({
        error: `انتهى حد طلبات Gemini المجاني لهذا اليوم (10 طلبات). يتجدد الساعة 10:00 صباحاً بتوقيت القاهرة. أضف مفتاح ElevenLabs أو MiniMax من الإعدادات للتوليد الآن.`,
        code: 'req_limit', resetAt: u.reset, quota: quotaFor(user, u)
      }, 429);
    }
    const tone = body.toneId ? await prep(env, 'SELECT * FROM tones WHERE id = ?').get(body.toneId) : null;
    const started = Date.now();
    const gid = id('g');
    /* declared outside the try so the error path can still record what was applied */
    const appliedTags = [];
    try {
      /* long scripts run in stages: split on sentence boundaries, render each
         piece on the same voice and settings, then join them into one file */
      const rawChunks = splitSentences(String(body.text || '').trim(), SEGMENT_CHARS);
      const outs = [];
      for (let ci = 0; ci < rawChunks.length; ci++) {
        const p = parseInline(rawChunks[ci]);
        const chunkTags = normalizeTags([
          ...p.tags.map(t => ({ tagId: t.tagId, position: t.position })),
          ...(rawChunks.length === 1 && Array.isArray(body.tags) ? body.tags : [])
        ], p.clean.length);
        const parts = segment(p.clean, chunkTags);
        if (!parts.length) continue;
        /* Only the words with more than one reading get marked, plus four-digit
           years spelled out; everything else reaches the engine as written. */
        const tuned = parts.map(x => ({ ...x, text: tuneForEngine(x.text) }));
        const o = await providers.synthesizeTagged(env, { voice, segments: tuned, tone, kk, speed: body.speed });
        outs.push(o);
        for (const t of chunkTags) appliedTags.push(t);
      }
      if (!outs.length) return json({ error: 'لا يوجد نص للتوليد' }, 400);
      const bytes = providers.joinAudio(outs.map(o => o.bytes), outs[0].contentType);
      if (!bytes) throw new Error('تعذر دمج أجزاء النص');
      const out = {
        bytes, contentType: outs[0].contentType, provider: outs[0].provider,
        attempts: outs.flatMap(o => o.attempts || []),
        segments: outs.reduce((n, o) => n + (o.segments || 1), 0),
        chunks: outs.length
      };
      const ext = out.contentType.includes('mpeg') ? 'mp3' : 'wav';
      const file = `${gid}.${ext}`;
      await prep(env, 'INSERT INTO audio_files(id,mime,data,created_at) VALUES(?,?,?,?)').run(file, out.contentType, providers.bytesToB64(out.bytes), now());
      const ms = Date.now() - started;
      const tagsJson = JSON.stringify(appliedTags);
      await prep(env, `INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,audio_file,status,ms,tags,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,'ok',?,?,?)`)
        .run(gid, user.id, voice.id, voice.name_ar, '', [...clean].length, tone ? tone.id : null, out.provider, file, ms, tagsJson, now());
      return json({
        id: gid, url: `/audio/${file}`, chars: [...clean].length, provider: out.provider, ms,
        tags: appliedTags.map(t => ({ ...t, nameAr: TAG_BY_ID[t.tagId].nameAr })),
        segments: out.segments,
        failover: out.attempts && out.attempts.length ? out.attempts : undefined,
        remaining: user.role === 'admin' ? null : Math.max(0, QUOTA_CHARS - (u.chars || 0) - [...clean].length)
      });
    } catch (e) {
      /* the failure record must never mask the real error: whatever happens here,
         the caller still gets the provider's message */
      try {
        await prep(env, `INSERT INTO generations(id,user_id,voice_id,voice_name,text,chars,tone_id,provider,status,error,tags,created_at)
                    VALUES(?,?,?,?,?,?,?,?,'error',?,?,?)
                    ON CONFLICT (id) DO UPDATE SET status = 'error', error = excluded.error`)
          .run(gid, user.id, voice.id, voice.name_ar, '', [...clean].length, tone ? tone.id : null, voice.provider, String(e.message).slice(0, 400), JSON.stringify(appliedTags), now());
      } catch (_) { /* ignore */ }
      const msg = String((e && e.message) || e || '');
      if (/is not defined|undefined is not/.test(msg)) {
        return json({ error: 'تعذر توليد الصوت الآن. جرّب تاني بعد لحظات، ولو استمر الخطأ كلّمنا.' }, 502);
      }
      if (e.code === 'provider_limit') {
        const label = e.provider === 'gemini' ? 'Gemini' : e.provider === 'elevenlabs' ? 'ElevenLabs' : 'MiniMax';
        return json({ error: 'وصلت لحد ' + label + ' لهذا الحساب. ' + (e.detail || ''), code: 'provider_limit', provider: e.provider, detail: e.detail || '' }, 429);
      }
      if (e.code === 'provider_auth') {
        return json({ error: 'المفتاح مرفوض من المحرك. حدّثه من الإعدادات.', code: 'provider_auth', provider: e.provider, detail: e.detail || '' }, 402);
      }
      if (e.code === 'voice_engine') {
        return json({ error: 'الصوت ده محتاج مفتاح من الإعدادات قبل ما يشتغل.', code: 'voice_engine' }, 409);
      }
      /* The engine is a tunnel that drops; this is a temporary state, not the
         user's fault, so it gets one plain line and the page resumes by itself. */
      if (e.code === 'engine_down') {
        return json({
          error: 'محرك الصوت بيرجع حالياً. النص محفوظ والتوليد هيكمل لوحده أول ما يرجع.',
          code: 'engine_down', retryAfter: 8
        }, 503);
      }
      return json({ error: e.message }, 502);
    }
  }
  if (path === '/api/history' && method === 'GET') {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    /* the history is the user's work: failed attempts are never shown, though the
       row stays in the table because the daily limit counts only successful ones */
    const rows = await prep(env, "SELECT * FROM generations WHERE user_id = ? AND status = 'ok' ORDER BY created_at DESC LIMIT 30").all(user.id);
    return json({
      items: rows.map(g => ({
        id: g.id, chars: g.chars, voiceName: g.voice_name, provider: g.provider,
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
      /* one clone per ordinary account; the owner account is unlimited */
      if (user.role !== 'admin') {
        const existing = await prep(env, 'SELECT 1 FROM clones WHERE user_id = ?').get(user.id);
        if (existing) return json({ error: 'لك صوت مستنسخ واحد بالفعل. الاستنساخ مرة واحدة لكل مستخدم.' }, 409);
      }
      const form = await req.formData();
      if (String(form.get('consent')) !== 'true') return json({ error: 'يجب تأكيد أن الصوت صوتك وأنك توافق على استخدامه' }, 400);
      const file = form.get('sample');
      if (!file || typeof file === 'string') return json({ error: 'ارفع ملفاً صوتياً (wav أو mp3)' }, 400);
      if (file.size > 20 * 1024 * 1024) return json({ error: 'الملف أكبر من 20 ميجابايت' }, 413);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const seconds = audioDuration(bytes);
      if (seconds === null) return json({ error: 'الملف ليس صوتاً صالحاً. ارفع WAV أو MP3.' }, 400);
      if (seconds < 10 || seconds > 300) return json({ error: `مدة العينة ${seconds.toFixed(1)} ثانية. المطلوب من 10 ثوانٍ إلى 5 دقائق.`, seconds }, 400);
      const engine = await cloneEngine(env, await keyringFor(env, user));
      if (engine === 'demo') return json({ error: 'الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. أضفه من لوحة التحكم أولاً.', code: 'no_clone_engine', seconds }, 400);
      const voiceName = String(form.get('name') || user.name || 'صوتي').slice(0, 60);
      const kk = await keyringFor(env, user);
      const result = await providers.cloneVoice(env, { bytes, filename: file.name || 'sample.wav', name: voiceName, engine, kk });
      let fallback = { provider: '', providerVoiceId: '' };
      const k = providers.keys(env, kk);
      const other = engine === 'elevenlabs' ? 'minimax' : engine === 'minimax' ? 'elevenlabs' : null;
      if (other && k[other] && (await getSetting(env, 'double_clone', '1')) === '1') {
        try {
          const second = await providers.cloneVoice(env, { bytes, filename: file.name || 'sample.wav', name: voiceName, engine: other, kk });
          fallback = { provider: second.provider, providerVoiceId: second.providerVoiceId };
        } catch (e) { /* fallback clone is best effort */ }
      }
      const voiceId = id('v');
      await prep(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,fallback_provider,fallback_voice_id,is_library,owner_id,status,sort,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'active',1,?)`)
        .run(voiceId, voiceName, voiceName, String(form.get('dialect') || 'eg'), String(form.get('gender') || 'male'), 'صوت مستنسخ',
          result.provider, result.providerVoiceId, fallback.provider, fallback.providerVoiceId,
          user.role === 'admin' ? 1 : 0, user.id, now());
      await prep(env, `INSERT INTO clones(id,user_id,voice_id,provider,provider_voice_id,sample_path,sample_seconds,consent_at,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(id('c'), user.id, voiceId, result.provider, result.providerVoiceId, '', seconds, now(), now());
      let samplePath = '';
      if (result.probeBytes) {
        const sf = `${id('g')}.wav`;
        await prep(env, 'INSERT INTO audio_files(id,mime,data,created_at) VALUES(?,?,?,?)')
          .run(sf, 'audio/wav', providers.bytesToB64(result.probeBytes), now());
        await prep(env, 'UPDATE clones SET sample_path = ? WHERE voice_id = ?').run(sf, voiceId);
        samplePath = `/audio/${sf}`;
      }
      if (result.provider === 'voicetut' && result.refB64) {
        await prep(env, 'INSERT INTO ref_audio(user_id,mime,b64,seconds,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,b64=excluded.b64,seconds=excluded.seconds')
          .run(user.id, file.type || 'audio/wav', result.refB64, seconds, now());
        await prep(env, 'UPDATE voices SET dialect=? WHERE id=?').run(String(form.get('lang') || 'eg'), voiceId);
      }
      return json({ ok: true, voice: { id: voiceId, nameAr: voiceName, provider: result.provider, fallback: fallback.provider || null }, sampleUrl: samplePath });
    } catch (e) {
      /* a database or provider stack message is never shown to a user */
      const msg = String(e && e.message || '');
      const plain = /[؀-ۿ]/.test(msg) && !/constraint|violates|duplicate key|SQL|column|relation/i.test(msg)
        ? msg
        : 'تعذر إكمال الاستنساخ. جرّب تاني بعد شوية.';
      return json({ error: plain, code: 'clone_failed' }, 502);
    }
  }

  /* admin */
  if (path.startsWith('/api/admin/')) {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: 'سجّل الدخول أولاً' }, 401);
    if (user.role !== 'admin') return json({ error: 'هذه الصفحة للمشرف فقط' }, 403);

    /* read-only schema probe: tells the owner (and me) whether a migration really
       landed, without touching any data */
    if (path === '/api/admin/schema' && method === 'GET') {
      const user = await userFromRequest(env, req);
      if (!user || user.role !== 'admin') return json({ error: 'غير مصرح' }, 403);
      const v = await getSetting(env, 'schema_version', '');
      const cons = await prep(env, "SELECT conname FROM pg_constraint WHERE conrelid = 'clones'::regclass").all();
      return json({ schema_version: v, clone_constraints: cons.map(c => c.conname) });
    }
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
          site_name: await getSetting(env, 'site_name', 'Vela Voice Studio'),
          schema_version: await getSetting(env, 'schema_version', '')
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
    if (path === '/api/admin/generations' && method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim();
      const rows = await prep(env, `SELECT g.id, g.user_id, g.text, g.status, g.provider, g.chars, g.created_at, u.email
        FROM generations g LEFT JOIN users u ON u.id = g.user_id
        WHERE ($1 = '' OR g.text ILIKE '%' || $1 || '%')
        ORDER BY g.created_at DESC LIMIT 100`).all(q);
      return json({ count: rows.length, rows });
    }
    let mg = m(/^\/api\/admin\/generations\/([^/]+)$/);
    if (mg && method === 'DELETE') {
      await prep(env, 'DELETE FROM generations WHERE id = ?').run(mg[1]);
      return json({ ok: true, deleted: mg[1] });
    }
    if (path === '/api/admin/users' && method === 'GET') {
      const rows = await prep(env, `SELECT u.id, u.email, u.name, u.role, u.created_at, u.blocked, u.can_clone, u.daily_chars, u.signup_ip, u.last_seen_ip, u.last_seen_at,
          (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id AND g.status = 'ok') AS gens
        FROM users u ORDER BY u.created_at DESC LIMIT 500`).all();
      const keyRows = await prep(env, 'SELECT user_id, engine, ok, updated_at FROM user_keys').all();
      const byUser = {};
      for (const r of keyRows) {
        (byUser[r.user_id] = byUser[r.user_id] || {})[r.engine] = { ok: r.ok === null ? null : !!Number(r.ok), updatedAt: r.updated_at };
      }
      /* prepare().all() already returns the row array; the old `.results` read
         made this list empty for everyone, which is why a new account never
         appeared in the admin panel. */
      const list = (rows && rows.results) || rows || [];
      return json({ you: clientIp(req), users: list.map(u => ({
        ...publicUser(u),
        blocked: !!u.blocked,
        createdAt: u.created_at,
        signupIp: u.signup_ip || '',
        lastSeenIp: u.last_seen_ip || '',
        lastSeenAt: u.last_seen_at || '',
        generations: Number(u.gens) || 0,
        keys: byUser[u.id] || {}
      })) });
    }
    let md = m(/^\/api\/admin\/users\/([^/]+)$/);
    if (md && method === 'DELETE') {
      const target = await prep(env, 'SELECT id, email, role FROM users WHERE id = ?').get(md[1]);
      if (!target) return json({ error: 'مستخدم غير موجود' }, 404);
      if (target.role === 'admin') return json({ error: 'مش بنحذف حساب المالك' }, 400);
      await prep(env, 'DELETE FROM sessions WHERE user_id = ?').run(target.id);
      await prep(env, 'DELETE FROM user_keys WHERE user_id = ?').run(target.id);
      await prep(env, 'DELETE FROM generations WHERE user_id = ?').run(target.id);
      await prep(env, 'DELETE FROM clones WHERE user_id = ?').run(target.id);
      await prep(env, 'DELETE FROM ref_audio WHERE user_id = ?').run(target.id);
      await prep(env, 'DELETE FROM users WHERE id = ?').run(target.id);
      return json({ ok: true, deleted: target.email });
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
      const lib = b.isLibrary === undefined ? (v.is_library ? 1 : 0) : (Number(b.isLibrary) ? 1 : 0);
      await prep(env, `UPDATE voices SET name=?, name_ar=?, dialect=?, gender=?, style=?, provider=?, provider_voice_id=?, fallback_provider=?, fallback_voice_id=?, sample_url=?, status=?, sort=?, is_library=? WHERE id=?`)
        .run(b.name ?? v.name, b.nameAr ?? v.name_ar, b.dialect ?? v.dialect, b.gender ?? v.gender, b.style ?? v.style,
          b.provider ?? v.provider, b.providerVoiceId ?? v.provider_voice_id,
          b.fallbackProvider ?? v.fallback_provider, b.fallbackVoiceId ?? v.fallback_voice_id,
          b.sampleUrl ?? v.sample_url, b.status ?? v.status, Number.isFinite(+b.sort) ? +b.sort : v.sort, lib, v.id);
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
    const total = bytes.byteLength;
    const mime = row.mime || 'audio/wav';
    /* iOS Safari only plays media inline when the server honours byte ranges;
       without a 206 it shows a bare "Error" in the player. */
    const base = {
      'content-type': mime,
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=3600',
      'access-control-allow-origin': '*'
    };
    const range = req.headers.get('range') || '';
    const rm = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (rm && (rm[1] || rm[2])) {
      let start = rm[1] ? Number(rm[1]) : total - Number(rm[2]);
      let end = rm[1] && rm[2] ? Number(rm[2]) : total - 1;
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= total) end = total - 1;
      if (start > end) return new Response('range not satisfiable', { status: 416, headers: { 'content-range': `bytes */${total}` } });
      const slice = bytes.slice(start, end + 1);
      return new Response(method === 'HEAD' ? null : slice, {
        status: 206,
        headers: { ...base, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(slice.byteLength) }
      });
    }
    return new Response(method === 'HEAD' ? null : bytes, {
      status: 200,
      headers: { ...base, 'content-length': String(total) }
    });
  }

  return null;
}

const RETENTION_DAYS = 30;

/* 30-day retention: the audio of a generation, the generation row and the
   clone sample are deleted for every user once they are past the window. */
async function purgeOldAudio(env) {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86400000).toISOString();
  const old = await prep(env, 'SELECT id, audio_file FROM generations WHERE created_at < ? LIMIT 500').all(cutoff);
  for (const g of old) {
    if (g.audio_file) await prep(env, 'DELETE FROM audio_files WHERE id = ?').run(g.audio_file);
    await prep(env, 'DELETE FROM generations WHERE id = ?').run(g.id);
  }
  /* a cloned voice and its reference clip stay as long as the voice exists;
     only generated clips expire */
  const keep = await prep(env, "SELECT sample_path FROM clones WHERE sample_path LIKE '/audio/%'").all();
  const keepRows = keep.results || keep || [];
  const keepIds = new Set(keepRows.map(r => String(r.sample_path).split('/').pop()).filter(Boolean));
  const oldFiles = await prep(env, 'SELECT id FROM audio_files WHERE created_at < ?').all(cutoff);
  for (const f of (oldFiles.results || oldFiles || [])) {
    if (keepIds.has(f.id)) continue;
    await prep(env, 'DELETE FROM audio_files WHERE id = ?').run(f.id);
  }
  return { removed: old.length, cutoff };
}

/* Numbers on the public landing come from the library itself, never from copy:
   a count the app cannot back is a count we do not print. */
function arabicDigits(n) {
  return String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}
function fmtNum(n, lang) {
  const s = String(Math.max(0, Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (lang === 'en') return s;
  return s.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]).replace(/,/g, '\u066C');
}
const DIALECT_EN = { eg: 'Egyptian', msa: 'Fusha', sa: 'Saudi', gulf: 'Gulf', ae: 'Emirati', kw: 'Kuwaiti',
  qa: 'Qatari', bh: 'Bahraini', om: 'Omani', lb: 'Lebanese', sy: 'Syrian', jo: 'Jordanian', ps: 'Palestinian',
  iq: 'Iraqi', sham: 'Levantine', ma: 'Moroccan', dz: 'Algerian', tn: 'Tunisian', ly: 'Libyan', sd: 'Sudanese',
  ye: 'Yemeni', mr: 'Mauritanian', en: 'English' };
function joinList(items) {
  const a = items.filter(Boolean);
  if (a.length <= 1) return a[0] || '';
  return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}
async function landingNumbers(env) {
  const row = await prep(env, `SELECT count(DISTINCT dialect) AS d, count(DISTINCT style) AS s
    FROM voices WHERE status = 'active' AND is_library = 1 AND dialect IS NOT NULL AND dialect <> ''`).get();
  const diaRows = await prep(env, `SELECT dialect, count(*) AS c FROM voices
    WHERE status = 'active' AND is_library = 1 AND dialect IS NOT NULL AND dialect <> ''
    GROUP BY dialect ORDER BY c DESC`).all();
  const clones = await getSetting(env, 'clones_per_account', '1');
  const azureOn = String(await getSetting(env, 'azure_enabled', '0')) === '1' && !!env.AZURE_SPEECH_KEY && !!env.AZURE_SPEECH_REGION;
  const dialectList = joinList((diaRows.results || diaRows || []).map(r => DIALECT_EN[r.dialect] || r.dialect));
  return { dialects: Number(row.d) || 0, tones: Number(row.s) || 0, clones: Number(clones) || 1,
    gens: QUOTA_GENS, chars: QUOTA_CHARS, seg: SEGMENT_CHARS, azureOn, dialectList };
}
async function renderLanding(env, html, lang, origin) {
  const n = await landingNumbers(env);
  const dia = fmtNum(n.dialects, lang);
  const tone = fmtNum(n.tones, lang);
  const clones = fmtNum(n.clones, lang);
  const chars = fmtNum(n.chars, lang);
  const seg = fmtNum(n.seg, lang);
  const gens = fmtNum(n.gens, lang);
  const engineNote = n.azureOn
    ? (lang === 'en' ? 'Free to start. Generation runs on Azure neural voices in every dialect.' : 'البدء مجاني، والتوليد على أصوات Azure العصبية بكل لهجة.')
    : (lang === 'en' ? `Free to start, up to ${gens} generations a day with your own Gemini key.` : `البدء مجاني، بحد ${gens} توليدات يومياً بمفتاح Gemini الخاص بك.`);
  const engineJson = n.azureOn
    ? (lang === 'en' ? 'Free to start, generation on Azure neural voices' : 'البدء مجاني، والتوليد على أصوات Azure العصبية')
    : (lang === 'en' ? `Free to start with your own Gemini key, up to ${gens} generations a day` : `البدء مجاني بمفتاح Gemini الخاص بالمستخدم، بحد ${gens} توليدات يومياً`);
  return html
    .replaceAll('{{DIA}}', dia)
    .replaceAll('{{TONE}}', tone)
    .replaceAll('{{CLONES}}', clones)
    .replaceAll('{{CHARS}}', chars)
    .replaceAll('{{SEG}}', seg)
    .replaceAll('{{GENS}}', gens)
    .replaceAll('{{DIALECT_LIST}}', n.dialectList)
    .replaceAll('__ORIGIN__', origin || '')
    .replaceAll('{{ENGINE_NOTE}}', engineNote)
    .replaceAll('{{ENGINE_JSON}}', engineJson);
}

/* last answer from the engine's /health, shared by the probe route */
let engineProbe = { at: 0, up: false };

export default {
  async scheduled(event, env, ctx) {
    await ready(env);
    const res = await purgeOldAudio(env);
    console.log('retention purge', JSON.stringify(res));
    /* every five minutes: keep a record of whether the engine answered, so a
       down tunnel is visible as a state and not discovered by a user */
    try {
      const base = String((await getSetting(env, 'tts_url', '')) || env.SAWTI_TTS_URL || '').replace(/\/+$/, '');
      let up = false;
      if (base) {
        try {
          const r = await fetch(base + '/health', { signal: AbortSignal.timeout(6000) });
          up = r.ok;
        } catch { up = false; }
      }
      await setSetting(env, 'engine_state', JSON.stringify({ up, at: Date.now() }));
    } catch (e) { console.log('engine probe failed', String(e.message || e)); }
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio/') || url.pathname === '/privacy' || url.pathname === '/terms' || url.pathname === '/studio' || url.pathname === '/studio/') {
        await ready(env);
        if (url.pathname.startsWith('/api/')) {
          try {
            const live = await getSetting(env, 'tts_url', '');
            const az = await getSetting(env, 'azure_enabled', '0');
            env = { ...env, AZURE_TTS_ENABLED: az };
            if (live) env = { ...env, SAWTI_TTS_URL: live };
          } catch { /* keep the configured secret */ }
        }
        const res = await route(env, req);
        if (res) return await localizeResponse(res, req);
        return json({ error: 'مسار غير معروف' }, 404);
      }
    } catch (e) {
      /* never show a stack, a driver message or a token to a user */
      console.log('unhandled', String((e && e.message) || e));
      const msg = 'حدث خطأ غير متوقع. جرّب تاني بعد لحظات.';
      return json({ error: localizeError(msg, req) }, 500);
    }
    if (env.ASSETS) {
      /* Public pages and crawler files are matched before the catch-all, so a
         crawler asking for XML gets XML and never the app shell. */
      const STATIC_ROUTES = {
        '/': '/landing.html',
        '/en': '/landing-en.html',
        '/landing': '/landing.html',
        '/sitemap.xml': '/sitemap.xml',
        '/robots.txt': '/robots.txt',
        '/llms.txt': '/llms.txt',
        '/og-image.png': '/og-image.png'
      };
      const target = STATIC_ROUTES[url.pathname];
      if (target) {
        /* the landings are held behind a setting until the owner says go */
        const isLanding = target === '/landing.html' || target === '/landing-en.html';
        if (isLanding && String(await getSetting(env, 'landing_mode', '0')) !== '1') {
          const shell = await env.ASSETS.fetch(new Request(new URL('/studio', url.origin).toString(), { method: 'GET', headers: req.headers }));
          return new Response(shell.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
        }
        const asset = await env.ASSETS.fetch(new Request(new URL(target, url.origin).toString(), { method: 'GET', headers: req.headers }));
        const origin = 'https://' + url.host;
        if (isLanding) {
          const html = await renderLanding(env, await asset.text(), target === '/landing-en.html' ? 'en' : 'ar', origin);
          return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
        }
        if (target === '/llms.txt' || target === '/sitemap.xml' || target === '/robots.txt') {
          const body = await renderLanding(env, await asset.text(), 'en', origin);
          const ct = target === '/sitemap.xml' ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8';
          return new Response(body, { status: 200, headers: { 'content-type': ct, 'cache-control': 'no-cache' } });
        }
        const out = new Response(asset.body, asset);
        if (!target.match(/\.(png|xml|txt)$/)) out.headers.set('cache-control', 'no-cache');
        return out;
      }
      const res = await env.ASSETS.fetch(req);
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/html')) {
        const html = (await res.text()).replaceAll('__ORIGIN__', 'https://' + url.host);
        const out = new Response(html, res);
        out.headers.set('cache-control', 'no-cache');
        return out;
      }
      return res;
    }
    return new Response('Not found', { status: 404 });
  }
};
