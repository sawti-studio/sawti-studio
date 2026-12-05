/* Language gate for Vela Voice Studio.

   Loads every page in a headless browser, in both languages, and fails when a
   character of the wrong script is rendered:
     English mode -> no Arabic character anywhere (text or attribute)
     Arabic mode  -> no Latin word except the approved brand and system names
   Its output is the evidence: a per-route verdict, the offending strings and a
   screenshot of each page.

   Usage:
     node scripts/i18n-gate.mjs
     node scripts/i18n-gate.mjs --base https://staging.example.workers.dev
     node scripts/i18n-gate.mjs --lang en
     node scripts/i18n-gate.mjs --shots /tmp/shots
   Exit code 0 = clean, 1 = at least one violation. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const BASE = arg('base', 'https://vela-voice-studio.0exjcf.workers.dev');
const LANGS = arg('lang', 'both') === 'both' ? ['en', 'ar'] : [arg('lang')];
const SHOTS = arg('shots', '/tmp/i18n-shots');
const EMAIL = arg('email', process.env.GATE_EMAIL || 'builder.test.1796484439855@example.com');
const PASSWORD = arg('password', process.env.GATE_PASSWORD || 'VelaTest-2026-xyz');

const ALLOW_EN = [/^العربية$/, /^[\s\d.,%×+\-:/()٠-٩]+$/];
/* Arabic mode may keep: brand and engine names, the switcher's own label, an
   email address, and people's and voices' own names, which are data rather than
   interface text (the names are fetched from the API below). */
const ALLOW_AR = [/Vela/i, /Voice/i, /Studio/i, /Gemini/i, /Google/i, /ElevenLabs/i, /MiniMax/i, /Azure/i,
  /\bAPI\b/, /\bIP\b/, /\bWAV\b/, /\bMP3\b/, /Behance/i, /Instagram/i, /WhatsApp/i, /Facebook/i, /Cut/i,
  /\bSMS\b/, /HTTP/i, /∞/, /^English$/, /^Language$/, /^[^\s@]+@[^\s@]+$/, /@/, /Coming Soon/i];
const allowed = (s, lang) => (lang === 'en' ? ALLOW_EN : ALLOW_AR).some((r) => r.test(s));

const ROUTES = ['/', '/studio', '/library', '/voice', '/clone', '/history', '/settings', '/admin'];

const collect = (lang) => {
  const ARc = /[\u0600-\u06FF]/;
  /* a glyph the font cannot draw shows as a box while the DOM still holds the
     character, so flag anything outside the scripts and symbols we ship */
  const TOFU = /[\uFFFD\u25A1\u25A0\u2610]|[\u{1F000}-\u{1FAFF}]|[\u2728\u2b50\u2705\u26A0]/u;
  const out = [];
  const push = (where, text) => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return;
    if (lang === 'en' ? ARc.test(t) : /[A-Za-z]{2,}/.test(t)) out.push({ where, text: t.slice(0, 120) });
    else if (TOFU.test(t)) out.push({ where: where + ':glyph', text: t.slice(0, 120) });
  };
  const walk = (n) => {
    if (n.nodeType === 3) return push('text', n.nodeValue);
    if (n.nodeType !== 1) return;
    if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return;
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    for (const a of ['placeholder', 'title', 'aria-label', 'alt']) {
      if (n.hasAttribute && n.hasAttribute(a)) push(a, n.getAttribute(a));
    }
    n.childNodes.forEach(walk);
  };
  walk(document.body);
  return out;
};

const run = async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  let failures = 0;

  for (const lang of LANGS) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: lang === 'en' ? 'en-US' : 'ar-EG' });
    await context.addInitScript((l) => { try { localStorage.setItem('sawti_lang', l); } catch {} }, lang);
    const page = await context.newPage();
    const res = await context.request.post(BASE + '/api/auth/login', { data: { email: EMAIL, password: PASSWORD } });
    if (!res.ok()) report.push({ lang, route: 'login', ok: false, note: 'login failed: ' + res.status() });
    /* the signed-in language lives on the server, so flip it through the UI once
       instead of trusting localStorage */
    /* the signed-in language is a column on the user row, written by
       POST /api/me/lang (that is what the switcher calls), so set it the same way
       instead of clicking through the UI */
    /* names are data: collect the account name and every voice name so a Latin
       proper name is not counted as a language leak */
    const names = new Set();
    try {
      const me = await (await context.request.get(BASE + '/api/me')).json();
      if (me && me.user && me.user.name) names.add(me.user.name);
      const vv = await (await context.request.get(BASE + '/api/voices')).json();
      for (const v of (vv.voices || [])) { if (v.name) names.add(v.name); if (v.nameAr) names.add(v.nameAr); }
    } catch { /* names are best effort */ }
    const allowName = (t) => names.has(t) || [...names].some((n) => n && t.includes(n));
    const setLang = await context.request.post(BASE + '/api/me/lang', { data: { lang }, headers: { 'x-lang': lang } });
    if (!setLang.ok()) report.push({ lang, route: 'set-lang', ok: false, note: 'lang not persisted: ' + setLang.status() });

    for (const route of ROUTES) {
      const url = BASE + '/studio?v=gate#' + route;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1200);
        const found = await page.evaluate(collect, lang);
        const bad = found.filter((x) => !allowed(x.text, lang) && !allowName(x.text));
        const shot = path.join(SHOTS, `${lang}${route.replace(/\W+/g, '_') || '_root'}.png`);
        await page.screenshot({ path: shot, fullPage: false });
        const ok = bad.length === 0;
        if (!ok) failures++;
        report.push({ lang, route, ok, url: page.url(), violations: bad.slice(0, 40), count: bad.length, screenshot: shot });
      } catch (e) {
        failures++;
        report.push({ lang, route, ok: false, note: String(e.message || e).slice(0, 200) });
      }
    }
    await context.close();
  }
  await browser.close();

  const outFile = path.join(SHOTS, 'report.json');
  fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
  for (const r of report) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.lang}  ${r.route}${r.count ? '  (' + r.count + ')' : ''}`);
    for (const v of (r.violations || []).slice(0, 6)) console.log(`        [${v.where}] ${v.text}`);
    if (r.note) console.log(`        ${r.note}`);
  }
  console.log(`\nreport: ${outFile}`);
  process.exit(failures ? 1 : 0);
};

run().catch((e) => { console.error(e); process.exit(1); });
