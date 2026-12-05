/* Storage for the Cloudflare Worker build: Neon over HTTP, same schema as the Node app. */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user', daily_chars INTEGER NOT NULL DEFAULT 3000,
    can_clone INTEGER NOT NULL DEFAULT 1, blocked INTEGER NOT NULL DEFAULT 0, lang TEXT NOT NULL DEFAULT 'ar', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS voices (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT NOT NULL, dialect TEXT NOT NULL DEFAULT 'msa',
    gender TEXT NOT NULL DEFAULT 'male', style TEXT DEFAULT '', provider TEXT NOT NULL DEFAULT 'demo',
    provider_voice_id TEXT NOT NULL, sample_url TEXT DEFAULT '', is_library INTEGER NOT NULL DEFAULT 1,
    owner_id TEXT, status TEXT NOT NULL DEFAULT 'active', sort INTEGER NOT NULL DEFAULT 100,
    fallback_provider TEXT DEFAULT '', fallback_voice_id TEXT DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tones (
    id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT DEFAULT '', description TEXT DEFAULT '', description_en TEXT DEFAULT '', stability REAL NOT NULL DEFAULT 0.5,
    style REAL NOT NULL DEFAULT 0.4, speed REAL NOT NULL DEFAULT 1.0, pitch REAL NOT NULL DEFAULT 1.0,
    created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ref_audio (
    user_id TEXT PRIMARY KEY, mime TEXT NOT NULL DEFAULT '', b64 TEXT NOT NULL, seconds REAL DEFAULT 0, created_at TEXT NOT NULL)`,

  `CREATE TABLE IF NOT EXISTS voice_previews (
     voice_id text PRIMARY KEY,
     audio_id text NOT NULL,
     created_at text NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS clones (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, voice_id TEXT NOT NULL, provider TEXT NOT NULL,
    provider_voice_id TEXT NOT NULL, sample_path TEXT DEFAULT '', sample_seconds REAL DEFAULT 0,
    consent_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS generations (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, voice_id TEXT, voice_name TEXT, text TEXT NOT NULL,
    chars INTEGER NOT NULL, tone_id TEXT, provider TEXT NOT NULL, audio_file TEXT, status TEXT NOT NULL,
    error TEXT, ms INTEGER DEFAULT 0, tags TEXT DEFAULT '[]', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS audio_files (
    id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS user_keys (
    user_id TEXT NOT NULL, engine TEXT NOT NULL, enc TEXT NOT NULL, iv TEXT NOT NULL,
    ok INTEGER, last_error TEXT, tested_at TEXT, updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, engine))`,
  `CREATE INDEX IF NOT EXISTS idx_generations_user ON generations(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`
];

function dbUrl(env) {
  return env.DATABASE_URL || '';
}

export async function q(env, query, params = []) {
  const conn = dbUrl(env);
  if (!conn) throw new Error('DATABASE_URL غير مضبوط');
  const parsed = new URL(conn);
  const origin = `https://${parsed.host}`;
  const res = await fetch(`${origin}/sql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'neon-connection-string': conn },
    body: JSON.stringify({ query, params })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.message || data.error || `db error ${res.status}`);
  return data;
}

/* Same calling style as the Node store: prepare(sql).get/all/run with ? placeholders. */
export function prepare(env, sql) {
  let i = 0;
  const text = String(sql).replace(/\?/g, () => '$' + (++i));
  return {
    get: (...p) => q(env, text, p).then(r => r.rows[0]),
    all: (...p) => q(env, text, p).then(r => r.rows),
    run: (...p) => q(env, text, p).then(r => ({ changes: r.rowCount }))
  };
}

export function id(prefix) {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return prefix + '_' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function now() { return new Date().toISOString(); }

let readyPromise = null;
const SCHEMA_VERSION = 'v6';

/* The Workers free plan allows 50 subrequests per invocation, and every Neon
   statement is one subrequest. Schema work therefore runs once, guarded by a
   version row, instead of on every cold start. */
const ALTERS = [
  "ALTER TABLE generations ADD COLUMN IF NOT EXISTS tags TEXT DEFAULT '[]'",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS lang TEXT NOT NULL DEFAULT 'ar'",
  "ALTER TABLE tones ADD COLUMN IF NOT EXISTS name_en TEXT DEFAULT ''",
  "ALTER TABLE tones ADD COLUMN IF NOT EXISTS description_en TEXT DEFAULT ''",
  "ALTER TABLE voices ADD COLUMN IF NOT EXISTS gemini_voice_id TEXT DEFAULT ''",
  "ALTER TABLE voices ADD COLUMN IF NOT EXISTS eleven_voice_id TEXT DEFAULT ''",
  "ALTER TABLE voices ADD COLUMN IF NOT EXISTS minimax_voice_id TEXT DEFAULT ''",
  "ALTER TABLE voices ADD COLUMN IF NOT EXISTS style_en TEXT DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_ip TEXT DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_ip TEXT DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TEXT DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS key_onboarded INTEGER NOT NULL DEFAULT 0",
  /* one clone per account is a product rule for users, not a schema rule: the
     owner adds as many voices as he likes, so the unique index has to go */
  "ALTER TABLE clones DROP CONSTRAINT IF EXISTS clones_user_id_key"
];

const VOICE_MAP_SQL = `UPDATE voices AS v SET gemini_voice_id = m.g, style_en = COALESCE(NULLIF(v.style_en, ''), m.s)
  FROM (VALUES ('Youssef','Orus','Strong documentary'),('Malek','Puck','Fast commercial'),('Rami','Schedar','Calm podcast'),
    ('Layla','Sulafat','Warm storytelling'),('Faisal','Charon','Dignified narrator'),('Nour','Kore','Formal news'),
    ('Sami','Fenrir','Emotional drama'),('Huda','Leda','Kids storytelling'),('Omar','Alnilam','Strong documentary'),
    ('Zainab','Aoede','Close podcast'),('Kareem','Rasalgethi','Standard Arabic narrator'),('Salma','Callirrhoe','Calm standard Arabic'))
  AS m(n, g, s)
  WHERE v.is_library = 1 AND v.name = m.n AND COALESCE(v.gemini_voice_id, '') = ''`;

export function ready(env) {
  const key = dbUrl(env);
  if (readyPromise && readyPromise.key === key) return readyPromise.promise;
  const promise = (async () => {
    const version = await getSetting(env, 'schema_version', '');
    if (version !== SCHEMA_VERSION) {
      for (const stmt of SCHEMA) await q(env, stmt, []);
      for (const stmt of ALTERS) await q(env, stmt, []);
      await q(env, VOICE_MAP_SQL, []);
      await setSetting(env, 'schema_version', SCHEMA_VERSION);
    }
    await seed(env);
  })().catch(err => { readyPromise = null; throw err; });
  readyPromise = { key, promise };
  return promise;
}

export async function getSetting(env, key, fallback = null) {
  const row = await prepare(env, 'SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
export async function setSetting(env, key, value) {
  await prepare(env, 'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, String(value));
}

async function seed(env) {
  if ((await getSetting(env, 'seeded', '')) === '1') return;
  const tones = await prepare(env, 'SELECT COUNT(*) c FROM tones').get();
  if (!Number(tones.c)) {
    const rows = [
      ['راوي وثائقي', 'Documentary narrator', 'هادئ ورزين، مناسب للأفلام الوثائقية والسرد التاريخي', 'Calm and steady, made for documentaries and historical narration', 0.62, 0.35, 0.95, 0.95],
      ['إعلاني حماسي', 'Upbeat ad', 'سريع وحيوي، مناسب للإعلانات القصيرة', 'Fast and lively, made for short ads', 0.4, 0.75, 1.1, 1.03],
      ['بودكاست قريب', 'Close podcast', 'طبيعي ودافئ كأنك تتحدث لصديق', 'Natural and warm, like talking to a friend', 0.55, 0.45, 1.0, 1.0],
      ['درامي عاطفي', 'Emotional drama', 'انفعال عالٍ وإيقاع متدرج للمشاهد الدرامية', 'High emotion and a building pace for dramatic scenes', 0.35, 0.85, 0.92, 0.97],
      ['أخبار رسمي', 'Formal news', 'محايد وواضح، نطق دقيق للأسماء والأرقام', 'Neutral and clear, precise on names and numbers', 0.75, 0.2, 1.02, 1.0],
      ['كارتوني مرح', 'Playful cartoon', 'خفيف ومرح للأطفال والمحتوى الترفيهي', 'Light and playful for kids and entertainment', 0.3, 0.8, 1.08, 1.12]
    ];
    for (const [n, ne, d, de, st, sy, sp, pi] of rows) {
      await prepare(env, 'INSERT INTO tones(id,name_ar,name_en,description,description_en,stability,style,speed,pitch,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(id('tone'), n, ne, d, de, st, sy, sp, pi, now());
    }
  }
  const voices = await prepare(env, 'SELECT COUNT(*) c FROM voices WHERE is_library = 1').get();
  if (!Number(voices.c)) {
    const list = [...(await import('./seed-voices.js')).default, ...(await import('./seed-voices-ar.js')).default];
    for (const v of list) {
      await prepare(env, `INSERT INTO voices(id,name,name_ar,dialect,gender,style,provider,provider_voice_id,sample_url,is_library,status,sort,gemini_voice_id,style_en,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,1,'active',?,?,?,?)`)
        .run(id('v'), v.name, v.name_ar, v.dialect, v.gender, v.style || '', v.provider || 'demo', v.provider_voice_id, v.sample_url || '', v.sort || 100, v.gemini_voice_id || '', v.style_en || '', now());
    }
  }
  if (!(await getSetting(env, 'engine'))) await setSetting(env, 'engine', env.ENGINE || 'demo');
  await setSetting(env, 'seeded', '1');
}
