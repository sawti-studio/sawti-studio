
import { segment, proposeTags, normalizeTags, deliveryFor, TAG_BY_ID } from './src/tags.js';
import { mergeWav, demoWav, synthesizeTagged } from './src/providers.js';

const say = (label, ok, extra='') => console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' — ' + extra : ''));

const text = 'اهدأ يا رجل. أنا غاضب جداً من هذا! ثم قلت له بهمس: لا تخبر أحداً.';
const tags = [{ tagId: 'angry', position: text.indexOf('أنا غاضب') }, { tagId: 'whisper', position: text.indexOf('لا تخبر') }];
const parts = segment(text, tags);
say('segments preserve text', parts.map(p => p.text).join('') === text);
say('three segments', parts.length === 3, JSON.stringify(parts.map(p => [p.tagId, p.text.slice(0,14)])));
say('tag never inside spoken text', parts.every(p => !/\[/.test(p.text)));

const auto = proposeTags(text);
say('auto proposes tags', auto.length >= 2, JSON.stringify(auto.map(a => [a.tagId, a.reason])));
say('auto positions valid', auto.every(a => a.position >= 0 && a.position < text.length));
say('whisper found', auto.some(a => a.tagId === 'whisper'));

const clean = normalizeTags([{ tagId: 'nope', position: 3 }, { tagId: 'sad', position: 9999 }], 20);
say('unknown tag dropped, position clamped', clean.length === 1 && clean[0].position === 20, JSON.stringify(clean));

const d = deliveryFor(TAG_BY_ID.angry, { stability: 0.5, style: 0.4, speed: 1, pitch: 1 });
say('tag shapes delivery', d.style > 0.4 && d.stability < 0.5, JSON.stringify(d));

const a = demoWav('مرحبا', { gender: 'male' }).bytes;
const b = demoWav('بك', { gender: 'male' }).bytes;
const merged = mergeWav([a, b]);
say('wav merge', !!merged && merged.length > a.length && merged[0] === 0x52 && merged[8] === 0x57, merged ? String(merged.length) : 'null');

const out = await synthesizeTagged({}, { voice: { provider: 'demo', gender: 'male', provider_voice_id: 'demo-youssef' }, segments: parts, tone: null });
say('demo engine renders tagged segments', out.provider === 'demo' && out.segments === 3 && out.bytes[0] === 0x52, String(out.bytes.length));
