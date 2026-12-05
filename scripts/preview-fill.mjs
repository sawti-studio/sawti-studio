#!/usr/bin/env node
/* Fill every missing library preview in one run, resumably.

   What it does, once per call: asks the site for the next few voices that have no
   preview, synthesizes one short line on each, stores the audio, and writes the
   voice_previews row that the card's play button reads. A voice that already has a
   row is never touched, so stopping and restarting loses nothing and costs nothing.

   Run it with an admin session cookie:

     SAWTI_COOKIE="sawti_session=..." node scripts/preview-fill.mjs
     SAWTI_BASE=https://sawti-studio.0exjcf.workers.dev   (default)

   It stops on its own when nothing is left, and it backs off instead of hammering
   when the provider answers 429 (Gemini free tier) or 409 (quota reserved for
   generation). Exit code 0 means the library is complete. */

const BASE = process.env.SAWTI_BASE || 'https://sawti-studio.0exjcf.workers.dev';
const COOKIE = process.env.SAWTI_COOKIE || '';
const BATCH = Number(process.env.PREVIEW_BATCH || 3);
const MAX_MINUTES = Number(process.env.PREVIEW_MAX_MINUTES || 90);

if (!COOKIE) {
  console.error('Set SAWTI_COOKIE to an admin session cookie (see the file header).');
  process.exit(2);
}

const started = Date.now();
const limitMs = MAX_MINUTES * 60 * 1000;
let built = 0, failed = 0, rounds = 0;

async function call(body) {
  const res = await fetch(BASE + '/api/admin/previews', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: COOKIE },
    body: JSON.stringify(body)
  });
  let data = {};
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

while (Date.now() - started < limitMs) {
  rounds++;
  const { status, data } = await call({ limit: BATCH });

  if (status === 409) {
    console.log(`stopped: ${data.error || 'quota reserved for generation'} — remaining ${data.remaining}`);
    process.exit(3);
  }
  if (status === 429) {
    console.log('provider limit, waiting 60s');
    await new Promise(r => setTimeout(r, 60000));
    continue;
  }
  if (status !== 200) {
    console.error('error', status, data.error || '');
    process.exit(1);
  }

  const made = (data.built || []).filter(x => !String(x).startsWith('FAIL:'));
  const broke = (data.built || []).filter(x => String(x).startsWith('FAIL:'));
  built += made.length;
  failed += broke.length;
  for (const name of made) console.log('built', name);
  for (const name of broke) console.log('failed', name);

  if (broke.length && !made.length) {
    console.log('provider refused every voice this round, waiting 60s');
    await new Promise(r => setTimeout(r, 60000));
  }
  if (!data.remaining) {
    console.log(`done: ${built} previews built, ${failed} failed, ${rounds} rounds, ${Math.round((Date.now() - started) / 1000)}s`);
    process.exit(0);
  }
  console.log(`remaining ${data.remaining}`);
  await new Promise(r => setTimeout(r, 1200));
}

console.log(`time limit reached: ${built} built, ${failed} failed, re-run to continue`);
process.exit(4);
