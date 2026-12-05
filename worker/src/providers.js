/* Voice engines for the Worker build: demo, Gemini TTS, ElevenLabs, MiniMax.
   Same behaviour as src/providers.js in the Node app, without Node buffers. */

import { deliveryFor } from './tags.js';

export function bytesToB64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}
export function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function ascii(bytes, start, len) {
  let s = '';
  for (let i = start; i < start + len; i++) s += String.fromCharCode(bytes[i]);
  return s;
}
function writeAscii(bytes, offset, text) {
  for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
}

export function demoWav(text, opts = {}) {
  const sampleRate = 24000;
  const chars = Math.max(1, [...String(text || '')].length);
  const seconds = Math.min(60, Math.max(1.2, chars * 0.055));
  const n = Math.floor(sampleRate * seconds);
  const buf = new Uint8Array(44 + n * 2);
  const dv = new DataView(buf.buffer);
  writeAscii(buf, 0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); writeAscii(buf, 8, 'WAVE');
  writeAscii(buf, 12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  writeAscii(buf, 36, 'data'); dv.setUint32(40, n * 2, true);
  const female = opts.gender === 'female';
  const base = (female ? 205 : 118) * (opts.pitch || 1);
  const speed = opts.speed || 1;
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const wordCount = Math.max(1, words.length);
  const perWord = seconds / wordCount;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const w = Math.min(wordCount - 1, Math.floor(t / perWord));
    const local = (t - w * perWord) / perWord;
    const syllable = Math.sin(Math.PI * Math.min(1, local * 2.2)) * Math.exp(-local * 1.6);
    const f0 = base * (1 + 0.06 * Math.sin(w * 1.7) + 0.02 * Math.sin(t * 2 * Math.PI * 0.7));
    const s = 0.55 * Math.sin(2 * Math.PI * f0 * t)
      + 0.25 * Math.sin(2 * Math.PI * f0 * 2.02 * t)
      + 0.12 * Math.sin(2 * Math.PI * f0 * 3.1 * t);
    const v = s * syllable * 0.32 * (0.85 + 0.15 * Math.sin(t * 2 * Math.PI * 0.3 * speed));
    dv.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(v * 32767))), true);
  }
  return { bytes: buf, contentType: 'audio/wav' };
}

function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const out = new Uint8Array(44 + pcm.length);
  const dv = new DataView(out.buffer);
  writeAscii(out, 0, 'RIFF'); dv.setUint32(4, 36 + pcm.length, true); writeAscii(out, 8, 'WAVE');
  writeAscii(out, 12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, channels, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * channels * bits / 8, true);
  dv.setUint16(32, channels * bits / 8, true); dv.setUint16(34, bits, true);
  writeAscii(out, 36, 'data'); dv.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

export function keys(env) {
  return {
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '',
    elevenlabs: env.ELEVENLABS_API_KEY || '',
    minimax: env.MINIMAX_API_KEY || ''
  };
}
export function readiness(env) {
  const k = keys(env);
  return {
    demo: { ready: true, label: 'المحرك التجريبي (بدون صوت بشري)' },
    gemini: { ready: !!k.gemini, label: 'Gemini TTS — أصوات مكتبة، بدون استنساخ' },
    elevenlabs: { ready: !!k.elevenlabs, label: 'ElevenLabs — استنساخ فوري + 32 لغة' },
    minimax: { ready: !!k.minimax, label: 'MiniMax — استنساخ سريع + عربية' }
  };
}

async function geminiTts(env, { voice, text, tone, tag }) {
  const model = env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(keys(env).gemini)}`;
  const style = tag ? `اقرأ بأداء ${tag.nameAr} (${tag.hint}). `
    : tone ? `أداء ${tone.name_ar}: ${tone.description}. ` : '';
  const body = {
    contents: [{ role: 'user', parts: [{ text: style + text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.provider_voice_id } } }
    }
  };
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Gemini TTS error ${res.status}`);
  const part = (data?.candidates?.[0]?.content?.parts || []).find(p => p.inlineData || p.inline_data);
  const inline = part?.inlineData || part?.inline_data;
  if (!inline?.data) throw new Error('لم يرجع المحرك أي صوت');
  const mime = inline.mimeType || inline.mime_type || 'audio/L16;rate=24000';
  const rate = Number((mime.match(/rate=(\d+)/) || [])[1] || 24000);
  return { bytes: pcmToWav(b64ToBytes(inline.data), rate), contentType: 'audio/wav' };
}

const ELEVEN_BASE = 'https://api.elevenlabs.io/v1';

