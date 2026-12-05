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

/* Server-side keys, used only for the admin account as a fallback. Every other
   user brings their own key, which index.js decrypts and passes in as `kk`. */
import { azureTts } from './azure.js';

export function envKeys(env) {
  return {
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '',
    elevenlabs: env.ELEVENLABS_API_KEY || '',
    minimax: env.MINIMAX_API_KEY || '',
    voicetut: env.SAWTI_TTS_URL || '',
    azure: env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION && String(env.AZURE_TTS_ENABLED) === '1' ? 'azure' : ''
  };
}
export function keys(env, kk) {
  if (!kk) return envKeys(env);
  return {
    gemini: kk.gemini || '', elevenlabs: kk.elevenlabs || '', minimax: kk.minimax || '',
    /* The engine is the owner's: an ordinary account never gets its URL, and so
       never gets a route to it, whatever the client sends. */
    voicetut: kk && kk.no_engine ? '' : (env.SAWTI_TTS_URL || ''),
    azure: env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION && String(env.AZURE_TTS_ENABLED) === '1' ? 'azure' : ''
  };
}
export function readiness(env, kk) {
  const k = keys(env, kk);
  return {
    demo: { ready: true, label: 'المحرك التجريبي (بدون صوت بشري)' },
    gemini: { ready: !!k.gemini, label: 'Gemini TTS — أصوات مكتبة، بدون استنساخ' },
    elevenlabs: { ready: !!k.elevenlabs, label: 'ElevenLabs — استنساخ فوري + 32 لغة' },
    minimax: { ready: !!k.minimax, label: 'MiniMax — استنساخ سريع + عربية' },
    voicetut: { ready: !!k.voicetut, label: 'محركنا الخاص (VoiceTut-TTS) — استنساخ صوتك' },
    azure: { ready: !!k.azure, label: 'Azure Speech — 16 لهجة عربية بأصوات بشرية' }
  };
}

/* English delivery phrases for speech_metadata.style. Gemini treats the text as
   a verbatim transcript, so an emotion never goes into the spoken text. */
const TAG_STYLE_EN = {
  angry: 'angry and loud, sharp tone',
  sad: 'sad and quiet, voice nearly breaking',
  whisper: 'whispering close to the microphone',
  excited: 'excited and fast, high energy',
  scared: 'scared and trembling, tense',
  sarcastic: 'cold and sarcastic',
  serious: 'serious, formal and clear',
  friendly: 'warm and friendly',
  moved: 'moved, voice thick with emotion',
  cheerful: 'cheerful and smiling',
  surprised: 'surprised, sudden reaction',
  neutral: 'neutral, straight reading'
};

export function providerError(engine, status, data) {
  const msg = data?.error?.message || data?.message || data?.base_resp?.status_msg || `${engine} error ${status}`;
  const e = new Error(String(msg).slice(0, 300));
  e.provider = engine;
  e.status = status;
  if (status === 429) e.code = 'provider_limit';
  else if (status === 401 || status === 403) e.code = 'provider_auth';
  return e;
}

function findGeminiAudio(data) {
  for (const step of data?.steps || []) {
    for (const c of step?.content || []) {
      const type = String(c?.type || '');
      const mime = c?.mime_type || c?.mimeType || '';
      if (c?.data && (type.includes('audio') || mime.startsWith('audio/'))) {
        return { b64: c.data, mime: mime || 'audio/wav' };
      }
    }
  }
  const part = (data?.candidates?.[0]?.content?.parts || []).find(p => p.inlineData || p.inline_data);
  const inl = part?.inlineData || part?.inline_data;
  if (inl?.data) return { b64: inl.data, mime: inl.mimeType || inl.mime_type || 'audio/wav' };
  return null;
}

