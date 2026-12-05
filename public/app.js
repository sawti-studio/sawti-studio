const state = {
  me: null, voices: [], tones: [], history: [],
  selectedVoice: null, selectedTone: null, lastResult: null,
  tags: [], tagLibrary: [], tagMode: 'cursor', tagProposals: null, autoNote: null, autoUndo: null,
  adminTab: 'overview', adminData: {}
};

const I18N = window.SawtiI18n;
const isEn = () => (I18N ? I18N.isEn() : false);
const vname = v => (v ? (isEn() ? (v.name || v.nameAr) : (v.nameAr || v.name)) : '');
const tname = t => (t ? (isEn() ? (t.name || t.nameAr) : (t.nameAr || t.name)) : '');
const tdesc = t => (t ? (isEn() ? (t.descriptionEn || t.description) : (t.description || t.descriptionEn)) : '');
const tagLabel = t => (t ? (isEn() ? (t.name || t.nameAr) : (t.nameAr || t.name)) : '');
const vstyle = v => (v ? (isEn() ? (v.styleEn || v.style || '') : (v.style || '')) : '');

if (window.SawtiI18n) window.SawtiI18n.initLang();

const $ = (sel, root = document) => root.querySelector(sel);
const main = $('#main');

const DIALECTS = [
  ['all', 'كل اللهجات'], ['eg', 'مصرية'], ['sa', 'سعودية'], ['sham', 'شامية'],
  ['iq', 'عراقية'], ['ye', 'يمنية'], ['lb', 'لبنانية'], ['msa', 'فصحى']
];
const GENDERS = [['all', 'الكل'], ['male', 'رجالي'], ['female', 'نسائي']];
const dialectName = code => (DIALECTS.find(d => d[0] === code) || [code, code])[1];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    ...opts
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401) openAuth('login');
    const err = new Error(data.error || `خطأ ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ---------------- auth ---------------- */
let authMode = 'login';
function openAuth(mode = 'login') {
  authMode = mode;
  $('#auth-modal').hidden = false;
  $('#auth-title').textContent = mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب';
  $('#auth-sub').textContent = mode === 'login' ? 'ادخل إلى استوديوك الصوتي' : 'حساب واحد، صوت واحد مستنسخ';
  $('#name-field').hidden = mode === 'login';
  $('#auth-submit').textContent = mode === 'login' ? 'دخول' : 'إنشاء الحساب';
  $('#auth-error').hidden = true;
}
function closeAuth() { $('#auth-modal').hidden = true; }
$('#auth-switch').addEventListener('click', () => openAuth(authMode === 'login' ? 'signup' : 'login'));
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeAuth));
$('#auth-modal').addEventListener('click', e => { if (e.target.id === 'auth-modal') closeAuth(); });

/* ---------------- language ---------------- */
async function switchLang(next) {
  if (!window.SawtiI18n) return;
  if (next === window.SawtiI18n.lang()) return;
  window.SawtiI18n.setLang(next, { reload: false });
  if (state.me?.user) {
    api('/api/me/lang', { method: 'POST', body: JSON.stringify({ lang: next }) })
      .then(() => { state.me.lang = next; })
      .catch(() => {});
  }
  renderChrome();
  route();
}
document.querySelectorAll('[data-lang-btn]').forEach(b => {
  b.addEventListener('click', () => switchLang(b.dataset.langBtn));
});

$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const body = Object.fromEntries(fd.entries());
  const btn = $('#auth-submit');
  btn.disabled = true;
  try {
    const payload = { ...body };
    if (window.SawtiI18n) payload.lang = window.SawtiI18n.lang();
    await api(authMode === 'login' ? '/api/auth/login' : '/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) });
    closeAuth();
    e.target.reset();
    await boot();
    toast('أهلاً بك', 'ok');
  } catch (err) {
    $('#auth-error').textContent = err.message;
    $('#auth-error').hidden = false;
  } finally { btn.disabled = false; }
});

async function logout() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  state.me = null;
  location.hash = '#/studio';
  await boot();
}

/* ---------------- boot ---------------- */
async function boot() {
  state.me = await api('/api/me');
  if (state.me.user && state.me.lang && window.SawtiI18n && state.me.lang !== window.SawtiI18n.lang()) {
    window.SawtiI18n.setLang(state.me.lang, { reload: false });
    document.querySelectorAll('[data-lang-btn]').forEach(b => b.classList.toggle('on', b.dataset.langBtn === state.me.lang));
  }
  if (state.me.user) {
    const [v, t, h, g] = await Promise.all([api('/api/voices'), api('/api/tones'), api('/api/history'), api('/api/tags')]);
    state.voices = v.voices;
    state.tones = t.tones;
    state.history = h.items;
    state.tagLibrary = g.tags || [];
    if (!state.selectedVoice) {
      const mine = state.voices.find(x => x.mine);
      state.selectedVoice = (mine || state.voices[0] || {}).id || null;
    }
    if (!state.selectedTone) state.selectedTone = (state.tones[0] || {}).id || null;
  } else {
    state.voices = []; state.tones = []; state.history = []; state.tagLibrary = [];
  }
  renderChrome();
  route();
}

function renderChrome() {
  const u = state.me?.user;
  const brand = document.querySelector('.brand strong');
  if (brand) brand.innerHTML = isEn() ? 'Sawti <em>Studio</em>' : 'صوتي <em>ستوديو</em>';
  $('#nav-admin').hidden = !(u && u.role === 'admin');
  const box = $('#user-box');
  if (u) {
    box.innerHTML = `
      <div class="avatar">${esc((u.name || '?').trim().charAt(0))}</div>
      <div class="user-meta"><b>${esc(u.name)}</b><small>${u.role === 'admin' ? 'مالك المنصة' : 'حساب مستخدم'}</small></div>
      <button class="btn ghost" id="logout-btn" title="خروج">خروج</button>`;
    $('#logout-btn').onclick = logout;
    const q = $('#quota-box');
    q.hidden = false;
    const used = state.me.used || 0, limit = u.dailyChars || 0;
    $('#quota-text').textContent = `${used} / ${limit}`;
    $('#quota-bar').style.width = Math.min(100, limit ? (used / limit) * 100 : 0) + '%';
  } else {
    box.innerHTML = `<button class="btn primary wide" id="login-btn">دخول / حساب جديد</button>`;
    $('#login-btn').onclick = () => openAuth('login');
    $('#quota-box').hidden = true;
  }
  document.querySelectorAll('#nav a').forEach(a => {
    a.classList.toggle('active', location.hash === '#/' + a.dataset.route || (!location.hash && a.dataset.route === 'studio'));
  });
}

/* ---------------- routing ---------------- */
const routes = { studio: viewStudio, library: viewLibrary, voice: viewVoice, history: viewHistory, admin: viewAdmin };
function route() {
  const name = (location.hash.replace('#/', '') || 'studio').split('?')[0];
  const view = routes[name] || viewStudio;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
  if (name === 'admin' && state.me?.user?.role !== 'admin') return viewStudio();
  if (!state.me?.user) return viewGate();
  view();
}
window.addEventListener('hashchange', route);

function viewGate() {
  main.innerHTML = `
    <section class="page-head">
      <div>
        <h1>صوتي ستوديو</h1>
        <p>منصة عربية للتعليق الصوتي واستنساخ صوتك مرة واحدة، بأصوات ونبرات تختارها أنت.</p>
      </div>
      <button class="btn primary" id="gate-login">ابدأ الآن</button>
    </section>
    <div class="card" style="text-align:center;padding:46px 24px">
      <div class="wave" style="justify-content:center;height:60px;margin-bottom:22px">
        ${Array.from({ length: 34 }, (_, i) => `<span style="animation-delay:${(i % 7) * 0.09}s;height:${20 + ((i * 37) % 40)}%"></span>`).join('')}
      </div>
      <h2 style="font-size:22px">اكتب النص، واختر الصوت والنبرة، واستلم التعليق</h2>
      <p class="hint" style="max-width:520px;margin:8px auto 22px">سجّل بحساب واحد لتحصل على استنساخ واحد لصوتك، ومكتبة أصوات، ونبرات أداء جاهزة، وسجل لكل ما أنتجته.</p>
      <button class="btn primary" id="gate-login2">إنشاء حساب</button>
    </div>`;
  $('#gate-login').onclick = () => openAuth('signup');
  $('#gate-login2').onclick = () => openAuth('signup');
}

/* ---------------- studio ---------------- */
function viewStudio() {
  const v = state.voices.find(x => x.id === state.selectedVoice);
  const tone = state.tones.find(t => t.id === state.selectedTone);
  main.innerHTML = `
    <section class="page-head">
      <div>
        <h1>الاستوديو</h1>
        <p>اختر الصوت والنبرة، اكتب النص، ثم ولّد التعليق.</p>
      </div>
      <div class="row"><span class="pill">المحرك: ${esc(engineLabel())}</span></div>
    </section>

    <div class="grid-2">
      <div class="card">
        <h2>١. الصوت</h2>
        <p class="hint">${state.voices.length} صوتاً متاحاً لحسابك</p>
        <div class="chips" id="dialect-chips">
          ${DIALECTS.map(([code, label]) => `<button class="chip ${(state.dialect || 'all') === code ? 'on' : ''}" data-dialect="${code}">${label}</button>`).join('')}
        </div>
        <div class="voice-grid" id="voice-grid">${voiceCards()}</div>
      </div>

      <div class="card">
        <h2>٢. النبرة</h2>
        <p class="hint">${tone ? esc(tdesc(tone)) : 'اختر نبرة الأداء'}</p>
        <div class="chips" id="tone-chips">
          ${state.tones.map(t => `<button class="chip ${t.id === state.selectedTone ? 'on' : ''}" data-tone="${t.id}">${esc(tname(t))}</button>`).join('')}
        </div>
        <div class="tone-facts" id="tone-facts">${tone ? `
          <div><small>الثبات</small><b class="mono">${tone.stability}</b></div>
          <div><small>التعبير</small><b class="mono">${tone.style}</b></div>
          <div><small>السرعة</small><b class="mono">${tone.speed}</b></div>
          <div><small>الطبقة</small><b class="mono">${tone.pitch}</b></div>` : ''}</div>
        <div class="picked-voice">
          <small>الصوت المختار</small>
          <b>${esc(v ? vname(v) : '—')}</b>
          <span>${esc(v ? (vstyle(v) || dialectName(v.dialect)) : '')}</span>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>٣. النص والتوليد</h2>
      <p class="hint">حتى ٣٠٠٠ حرف في المرة. العربية الفصحى واللهجات مدعومة حسب الصوت.</p>

      <div class="tagbar">
        <div class="tagbar-head">
          <div>
            <b>وسوم المشاعر</b>
            <small>تُغيّر الأداء فقط، ولا تُقرأ في الصوت أبداً</small>
          </div>
          <div class="row">
            <div class="seg" id="tag-mode">
              <button type="button" data-mode="cursor" class="${state.tagMode === 'cursor' ? 'on' : ''}">عند المؤشر</button>
              <button type="button" data-mode="line" class="${state.tagMode === 'line' ? 'on' : ''}">بداية السطر</button>
            </div>
            <button class="btn ghost" id="auto-tags" type="button">✨ وسوم تلقائية</button>
          </div>
        </div>
        <div class="chips" id="tag-library">
          ${state.tagLibrary.map(t => `<button type="button" class="chip tag-add" data-tag="${t.id}" title="${esc(t.hint)}">${esc(tname(t))}</button>`).join('')}
        </div>
        <div class="tag-applied" id="tag-applied">${appliedTagsHtml()}</div>
        <div id="tag-proposals"></div>
      </div>

      <textarea class="editor" id="editor" placeholder="اكتب هنا النص الذي تريد سماعه بصوت ${esc(v ? v.nameAr : 'مختار')}..."></textarea>
      <div class="editor-foot">
        <span class="mono" id="counters">٠ حرفاً · ٠ كلمة · ٠ ثانية تقريباً</span>
        <div class="row">
          <button class="btn ghost" id="clear-text" type="button">مسح</button>
          <button class="btn primary" id="generate" type="button">توليد التعليق</button>
        </div>
      </div>
      <div id="result" class="result-slot"></div>
    </div>

    <div class="card">
      <h2>آخر ما أنتجته</h2>
      <p class="hint">أحدث خمسة</p>
      <div id="studio-history">${historyList(state.history.slice(0, 5), true)}</div>
    </div>`;

  $('#dialect-chips').onclick = e => {
    const b = e.target.closest('[data-dialect]'); if (!b) return;
    state.dialect = b.dataset.dialect; viewStudio();
  };
  $('#voice-grid').onclick = e => {
    const b = e.target.closest('[data-voice]'); if (!b) return;
    state.selectedVoice = b.dataset.voice; viewStudio();
  };
  $('#tone-chips').onclick = e => {
    const b = e.target.closest('[data-tone]'); if (!b) return;
    state.selectedTone = b.dataset.tone; viewStudio();
  };
  const ed = $('#editor');
  ed.addEventListener('input', updateCounters);
  if (state.draftText) { ed.value = state.draftText; updateCounters(); }
  ed.addEventListener('input', () => {
    state.draftText = ed.value;
    renderAppliedTags();
  });
  $('#tag-mode').onclick = e => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    state.tagMode = b.dataset.mode;
    document.querySelectorAll('#tag-mode button').forEach(x => x.classList.toggle('on', x.dataset.mode === state.tagMode));
  };
  $('#tag-library').onclick = e => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    addTag(b.dataset.tag);
  };
  $('#tag-applied').onclick = e => {
    const b = e.target.closest('[data-remove]'); if (!b) return;
    removeMarker(Number(b.dataset.remove));
  };
  $('#auto-tags').onclick = autoTags;
  if (state.autoNote) renderAutoNote();
  $('#clear-text').onclick = () => { ed.value = ''; state.draftText = ''; updateCounters(); renderAppliedTags(); };
  $('#generate').onclick = generate;
  if (state.lastResult) renderResult(state.lastResult);
}

function tagName(id) {
  const t = state.tagLibrary.find(x => x.id === id);
  return t ? tagLabel(t) : id;
}

const TAG_MARKER = /\[([^\[\]]{1,24})\]/g;

function tagByName(label) {
  const t = String(label || '').trim();
  return state.tagLibrary.find(x => x.nameAr === t || x.name === t) || state.tagLibrary.find(x => x.id.toLowerCase() === t.toLowerCase()) || null;
}

function editorTagTokens(text) {
  const out = [];
  TAG_MARKER.lastIndex = 0;
  let m;
  while ((m = TAG_MARKER.exec(text))) {
    const tag = tagByName(m[1]);
    out.push({ label: m[1], known: !!tag, tagId: tag ? tag.id : null, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function appliedTagsHtml() {
  const ed = $('#editor');
  const text = ed ? ed.value : (state.draftText || '');
  const tokens = editorTagTokens(text).filter(t => t.known);
  if (!tokens.length) {
    return `<div class="empty small">لا وسوم في النص. اضغط وسماً من الأعلى ليُكتب في موضع المؤشر بصيغة [وسم]، أو استخدم «وسوم تلقائية».</div>`;
  }
  return tokens.map((t, i) => {
    const before = text.slice(0, t.start);
    const line = before.split('\n').length;
    const after = text.slice(t.end, t.end + 26).trim();
    const note = state.autoNote && state.autoNote.items.find(x => x.nameAr === t.label || x.name === t.label || x.marker === `[${t.label}]`);
    return `<span class="tag-chip" title="${esc(note ? 'السبب: ' + note.reason : t.label)}">
      <b>${esc(t.label)}</b>
      <small>سطر ${line}${after ? ' · «' + esc(after) + (text.length > t.end + 26 ? '…' : '') + '»' : ''}</small>
      <button type="button" data-remove="${i}" title="إزالة الوسم من النص">×</button>
    </span>`;
  }).join('');
}

function renderAppliedTags() {
  const box = $('#tag-applied');
  if (box) box.innerHTML = appliedTagsHtml();
}

function insertPosition(ed) {
  const text = ed.value;
  const pos = ed.selectionStart == null ? text.length : ed.selectionStart;
  if (state.tagMode === 'line') {
    const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    let i = lineStart;
    while (i < text.length && /\s/.test(text[i])) i++;
    return i;
  }
  return pos;
}

function insertMarker(marker, at) {
  const ed = $('#editor');
  if (!ed) return;
  const pos = Math.max(0, Math.min(ed.value.length, at == null ? insertPosition(ed) : at));
  const before = ed.value.slice(0, pos);
  const after = ed.value.slice(pos);
  const glue = before.length && !/\s$/.test(before) ? ' ' : '';
  ed.value = before + glue + marker + ' ' + after;
  const caret = pos + glue.length + marker.length + 1;
  ed.focus();
  ed.setSelectionRange(caret, caret);
  state.draftText = ed.value;
  updateCounters();
  renderAppliedTags();
}

function addTag(tagId) {
  const tag = state.tagLibrary.find(t => t.id === tagId);
  if (!tag) return;
  insertMarker(`[${tagLabel(tag)}]`);
  toast(`أُضيف وسم [${tagLabel(tag)}] إلى النص`, 'ok');
}

function removeMarker(index) {
  const ed = $('#editor');
  if (!ed) return;
  const tokens = editorTagTokens(ed.value).filter(t => t.known);
  const t = tokens[index];
  if (!t) return;
  ed.value = ed.value.slice(0, t.start) + ed.value.slice(t.end).replace(/^\s/, '');
  state.draftText = ed.value;
  updateCounters();
  renderAppliedTags();
}

async function autoTags() {
  const ed = $('#editor');
  if (!ed) return;
  if (ed.value.trim().length < 2) return toast('اكتب نصاً أولاً', 'err');
  const btn = $('#auto-tags');
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'يحلّل النص…';
  try {
    const out = await api('/api/tags/auto', { method: 'POST', body: JSON.stringify({ text: ed.value }) });
    const props = out.proposals || [];
    if (!props.length) {
      state.autoNote = null; state.autoUndo = null; renderAutoNote();
      toast('لم أجد إشارات انفعال واضحة — النص يبدو محايداً.', '');
      return;
    }
    const before = ed.value;
    /* insert from the end so earlier positions stay valid */
    const localTag = p => state.tagLibrary.find(x => x.id === p.tagId);
    [...props].sort((a, b) => b.rawPosition - a.rawPosition)
      .forEach(p => {
        const t = localTag(p);
        insertMarker(`[${t ? tagLabel(t) : (p.nameAr || p.tagId)}]`, p.rawPosition);
      });
    state.autoUndo = { before, count: props.length };
    state.autoNote = { count: props.length, items: props.map(p => {
      const t = localTag(p);
      return { marker: `[${t ? tagLabel(t) : p.nameAr}]`, reason: p.reason, nameAr: p.nameAr, name: t ? t.name : '' };
    }) };
    renderAutoNote();
    toast(`أُضيف ${props.length} وسماً — عدّلها أو احذفها من النص كأي نص`, 'ok');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}

function renderAutoNote() {
  const box = $('#tag-proposals');
  if (!box) return;
  const n = state.autoNote;
  if (!n) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="auto-note">
      <div class="auto-note-head">
        <b>أُضيف ${n.count} وسماً تلقائياً إلى النص</b>
        <button class="btn ghost" type="button" id="auto-undo">تراجع</button>
      </div>
      <div class="auto-note-list">
        ${n.items.map(i => `<span class="auto-note-item" title="${esc(i.reason)}"><b>${esc(i.marker)}</b><small>${esc(i.reason)}</small></span>`).join('')}
      </div>
      <small class="muted">الوسوم الآن جزء من النص: عدّلها أو احذفها كأي نص، أو اضغط «تراجع» لإزالتها كلها.</small>
    </div>`;
  const undo = $('#auto-undo');
  if (undo) undo.onclick = () => {
    const ed = $('#editor');
    if (!ed || !state.autoUndo) return;
    ed.value = state.autoUndo.before;
    state.draftText = ed.value;
    state.autoUndo = null; state.autoNote = null;
    updateCounters(); renderAppliedTags(); renderAutoNote();
    toast('تم التراجع عن الوسوم المضافة', '');
  };
}

