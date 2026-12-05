const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { createStore } = require('./store');

const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/sawti' : path.join(__dirname, '..', 'data'));
try {
  fs.mkdirSync(path.join(DATA_DIR, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'samples'), { recursive: true });
} catch (e) {
  console.warn('[sawti] data dir not writable:', e.message);
}

const store = createStore({
  sqlitePath: path.join(DATA_DIR, 'sawti.db'),
  databaseUrl: process.env.DATABASE_URL || ''
});

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    daily_chars INTEGER NOT NULL DEFAULT 3000,
    can_clone INTEGER NOT NULL DEFAULT 1,
    blocked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS voices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    dialect TEXT NOT NULL DEFAULT 'msa',
    gender TEXT NOT NULL DEFAULT 'male',
    style TEXT DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'demo',
    provider_voice_id TEXT NOT NULL,
    sample_url TEXT DEFAULT '',
    is_library INTEGER NOT NULL DEFAULT 1,
    owner_id TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    sort INTEGER NOT NULL DEFAULT 100,
    fallback_provider TEXT DEFAULT '',
    fallback_voice_id TEXT DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tones (
    id TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    description TEXT DEFAULT '',
    stability REAL NOT NULL DEFAULT 0.5,
    style REAL NOT NULL DEFAULT 0.4,
    speed REAL NOT NULL DEFAULT 1.0,
    pitch REAL NOT NULL DEFAULT 1.0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clones (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    voice_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    provider_voice_id TEXT NOT NULL,
    sample_path TEXT DEFAULT '',
    sample_seconds REAL DEFAULT 0,
    consent_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS generations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    voice_id TEXT,
    voice_name TEXT,
    text TEXT NOT NULL,
    chars INTEGER NOT NULL,
    tone_id TEXT,
    provider TEXT NOT NULL,
    audio_file TEXT,
    status TEXT NOT NULL,
    error TEXT,
    ms INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audio_files (
    id TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_generations_user ON generations(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`
];

function id(prefix) {
  return prefix + '_' + crypto.randomBytes(9).toString('base64url');
}
function now() { return new Date().toISOString(); }

async function init() {
  if (store.mode === 'sqlite') await store.exec('PRAGMA journal_mode = WAL;');
  for (const stmt of SCHEMA) await store.exec(stmt);
  if (store.mode === 'sqlite') {
    // older databases: add the fallback columns if they are missing
    const cols = (await store.prepare('PRAGMA table_info(voices)').all()).map(c => c.name);
    if (!cols.includes('fallback_provider')) await store.exec("ALTER TABLE voices ADD COLUMN fallback_provider TEXT DEFAULT ''");
    if (!cols.includes('fallback_voice_id')) await store.exec("ALTER TABLE voices ADD COLUMN fallback_voice_id TEXT DEFAULT ''");
  }
}

async function getSetting(key, fallback = null) {
  const row = await store.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
async function setSetting(key, value) {
  await store.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, String(value));
}

async function seed() {
  const toneCount = await store.prepare('SELECT COUNT(*) c FROM tones').get();
  if (!Number(toneCount.c)) {
    const tones = [
      ['راوي وثائقي', 'هادئ ورزين، مناسب للأفلام الوثائقية والسرد التاريخي', 0.62, 0.35, 0.95, 0.95],
      ['إعلاني حماسي', 'سريع وحيوي، مناسب للإعلانات القصيرة', 0.4, 0.75, 1.1, 1.03],
      ['بودكاست قريب', 'طبيعي ودافئ كأنك تتحدث لصديق', 0.55, 0.45, 1.0, 1.0],
      ['درامي عاطفي', 'انفعال عالٍ وإيقاع متدرج للمشاهد الدرامية', 0.35, 0.85, 0.92, 0.97],
      ['أخبار رسمي', 'محايد وواضح، نطق دقيق للأسماء والأرقام', 0.75, 0.2, 1.02, 1.0],
      ['كارتوني مرح', 'خفيف ومرح للأطفال والمحتوى الترفيهي', 0.3, 0.8, 1.08, 1.12]
    ];
    for (const [n, d, st, sy, sp, pi] of tones) {
      await store.prepare('INSERT INTO tones(id,name_ar,description,stability,style,speed,pitch,created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(id('tone'), n, d, st, sy, sp, pi, now());
    }
  }
  const voiceCount = await store.prepare('SELECT COUNT(*) c FROM voices WHERE is_library = 1').get();
  if (!Number(voiceCount.c)) {
    const seedVoices = require('./seed-voices.json');
    for (const v of seedVoices) {
      await store.prepare(`INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,sample_url,is_library,status,sort,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,1,'active',?,?)`)
        .run(id('v'), v.name, v.name_ar, v.dialect, v.gender, v.style || '', v.provider || 'demo', v.provider_voice_id, v.sample_url || '', v.sort || 100, now());
    }
  }
  if (!(await getSetting('engine'))) await setSetting('engine', process.env.ENGINE || 'demo');
}

module.exports = { store, id, now, getSetting, setSetting, seed, init, DATA_DIR };