async function geminiTts(env, { voice, text, tone, tag, kk }) {
  const key = keys(env, kk).gemini;
  const model = env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const voiceName = voice.gemini_voice_id || (voice.provider === 'gemini' ? voice.provider_voice_id : '') || env.GEMINI_DEFAULT_VOICE_ID || 'Kore';
  const style = tag ? (TAG_STYLE_EN[tag.id] || tag.name)
    : tone ? `${tone.name_en || tone.name_ar}: ${tone.description_en || tone.description || ''}`.trim() : '';
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': key };
  const annotation = style ? [{ type: 'speech_metadata', style }] : [];
  const body = {
    model,
    input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: annotation }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: voiceName }] }
  };
  let res = await fetch(`${GEMINI_BASE}/interactions`, { method: 'POST', headers, body: JSON.stringify(body) });
  let data = await res.json().catch(() => ({}));
  if (!res.ok && (res.status === 404 || res.status === 400)) {
    const legacy = {
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } }
    };
    const res2 = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers, body: JSON.stringify(legacy) });
    const data2 = await res2.json().catch(() => ({}));
    if (!res2.ok) throw providerError('gemini', res2.status, data2);
    res = res2; data = data2;
  }
  if (!res.ok) throw providerError('gemini', res.status, data);
  return geminiAudio(data);
}

function geminiAudio(data) {
  const audio = findGeminiAudio(data);
  if (!audio) throw new Error('لم يرجع المحرك أي صوت');
  const bytes = b64ToBytes(audio.b64);
  const isWav = /wav/i.test(audio.mime) || (bytes.length > 12 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF');
  if (isWav) return { bytes, contentType: 'audio/wav' };
  const rate = Number((audio.mime.match(/rate=(\d+)/) || [])[1] || 24000);
  return { bytes: pcmToWav(bytes, rate), contentType: 'audio/wav' };
}

/* Gemini's free tier allows 10 TTS requests a day, so a tagged script is sent as
   ONE request: every segment is its own content item with its own style. */
async function geminiTtsSegments(env, { voice, segments, tone, kk }) {
  const key = keys(env, kk).gemini;
  const model = env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const voiceName = voice.gemini_voice_id || (voice.provider === 'gemini' ? voice.provider_voice_id : '') || env.GEMINI_DEFAULT_VOICE_ID || 'Kore';
  const toneStyle = tone ? `${tone.name_en || tone.name_ar}: ${tone.description_en || tone.description || ''}`.trim() : '';
  const content = segments.map(seg => {
    const style = seg.tag ? (TAG_STYLE_EN[seg.tag.id] || seg.tag.name) : toneStyle;
    return { type: 'text', text: seg.text, annotations: style ? [{ type: 'speech_metadata', style }] : [] };
  });
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': key };
  const body = {
    model,
    input: [{ type: 'user_input', content }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: voiceName }] }
  };
  let res = await fetch(`${GEMINI_BASE}/interactions`, { method: 'POST', headers, body: JSON.stringify(body) });
  let data = await res.json().catch(() => ({}));
  if (!res.ok && (res.status === 404 || res.status === 400)) {
    const legacy = {
      contents: [{ role: 'user', parts: [{ text: segments.map(x => x.text).join(' ') }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } }
    };
    const res2 = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers, body: JSON.stringify(legacy) });
    const data2 = await res2.json().catch(() => ({}));
    if (!res2.ok) throw providerError('gemini', res2.status, data2);
    res = res2; data = data2;
  }
  if (!res.ok) throw providerError('gemini', res.status, data);
  return geminiAudio(data);
}

const ELEVEN_BASE = 'https://api.elevenlabs.io/v1';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