async function elevenClone(env, { bytes, filename, name }) {
  const form = new FormData();
  form.append('name', name);
  form.append('files', new Blob([bytes], { type: 'audio/wav' }), filename || 'sample.wav');
  const res = await fetch(`${ELEVEN_BASE}/voices/add`, { method: 'POST', headers: { 'xi-api-key': keys(env).elevenlabs }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail?.message || data?.detail || `ElevenLabs clone error ${res.status}`);
  if (!data.voice_id) throw new Error('لم يرجع المحرك معرّف صوت');
  return { providerVoiceId: data.voice_id };
}

async function elevenTts(env, { voiceId, text, tone, tag, delivery }) {
  const model = env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2';
  const d = delivery || deliveryFor(tag, tone);
  const supportsAudioTags = /v3/i.test(model);
  const spoken = tag && supportsAudioTags ? `[${tag.elTag}] ${text}` : text;
  const body = {
    text: spoken, model_id: model,
    voice_settings: {
      stability: d.stability,
      similarity_boost: 0.8,
      style: d.style,
      use_speaker_boost: true,
      speed: d.speed
    }
  };
  const res = await fetch(`${ELEVEN_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': keys(env).elevenlabs, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`ElevenLabs TTS ${res.status}: ${t.slice(0, 200)}`);
  }
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

const MINIMAX_BASE = 'https://api.minimax.io/v1';

async function minimaxUpload(env, { bytes, filename }) {
  const form = new FormData();
  form.append('purpose', 'voice_clone');
  form.append('file', new Blob([bytes], { type: 'audio/wav' }), filename || 'sample.wav');
  const res = await fetch(`${MINIMAX_BASE}/files/upload`, { method: 'POST', headers: { Authorization: `Bearer ${keys(env).minimax}` }, body: form });
  const data = await res.json().catch(() => ({}));
  const fileId = data?.file?.file_id ?? data?.file_id;
  if (!res.ok || !fileId) throw new Error(data?.base_resp?.status_msg || `MiniMax upload error ${res.status}`);
  return fileId;
}

async function minimaxClone(env, { bytes, filename, name }) {
  const fileId = await minimaxUpload(env, { bytes, filename });
  const voiceId = 'sawti' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const res = await fetch(`${MINIMAX_BASE}/voice_clone`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${keys(env).minimax}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId, voice_id: voiceId, model: 'speech-2.8-hd' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    throw new Error(data?.base_resp?.status_msg || `MiniMax clone error ${res.status}`);
  }
  return { providerVoiceId: voiceId };
}

async function minimaxTts(env, { voiceId, text, tone, tag, delivery }) {
  const d = delivery || deliveryFor(tag, tone);
  const voiceSetting = {
    voice_id: voiceId,
    speed: Math.min(2, Math.max(0.5, d.speed)),
    vol: 1,
    pitch: Math.round((d.pitch - 1) * 12)
  };
  if (tag && tag.emotion) voiceSetting.emotion = tag.emotion;
  const body = {
    model: env.MINIMAX_TTS_MODEL || 'speech-2.8-hd',
    text, stream: false, language_boost: 'Arabic',
    voice_setting: voiceSetting,
    audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
  };
  const res = await fetch(`${MINIMAX_BASE}/t2a_v2`, {
    method: 'POST', headers: { Authorization: `Bearer ${keys(env).minimax}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    throw new Error(data?.base_resp?.status_msg || `MiniMax TTS error ${res.status}`);
  }
  const hex = data?.data?.audio;
  if (!hex) throw new Error('لم يرجع المحرك أي صوت');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return { bytes, contentType: 'audio/mpeg' };
}

async function synthesize(env, { voice, text, tone, tag }) {
  const provider = voice.provider || 'demo';
  const delivery = deliveryFor(tag, tone);
  if (provider === 'demo') return demoWav(text, { gender: voice.gender, speed: delivery.speed, pitch: delivery.pitch });
  if (provider === 'gemini') return geminiTts(env, { voice, text, tone, tag, delivery });
  if (provider === 'elevenlabs') return elevenTts(env, { voiceId: voice.provider_voice_id, text, tone, tag, delivery });
  if (provider === 'minimax') return minimaxTts(env, { voiceId: voice.provider_voice_id, text, tone, tag, delivery });
  throw new Error('محرك غير معروف للصوت: ' + provider);
}

export async function cloneVoice(env, { bytes, filename, name, engine }) {
  if (engine === 'elevenlabs') return { provider: 'elevenlabs', ...(await elevenClone(env, { bytes, filename, name })) };
  if (engine === 'minimax') return { provider: 'minimax', ...(await minimaxClone(env, { bytes, filename, name })) };
  if (engine === 'demo') return { provider: 'demo', providerVoiceId: 'demo-clone-' + Date.now().toString(36) };
  throw new Error(`الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. المحرك الحالي: ${engine}`);
}

export function engineOrder(env) {
  const k = keys(env);
  const def = String(env.DEFAULT_ENGINE || 'elevenlabs').toLowerCase();
  const rest = ['elevenlabs', 'minimax', 'gemini'].filter(e => e !== def);
  return [def, ...rest].filter(e => !!k[e]);
}
export function defaultEngine(env) {
  return engineOrder(env)[0] || 'demo';
}
function voiceIdFor(env, voice, engine) {
  if (engine === 'demo') return voice.provider_voice_id;
  const own = String(voice.provider_voice_id || '');
  if (voice.provider === engine && own && !own.startsWith('demo-')) return own;
  if (voice.fallback_provider === engine && voice.fallback_voice_id) return voice.fallback_voice_id;
  const envKey = engine === 'elevenlabs' ? 'ELEVENLABS_DEFAULT_VOICE_ID'
    : engine === 'minimax' ? 'MINIMAX_DEFAULT_VOICE_ID' : 'GEMINI_DEFAULT_VOICE_ID';
  return env[envKey] || '';
}

/* Plan: the voice's own engine first (when it has a key), then the configured
   order with ElevenLabs first by default, then the other engine as fallback.
   The demo tone engine is used only when no key is configured at all, so a real
   key never silently turns into a tone, and a failure with keys returns an error. */
export function enginePlan(env, voice) {
  const k = keys(env);
  const plan = [];
  if (voice.provider && voice.provider !== 'demo' && k[voice.provider]) plan.push(voice.provider);
  for (const e of engineOrder(env)) if (!plan.includes(e)) plan.push(e);
  if (!plan.length) plan.push('demo');
  return plan;
}

function concatBytes(list) {
  const total = list.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const b of list) { out.set(b, off); off += b.length; }
  return out;
}

