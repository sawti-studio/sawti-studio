import * as P from './src/providers.js';

const demoVoice = { id: 'v1', provider: 'demo', provider_voice_id: 'demo-youssef', gender: 'male' };
const say = (label, ok, extra='') => console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? ' — ' + extra : ''));

/* 1. no keys -> demo engine, real WAV */
{
  const out = await P.synthesizeChain({}, { voice: demoVoice, text: 'اختبار' });
  say('no keys -> demo', out.provider === 'demo' && out.bytes[0] === 0x52 && out.bytes[8] === 0x57, out.provider);
}
/* 2. elevenlabs key but no voice id -> clear error, never a tone */
{
  let threw = null;
  try { await P.synthesizeChain({ ELEVENLABS_API_KEY: 'k' }, { voice: demoVoice, text: 'اختبار' }); }
  catch (e) { threw = e; }
  say('key without voice id errors instead of faking', !!threw && /معرّف صوت/.test(threw.message), threw && threw.message.slice(0, 90));
}
/* 3. elevenlabs fails -> minimax fallback succeeds */
{
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('elevenlabs')) return new Response('nope', { status: 401 });
    return new Response(JSON.stringify({ data: { audio: 'fffb9064' }, base_resp: { status_code: 0 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const env = { ELEVENLABS_API_KEY: 'k1', ELEVENLABS_DEFAULT_VOICE_ID: 'elv1', MINIMAX_API_KEY: 'k2', MINIMAX_DEFAULT_VOICE_ID: 'mm1' };
  const out = await P.synthesizeChain(env, { voice: demoVoice, text: 'اختبار' });
  say('elevenlabs default, minimax fallback', out.provider === 'minimax' && out.attempts.length === 1 && out.attempts[0].provider === 'elevenlabs', JSON.stringify(out.attempts));
  say('elevenlabs tried first', calls[0].includes('elevenlabs'), calls[0].slice(0, 40));
}
/* 4. order + default engine */
{
  say('default engine is elevenlabs', P.defaultEngine({ ELEVENLABS_API_KEY: 'k', MINIMAX_API_KEY: 'm' }) === 'elevenlabs');
  say('falls to minimax when only minimax keyed', P.defaultEngine({ MINIMAX_API_KEY: 'm' }) === 'minimax');
  say('demo when nothing keyed', P.defaultEngine({}) === 'demo');
  say('DEFAULT_ENGINE honoured', P.defaultEngine({ DEFAULT_ENGINE: 'minimax', ELEVENLABS_API_KEY: 'k', MINIMAX_API_KEY: 'm' }) === 'minimax');
}