function renderResult(out) {
  const slot = document.getElementById('result');
  if (!slot) return;
  const when = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  slot.innerHTML = `
    <div class="result-card">
      <div class="result-head">
        <div>
          <b>التعليق جاهز</b>
          <small>${out.chars} حرفاً · ${esc(out.provider)} · ${(out.ms / 1000).toFixed(1)} ثانية معالجة · ${when}</small>
        </div>
        <a class="btn ghost" href="${out.url}" download>تنزيل الملف</a>
      </div>
      <audio controls autoplay src="${out.url}"></audio>
      ${out.tags && out.tags.length ? `<div class="tag-row">${out.tags.map(t => `<span class="tag-chip static"><b>${esc(isEn() ? (state.tagLibrary.find(x => x.id === t.tagId) || {}).name || t.nameAr : t.nameAr)}</b></span>`).join('')}</div>` : ''}
      <div class="result-foot">
        <span>المتبقي من حصتك اليوم ${out.remaining} حرف</span>
        ${out.failover && out.failover.length ? '<span class="pill ok">تم التحويل تلقائياً إلى محرك الاحتياط</span>' : ''}
      </div>
    </div>`;
}

function voiceCards() {
  const d = state.dialect || 'all';
  const list = state.voices.filter(v => d === 'all' || v.dialect === d);
  if (!list.length) return `<div class="empty" style="grid-column:1/-1">لا أصوات في هذه اللهجة بعد. أضف أصواتاً من لوحة التحكم.</div>`;
  return list.map(v => `
    <button class="voice ${v.id === state.selectedVoice ? 'on' : ''}" data-voice="${v.id}">
      <div class="vname">${esc(vname(v))}</div>
      <div class="vstyle">${esc(vstyle(v))}</div>
      <span class="vtag ${v.mine ? 'clone' : v.provider === 'demo' ? 'demo' : ''}">${v.mine ? 'صوتك المستنسخ' : v.provider === 'demo' ? 'تجريبي' : dialectName(v.dialect)}</span>
    </button>`).join('');
}