function wavParts(bytes) {
  if (!bytes || bytes.length < 44) return null;
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'RIFF') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    const size = dv.getUint32(off + 4, true);
    if (id === 'fmt ') fmt = bytes.subarray(off + 8, off + 8 + size);
    if (id === 'data') { data = bytes.subarray(off + 8, Math.min(bytes.length, off + 8 + size)); break; }
    off += 8 + size + (size % 2);
  }
  return fmt && data ? { fmt, data } : null;
}

/* One WAV from several tagged segments: same format, PCM joined in order. */
export function mergeWav(list) {
  const parts = list.map(wavParts);
  if (parts.some(p => !p)) return null;
  const fmt = parts[0].fmt;
  const pcm = concatBytes(parts.map(p => p.data));
  const out = new Uint8Array(44 - 16 + fmt.length + 8 + pcm.length);
  const dv = new DataView(out.buffer);
  const put = (o, t) => { for (let i = 0; i < t.length; i++) out[o + i] = t.charCodeAt(i); };
  put(0, 'RIFF'); dv.setUint32(4, out.length - 8, true); put(8, 'WAVE');
  put(12, 'fmt '); dv.setUint32(16, fmt.length, true); out.set(fmt, 20);
  const dataAt = 20 + fmt.length;
  put(dataAt, 'data'); dv.setUint32(dataAt + 4, pcm.length, true); out.set(pcm, dataAt + 8);
  return out;
}

export async function synthesizeTagged(env, { voice, segments, tone }) {
  const attempts = [];
  const parts = (segments && segments.length ? segments : [{ text: '', tag: null }]).filter(p => String(p.text || '').trim());
  if (!parts.length) throw new Error('لا يوجد نص للتوليد');
  for (const engine of enginePlan(env, voice)) {
    const providerVoiceId = voiceIdFor(env, voice, engine);
    if (engine !== 'demo' && !providerVoiceId) {
      attempts.push({ provider: engine, error: 'لا يوجد معرّف صوت لهذا المحرك (اضبطه من لوحة التحكم أو عبر متغير البيئة)' });
      continue;
    }
    try {
      const rendered = [];
      for (const part of parts) {
        rendered.push(await synthesize(env, {
          voice: { ...voice, provider: engine, provider_voice_id: providerVoiceId },
          text: part.text, tone, tag: part.tag
        }));
      }
      const contentType = rendered[0].contentType;
      if (rendered.every(r => r.contentType === contentType)) {
        const bytes = contentType.includes('wav')
          ? mergeWav(rendered.map(r => r.bytes))
          : concatBytes(rendered.map(r => r.bytes));
        if (bytes) return { bytes, contentType, provider: engine, attempts, segments: parts.length };
      }
      /* Mixed containers from one engine should not happen; render in one pass
         with the first tag rather than serving a broken file. */
      const whole = await synthesize(env, {
        voice: { ...voice, provider: engine, provider_voice_id: providerVoiceId },
        text: parts.map(p => p.text).join(''), tone, tag: parts.find(p => p.tag)?.tag || null
      });
      return { ...whole, provider: engine, attempts, segments: 1, mixed: true };
    } catch (e) {
      attempts.push({ provider: engine, error: String(e.message).slice(0, 240) });
    }
  }
  const err = new Error(attempts.map(a => `${a.provider}: ${a.error}`).join(' | ') || 'فشل التوليد');
  err.attempts = attempts;
  throw err;
}

export async function synthesizeChain(env, { voice, text, tone }) {
  return synthesizeTagged(env, { voice, segments: [{ text, tag: null }], tone });
}
