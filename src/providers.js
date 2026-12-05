const fs = require('fs');
const path = require('path');

/* ---------------- demo engine: audible placeholder, clearly labelled ---------------- */
function demoWav(text, opts = {}) {
  const sampleRate = 24000;
  const chars = Math.max(1, [...String(text || '')].length);
  const seconds = Math.min(60, Math.max(1.2, chars * 0.055));
  const n = Math.floor(sampleRate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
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
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  return { buffer: buf, contentType: 'audio/wav' };
}

/* ---------------- Gemini TTS: library voices only, no cloning ---------------- */
function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * channels * bits / 8, 28);
  header.writeUInt16LE(channels * bits / 8, 32); header.writeUInt16LE(bits, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function geminiTts({ voice, text, tone, apiKey }) {
  const model = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const style = tone ? `أداء ${tone.name_ar}: ${tone.description}. ` : '';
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
  const part = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData || p.inline_data);
  const inline = part?.inlineData || part?.inline_data;
  if (!inline?.data) throw new Error('لم يرجع المحرك أي صوت');
  const mime = inline.mimeType || inline.mime_type || 'audio/L16;rate=24000';
  const rate = Number((mime.match(/rate=(\d+)/) || [])[1] || 24000);
  return { buffer: pcmToWav(Buffer.from(inline.data, 'base64'), rate), contentType: 'audio/wav' };
}

/* ---------------- ElevenLabs: instant cloning + multilingual TTS ---------------- */
const ELEVEN_BASE = 'https://api.elevenlabs.io/v1';