function updateCounters() {
  const text = $('#editor').value;
  const chars = [...text].length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const secs = Math.round(chars / 14);
  $('#counters').textContent = `${chars} حرفاً · ${words} كلمة · ${secs} ثانية تقريباً`;
}

async function generate() {
  const text = $('#editor').value.trim();
  if (text.length < 2) return toast('اكتب نصاً أولاً', 'err');
  if (!state.selectedVoice) return toast('اختر صوتاً', 'err');
  const btn = $('#generate');
  btn.disabled = true;
  btn.textContent = 'جارٍ التوليد…';
  try {
    const out = await api('/api/tts', {
      method: 'POST',
      body: JSON.stringify({ text, voiceId: state.selectedVoice, toneId: state.selectedTone })
    });
    state.lastResult = out;
    renderResult(out);
    const [me, h] = await Promise.all([api('/api/me'), api('/api/history')]);
    state.me = me; state.history = h.items;
    renderChrome();
    const hist = document.getElementById('studio-history');
    if (hist) hist.innerHTML = historyList(state.history.slice(0, 5), true);
    const player = document.querySelector('#result .player');
    if (player) player.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast(out.failover && out.failover.length ? 'تم التوليد على محرك الاحتياط' : 'تم التوليد', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'توليد التعليق';
  }
}

function historyList(items, compact) {
  if (!items.length) return `<div class="empty">لا شيء بعد. أول تعليق لك سيظهر هنا.</div>`;
  return `<div class="history">${items.map(h => `
    <div class="hitem">
      <div style="flex:1;min-width:0">
        <div class="htext">${esc(h.text)}</div>
        <div class="hmeta">${esc(h.voiceName || '')} · ${h.chars} حرفاً · ${new Date(h.createdAt).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}${h.status === 'error' ? ' · فشل' : ''}</div>
        ${h.tags && h.tags.length ? `<div class="tag-row">${h.tags.map(t => `<span class="tag-chip static"><b>${esc(isEn() ? (state.tagLibrary.find(x => x.id === t.tagId) || {}).name || t.nameAr : t.nameAr)}</b></span>`).join('')}</div>` : ''}
      </div>
      ${h.url ? `<audio controls preload="none" src="${h.url}" style="width:${compact ? 150 : 220}px"></audio>` : ''}
    </div>`).join('')}</div>`;
}
function bindHistoryPlayers() {}

/* ---------------- library ---------------- */
function viewLibrary() {
  const d = state.dialect || 'all';
  const g = state.gender || 'all';
  const list = state.voices.filter(v => (d === 'all' || v.dialect === d) && (g === 'all' || v.gender === g));
  main.innerHTML = `
    <section class="page-head">
      <div><h1>مكتبة الأصوات</h1><p>${state.voices.length} صوتاً متاحاً. اختر صوتاً لاستخدامه في الاستوديو.</p></div>
    </section>
    <div class="card">
      <div class="chips" id="lib-dialects">${DIALECTS.map(([c, l]) => `<button class="chip ${d === c ? 'on' : ''}" data-dialect="${c}">${l}</button>`).join('')}</div>
      <div class="chips" style="margin-top:8px" id="lib-genders">${GENDERS.map(([c, l]) => `<button class="chip ${g === c ? 'on' : ''}" data-gender="${c}">${l}</button>`).join('')}</div>
      <div class="voice-grid" style="margin-top:16px">${list.map(v => `
        <button class="voice ${v.id === state.selectedVoice ? 'on' : ''}" data-use="${v.id}">
          <div class="vname">${esc(vname(v))}</div>
          <div class="vstyle">${esc(vstyle(v))}</div>
          <span class="vtag ${v.mine ? 'clone' : v.provider === 'demo' ? 'demo' : ''}">${v.mine ? 'صوتك المستنسخ' : v.provider === 'demo' ? 'تجريبي' : dialectName(v.dialect)}</span>
        </button>`).join('') || `<div class="empty" style="grid-column:1/-1">لا نتائج</div>`}</div>
    </div>`;
  $('#lib-dialects').onclick = e => { const b = e.target.closest('[data-dialect]'); if (b) { state.dialect = b.dataset.dialect; viewLibrary(); } };
  $('#lib-genders').onclick = e => { const b = e.target.closest('[data-gender]'); if (b) { state.gender = b.dataset.gender; viewLibrary(); } };
  main.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    state.selectedVoice = b.dataset.use;
    location.hash = '#/studio';
  });
}