async function elevenClone(env, { bytes, filename, name }, kk) {
  const form = new FormData();
  form.append('name', name);
  form.append('files', new Blob([bytes], { type: 'audio/wav' }), filename || 'sample.wav');
  const res = await fetch(`${ELEVEN_BASE}/voices/add`, { method: 'POST', headers: { 'xi-api-key': keys(env, kk).elevenlabs }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail?.message || data?.detail || `ElevenLabs clone error ${res.status}`);
  if (!data.voice_id) throw new Error('لم يرجع المحرك معرّف صوت');
  return { providerVoiceId: data.voice_id };
}

async function elevenTts(env, { voiceId, text, tone, tag, delivery, kk }) {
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
    method: 'POST', headers: { 'xi-api-key': keys(env, kk).elevenlabs, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    const err = new Error(`ElevenLabs TTS ${res.status}: ${t.slice(0, 200)}`);
    err.provider = 'elevenlabs'; err.status = res.status;
    if (res.status === 429) err.code = 'provider_limit';
    if (res.status === 401 || res.status === 403) err.code = 'provider_auth';
    throw err;
  }
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

const MINIMAX_BASE = 'https://api.minimax.io/v1';

async function minimaxUpload(env, { bytes, filename }, kk) {
  const form = new FormData();
  form.append('purpose', 'voice_clone');
  form.append('file', new Blob([bytes], { type: 'audio/wav' }), filename || 'sample.wav');
  const res = await fetch(`${MINIMAX_BASE}/files/upload`, { method: 'POST', headers: { Authorization: `Bearer ${keys(env, kk).minimax}` }, body: form });
  const data = await res.json().catch(() => ({}));
  const fileId = data?.file?.file_id ?? data?.file_id;
  if (!res.ok || !fileId) throw new Error(data?.base_resp?.status_msg || `MiniMax upload error ${res.status}`);
  return fileId;
}

async function minimaxClone(env, { bytes, filename, name }, kk) {
  const fileId = await minimaxUpload(env, { bytes, filename }, kk);
  const voiceId = 'sawti' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const res = await fetch(`${MINIMAX_BASE}/voice_clone`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${keys(env, kk).minimax}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId, voice_id: voiceId, model: 'speech-2.8-hd' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    throw new Error(data?.base_resp?.status_msg || `MiniMax clone error ${res.status}`);
  }
  return { providerVoiceId: voiceId };
}

async function minimaxTts(env, { voiceId, text, tone, tag, delivery, kk }) {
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
    method: 'POST', headers: { Authorization: `Bearer ${keys(env, kk).minimax}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    const err = providerError('minimax', res.status || 500, data);
    if (data?.base_resp?.status_code === 1008 || data?.base_resp?.status_code === 1004) err.code = 'provider_auth';
    throw err;
  }
  const hex = data?.data?.audio;
  if (!hex) throw new Error('لم يرجع المحرك أي صوت');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return { bytes, contentType: 'audio/mpeg' };
}

/* Our own VoiceTut-TTS instance on Modal: zero-shot cloning, the reference clip
   rides with every request. The key never leaves the Worker. */
export async function ownTts(env, { text, refB64, refText, speaker, language, numStep, speed, guidanceScale }) {
  const url = env.SAWTI_TTS_URL;
  if (!url) throw new Error('محركنا الخاص غير مربوط');
  const body = {
    key: env.SAWTI_TTS_KEY || '',
    text,
    language: language || 'ar',
    num_step: numStep || 32,
    speed: speed || 1.0
  };
  if (refB64) { body.ref_audio_b64 = refB64; if (refText) body.ref_text = refText; }
  else body.speaker = speaker || 'Mohammed';
  if (guidanceScale) body.guidance_scale = guidanceScale;
  const base = String(url).replace(/\/+$/, '');
  const endpoint = /\/speak$/.test(base) ? base : base + '/speak';
  let res;
  try {
    res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    const err = new Error('محرك الصوت متوقف مؤقتاً. جرّب بعد دقيقتين، أو استخدم صوتاً من المكتبة في هذه الأثناء.');
    err.code = 'engine_down';
    err.status = 530;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const down = res.status === 530 || res.status === 521 || res.status === 522 || res.status === 523 || res.status >= 500 || res.status === 0;
    const err = down
      ? Object.assign(new Error('محرك الصوت متوقف مؤقتاً. جرّب بعد دقيقتين، أو استخدم صوتاً من المكتبة في هذه الأثناء.'), { code: 'engine_down' })
      : Object.assign(new Error('محركنا الخاص: ' + String(data.error || res.status).slice(0, 200)), {});
    err.status = res.status;
    throw err;
  }
  return { bytes: b64ToBytes(data.wav_b64), contentType: 'audio/wav', seconds: data.seconds };
}

async function synthesize(env, { voice, text, tone, tag, kk }) {
  const provider = voice.provider || 'demo';
  const delivery = deliveryFor(tag, tone);
  if (provider === 'demo') return demoWav(text, { gender: voice.gender, speed: delivery.speed, pitch: delivery.pitch });
  if (provider === 'gemini') return geminiTts(env, { voice, text, tone, tag, delivery, kk });
  if (provider === 'elevenlabs') return elevenTts(env, { voiceId: voice.provider_voice_id, text, tone, tag, delivery, kk });
  if (provider === 'minimax') return minimaxTts(env, { voiceId: voice.provider_voice_id, text, tone, tag, delivery, kk });
  if (provider === 'azure') return azureTts(env, { text, voice, delivery });
  if (provider === 'voicetut') return ownTts(env, {
    text, refB64: voice.ref_b64, refText: voice.ref_text,
    language: voice.dialect === 'en' ? 'en' : 'ar',
    speed: delivery.speed, guidanceScale: tag && tag.guidance ? tag.guidance : 0
  });
  throw new Error('محرك غير معروف للصوت: ' + provider);
}

export async function cloneVoice(env, { bytes, filename, name, engine, kk }) {
  if (engine === 'elevenlabs') return { provider: 'elevenlabs', ...(await elevenClone(env, { bytes, filename, name }, kk)) };
  if (engine === 'minimax') return { provider: 'minimax', ...(await minimaxClone(env, { bytes, filename, name }, kk)) };
  if (engine === 'voicetut') {
    const b64 = bytesToB64(bytes);
    /* A clone is only real if it can speak: prove it here, with the clip itself. */
    const probe = await ownTts(env, { text: 'أهلاً بيك، ده صوتي المستنسخ في ڤيلا فويس ستوديو.', refB64: b64, language: 'ar' });
    if (!probe || !probe.bytes || probe.bytes.length < 2000) throw new Error('المحرك لم يرجع صوتاً من العينة');
    return { provider: 'voicetut', providerVoiceId: 'own', refB64: b64, seconds: probe.seconds, probeBytes: probe.bytes };
  }
  if (engine === 'demo') return { provider: 'demo', providerVoiceId: 'demo-clone-' + Date.now().toString(36) };
  throw new Error(`الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. المحرك الحالي: ${engine}`);
}

export function engineOrder(env, kk) {
  const k = keys(env, kk);
  const def = String(env.DEFAULT_ENGINE || 'gemini').toLowerCase();
  const rest = ['gemini', 'elevenlabs', 'minimax', 'azure'].filter(e => e !== def);
  return [def, ...rest].filter(e => !!k[e]);
}
export function defaultEngine(env, kk) {
  return engineOrder(env, kk)[0] || 'demo';
}
function voiceIdFor(env, voice, engine) {
  if (engine === 'demo') return voice.provider_voice_id;
  const own = String(voice.provider_voice_id || '');
  const ownIsReal = voice.provider === engine && own && !own.startsWith('demo-');
  if (engine === 'gemini') {
    if (voice.gemini_voice_id) return voice.gemini_voice_id;
    if (ownIsReal) return own;
    if (voice.fallback_provider === 'gemini' && voice.fallback_voice_id) return voice.fallback_voice_id;
    return env.GEMINI_DEFAULT_VOICE_ID || '';
  }
  if (engine === 'elevenlabs') {
    if (ownIsReal) return own;
    if (voice.eleven_voice_id) return voice.eleven_voice_id;
    if (voice.fallback_provider === 'elevenlabs' && voice.fallback_voice_id) return voice.fallback_voice_id;
    return env.ELEVENLABS_DEFAULT_VOICE_ID || '';
  }
  if (engine === 'voicetut') {
    /* the self-hosted engine adapts to the stored reference clip, so any
       voice cloned on it is addressable as 'own' */
    if (voice.provider === 'voicetut') return own || 'own';
    return '';
  }
  if (engine === 'azure') {
    if (voice.provider === 'azure' && own) return own;
    return '';
  }
  if (engine === 'minimax') {
    if (ownIsReal) return own;
    if (voice.minimax_voice_id) return voice.minimax_voice_id;
    if (voice.fallback_provider === 'minimax' && voice.fallback_voice_id) return voice.fallback_voice_id;
    return env.MINIMAX_DEFAULT_VOICE_ID || '';
  }
  return '';
}

/* Plan: the voice's own engine first (when it has a key), then the configured
   order with ElevenLabs first by default, then the other engine as fallback.
   The demo tone engine is used only when no key is configured at all, so a real
   key never silently turns into a tone, and a failure with keys returns an error. */
export function enginePlan(env, voice, kk) {
  const k = keys(env, kk);
  /* A public library voice on our own engine runs for every signed-in user:
     the synthesis happens on the platform, not with that user's key. Private
     voices and provider voices still need the account's own key. */
  if (voice.is_library && voice.provider === 'voicetut' && env.SAWTI_TTS_URL) k.voicetut = env.SAWTI_TTS_URL;
  const plan = [];
  if (voice.provider && voice.provider !== 'demo' && k[voice.provider] && voiceIdFor(env, voice, voice.provider)) plan.push(voice.provider);
  for (const e of engineOrder(env, kk)) {
    if (plan.includes(e)) continue;
    if (voiceIdFor(env, voice, e)) plan.push(e);
  }
  return plan;
}

/* Engines the account can actually run, for the settings screen and messages. */
export function availableEngines(env, kk) {
  return engineOrder(env, kk);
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

export async function synthesizeTagged(env, { voice, segments, tone, kk, speed }) {
  const attempts = [];
  const parts = (segments && segments.length ? segments : [{ text: '', tag: null }]).filter(p => String(p.text || '').trim());
  if (!parts.length) throw new Error('لا يوجد نص للتوليد');
  const plan = enginePlan(env, voice, kk);
  if (!plan.length) {
    const err = new Error('هذا الصوت لا يعمل بالمفاتيح المضافة');
    err.code = 'voice_engine';
    throw err;
  }
  for (const engine of plan) {
    const providerVoiceId = voiceIdFor(env, voice, engine);
    if (engine !== 'demo' && !providerVoiceId) {
      attempts.push({ provider: engine, error: 'لا يوجد معرّف صوت لهذا المحرك' });
      continue;
    }
    try {
      if (engine === 'voicetut') {
        /* the speed control on the page wins over the tone default */
        const delivery = deliveryFor(parts[0] && parts[0].tag, tone);
        const sp = Number(speed) > 0 ? Number(speed) : (delivery.speed || 1);
        const out = await ownTts(env, {
          text: parts.map(p => p.text).join(' '),
          refB64: voice.ref_b64, refText: voice.ref_text,
          language: voice.lang === 'en' ? 'en' : 'ar',
          speed: Math.min(1.5, Math.max(0.6, sp))
        });
        return { bytes: out.bytes, contentType: 'audio/wav', provider: 'voicetut', attempts, segments: 1 };
      }
      if (engine === 'gemini') {
        const out = await geminiTtsSegments(env, {
          voice: { ...voice, provider: 'gemini', provider_voice_id: providerVoiceId },
          segments: parts, tone, kk
        });
        return { bytes: out.bytes, contentType: out.contentType, provider: 'gemini', attempts, segments: parts.length };
      }
      const rendered = [];
      for (const part of parts) {
        rendered.push(await synthesize(env, {
          voice: { ...voice, provider: engine, provider_voice_id: providerVoiceId },
          text: part.text, tone, tag: part.tag, kk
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
        text: parts.map(p => p.text).join(''), tone, tag: parts.find(p => p.tag)?.tag || null, kk
      });
      return { ...whole, provider: engine, attempts, segments: 1, mixed: true };
    } catch (e) {
      attempts.push({ provider: engine, error: String(e.message).slice(0, 240), code: e.code || '', status: e.status || 0 });
    }
  }
  const limit = attempts.find(a => a.code === 'provider_limit');
  const auth = attempts.find(a => a.code === 'provider_auth');
  /* An outage of our own engine is a temporary state the page handles by
     waiting, not a message to hand the user. It must keep its code through
     this wrapper or the page cannot tell it apart from a real failure. */
  const down = attempts.find(a => a.code === 'engine_down');
  const err = new Error(
    down ? 'محرك الصوت بيرجع حالياً. النص محفوظ والتوليد هيكمل لوحده أول ما يرجع.'
      : (attempts.map(a => `${a.provider}: ${a.error}`).join(' | ') || 'فشل التوليد')
  );
  err.attempts = attempts;
  if (limit) { err.code = 'provider_limit'; err.provider = limit.provider; err.detail = limit.error; }
  else if (auth) { err.code = 'provider_auth'; err.provider = auth.provider; err.detail = auth.error; }
  else if (down) { err.code = 'engine_down'; err.provider = down.provider; }
  throw err;
}

export async function synthesizeChain(env, { voice, text, tone, kk }) {
  return synthesizeTagged(env, { voice, segments: [{ text, tag: null }], tone, kk });
}

/* join per-chunk renders into one file: wav is merged on its PCM data,
   anything else is concatenated as-is */
export function joinAudio(list, contentType) {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  if (String(contentType).includes('wav')) return mergeWav(list);
  return concatBytes(list);
}