async function elevenClone({ filePath, name, apiKey }) {
  const form = new FormData();
  form.append('name', name);
  form.append('files', new Blob([fs.readFileSync(filePath)], { type: 'audio/wav' }), path.basename(filePath));
  const res = await fetch(`${ELEVEN_BASE}/voices/add`, { method: 'POST', headers: { 'xi-api-key': apiKey }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail?.message || data?.detail || `ElevenLabs clone error ${res.status}`);
  if (!data.voice_id) throw new Error('لم يرجع المحرك معرّف صوت');
  return { providerVoiceId: data.voice_id };
}

async function elevenTts({ voiceId, text, tone, apiKey }) {
  const model = process.env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2';
  const body = {
    text,
    model_id: model,
    voice_settings: {
      stability: tone ? tone.stability : 0.5,
      similarity_boost: 0.8,
      style: tone ? tone.style : 0.4,
      use_speaker_boost: true,
      speed: tone ? tone.speed : 1.0
    }
  };
  const res = await fetch(`${ELEVEN_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`ElevenLabs TTS ${res.status}: ${t.slice(0, 200)}`);
  }
  return { buffer: Buffer.from(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

/* ---------------- MiniMax: rapid cloning + speech-2.8 ---------------- */
const MINIMAX_BASE = 'https://api.minimax.io/v1';

async function minimaxUpload({ filePath, apiKey }) {
  const form = new FormData();
  form.append('purpose', 'voice_clone');
  form.append('file', new Blob([fs.readFileSync(filePath)], { type: 'audio/wav' }), path.basename(filePath));
  const res = await fetch(`${MINIMAX_BASE}/files/upload`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const data = await res.json().catch(() => ({}));
  const fileId = data?.file?.file_id ?? data?.file_id;
  if (!res.ok || !fileId) throw new Error(data?.base_resp?.status_msg || `MiniMax upload error ${res.status}`);
  return fileId;
}

async function minimaxClone({ filePath, name, apiKey }) {
  const fileId = await minimaxUpload({ filePath, apiKey });
  const voiceId = 'sawti' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const res = await fetch(`${MINIMAX_BASE}/voice_clone`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId, voice_id: voiceId, model: 'speech-2.8-hd' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    throw new Error(data?.base_resp?.status_msg || `MiniMax clone error ${res.status}`);
  }
  return { providerVoiceId: voiceId };
}

async function minimaxTts({ voiceId, text, tone, apiKey }) {
  const body = {
    model: process.env.MINIMAX_TTS_MODEL || 'speech-2.8-hd',
    text,
    stream: false,
    language_boost: 'Arabic',
    voice_setting: {
      voice_id: voiceId,
      speed: tone ? Math.min(2, Math.max(0.5, tone.speed)) : 1,
      vol: 1,
      pitch: tone ? Math.round((tone.pitch - 1) * 12) : 0
    },
    audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
  };
  const res = await fetch(`${MINIMAX_BASE}/t2a_v2`, {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.base_resp && data.base_resp.status_code !== 0)) {
    throw new Error(data?.base_resp?.status_msg || `MiniMax TTS error ${res.status}`);
  }
  const hex = data?.data?.audio;
  if (!hex) throw new Error('لم يرجع المحرك أي صوت');
  return { buffer: Buffer.from(hex, 'hex'), contentType: 'audio/mpeg' };
}

/* ---------------- routing ---------------- */
function keys() {
  return {
    gemini: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
    elevenlabs: process.env.ELEVENLABS_API_KEY || '',
    minimax: process.env.MINIMAX_API_KEY || ''
  };
}

function readiness() {
  const k = keys();
  return {
    demo: { ready: true, label: 'المحرك التجريبي (بدون صوت بشري)' },
    gemini: { ready: !!k.gemini, label: 'Gemini TTS — أصوات مكتبة، بدون استنساخ' },
    elevenlabs: { ready: !!k.elevenlabs, label: 'ElevenLabs — استنساخ فوري + 32 لغة' },
    minimax: { ready: !!k.minimax, label: 'MiniMax — استنساخ سريع + عربية' }
  };
}

async function synthesize({ voice, text, tone }) {
  const provider = voice.provider || 'demo';
  if (provider === 'demo') return demoWav(text, { gender: voice.gender, speed: tone?.speed, pitch: tone?.pitch });
  if (provider === 'gemini') return geminiTts({ voice, text, tone, apiKey: keys().gemini });
  if (provider === 'elevenlabs') return elevenTts({ voiceId: voice.provider_voice_id, text, tone, apiKey: keys().elevenlabs });
  if (provider === 'minimax') return minimaxTts({ voiceId: voice.provider_voice_id, text, tone, apiKey: keys().minimax });
  throw new Error('محرك غير معروف للصوت: ' + provider);
}

async function cloneVoice({ filePath, name, engine }) {
  if (engine === 'elevenlabs') return { provider: 'elevenlabs', ...(await elevenClone({ filePath, name, apiKey: keys().elevenlabs })) };
  if (engine === 'minimax') return { provider: 'minimax', ...(await minimaxClone({ filePath, name, apiKey: keys().minimax })) };
  if (engine === 'demo') return { provider: 'demo', providerVoiceId: 'demo-clone-' + Date.now().toString(36) };
  throw new Error(`الاستنساخ يحتاج مفتاح ElevenLabs أو MiniMax. المحرك الحالي: ${engine}`);
}

/* ---------------- one request path, two drivers ----------------
   Primary is the voice's own provider. If that call fails (outage, quota,
   unsupported voice), the same text is retried on the voice's fallback
   provider when the admin registered one. The user sees one request. */
async function synthesizeChain({ voice, text, tone }) {
  const attempts = [];
  const plan = [{ provider: voice.provider, providerVoiceId: voice.provider_voice_id }];
  if (voice.fallback_provider && voice.fallback_voice_id) {
    plan.push({ provider: voice.fallback_provider, providerVoiceId: voice.fallback_voice_id });
  }
  for (const step of plan) {
    const target = { ...voice, provider: step.provider, provider_voice_id: step.providerVoiceId };
    try {
      const out = await synthesize({ voice: target, text, tone });
      return { ...out, provider: step.provider, attempts };
    } catch (e) {
      attempts.push({ provider: step.provider, error: String(e.message).slice(0, 240) });
      const k = keys();
      if (step.provider !== 'demo' && !k[step.provider]) attempts[attempts.length - 1].error = 'لا يوجد مفتاح لهذا المحرك';
    }
  }
  const err = new Error(attempts.map(a => `${a.provider}: ${a.error}`).join(' | ') || 'فشل التوليد');
  err.attempts = attempts;
  throw err;
}

module.exports = { synthesize, synthesizeChain, cloneVoice, readiness, keys, demoWav };