/* ---------------- my voice ---------------- */
function viewVoice() {
  const clone = state.me.clone;
  const ready = state.me.cloneEngine !== 'demo';
  main.innerHTML = `
    <section class="page-head">
      <div><h1>صوتي المستنسخ</h1><p>استنساخ واحد لكل مستخدم. العينة من ١٠ ثوانٍ إلى ٥ دقائق، وبجودة نظيفة.</p></div>
    </section>
    ${clone ? `
      <div class="card">
        <h2>صوتك جاهز</h2>
        <p class="hint">استُنسخ في ${new Date(clone.createdAt).toLocaleString('ar-EG')} على محرك ${esc(clone.provider)}</p>
        <div class="row" style="margin-top:10px">
          <span class="pill ok">${esc(clone.name)}</span>
          <button class="btn primary" id="use-clone">استخدمه في الاستوديو</button>
        </div>
        <p class="hint" style="margin-top:16px">لتغيير الصوت المستنسخ، تواصل مع إدارة المنصة لإعادة ضبطه.</p>
      </div>` : `
      <div class="card">
        ${ready ? '' : `<div class="notice" style="margin-bottom:14px">الاستنساخ غير مهيأ بعد: لا يوجد مفتاح لمحرك الاستنساخ. أضف مفتاح ElevenLabs أو MiniMax من لوحة التحكم، ثم أعد المحاولة.</div>`}
        <h2>ارفع عينة صوتك</h2>
        <p class="hint">تسجيل واضح، بدون موسيقى أو ضجيج، بلهجتك الطبيعية.</p>
        <div class="drop" id="drop">
          <b>اسحب ملفاً هنا أو اضغط للاختيار</b>
          <small>WAV أو MP3 · حتى ٢٠ ميجابايت · ١٠ ثوانٍ إلى ٥ دقائق</small>
          <div id="file-name" class="hint" style="margin-top:8px"></div>
        </div>
        <input type="file" id="file-input" accept="audio/*" hidden />
        <div class="grid-2" style="margin-top:14px;grid-template-columns:1fr 1fr">
          <label class="field"><span>اسم الصوت</span><input id="clone-name" type="text" placeholder="صوتي" /></label>
          <label class="field"><span>اللهجة</span>
            <select id="clone-dialect">${DIALECTS.filter(d => d[0] !== 'all').map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}</select>
          </label>
        </div>
        <label class="check"><input type="checkbox" id="consent" />
          <span>أؤكد أن هذا الصوت صوتي، وأن لي الحق في استخدامه، وأوافق على استنساخه واستخدامه لتوليد تعليق صوتي على هذه المنصة.</span>
        </label>
        <div class="row" style="margin-top:14px">
          <button class="btn primary" id="clone-btn" ${ready ? '' : 'disabled'}>استنسخ صوتي</button>
          <span class="hint" id="clone-status"></span>
        </div>
      </div>`}
    <div class="card">
      <h2>كيف نحافظ على جودة الاستنساخ</h2>
      <ul class="hint" style="line-height:2.1;padding-inline-start:18px">
        <li>سجّل في غرفة هادئة، والميكروفون على بعد ١٥–٢٠ سم.</li>
        <li>اقرأ فقرة كاملة بإيقاعك الطبيعي، بدون تمثيل مبالغ.</li>
        <li>الأفضل دقيقة إلى دقيقتين من الكلام المتصل.</li>
        <li>لا تستنسخ صوت شخص آخر بدون إذن مكتوب منه.</li>
      </ul>
    </div>`;
  if (clone) {
    $('#use-clone').onclick = () => {
      const mine = state.voices.find(v => v.mine);
      if (mine) state.selectedVoice = mine.id;
      location.hash = '#/studio';
    };
    return;
  }
  let file = null;
  const drop = $('#drop'), input = $('#file-input');
  drop.onclick = () => input.click();
  input.onchange = () => { file = input.files[0]; if (file) $('#file-name').textContent = `${file.name} · ${(file.size / 1048576).toFixed(1)} ميجابايت`; };
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => {
    file = e.dataTransfer.files[0];
    if (file) $('#file-name').textContent = `${file.name} · ${(file.size / 1048576).toFixed(1)} ميجابايت`;
  });
  $('#clone-btn').onclick = async () => {
    if (!file) return toast('اختر ملفاً صوتياً', 'err');
    if (!$('#consent').checked) return toast('أكد موافقتك على استنساخ صوتك', 'err');
    const fd = new FormData();
    fd.append('sample', file);
    fd.append('consent', 'true');
    fd.append('name', $('#clone-name').value || 'صوتي');
    fd.append('dialect', $('#clone-dialect').value);
    const btn = $('#clone-btn');
    btn.disabled = true;
    $('#clone-status').textContent = 'جارٍ الاستنساخ… قد يستغرق دقيقة';
    try {
      await api('/api/clone', { method: 'POST', body: fd });
      await boot();
      toast('تم استنساخ صوتك', 'ok');
    } catch (e) {
      toast(e.message, 'err');
      $('#clone-status').textContent = '';
      btn.disabled = false;
    }
  };
}

