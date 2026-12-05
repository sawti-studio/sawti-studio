/* Runs the Worker fetch handler in Node against the real Neon database. */
import worker from './src/index.js';

const env = {
  DATABASE_URL: process.env.DATABASE_URL,
  OWNER_EMAILS: 'qa-owner@example.com'
};
let cookie = '';
const base = 'https://sawti.test';

async function call(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (opts.body && !(opts.body instanceof FormData)) headers['content-type'] = 'application/json';
  const req = new Request(base + path, { method: opts.method || 'GET', headers, body: opts.body });
  const res = await worker.fetch(req, env, {});
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return res;
}

function show(label, res, pick) {
  return res.json().then(j => {
    console.log(label, res.status, pick ? pick(j) : JSON.stringify(j).slice(0, 180));
    return j;
  });
}

const out = {};
let res = await call('/api/health');
await show('health', res);
res = await call('/api/auth/signup', { method: 'POST', body: JSON.stringify({ name: 'فحص', email: 'worker-check@example.com', password: 'WorkerPass123' }) });
await show('signup', res, j => JSON.stringify(j.user));
res = await call('/api/me');
await show('me', res, j => `${j.user && j.user.email} clone=${j.cloneEngine}`);
res = await call('/api/voices');
const voices = await show('voices', res, j => j.voices.length + ' voices, first=' + j.voices[0].id);
res = await call('/api/tts', { method: 'POST', body: JSON.stringify({ text: 'اختبار العامل على كلاودفلير', voiceId: voices.voices[0].id }) });
const tts = await show('tts', res);
res = await call(tts.url);
const buf = new Uint8Array(await res.arrayBuffer());
console.log('audio', res.status, res.headers.get('content-type'), buf.length + ' bytes', String.fromCharCode(...buf.slice(0, 4)) + '/' + String.fromCharCode(...buf.slice(8, 12)));
res = await call('/api/history');
await show('history', res, j => j.items.length + ' items, url=' + j.items[0].url);
res = await call('/api/admin/overview');
console.log('admin as normal user', res.status);
res = await call('/api/auth/logout', { method: 'POST' });
cookie = '';
res = await call('/api/auth/signup', { method: 'POST', body: JSON.stringify({ name: 'مالك', email: 'qa-owner@example.com', password: 'OwnerPass123' }) });
const owner = await show('owner signup', res, j => JSON.stringify(j.user));
res = await call('/api/admin/overview');
await show('admin overview', res, j => `users=${j.users} voices=${j.voices}`);
res = await call('/api/admin/users');
await show('admin users', res, j => j.users.map(u => u.email + ':' + u.role).join(','));
console.log('DONE');
