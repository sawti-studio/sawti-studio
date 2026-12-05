/* Arabic-in-English-mode audit.
   The interface translates rendered text nodes: a node's whole text is looked up
   in public/i18n.js (exact dictionary key or a regex rule). So this script judges
   every Arabic string the UI can render the same way: first the whole rendered
   phrase, then, only if that fails, the fragments a template can produce.

   Run: node scripts/i18n-audit.mjs [--json]
   Exits non-zero when anything would stay Arabic in English mode. */
import fs from 'node:fs';

const AR = /[\u0600-\u06FF]/;
const files = ['public/app.js', 'public/studio.html'];
const i18n = fs.readFileSync('public/i18n.js', 'utf8');

const keys = new Set();
for (const m of i18n.matchAll(/^\s*'((?:[^'\\]|\\.)*)'\s*:/gm)) keys.add(m[1].replace(/\\'/g, "'"));

const rules = [];
for (const m of i18n.matchAll(/\[(\/\^(?:[^\/\\]|\\.)*\$\/[a-z]*)\s*,\s*'/g)) {
  try { rules.push(eval(m[1])); } catch { /* ignore */ }
}
const hit = (s) => keys.has(s) || rules.some((r) => { try { return r.test(s); } catch { return false; } });
const ok = (s) => hit(s) || hit(s + '.') || hit(s + '…') || hit(s + '!') || hit(s + '؟');
const flat = (s) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/\$\{[^}]*\}/g, 'X').trim();

const findings = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  src.split('\n').forEach((line, i) => {
    if (!AR.test(line) || /^\s*(\/\*|\*|\/\/)/.test(line)) return;
    for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const v = m[1] ?? m[2] ?? m[3];
      if (!v || !AR.test(v) || v.includes('isEn(')) continue;
      const whole = flat(v);
      if (whole && ok(whole)) continue;
      const parts = v.replace(/<[^>]*>/g, '\u0000').split('\u0000')
        .flatMap((x) => x.split('·'))
        .map((x) => flat(x).replace(/^[^\u0600-\u06FF]+|[^\u0600-\u06FF]+$/g, ''))
        .filter((x) => x && AR.test(x));
      const bad = parts.filter((p) => !ok(p));
      if (bad.length) findings.push({ file: f, line: i + 1, text: bad.join(' | ').slice(0, 160) });
    }
  });
}

const out = { dict_keys: keys.size, regex_rules: rules.length, missing: findings.length, items: findings };
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else {
  console.log(`dict keys ${keys.size} · regex rules ${rules.length} · missing ${findings.length}`);
  for (const x of findings) console.log(`${x.file}:${x.line}  ${x.text}`);
}
process.exit(findings.length ? 1 : 0);