/* ---------------- history ---------------- */
function viewHistory() {
  main.innerHTML = `
    <section class="page-head"><div><h1>سجلي</h1><p>كل تعليق أنتجته، جاهز للاستماع أو التنزيل.</p></div></section>
    <div class="card">${historyList(state.history)}</div>`;
}

/* ---------------- admin ---------------- */
function engineLabel() {
  const e = state.me?.engine || {};
  const active = Object.entries(e).find(([, v]) => v.ready && v.label) || [];
  const cl = state.me?.cloneEngine || 'demo';
  const map = { demo: isEn() ? 'Demo' : 'تجريبي', gemini: 'Gemini TTS', elevenlabs: 'ElevenLabs', minimax: 'MiniMax' };
  return map[cl] || cl;
}

async function viewAdmin() {
  const tabs = [['overview', 'نظرة عامة'], ['voices', 'الأصوات'], ['tones', 'النبرات'], ['users', 'المستخدمون'], ['settings', 'الإعدادات']];
  main.innerHTML = `
    <section class="page-head"><div><h1>لوحة التحكم</h1><p>كل ما يخص المكتبة والمحركات والمستخدمين.</p></div></section>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${state.adminTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="admin-body"><div class="card">جارٍ التحميل…</div></div>`;
  main.querySelector('.tabs').onclick = e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    state.adminTab = b.dataset.tab; viewAdmin();
  };
  const body = $('#admin-body');
  if (state.adminTab === 'overview') {
    const o = await api('/api/admin/overview');
    state.adminData.overview = o;
    body.innerHTML = `
      <div class="card">
        <div class="stat-grid">
          <div class="stat"><b>${o.users}</b><small>مستخدم</small></div>
          <div class="stat"><b>${o.voices}</b><small>صوت في المكتبة</small></div>
          <div class="stat"><b>${o.clones}</b><small>استنساخ</small></div>
          <div class="stat"><b>${o.generations}</b><small>تعليق مُنتج</small></div>
          <div class="stat"><b>${o.chars.toLocaleString('ar-EG')}</b><small>حرف تم توليده</small></div>
          <div class="stat"><b>${o.todayCount}</b><small>اليوم</small></div>
        </div>
      </div>
      <div class="card">
        <h2>حالة المحركات</h2>
        <p class="hint">المفتاح يُقرأ من متغيرات البيئة على الخادم. لا يظهر في المتصفح أبداً.</p>
        <table><thead><tr><th>المحرك</th><th>الاستنساخ</th><th>التوليد</th><th>الحالة</th></tr></thead><tbody>
          ${Object.entries(o.engine).map(([k, v]) => `<tr>
            <td><b>${esc(k)}</b><div class="hint" style="margin:2px 0 0">${esc(v.label)}</div></td>
            <td>${k === 'demo' ? '—' : k === 'gemini' ? 'غير مدعوم' : 'مدعوم'}</td>
            <td>${k === 'gemini' ? 'أصوات مكتبة فقط' : 'مدعوم'}</td>
            <td><span class="pill ${v.ready ? 'ok' : 'no'}">${v.ready ? 'مهيأ' : 'بدون مفتاح'}</span></td>
          </tr>`).join('')}
        </tbody></table>
        <p class="hint" style="margin-top:12px">محرك الاستنساخ الحالي: <b>${esc(o.cloneEngine)}</b></p>
      </div>`;
  } else if (state.adminTab === 'voices') {
    const v = await api('/api/voices');
    body.innerHTML = `
      <div class="card">
        <h2>إضافة صوت</h2>
        <p class="hint">أضف أي صوت من حسابك على المحرك: الصق معرّف الصوت (voice id) واسمه ولهجته.</p>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>الاسم بالعربية</span><input id="v-name" placeholder="مثال: يوسف" /></label>
          <label class="field"><span>المعرّف على المحرك</span><input id="v-pid" placeholder="voice id" dir="ltr" /></label>
          <label class="field"><span>المحرك</span><select id="v-provider"><option value="elevenlabs">ElevenLabs</option><option value="minimax">MiniMax</option><option value="gemini">Gemini TTS</option><option value="demo">تجريبي</option></select></label>
          <label class="field"><span>اللهجة</span><select id="v-dialect">${DIALECTS.filter(d => d[0] !== 'all').map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}</select></label>
          <label class="field"><span>النوع</span><select id="v-gender"><option value="male">رجالي</option><option value="female">نسائي</option></select></label>
          <label class="field"><span>الطابع</span><input id="v-style" placeholder="وثائقي، إعلاني، بودكاست…" /></label>
          <label class="field"><span>محرك الاحتياط</span><select id="v-fb-provider"><option value="">بدون</option><option value="elevenlabs">ElevenLabs</option><option value="minimax">MiniMax</option><option value="gemini">Gemini TTS</option></select></label>
          <label class="field"><span>معرّف الصوت على محرك الاحتياط</span><input id="v-fb-id" placeholder="اختياري" dir="ltr" /></label>
        </div>
        <div class="row">
          <button class="btn primary" id="v-add">إضافة الصوت</button>
          <button class="btn ghost" id="v-eleven">أضف أصوات ElevenLabs الجاهزة</button>
          <button class="btn ghost" id="v-gemini">أضف أصوات Gemini الستة</button>
        </div>
        <p class="hint" style="margin-top:10px">التوليد يبدأ بمحرك الصوت الأساسي؛ إن فشل (انقطاع، حصة، صوت غير متاح) يُعاد الطلب تلقائياً على محرك الاحتياط بنفس النص، بدون أن يلاحظ المستخدم.</p>
      </div>
      <div class="card">
        <h2>الأصوات الحالية</h2>
        <table><thead><tr><th>الاسم</th><th>المحرك</th><th>الاحتياط</th><th>اللهجة</th><th>النوع</th><th></th></tr></thead><tbody>
        ${v.voices.map(x => `<tr>
          <td>${esc(vname(x))} ${x.mine ? '<span class="pill">مستنسخ</span>' : ''}</td>
          <td>${esc(x.provider)}</td>
          <td>${x.fallbackProvider ? `<span class="pill ok">${esc(x.fallbackProvider)}</span>` : '<span class="pill">—</span>'}</td>
          <td>${dialectName(x.dialect)}</td>
          <td>${x.gender === 'female' ? 'نسائي' : 'رجالي'}</td>
          <td>${x.library ? `<button class="btn danger" data-del="${x.id}">أرشفة</button>` : '<span class="pill">—</span>'}</td>
        </tr>`).join('')}
        </tbody></table>
      </div>`;
    $('#v-add').onclick = async () => {
      try {
        await api('/api/admin/voices', {
          method: 'POST',
          body: JSON.stringify({
            nameAr: $('#v-name').value, provider: $('#v-provider').value, providerVoiceId: $('#v-pid').value,
            dialect: $('#v-dialect').value, gender: $('#v-gender').value, style: $('#v-style').value,
            fallbackProvider: $('#v-fb-provider').value, fallbackVoiceId: $('#v-fb-id').value
          })
        });
        toast('تمت إضافة الصوت', 'ok');
        await boot(); viewAdmin();
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#v-eleven').onclick = async () => {
      try {
        const r = await api('/api/admin/voices/preset/elevenlabs', { method: 'POST' });
        toast(`أُضيف ${r.added} صوتاً${r.skipped && r.skipped.length ? ' · تجاهلنا ' + r.skipped.length : ''}`, 'ok');
        await boot(); viewAdmin();
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#v-gemini').onclick = async () => {
      try { const r = await api('/api/admin/voices/preset/gemini', { method: 'POST' }); toast(`أُضيف ${r.added} صوتاً`, 'ok'); await boot(); viewAdmin(); }
      catch (e) { toast(e.message, 'err'); }
    };
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('أرشفة هذا الصوت؟')) return;
      await api('/api/admin/voices/' + b.dataset.del, { method: 'DELETE' }).catch(e => toast(e.message, 'err'));
      await boot(); viewAdmin();
    });
  } else if (state.adminTab === 'tones') {
    const t = await api('/api/tones');
    body.innerHTML = `
      <div class="card">
        <h2>نبرة جديدة</h2>
        <p class="hint">النبرة تضبط الثبات، التعبير، السرعة، والطبقة.</p>
        <div class="grid-2" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>الاسم</span><input id="t-name" placeholder="راوي وثائقي" /></label>
          <label class="field"><span>الوصف</span><input id="t-desc" placeholder="هادئ ورزين…" /></label>
          <label class="field"><span>الثبات</span><input id="t-stab" type="number" step="0.05" min="0" max="1" value="0.5" /></label>
          <label class="field"><span>التعبير</span><input id="t-style" type="number" step="0.05" min="0" max="1" value="0.4" /></label>
          <label class="field"><span>السرعة</span><input id="t-speed" type="number" step="0.05" min="0.5" max="2" value="1" /></label>
          <label class="field"><span>الطبقة</span><input id="t-pitch" type="number" step="0.05" min="0.5" max="2" value="1" /></label>
        </div>
        <button class="btn primary" id="t-add">إضافة النبرة</button>
      </div>
      <div class="card">
        <h2>النبرات</h2>
        <table><thead><tr><th>الاسم</th><th>الوصف</th><th>ثبات</th><th>تعبير</th><th>سرعة</th><th>طبقة</th><th></th></tr></thead><tbody>
        ${t.tones.map(x => `<tr>
          <td><b>${esc(tname(x))}</b></td><td class="hint">${esc(tdesc(x))}</td>
          <td class="mono">${x.stability}</td><td class="mono">${x.style}</td><td class="mono">${x.speed}</td><td class="mono">${x.pitch}</td>
          <td><button class="btn danger" data-deltone="${x.id}">حذف</button></td>
        </tr>`).join('')}
        </tbody></table>
      </div>`;
    $('#t-add').onclick = async () => {
      try {
        await api('/api/admin/tones', {
          method: 'POST',
          body: JSON.stringify({
            nameAr: $('#t-name').value, description: $('#t-desc').value, stability: $('#t-stab').value,
            style: $('#t-style').value, speed: $('#t-speed').value, pitch: $('#t-pitch').value
          })
        });
        toast('تمت إضافة النبرة', 'ok'); await boot(); viewAdmin();
      } catch (e) { toast(e.message, 'err'); }
    };
    body.querySelectorAll('[data-deltone]').forEach(b => b.onclick = async () => {
      if (!confirm('حذف هذه النبرة؟')) return;
      await api('/api/admin/tones/' + b.dataset.deltone, { method: 'DELETE' }).catch(e => toast(e.message, 'err'));
      await boot(); viewAdmin();
    });
  } else if (state.adminTab === 'users') {
    const [u, c] = await Promise.all([api('/api/admin/users'), api('/api/admin/clones')]);
    body.innerHTML = `
      <div class="card">
        <h2>المستخدمون</h2>
        <p class="hint">${u.users.length} حساباً. الحصة اليومية بالحروف.</p>
        <table><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الحصة اليومية</th><th>استنساخ</th><th>الحالة</th><th></th></tr></thead><tbody>
        ${u.users.map(x => `<tr>
          <td>${esc(x.name)}</td><td dir="ltr" style="font-size:12px">${esc(x.email)}</td>
          <td><span class="pill ${x.role === 'admin' ? 'ok' : ''}">${x.role === 'admin' ? 'مالك' : 'مستخدم'}</span></td>
          <td><input type="number" value="${x.dailyChars}" data-quota="${x.id}" style="width:110px;padding:6px 8px" /></td>
          <td><span class="pill ${x.canClone ? 'ok' : 'no'}">${x.canClone ? 'مسموح' : 'ممنوع'}</span></td>
          <td><span class="pill ${x.blocked ? 'no' : 'ok'}">${x.blocked ? 'موقوف' : 'نشط'}</span></td>
          <td class="row">
            <button class="btn ghost" data-toggle-clone="${x.id}" data-val="${x.canClone ? 0 : 1}">${x.canClone ? 'منع' : 'سماح'}</button>
            <button class="btn ghost" data-toggle-block="${x.id}" data-val="${x.blocked ? 0 : 1}">${x.blocked ? 'تفعيل' : 'إيقاف'}</button>
          </td>
        </tr>`).join('')}
        </tbody></table>
      </div>
      <div class="card">
        <h2>الاستنساخات</h2>
        <p class="hint">${c.clones.length} استنساخاً. إعادة الضبط تسمح للمستخدم بالاستنساخ مرة أخرى.</p>
        ${c.clones.length ? `<table><thead><tr><th>المستخدم</th><th>الصوت</th><th>المحرك</th><th>التاريخ</th><th></th></tr></thead><tbody>
          ${c.clones.map(x => `<tr><td>${esc(x.name)}<div class="hint" style="margin:0" dir="ltr">${esc(x.email)}</div></td>
            <td>${esc(x.voice)}</td><td>${esc(x.provider)}</td><td class="hint">${new Date(x.createdAt).toLocaleDateString('ar-EG')}</td>
            <td><button class="btn danger" data-reset="${x.userId}">إعادة ضبط</button></td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">لا استنساخات بعد</div>'}
      </div>`;
    body.querySelectorAll('[data-quota]').forEach(inp => inp.onchange = async () => {
      await api('/api/admin/users/' + inp.dataset.quota, { method: 'PATCH', body: JSON.stringify({ dailyChars: +inp.value }) }).catch(e => toast(e.message, 'err'));
      toast('تم تحديث الحصة', 'ok');
    });
    body.querySelectorAll('[data-toggle-clone]').forEach(b => b.onclick = async () => {
      await api('/api/admin/users/' + b.dataset.toggleClone, { method: 'PATCH', body: JSON.stringify({ canClone: b.dataset.val === '1' }) }).catch(e => toast(e.message, 'err'));
      viewAdmin();
    });
    body.querySelectorAll('[data-toggle-block]').forEach(b => b.onclick = async () => {
      await api('/api/admin/users/' + b.dataset.toggleBlock, { method: 'PATCH', body: JSON.stringify({ blocked: b.dataset.val === '1' }) }).catch(e => toast(e.message, 'err'));
      viewAdmin();
    });
    body.querySelectorAll('[data-reset]').forEach(b => b.onclick = async () => {
      if (!confirm('إعادة ضبط استنساخ هذا المستخدم؟')) return;
      await api('/api/admin/clones/' + b.dataset.reset + '/reset', { method: 'POST' }).catch(e => toast(e.message, 'err'));
      toast('تمت إعادة الضبط', 'ok'); viewAdmin();
    });
  } else {
    const o = await api('/api/admin/overview');
    body.innerHTML = `
      <div class="card">
        <h2>إعدادات المنصة</h2>
        <p class="hint">اسم الموقع ومحركات التوليد والاستنساخ.</p>
        <label class="field"><span>اسم الموقع</span><input id="s-name" value="${esc(o.settings.site_name)}" /></label>
        <label class="field"><span>محرك الاستنساخ</span>
          <select id="s-clone">
            ${['auto', 'elevenlabs', 'minimax', 'demo'].map(v => `<option value="${v}" ${o.settings.clone_engine === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <button class="btn primary" id="s-save">حفظ</button>
      </div>
      <div class="card">
        <h2>كيف تضيف مفاتيح المحركات</h2>
        <p class="hint">المفاتيح تُضبط على الخادم كمتغيرات بيئة، ثم يُعاد تشغيل الخدمة.</p>
        <table><thead><tr><th>المحرك</th><th>المتغير</th><th>ما يفعله</th></tr></thead><tbody>
          <tr><td>ElevenLabs</td><td dir="ltr" class="mono">ELEVENLABS_API_KEY</td><td>استنساخ فوري + توليد بـ ٣٢ لغة</td></tr>
          <tr><td>MiniMax</td><td dir="ltr" class="mono">MINIMAX_API_KEY</td><td>استنساخ سريع + عربية</td></tr>
          <tr><td>Gemini</td><td dir="ltr" class="mono">GEMINI_API_KEY</td><td>أصوات مكتبة، بدون استنساخ</td></tr>
        </tbody></table>
      </div>`;
    $('#s-save').onclick = async () => {
      await api('/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify({ site_name: $('#s-name').value, clone_engine: $('#s-clone').value })
      }).catch(e => toast(e.message, 'err'));
      toast('تم الحفظ', 'ok');
      await boot(); viewAdmin();
    };
  }
}

/* ---------------- start ---------------- */
boot().catch(e => {
  main.innerHTML = `<div class="card"><h2>تعذر تحميل المنصة</h2><p class="hint">${esc(e.message)}</p></div>`;
});
