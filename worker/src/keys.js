/* Per-user engine keys.

   A user brings their own key for Gemini, ElevenLabs or MiniMax. The key is
   sealed with AES-256-GCM under the Worker secret KEK before it touches the
   database, is never returned to a browser after saving, and is never logged.
   The plaintext exists only inside a request that is calling the provider. */

import { prepare as prep, now } from './db.js';

export const ENGINES = ['gemini', 'elevenlabs', 'minimax'];

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(String(str || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function kek(env) {
  const raw = String(env.KEK || '').trim();
  if (!raw) { const e = new Error('KEK غير مضبوط على الخادم'); e.code = 'kek_missing'; throw e; }
  const bytes = unb64(raw);
  if (bytes.length !== 32) { const e = new Error('KEK غير صالح'); e.code = 'kek_bad'; throw e; }
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(env, plain) {
  const key = await kek(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(plain)));
  return { enc: b64(new Uint8Array(ct)), iv: b64(iv) };
}

export async function open(env, enc, iv) {
  const key = await kek(env);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(enc));
  return new TextDecoder().decode(pt);
}

/* Rows for one account. `ownerId` is a user id, or "email:<address>" for a key
   added before that person had an account. */
export async function listKeys(env, ownerId) {
  const rows = await prep(env, 'SELECT engine, ok, last_error, tested_at, updated_at FROM user_keys WHERE user_id = ?').all(ownerId);
  const byEngine = {};
  for (const r of rows) byEngine[r.engine] = r;
  return ENGINES.map(engine => {
    const r = byEngine[engine];
    return {
      engine,
      exists: !!r,
      ok: r ? (r.ok === null ? null : !!Number(r.ok)) : null,
      lastError: r ? r.last_error || '' : '',
      testedAt: r ? r.tested_at || '' : '',
      updatedAt: r ? r.updated_at || '' : ''
    };
  });
}

export async function keyring(env, ownerId) {
  const out = { gemini: '', elevenlabs: '', minimax: '' };
  if (!ownerId) return out;
  const rows = await prep(env, 'SELECT engine, enc, iv FROM user_keys WHERE user_id = ?').all(ownerId);
  for (const r of rows) {
    if (!ENGINES.includes(r.engine)) continue;
    try { out[r.engine] = await open(env, r.enc, r.iv); } catch { out[r.engine] = ''; }
  }
  return out;
}

export async function saveKey(env, ownerId, engine, plainKey) {
  const { enc, iv } = await seal(env, plainKey);
  await prep(env, `INSERT INTO user_keys(user_id,engine,enc,iv,ok,last_error,tested_at,updated_at)
              VALUES(?,?,?,?,NULL,'','',?)
              ON CONFLICT(user_id,engine) DO UPDATE SET enc=excluded.enc, iv=excluded.iv, ok=NULL, last_error='', tested_at='', updated_at=excluded.updated_at`)
    .run(ownerId, engine, enc, iv, now());
}

export async function markTest(env, ownerId, engine, ok, error) {
  await prep(env, 'UPDATE user_keys SET ok = ?, last_error = ?, tested_at = ? WHERE user_id = ? AND engine = ?')
    .run(ok ? 1 : 0, String(error || '').slice(0, 300), now(), ownerId, engine);
}

export async function deleteKey(env, ownerId, engine) {
  await prep(env, 'DELETE FROM user_keys WHERE user_id = ? AND engine = ?').run(ownerId, engine);
}

/* A cheap, real call that proves the key is accepted by the provider. */
export async function testKey(engine, key) {
  const k = String(key || '').trim();
  if (!k) return { ok: false, status: 0, detail: 'المفتاح فارغ' };
  try {
    if (engine === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=50', {
        headers: { 'x-goog-api-key': k }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, status: res.status, detail: String(data?.error?.message || `HTTP ${res.status}`).slice(0, 240) };
      const ids = (data?.models || []).map(m => String(m.name || ''));
      const tts = ids.some(id => /tts/i.test(id));
      return { ok: true, status: res.status, detail: tts ? 'المفتاح يعمل ومعه موديل TTS' : 'المفتاح يعمل', models: ids.length, tts };
    }
    if (engine === 'elevenlabs') {
      const res = await fetch('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': k } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, status: res.status, detail: String(data?.detail?.message || data?.detail || `HTTP ${res.status}`).slice(0, 240) };
      const sub = data?.subscription || {};
      return { ok: true, status: res.status, detail: sub.tier ? `الخطة: ${sub.tier}` : 'المفتاح يعمل' };
    }
    if (engine === 'minimax') {
      const res = await fetch('https://api.minimax.io/v1/t2a_v2', {
        method: 'POST',
        headers: { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'speech-2.8-hd', text: 'ا', stream: false, voice_setting: { voice_id: 'male-qn-qingse' }, audio_setting: { format: 'mp3', sample_rate: 32000 } })
      });
      const data = await res.json().catch(() => ({}));
      const code = data?.base_resp?.status_code;
      if (res.status === 401 || code === 1004 || code === 1008 || code === 2049) {
        return { ok: false, status: res.status, detail: String(data?.base_resp?.status_msg || `HTTP ${res.status}`).slice(0, 240) };
      }
      if (res.ok && (code === 0 || code === undefined)) return { ok: true, status: res.status, detail: 'المفتاح يعمل' };
      return { ok: false, status: res.status, detail: String(data?.base_resp?.status_msg || `HTTP ${res.status}`).slice(0, 240) };
    }
    return { ok: false, status: 0, detail: 'محرك غير معروف' };
  } catch (e) {
    return { ok: false, status: 0, detail: String(e.message || e).slice(0, 240) };
  }
}

/* Shape a key for a form: no whitespace, no accidental quotes. */
export function cleanKey(raw) {
  return String(raw || '').trim().replace(/^['"]|['"]$/g, '').replace(/\s+/g, '');
}
