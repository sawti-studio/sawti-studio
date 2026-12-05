const state = {
  me: null, voices: [], tones: [], history: [],
  selectedVoice: null, selectedTone: null, lastResult: null,
  lang: 'ar', dialect: 'all', style: 'all', gender: 'all',
  tags: [], tagLibrary: [], tagMode: 'cursor', tagProposals: null, autoNote: null, autoUndo: null,
  adminTab: 'overview', adminData: {}, speed: 1,
  enhanced: null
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
  ['all', 'كل اللهجات'], ['eg', 'مصرية'], ['sa', 'سعودية'], ['ae', 'إماراتية'], ['kw', 'كويتية'],
  ['qa', 'قطرية'], ['bh', 'بحرينية'], ['om', 'عمانية'], ['jo', 'أردنية'], ['lb', 'لبنانية'],
  ['sy', 'سورية'], ['sham', 'شامية'], ['ps', 'فلسطينية'], ['iq', 'عراقية'], ['ye', 'يمنية'], ['sd', 'سودانية'],
  ['ly', 'ليبية'], ['tn', 'تونسية'], ['dz', 'جزائرية'], ['ma', 'مغربية'], ['msa', 'فصحى'], ['en', 'إنجليزي']
];
const GENDERS = [['all', 'الكل'], ['male', 'رجالي'], ['female', 'نسائي'], ['child', 'أطفال']];
const DIALECT_EN = {
  all: 'All dialects', eg: 'Egyptian', sa: 'Saudi', ae: 'Emirati', kw: 'Kuwaiti', qa: 'Qatari',
  bh: 'Bahraini', om: 'Omani', jo: 'Jordanian', lb: 'Lebanese', sy: 'Syrian', sham: 'Levantine',
  ps: 'Palestinian', iq: 'Iraqi', ye: 'Yemeni', sd: 'Sudanese', ly: 'Libyan', tn: 'Tunisian',
  dz: 'Algerian', ma: 'Moroccan', ms: 'Standard Arabic', msa: 'Standard Arabic', fusha: 'Standard Arabic', fushaa: 'Standard Arabic', standard: 'Standard Arabic', en: 'English', ar: 'Arabic'
};
const dialectName = code => (isEn() && DIALECT_EN[code]) || (DIALECTS.find(d => d[0] === code) || [code, code])[1];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let previewAudio = null;
function playPreview(voiceId, btn) {
  if (previewAudio) { previewAudio.pause(); previewAudio = null; }
  document.querySelectorAll('.play-btn.playing').forEach(b => b.classList.remove('playing'));
  btn.classList.add('loading');
  fetch('/api/voice/' + encodeURIComponent(voiceId) + '/preview', { credentials: 'include' })
    .then(r => r.json().then(d => ({ ok: r.ok, d })))
    .then(({ ok, d }) => {
      btn.classList.remove('loading');
      if (!ok || !d.url) { toast(isEn() ? 'This preview is still being prepared' : 'العينة لسه بتتجهز، جرّب تاني بعد شوية', 'warn'); return; }
      previewAudio = new Audio(d.url);
      previewAudio.play().then(() => {
        btn.classList.add('playing');
        previewAudio.onended = () => btn.classList.remove('playing');
      }).catch(() => toast(isEn() ? 'Could not play the sample' : 'تعذر تشغيل العينة', 'err'));
    })
    .catch(() => { btn.classList.remove('loading'); toast(isEn() ? 'Could not play the sample' : 'تعذر تشغيل العينة', 'err'); });
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
async function api(path, opts = {}) {
  const langHeader = isEn() ? { 'x-lang': 'en' } : { 'x-lang': 'ar' };
  /* a request that never answers is worse than a request that fails: with a
     timeout the button always comes back and the text is never lost */
  const { timeoutMs, ...rest } = opts;
  let timer = null;
  if (timeoutMs) {
    const ctrl = new AbortController();
    rest.signal = ctrl.signal;
    timer = setTimeout(() => ctrl.abort(), timeoutMs);
  }
  let res;
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      headers: rest.body instanceof FormData ? { ...langHeader } : { 'Content-Type': 'application/json', ...langHeader },
      ...rest
    });
  } catch (e) {
    if (timer) clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      const err = new Error(isEn() ? 'The engine took too long to answer.' : 'المحرك أخد وقت أطول من اللازم.');
      err.code = 'timeout';
      throw err;
    }
    throw e;
  }
  if (timer) clearTimeout(timer);
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401) openAuth('login');
    const err = new Error(data.error || (isEn() ? `Error ${res.status}` : `خطأ ${res.status}`));
    err.status = res.status;
    err.code = data.code || '';
    err.detail = data.detail || '';
    throw err;
  }
  return data;
}


/* ---------------- engine outage: hold the text, resume on its own ----------------
   The clone engine lives on a tunnel that drops. While it is down the page keeps
   the text, says one plain line, and watches /api/engine/health; when the engine
   answers again the same request is sent without the user pressing anything. */
let engineHold = false;
let engineAutoTries = 0;

function waitForEngine(maxMs = 20 * 60 * 1000) {
  const t0 = Date.now();
  return new Promise(resolve => {
    const tick = async () => {
      try {
        const r = await fetch('/api/engine/health', { credentials: 'same-origin', cache: 'no-store' });
        const d = await r.json();
        if (d && d.up) return resolve(true);
      } catch { /* the worker itself being unreachable is still "not yet" */ }
      if (Date.now() - t0 > maxMs) return resolve(false);
      setTimeout(tick, 8000);
    };
    setTimeout(tick, 4000);
  });
}

/* ---------------- auth ---------------- */
let authMode = 'login';
function openAuth(mode = 'login') {
  authMode = mode;
  const gb = document.getElementById('google-btn');
  if (gb) gb.onclick = () => { location.href = '/api/auth/google/start'; };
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

function fmtNum(n) { return Number(n || 0).toLocaleString('en-US'); }
function resetIn(iso) {
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  if (isEn()) return `${h}h ${m}m`;
  return isEn() ? `${h}h ${m}m` : `${h}س ${m}د`;
}
function quotaMenuHtml() {
  const u = state.me?.user, q = state.me?.quota;
  if (!u || !q) return '';
  const unlim = q.unlimited;
  const charsLeft = unlim ? '∞' : `${fmtNum(q.chars.left)} / ${fmtNum(q.chars.limit)}`;
  const pct = unlim ? 100 : (q.chars.limit ? Math.max(0, Math.min(100, (q.chars.left / q.chars.limit) * 100)) : 0);
  return `
    <div class="um-head">
      <div class="avatar">${esc((u.name || '?').trim().charAt(0))}</div>
      <div><b>${esc(u.name)}</b><small dir="ltr">${esc(u.email)}</small></div>
    </div>
    <div class="um-quota">
      <div class="um-quota-head">
        <span class="um-title"><i class="dot"></i>${isEn() ? 'Daily quota balance' : 'رصيد الكوتا اليومي'}</span>
        <span class="um-pill ${unlim ? 'unlim' : 'on'}">${unlim ? (isEn() ? 'Unlimited' : 'غير محدود') : (isEn() ? 'Active' : 'نشط')}</span>
      </div>
      <div class="um-row"><span>${isEn() ? 'Characters today' : 'حروف النهارده'}</span><b class="mono">${unlim ? '∞' : (isEn() ? `${fmtNum(q.chars.left)} of ${fmtNum(q.chars.limit)} left` : `باقي ${fmtNum(q.chars.left)} من ${fmtNum(q.chars.limit)}`)}</b></div>
      <div class="bar um-bar"><span style="width:${pct}%"></span></div>
      ${q.gens ? `<div class="um-row"><span>${isEn() ? 'Generations today' : 'توليدات النهارده'}</span><b class="mono">${unlim ? '∞' : (isEn() ? `${fmtNum(q.gens.left)} of ${fmtNum(q.gens.limit)} left` : `باقي ${fmtNum(q.gens.left)} من ${fmtNum(q.gens.limit)}`)}</b></div>` : ''}
      ${q.gemini.left <= 3 ? `<div class="um-row um-sub warn"><span>${isEn() ? 'Gemini requests left' : 'طلبات Gemini المتبقية'}</span><b class="mono">${q.gemini.left} / ${q.gemini.limit}</b></div>` : ''}
      <div class="um-row um-sub"><span>${isEn() ? 'Daily reset' : 'التجديد اليومي'}</span><b class="mono" id="um-reset">${isEn() ? 'in ' : 'بعد '}${resetIn(q.resetAt)}</b></div>
    </div>
    <div class="um-links">
      <a href="#/settings" class="um-link">${isEn() ? 'Studio and account settings' : 'إعدادات الاستوديو والحساب'}</a>
      ${u.role === 'admin' ? `<a href="#/admin" class="um-link">${isEn() ? 'Admin panel' : 'لوحة التحكم'}</a>` : ''}
      <button class="um-link danger" id="um-logout">${isEn() ? 'Sign out' : 'تسجيل الخروج'}</button>
    </div>`;
}
function renderUserMenu() {
  const menu = $('#user-menu');
  if (!menu) return;
  const u = state.me?.user;
  if (!u) { menu.hidden = true; menu.innerHTML = ''; return; }
  menu.innerHTML = quotaMenuHtml();
  const out = $('#um-logout');
  if (out) out.onclick = logout;
  menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { menu.hidden = true; }));
  clearInterval(window.__umTimer);
  window.__umTimer = setInterval(() => {
    const el = document.getElementById('um-reset');
    const q = state.me?.quota;
    if (!el || !q) return clearInterval(window.__umTimer);
    el.textContent = (isEn() ? 'in ' : 'بعد ') + resetIn(q.resetAt);
  }, 30000);
}
function renderChrome() {
  const u = state.me?.user;
  const brand = document.querySelector('.brand strong');
  if (brand) brand.innerHTML = 'Vela <em>Voice Studio</em>';
  $('#nav-admin').hidden = !(u && u.role === 'admin');
  const box = $('#user-box');
  if (u) {
    box.innerHTML = `
      <div class="avatar">${esc((u.name || '?').trim().charAt(0))}</div>
      <div class="user-meta">
        <b>${esc(u.name || '')}</b>
        <small>${u.role === 'admin' ? (isEn() ? 'Owner account' : 'مالك المنصة') : (isEn() ? 'Member account' : 'حساب مستخدم')}</small>
      </div>
      <span class="user-go" aria-hidden="true">›</span>`;
    box.classList.add('clickable');
    box.onclick = () => { location.hash = '#/settings'; };
    const q = $('#quota-box');
    const qq = state.me.quota;
    if (qq) {
      q.hidden = false;
      const C = 113.1;
      const paintRing = (arcId, textId, tipId, part, words) => {
        const arc = document.getElementById(arcId), num = document.getElementById(textId);
        if (!arc || !num) return;
        const wrap = arc.closest('.ring-wrap');
        if (qq.unlimited || !part) {
          num.textContent = '∞';
          arc.style.strokeDashoffset = '0';
          if (wrap) wrap.classList.remove('warn', 'full');
          return;
        }
        const limit = Math.max(1, part.limit), left = Math.max(0, part.left);
        const used = Math.min(1, Math.max(0, 1 - left / limit));
        arc.style.strokeDashoffset = String(C * (1 - used));
        num.textContent = fmtNum(left) + ' / ' + fmtNum(limit);
        if (wrap) {
          wrap.classList.toggle('full', left <= 0);
          wrap.classList.toggle('warn', left > 0 && used >= 0.8);
        }
      };
      paintRing('ring-chars', 'quota-text', 'ring-tip-chars', qq.chars, { ar: 'حروف', en: 'Characters' });
      paintRing('ring-gens', 'quota-text2', 'ring-tip-gens', qq.gens, { ar: 'توليدات', en: 'Generations' });
    } else {
      q.hidden = true;
    }
    renderUserMenu();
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
const routes = { studio: viewStudio, library: viewLibrary, voice: viewVoice, clone: viewClone, history: viewHistory, settings: viewSettings, admin: viewAdmin };
const loc = () => (window.SawtiI18n && window.SawtiI18n.isEn()) ? 'en-GB' : 'ar-EG';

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
        <h1>Vela Voice Studio</h1>
        <p>منصة عربية للتعليق الصوتي واستنساخ صوتك مرة واحدة، بأصوات ونبرات تختارها أنت.</p>
      </div>
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <button class="btn google" id="gate-google"><span class="g-mark">G</span> الدخول بحساب Google</button>
        <button class="btn ghost" id="gate-login">أو بالبريد وكلمة المرور</button>
      </div>
    </section>
    <div class="card" style="text-align:center;padding:46px 24px">
      <div class="wave" style="justify-content:center;height:60px;margin-bottom:22px">
        ${Array.from({ length: 34 }, (_, i) => `<span style="animation-delay:${(i % 7) * 0.09}s;height:${20 + ((i * 37) % 40)}%"></span>`).join('')}
      </div>
      <h2 style="font-size:22px">اكتب النص، واختر الصوت والنبرة، واستلم التعليق</h2>
      <p class="hint" style="max-width:520px;margin:8px auto 22px">سجّل بحساب واحد لتحصل على استنساخ واحد لصوتك، ومكتبة أصوات، ونبرات أداء جاهزة، وسجل لكل ما أنتجته.</p>
      <div class="row" style="justify-content:center;gap:10px;flex-wrap:wrap">
        <button class="btn google" id="gate-google2"><span class="g-mark">G</span> الدخول بحساب Google</button>
        <button class="btn ghost" id="gate-login2">حساب بالبريد</button>
      </div>
    </div>`;
  $('#gate-login').onclick = () => openAuth('login');
  $('#gate-login2').onclick = () => openAuth('signup');
  const gg = $('#gate-google');
  if (gg) gg.onclick = () => { location.href = '/api/auth/google/start'; };
  const gg2 = $('#gate-google2');
  if (gg2) gg2.onclick = () => { location.href = '/api/auth/google/start'; };
}

/* ---------------- studio ---------------- */
function viewStudio() {
  const v = state.voices.find(x => x.id === state.selectedVoice);
  const tone = state.tones.find(t => t.id === state.selectedTone);
  main.innerHTML = `
    <section class="page-head">
      <div>
        <h1>الاستوديو</h1>
      </div>
    </section>

    <div class="ws">
      <aside class="card ws-side">
        <div class="ws-block">
          <div class="ws-head"><b>${isEn() ? 'Pick a voice' : 'اختار الصوت'}</b><small>${visibleVoices().length} ${isEn() ? 'voices' : 'صوت'}</small></div>
          <div class="picker">
            <div class="pick-step">
              <span class="pick-num">١</span>
              <div class="pick-body">
                <b>${isEn() ? 'Language' : 'اللغة'}</b>
                <div class="chips" id="lang-chips">
                  ${[['ar', isEn() ? 'Arabic' : 'عربي']].map(([c, l]) =>
                    `<button class="chip ${state.lang === c ? 'on' : ''}" data-lang="${c}">${l}</button>`).join('')}
                </div>
              </div>
            </div>
            <div class="pick-step">
              <span class="pick-num">٢</span>
              <div class="pick-body">
                <b>${isEn() ? 'Dialect' : 'اللهجة'}</b>
                <div class="chips" id="dialect-chips">
                  <button class="chip ${state.dialect === 'all' ? 'on' : ''}" data-dialect="all">${isEn() ? 'All' : 'الكل'}</button>
                  ${dialectsAvailable().map(([code, label, n]) =>
                    `<button class="chip ${state.dialect === code ? 'on' : ''}" data-dialect="${code}">${esc(label)} <span class="chip-n mono">${n}</span></button>`).join('')}
                </div>
                <p class="hint" style="margin:6px 0 0">${isEn()
                  ? 'Dialect filters the ready-made voices by their own accent. It does not change the accent of a cloned voice.'
                  : 'اللهجة بتفلتر الأصوات الجاهزة بنبرتها الأصلية، ومش بتغيّر لهجة الصوت المستنسخ.'}</p>
              </div>
            </div>
            <div class="pick-step">
              <span class="pick-num">٣</span>
              <div class="pick-body">
                <b>${isEn() ? 'Tone' : 'النبرة'}</b>
                <div class="chips" id="style-chips">
                  <button class="chip ${state.style === 'all' ? 'on' : ''}" data-style="all">${isEn() ? 'All' : 'الكل'}</button>
                  ${stylesAvailable().map(([code, label, n]) =>
                    `<button class="chip ${state.style === code ? 'on' : ''}" data-style="${esc(code)}">${esc(label)} <span class="chip-n mono">${n}</span></button>`).join('')}
                </div>
              </div>
            </div>
          </div>
          <div class="voice-strip" id="voice-grid">${voiceCards()}</div>
        </div>
        <div class="ws-block">
          <div class="ws-head"><b>النبرة</b><small>${esc(tone ? tname(tone) : 'اختر نبرة')}</small></div>
          <div class="chips" id="tone-chips">
            ${state.tones.map(t => `<button class="chip ${t.id === state.selectedTone ? 'on' : ''}" data-tone="${t.id}">${esc(tname(t))}</button>`).join('')}
          </div>
          ${tone ? `<p class="hint" style="margin:8px 0 0">${esc(tdesc(tone))}</p>` : ''}
          <div class="speed-row">
            <div class="ws-head" style="margin:10px 0 4px"><b>${isEn() ? 'Speed' : 'السرعة'}</b><small id="speed-val">${(state.speed || 1).toFixed(2)}×</small></div>
            <input id="speed" type="range" min="0.80" max="1.40" step="0.05" value="${(state.speed || 1).toFixed(2)}" style="width:100%">
            <div class="row" style="justify-content:space-between;font-size:11px;opacity:.7"><span>${isEn() ? 'slower' : 'أبطأ'}</span><span>${isEn() ? 'faster' : 'أسرع'}</span></div>
          </div>
          ${state.me?.engine?.elevenlabs?.ready && tone ? `<div class="tone-facts" id="tone-facts">
            <div><small>الثبات</small><b class="mono">${tone.stability}</b></div>
            <div><small>التعبير</small><b class="mono">${tone.style}</b></div>
            <div><small>السرعة</small><b class="mono">${tone.speed}</b></div>
            <div><small>الطبقة</small><b class="mono">${tone.pitch}</b></div></div>` : ''}
          <div class="picked-voice">
            <small>الصوت المختار</small>
            <b>${esc(v ? vname(v) : '—')}</b>
            <span>${esc(v ? (vstyle(v) || dialectName(v.dialect)) : '')}</span>
          </div>
        </div>
      </aside>

      <section class="card ws-main">
        <div class="tag-head">
          <button class="tag-toggle" id="tag-toggle" type="button" aria-expanded="false" aria-controls="tag-panel">
            <span>الوسوم</span>
            <i class="chev" aria-hidden="true">›</i>
          </button>
          <button class="btn ghost sm" id="auto-tags" type="button"><svg class="ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor"><path d="M10 2l1.7 4.9L16.6 8.6 11.7 10.3 10 15.2 8.3 10.3 3.4 8.6 8.3 6.9z"/><path d="M17.5 13.5l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z"/></svg> وسوم تلقائية</button>
        </div>
        <div class="tag-panel" id="tag-panel" hidden>
          <div class="chips" id="tag-library">
            ${state.tagLibrary.map(t => {
              const live = tagLive(t);
              return `<button type="button" class="chip tag-add${live ? '' : ' soon'}" data-tag="${t.id}" title="${esc(t.hint)}"${live ? '' : ' disabled aria-disabled="true"'}>${esc(tname(t))}${live ? '' : '<small>Coming Soon</small>'}</button>`;
            }).join('')}
          </div>
          <div class="tag-applied" id="tag-applied">${appliedTagsHtml()}</div>
          <div id="tag-proposals"></div>
        </div>

        <textarea class="editor" id="editor" maxlength="20000" placeholder="اكتب هنا النص الذي تريد سماعه بصوت ${esc(v ? v.nameAr : 'مختار')}..."></textarea>
        <div id="gen-note"></div>

        <div class="enh-actions">
          <button class="btn ghost" id="enhance" type="button"><svg class="ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor"><path d="M10 2l1.7 4.9L16.6 8.6 11.7 10.3 10 15.2 8.3 10.3 3.4 8.6 8.3 6.9z"/><path d="M17.5 13.5l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z"/></svg> ضبط النص</button>
          <button class="btn ghost" id="clear-text" type="button">مسح</button>
        </div>

        <label class="enh-label" for="enhanced">النص المحسن</label>
        <textarea class="editor enhanced" id="enhanced" maxlength="20000" placeholder=""></textarea>

        <div class="gen-row">
          <button class="btn primary" id="generate" type="button">توليد الصوت</button>
          <span class="mono seg-note" id="seg-note"></span>
        </div>
        <div id="result" class="result-slot"></div>
      </section>
    </div>`;

  $('#lang-chips').onclick = e => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    state.lang = b.dataset.lang; state.dialect = 'all'; state.style = 'all'; viewStudio();
  };
  $('#dialect-chips').onclick = e => {
    const b = e.target.closest('[data-dialect]'); if (!b) return;
    state.dialect = b.dataset.dialect; state.style = 'all'; viewStudio();
  };
  $('#style-chips').onclick = e => {
    const b = e.target.closest('[data-style]'); if (!b) return;
    state.style = b.dataset.style; viewStudio();
  };
  $('#voice-grid').onclick = e => {
    const pv = e.target.closest('[data-preview]');
    if (pv) { e.preventDefault(); e.stopPropagation(); playPreview(pv.dataset.preview, pv); return; }
    const b = e.target.closest('[data-voice]'); if (!b) return;
    state.selectedVoice = b.dataset.voice; viewStudio();
  };
  const sp = $('#speed');
  if (sp) {
    sp.oninput = () => {
      state.speed = Number(sp.value) || 1;
      const lab = $('#speed-val'); if (lab) lab.textContent = state.speed.toFixed(2) + '×';
    };
    sp.onchange = () => { state.speed = Number(sp.value) || 1; };
  }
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
  const tagToggle = $('#tag-toggle');
  if (tagToggle) tagToggle.onclick = () => {
    const panel = $('#tag-panel');
    const open = panel.hasAttribute('hidden');
    if (open) panel.removeAttribute('hidden'); else panel.setAttribute('hidden', '');
    tagToggle.setAttribute('aria-expanded', String(open));
    tagToggle.classList.toggle('open', open);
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
  $('#clear-text').onclick = () => {
    ed.value = ''; state.draftText = ''; state.enhanced = null;
    const eb = $('#enhanced'); if (eb) eb.value = '';
    updateCounters(); renderAppliedTags();
  };
  const enhBtn = $('#enhance');
  if (enhBtn) enhBtn.onclick = async () => {
    const text = ed.value.trim();
    const panel = $('#enhance-panel');
    if (text.length < 10) return toast(isEn() ? 'Write a little more first' : 'اكتب نصاً أطول شوية الأول', 'warn');
    enhBtn.disabled = true;
    const label = enhBtn.textContent;
    enhBtn.textContent = isEn() ? 'Enhancing voice…' : 'جارٍ ضبط النص…';
    try {
      const r = await api('/api/enhance', { method: 'POST', body: JSON.stringify({
        text,
        dialectLabel: state.dialect && state.dialect !== 'all' ? dialectName(state.dialect) : '',
        toneLabel: tone ? tname(tone) : ''
      }) });
      const improved = (r.text || '').trim();
      if (!improved) throw new Error(isEn() ? 'No result' : 'مفيش نتيجة');
      state.enhanced = { text: improved, original: text, active: true };
      const box = $('#enhanced');
      if (box) box.value = improved;
    } catch (e) {
      toast(e.message || (isEn() ? 'Could not enhance the voice' : 'تعذر ضبط النص'), 'err');
    } finally {
      enhBtn.disabled = false; enhBtn.textContent = label;
    }
  };
  $('#generate').onclick = generate;
  const goSet = $('#go-settings');
  if (goSet) goSet.onclick = () => { location.hash = '#/settings'; };
  /* One-time key step: an ordinary account adds its key here, once, and the
     server refuses a second one, so this is the only place it is ever typed. */
  const onbSave = $('#onb-save');
  if (onbSave) {
    onbSave.onclick = async () => {
      const field = $('#onb-key');
      const msgEl = $('#onb-msg');
      const key = (field && field.value || '').trim();
      const say = (t, ok) => { if (msgEl) { msgEl.textContent = t; msgEl.className = 'hint ' + (ok ? 'ok-line' : 'err-line'); } };
      if (key.length < 20) { say(isEn() ? 'That does not look like a key. Paste the whole key.' : 'ده مش شكل مفتاح كامل. الصق المفتاح كله.', false); return; }
      onbSave.disabled = true;
      say(isEn() ? 'Checking the key…' : 'بنتأكد من المفتاح…', true);
      try {
        const r = await api('/api/me/keys', { method: 'POST', body: JSON.stringify({ engine: 'gemini', key }) });
        const t = r && r.test;
        state.me = await api('/api/me');
        if (t && t.ok === false) {
          say(isEn() ? 'Saved, but the provider refused it: ' + (t.detail || '') : 'اتحفظ، لكن المزوّد رفضه: ' + (t.detail || ''), false);
        } else {
          toast(isEn() ? 'Key saved. You can generate now.' : 'تم حفظ المفتاح. تقدر تولّد دلوقتي.', 'ok');
        }
        renderChrome(); viewStudio();
      } catch (e) {
        say(e.message || (isEn() ? 'Could not save the key' : 'تعذر حفظ المفتاح'), false);
        onbSave.disabled = false;
      }
    };
  }
  if (state.lastResult) renderResult(state.lastResult);
  bindEnhancePanel();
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

/* a tag is offered only where an engine we really talk to honours it */
const ENGINE_OF_PROVIDER = { voicetut: 'own', demo: 'own', elevenlabs: 'elevenlabs', gemini: 'gemini' };

function tagLive(t) {
  const v = state.voices.find(x => x.id === state.selectedVoice);
  const engine = ENGINE_OF_PROVIDER[(v && v.provider) || 'demo'];
  return !!(engine && (t.engines || []).includes(engine));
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
  if (!tokens.length) return '';
  return tokens.map((t, i) => {
    const before = text.slice(0, t.start);
    const line = before.split('\n').length;
    const after = text.slice(t.end, t.end + 26).trim();
    const note = state.autoNote && Array.isArray(state.autoNote.items) && state.autoNote.items.find(x => x.nameAr === t.label || x.name === t.label || x.marker === `[${t.label}]`);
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

function enhancePanelHtml() {
  const e = state.enhanced;
  if (!e || !e.text) {
    return `<div class="card enhance-card enhance-empty">
      <div class="enhance-head">
        <b>${isEn() ? 'Enhanced script' : 'النسخة المضبوطة'}</b>
        <small>${isEn() ? 'appears here after you press Enhance text' : 'تظهر هنا بعد ما تضغط ضبط النص'}</small>
      </div>
      <p class="hint" style="margin:0">${isEn() ? 'The rewritten script lands here, and you choose whether to use it or keep yours.' : 'النسخة المضبوطة تظهر هنا، وتختار تستخدمها أو تسيب الأصلية زي ما هي.'}</p>
    </div>`;
  }
  const usingEnhanced = !!e.active;
  return `<div class="card enhance-card">
    <div class="enhance-head">
      <b>${isEn() ? 'Enhanced script' : 'النسخة المضبوطة'}</b>
      <div class="row">
        <span class="pill ${usingEnhanced ? 'ok' : ''}">${usingEnhanced
          ? (isEn() ? 'in use now: enhanced' : 'المستخدمة الآن: المضبوطة')
          : (isEn() ? 'in use now: yours' : 'المستخدمة الآن: الأصلية')}</span>
        <button class="btn ghost ${usingEnhanced ? '' : 'on'}" id="enh-reject" type="button">${isEn() ? 'Keep mine' : 'سيب الأصلي'}</button>
        <button class="btn primary ${usingEnhanced ? 'on' : ''}" id="enh-use" type="button">${isEn() ? 'Use it' : 'استخدمها'}</button>
      </div>
    </div>
    <div class="enhance-grid">
      <div><small>${isEn() ? 'You wrote' : 'اللي كتبته'}</small><p class="enhance-text">${esc(e.original)}</p></div>
      <div><small>${isEn() ? 'Enhanced' : 'المضبوط'}</small><p class="enhance-text improved">${esc(e.text)}</p></div>
    </div>
  </div>`;
}

function hasMarkers(text) {
  return /\[[^\[\]]{1,24}\]/.test(String(text || ''));
}

/* the tags always describe the version that will actually be generated */
async function syncTagsForActive() {
  renderAppliedTags();
  const ed = $('#editor');
  if (!ed || !ed.value.trim()) return;
  if (hasMarkers(ed.value)) return;
  await autoTags();
}

function bindEnhancePanel() {
  const use = $('#enh-use');
  if (use) use.onclick = async () => {
    const ed = $('#editor');
    if (!ed || !state.enhanced) return;
    state.enhanced.active = true;
    ed.value = state.enhanced.text;
    state.draftText = ed.value;
    updateCounters();
    const panel = $('#enhance-panel');
    if (panel) panel.innerHTML = enhancePanelHtml();
    bindEnhancePanel();
    await syncTagsForActive();
    toast(isEn() ? 'Enhanced script is in the box' : 'النسخة المضبوطة بقت في الصندوق', 'ok');
  };
  const rej = $('#enh-reject');
  if (rej) rej.onclick = async () => {
    const ed = $('#editor');
    if (!ed || !state.enhanced) return;
    state.enhanced.active = false;
    ed.value = state.enhanced.original;
    state.draftText = ed.value;
    updateCounters();
    const panel = $('#enhance-panel');
    if (panel) panel.innerHTML = enhancePanelHtml();
    bindEnhancePanel();
    await syncTagsForActive();
  };
}

function renderResult(out) {
  const slot = document.getElementById('result');
  if (!slot) return;
  const when = new Date().toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
  const ext = String(out.url || '').split('.').pop() || 'wav';
  const d0 = new Date();
  const p2 = n => String(n).padStart(2, '0');
  const fname = `vela-take-${d0.getFullYear()}-${p2(d0.getMonth() + 1)}-${p2(d0.getDate())}-${p2(d0.getHours())}${p2(d0.getMinutes())}.${ext}`;
  const dlLabel = isEn() ? 'Download the file' : 'تنزيل الملف';
  slot.innerHTML = `
    <div class="result-card">
      <div class="result-head">
        <div>
          <b>التعليق جاهز</b>
          <small>${out.chars} حرفاً · ${esc(out.provider)} · ${(out.ms / 1000).toFixed(1)} ثانية معالجة · ${when}</small>
        </div>
      </div>
      <div class="res-player">
        <audio controls autoplay preload="metadata" src="${out.url}" id="res-audio"></audio>
        <span class="mono res-dur" id="res-dur">--:--</span>
        <a class="icon-btn" id="res-dl" href="${out.url}" download="${fname}" title="${dlLabel}" aria-label="${dlLabel}">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v10m0 0 4-4m-4 4-4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </a>
        <div class="menu-wrap">
          <button class="icon-btn" id="res-menu" type="button" aria-label="المزيد" aria-haspopup="true" aria-expanded="false">⋮</button>
          <div class="menu" id="res-menu-list" hidden>
            <a href="${out.url}" download="${fname}">${dlLabel}</a>
          </div>
        </div>
      </div>
      ${out.tags && out.tags.length ? `<div class="tag-row">${out.tags.map(t => `<span class="tag-chip static"><b>${esc(isEn() ? (state.tagLibrary.find(x => x.id === t.tagId) || {}).name || t.nameAr : t.nameAr)}</b></span>`).join('')}</div>` : ''}
      <div class="result-foot">
        <span>${out.remaining == null ? 'حصتك غير محدودة' : 'المتبقي من حصتك اليوم ' + out.remaining + ' حرف'}</span>
        ${out.failover && out.failover.length ? '<span class="pill ok">تم التحويل تلقائياً إلى محرك الاحتياط</span>' : ''}
      </div>
    </div>`;
  const au = document.getElementById('res-audio');
  const dur = document.getElementById('res-dur');
  if (au && dur) {
    const paint = () => {
      const d = au.duration;
      if (!isFinite(d) || !d) return;
      dur.textContent = Math.floor(d / 60) + ':' + String(Math.round(d % 60)).padStart(2, '0');
    };
    au.addEventListener('loadedmetadata', paint);
    au.addEventListener('durationchange', paint);
    paint();
  }
  const menuBtn = document.getElementById('res-menu');
  const menuList = document.getElementById('res-menu-list');
  if (menuBtn && menuList) {
    menuBtn.onclick = e => {
      e.stopPropagation();
      const open = menuList.hidden;
      menuList.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    document.addEventListener('click', () => {
      if (!menuList.hidden) { menuList.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
    }, { once: true });
  }
}

/* the picker: language -> dialect -> tone, always over voices that exist */
function langVoices() {
  return state.voices.filter(v => (state.lang === 'en' ? v.dialect === 'en' : v.dialect !== 'en'));
}
function visibleVoices() {
  return langVoices().filter(v =>
    (state.dialect === 'all' || v.dialect === state.dialect) &&
    (state.style === 'all' || (v.style || '') === state.style));
}
function dialectsAvailable() {
  const base = langVoices();
  const seen = new Map();
  base.forEach(v => { if (v.dialect) seen.set(v.dialect, (seen.get(v.dialect) || 0) + 1); });
  return DIALECTS.filter(([c]) => seen.has(c)).map(([c, l]) => [c, l, seen.get(c)]);
}
function stylesAvailable() {
  const base = langVoices().filter(v => state.dialect === 'all' || v.dialect === state.dialect);
  const seen = new Map();
  base.forEach(v => { const st = v.style || ''; if (st) seen.set(st, (seen.get(st) || 0) + 1); });
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([st, n]) => [st, st, n]);
}

function voiceCards() {
  const list = visibleVoices();
  if (!list.length) {
    if (state.gender === 'child') return `<div class="empty" style="grid-column:1/-1">لا توجد أصوات أطفال على المحرك الحالي. القسم جاهز، ويُملأ عند إضافة صوت طفل مصمم.</div>`;
    return `<div class="empty" style="grid-column:1/-1">لا أصوات في هذا التصنيف بعد.</div>`;
  }
  const gLabel = v => isEn()
    ? (v.gender === 'female' ? 'Female' : v.gender === 'child' ? 'Kids' : v.gender === 'neutral' ? 'Neutral' : 'Male')
    : (v.gender === 'female' ? 'نسائي' : v.gender === 'child' ? 'أطفال' : v.gender === 'neutral' ? 'محايد' : 'رجالي');
  return list.map(v => `
    <button class="voice ${v.id === state.selectedVoice ? 'on' : ''}" data-voice="${v.id}">
      ${v.hasPreview || v.mine ? `<span class="play-btn" data-preview="${v.id}" role="button" tabindex="0" title="${isEn() ? 'Play a sample' : 'اسمع عينة'}">▶</span>` : ''}
      <div class="vname">${esc(vname(v))}</div>
      <div class="vstyle">${esc(vstyle(v))}</div>
      <span class="vtag ${v.mine ? 'clone' : ''}">${v.mine ? 'Developer' : v.dialect ? gLabel(v) + ' · ' + dialectName(v.dialect) : ''}</span>
    </button>`).join('');
}

function updateCounters() {
  const text = $('#editor').value;
  const chars = [...text].length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const secs = Math.round(chars / 14);
  const cEl = $('#counters');
  if (cEl) cEl.textContent = `${chars} حرفاً · ${words} كلمة · ${secs} ثانية تقريباً`;
  const segEl = $('#seg-note');
  if (segEl) segEl.textContent = chars > 3000 ? `· هيتولّد على ${Math.ceil(chars / 3000)} أجزاء` : '';
  const live = $('#quota-live');
  if (live) {
    const q = state.me?.quota;
    if (!q) live.textContent = '';
    else if (q.unlimited) live.textContent = isEn() ? 'Unlimited account' : 'حساب بلا حدود';
    else {
      const after = q.chars.left - chars;
      live.textContent = isEn() ? `${fmtNum(q.chars.left)} of ${fmtNum(q.chars.limit)} characters left today` : `باقي لك ${fmtNum(q.chars.left)} من ${fmtNum(q.chars.limit)} حرف النهارده`;
      live.classList.toggle('over', after < 0);
    }
  }
}

async function generate() {
  /* the enhanced box, when it holds text, is exactly what gets spoken */
  const enhancedBox = $('#enhanced');
  const text = ((enhancedBox && enhancedBox.value.trim()) || $('#editor').value).trim();
  if (text.length < 2) return toast('اكتب نصاً أولاً', 'err');
  if (!state.selectedVoice) return toast('اختر صوتاً', 'err');
  /* the daily quota is two counters, characters and generations: either one
     running out stops the button, and the reason is said in Arabic */
  const q = state.me && state.me.quota;
  if (q && !q.unlimited) {
    const n = [...text].length;
    if (q.gens && q.gens.left <= 0) {
      return toast(isEn()
        ? `Daily generation limit reached: ${q.gens.limit} generations. It resets at 10:00 Cairo time.`
        : `وصلت حد التوليدات اليومي: ${q.gens.limit} توليدات. يتجدد الرصيد الساعة 10:00 صباحاً بتوقيت القاهرة.`, 'err');
    }
    if (q.chars && q.chars.left < n) {
      return toast(isEn()
        ? `Not enough characters left: ${q.chars.left} of ${q.chars.limit}, and this text is ${n}.`
        : `رصيد الحروف اليومي لا يكفي: متبقٍ ${q.chars.left} حرف من ${q.chars.limit}، والنص ${n} حرفاً.`, 'err');
    }
  }
  const btn = $('#generate');
  btn.disabled = true;
  btn.textContent = 'جارٍ التوليد…';
  const segs = Math.ceil([...text].length / 3000);
  let progTimer = null;
  const noteBox = document.getElementById('gen-note');
  if (segs > 1 && noteBox) {
    const t0 = Date.now();
    noteBox.innerHTML = `<div class="notice info gen-progress">
      <span>${isEn() ? `Long script: generating in ${segs} parts. Keep this page open.` : `نص طويل — بيتم توليده على ${segs} أجزاء. سيب الصفحة مفتوحة.`}
      <b class="mono" id="gen-elapsed">0:00</b></span>
      <div class="progress"><i></i></div>
    </div>`;
    progTimer = setInterval(() => {
      const el = document.getElementById('gen-elapsed');
      if (!el) return;
      const d = Math.floor((Date.now() - t0) / 1000);
      el.textContent = Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0');
    }, 1000);
  }
  try {
    const out = await api('/api/tts', {
      method: 'POST',
      timeoutMs: 240000,
      body: JSON.stringify({ text, voiceId: state.selectedVoice, toneId: state.selectedTone, speed: state.speed || 1 })
    });
    state.lastResult = out;
    engineAutoTries = 0;
    renderResult(out);
    const [me, h] = await Promise.all([api('/api/me'), api('/api/history')]);
    state.me = me; state.history = h.items;
    renderChrome(); updateCounters();
    const hist = document.getElementById('studio-history');
    if (hist) hist.innerHTML = historyList(state.history.slice(0, 5), true);
    const player = document.querySelector('#result .player');
    if (player) player.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast(out.failover && out.failover.length ? 'تم التوليد على محرك الاحتياط' : 'تم التوليد', 'ok');
  } catch (e) {
    const box = document.getElementById('gen-note');
    if (e.code === 'timeout') {
      /* the request outlived its window: say so plainly, keep the text, and let
         the button come back instead of sitting on "generating" forever */
      if (box) {
        box.innerHTML = `<div class="notice warn"><span>${isEn()
          ? 'The engine did not answer in time. Your text is still here — press generate again.'
          : 'المحرك مجاوبش في الوقت المتوقع. النص موجود زي ما هو، اضغط توليد تاني.'}</span></div>`;
      }
      return;
    }
    if (e.code === 'engine_down') {
      /* one plain line, no technical detail, and the text is never touched */
      engineHold = true;
      btn.disabled = true;
      btn.textContent = isEn() ? 'Engine coming back…' : 'محرك الصوت بيرجع…';
      if (box) {
        box.innerHTML = `<div class="notice warn"><span>${isEn()
          ? 'The voice engine is coming back. Your text is saved and generation resumes on its own.'
          : 'محرك الصوت بيرجع حالياً. النص محفوظ والتوليد هيكمل لوحده أول ما يرجع.'}</span></div>`;
      }
      if (engineAutoTries < 3) {
        engineAutoTries++;
        const up = await waitForEngine();
        engineHold = false;
        if (up) {
          if (box) box.innerHTML = '';
          setTimeout(() => generate(), 300);
        } else if (box) {
          box.innerHTML = `<div class="notice warn"><span>${isEn()
            ? 'The engine is still coming back. Your text is still here — press generate whenever you like.'
            : 'المحرك لسه بيرجع. النص موجود زي ما هو، اضغط توليد لما تحب.'}</span></div>`;
        }
      } else {
        engineHold = false;
        if (box) {
          box.innerHTML = `<div class="notice warn"><span>${isEn()
            ? 'The engine is still coming back. Your text is still here — press generate whenever you like.'
            : 'المحرك لسه بيرجع. النص موجود زي ما هو، اضغط توليد لما تحب.'}</span></div>`;
        }
      }
      return;
    }
    toast(e.message, 'err');
    if (box) {
      const goSettings = ['no_key', 'provider_auth', 'voice_engine', 'req_limit'].includes(e.code);
      const resetLine = e.resetAt && ['gen_limit', 'char_limit', 'req_limit'].includes(e.code)
        ? `<small class="notice-sub">${isEn() ? 'Refills in ' : 'يتجدد بعد '}${resetIn(e.resetAt)}${isEn() ? '' : ' — 10:00 صباحاً بتوقيت القاهرة'}</small>`
        : '';
      box.innerHTML = `<div class="notice ${e.code === 'provider_limit' ? 'warn' : 'err'}">
        <span>${esc(e.message)}${resetLine}</span>
        ${goSettings ? `<a href="#/settings" class="btn ghost">${isEn() ? 'Settings' : 'الإعدادات'}</a>` : ''}
      </div>`;
    }
  } finally {
    if (progTimer) clearInterval(progTimer);
    if (segs > 1 && noteBox && noteBox.querySelector('.gen-progress')) noteBox.innerHTML = '';
    if (!engineHold) {
      btn.disabled = false;
      btn.textContent = isEn() ? 'Generate voice' : 'توليد الصوت';
    }
  }
}

function historyList(items, compact) {
  if (!items.length) return `<div class="empty">لا شيء بعد. أول تعليق لك سيظهر هنا.</div>`;
  return `<div class="history">${items.map(h => `
    <div class="hitem">
      <div style="flex:1;min-width:0">
        <div class="htext">${esc(h.text)}</div>
        <div class="hmeta">${esc(h.voiceName || '')} · ${h.chars} حرفاً · ${new Date(h.createdAt).toLocaleString(loc(), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}${h.status === 'error' ? ' · فشل' : ''}</div>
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
      <div><h1>مكتبة الأصوات</h1></div>
    </section>
    <div class="card">
      <div class="chips" id="lib-dialects">
        <button class="chip ${d === 'all' ? 'on' : ''}" data-dialect="all">${isEn() ? 'All dialects' : 'كل اللهجات'}</button>
        ${dialectsAvailable().map(([c, l, n]) => `<button class="chip ${d === c ? 'on' : ''}" data-dialect="${c}">${esc(l)} <span class="chip-n mono">${n}</span></button>`).join('')}
      </div>
      <div class="chips" style="margin-top:8px" id="lib-genders">${GENDERS.map(([c, l]) => `<button class="chip ${g === c ? 'on' : ''}" data-gender="${c}">${l}</button>`).join('')}</div>
      <div class="voice-grid" style="margin-top:16px">${list.map(v => `
        <button class="voice ${v.id === state.selectedVoice ? 'on' : ''}" data-use="${v.id}">
          ${v.hasPreview || v.mine ? `<span class="play-btn" data-preview="${v.id}" role="button" tabindex="0" title="${isEn() ? 'Play a sample' : 'اسمع عينة'}">▶</span>` : ''}
          <div class="vname">${esc(vname(v))}</div>
          <div class="vstyle">${esc(vstyle(v))}</div>
          <span class="vtag ${v.mine ? 'clone' : ''}">${v.mine ? 'Developer' : v.dialect ? dialectName(v.dialect) : ''}</span>
        </button>`).join('') || `<div class="empty" style="grid-column:1/-1">لا نتائج</div>`}</div>
    </div>`;
  $('#lib-dialects').onclick = e => { const b = e.target.closest('[data-dialect]'); if (b) { state.dialect = b.dataset.dialect; viewLibrary(); } };
  $('#lib-genders').onclick = e => { const b = e.target.closest('[data-gender]'); if (b) { state.gender = b.dataset.gender; viewLibrary(); } };
  main.querySelectorAll('[data-use]').forEach(b => b.onclick = e => {
    const pv = e.target.closest('[data-preview]');
    if (pv) { e.preventDefault(); e.stopPropagation(); playPreview(pv.dataset.preview, pv); return; }
    state.selectedVoice = b.dataset.use;
    location.hash = '#/studio';
  });
}

/* ---------------- cloned voices (list) ---------------- */
function cloneCard(v) {
  const clone = state.me.clone || {};
  const sample = clone.sampleUrl || null;
  const name = v ? vname(v) : (clone.name || 'صوتي');
  return `<div class="card clone-card">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div>
        <h2 style="margin:0">${esc(name)}</h2>
        <p class="hint" style="margin:6px 0 0">${clone.createdAt ? `استُنسخ في ${new Date(clone.createdAt).toLocaleString(loc())}` : ''}</p>
      </div>
      <span class="pill ok">${isEn() ? 'ready' : 'جاهز'}</span>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-use-clone="${esc(v ? v.id : '')}" type="button">${isEn() ? 'Use it in the studio' : 'استخدمه في الاستوديو'}</button>
    </div>
    ${sample ? `<div style="margin-top:14px">
      <div class="res-player">
        <audio controls preload="metadata" src="${esc(sample)}" style="width:100%"></audio>
        <a class="icon-btn" href="${esc(sample)}" download="vela-my-voice-sample.wav" title="${isEn() ? 'Download the sample' : 'نزّل العينة'}" aria-label="${isEn() ? 'Download the sample' : 'نزّل العينة'}">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v10m0 0 4-4m-4 4-4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </a>
      </div>
    </div>` : ''}
  </div>`;
}

function viewVoice() {
  const mine = state.voices.filter(v => v.mine);
  const hasClone = !!state.me.clone;
  main.innerHTML = `
    <section class="page-head">
      <div><h1>صوتك المستنسخ</h1></div>
    </section>
    ${hasClone ? (mine.length ? mine.map(cloneCard).join('') : cloneCard(null)) : `
      <div class="card">
        <h2>مفيش صوت مستنسخ بعد</h2>
        <p class="hint">الاستنساخ يبدأ من تاب «استنساخ الصوت»: سجّل من الميكروفون أو ارفع ملفاً، وبعدها يظهر صوتك هنا.</p>
        <a class="btn primary" href="#/clone" style="margin-top:10px">افتح استنساخ الصوت</a>
      </div>`}
`;
  main.querySelectorAll('[data-use-clone]').forEach(b => b.onclick = () => {
    const id = b.dataset.useClone || (state.voices.find(v => v.mine) || {}).id;
    if (id) state.selectedVoice = id;
    location.hash = '#/studio';
  });
}

/* ---------------- cloning flow ---------------- */
function viewClone() {
  const clone = state.me.clone;
  /* the owner runs the platform: no one-clone cap and no free-tier caveats for him */
  const owner = state.me?.user?.role === 'admin';
  const ready = state.me.cloneEngine !== 'demo';
  main.innerHTML = `
    <section class="page-head">
      <div><h1>استنساخ الصوت</h1><p>عينة واحدة، من ١٠ ثوانٍ إلى ٥ دقائق. سجّل من الميكروفون الآن، أو ارفع ملفاً جاهزاً من جهازك.</p></div>
    </section>
    <div class="seg clone-tabs" id="clone-tabs" style="margin-bottom:14px">
      <button type="button" data-ctab="free" class="on">استنساخ مجاني</button>
      ${owner
        ? `<button type="button" data-ctab="pro">استنساخ احترافي</button>`
        : `<button type="button" data-ctab="pro" class="soon-tab" disabled aria-disabled="true">استنساخ احترافي<small>Coming Soon</small></button>`}
    </div>
    <div class="card" id="new-sample" data-cpane="free">

      <div class="sample-paths">
        <div class="path-card">
          <b>١. سجّل من الميكروفون</b>
          <p class="hint">اقرأ فقرة كاملة بصوتك الطبيعي. الميكروفون على بعد ١٥–٢٠ سم، وفي مكان هادي.</p>
          <div class="row">
            <button class="btn primary" id="rec-start" type="button">● ابدأ التسجيل</button>
            <button class="btn ghost" id="rec-stop" type="button" hidden><svg class="ico" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg> وقف التسجيل</button>
            <span class="mono rec-timer" id="rec-timer">00:00</span>
          </div>
          <div id="rec-result" hidden style="margin-top:12px">
            <audio id="rec-audio" controls preload="metadata" style="width:100%"></audio>
            <div class="row" style="margin-top:8px">
              <span class="hint" id="rec-info"></span>
              <button class="btn ghost" id="rec-redo" type="button">أعد التسجيل</button>
            </div>
          </div>
          <div class="notice info" id="rec-note" hidden style="margin-top:10px"></div>
        </div>

        <div class="path-card">
          <b>٢. ارفع ملفاً من جهازك</b>
          <p class="hint">WAV أو MP3 أو M4A، حتى ٢٠ ميجابايت، من ١٠ ثوانٍ إلى ٥ دقائق.</p>
          <div class="drop" id="drop">
            <b>اضغط للاختيار أو اسحب الملف هنا</b>
            <small>نحوّله تلقائياً للصيغة التي يقبلها المحرك</small>
          </div>
          <input type="file" id="file-input" accept="audio/*" hidden />
          <div id="file-name" class="hint" style="margin-top:8px"></div>
          <audio id="up-audio" controls preload="metadata" style="width:100%;margin-top:10px" hidden></audio>
        </div>
      </div>

      <div class="grid-2" style="margin-top:16px;grid-template-columns:1fr 1fr">
        <label class="field"><span>اسم الصوت</span><input id="clone-name" type="text" placeholder="صوتي" /></label>
        <label class="field"><span>اللهجة</span>
          <select id="clone-dialect">${DIALECTS.filter(d => d[0] !== 'all').map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}</select>
        </label>
      </div>
      <label class="check"><input type="checkbox" id="consent" />
        <span>أؤكد أن هذا الصوت صوتي، وأن لي الحق في استخدامه، وأوافق على استنساخه واستخدامه لتوليد تعليق صوتي على هذه المنصة.</span>
      </label>
      ${owner ? '' : `<div class="notice info" id="free-clone-note" style="margin-top:12px">
        <span>الاستنساخ قيد التطوير، وممكن تحصل مشاكل مؤقتة في الاستنساخ.</span>
      </div>`}
      <div class="row" style="margin-top:14px">
        <button class="btn primary" id="clone-btn" type="button">استنساخ</button>
        <span class="hint" id="clone-status"></span>
      </div>
      <div class="cp" id="cloneProgress" data-lang="ar" hidden>
        <div class="cp-head">
          <b class="cp-title">جارٍ استنساخ صوتك</b>
          <span class="cp-timer" data-cp-timer>00:00</span>
        </div>
        <ol class="cp-steps">
          <li class="cp-step" data-state="pending">
            <span class="cp-dot" aria-hidden="true"></span>
            <span class="cp-label"><b>رفع العينة</b><small>ملف واحد، من ١٠ ثوانٍ إلى ٥ دقائق</small></span>
          </li>
          <li class="cp-step" data-state="pending">
            <span class="cp-dot" aria-hidden="true"></span>
            <span class="cp-label"><b>تدريب الصوت</b><small>جارٍ بناء النموذج… قد يستغرق دقيقة</small></span>
          </li>
          <li class="cp-step" data-state="pending">
            <span class="cp-dot" aria-hidden="true"></span>
            <span class="cp-label"><b>أول جملة</b><small>نولّد جملة تجريبية لتسمع صوتك</small></span>
          </li>
        </ol>
        <div class="cp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="تقدّم الاستنساخ">
          <span data-cp-fill style="width:0%"></span>
        </div>
      </div>
    </div>
    <div class="card" id="clone-pro" data-cpane="pro" hidden>
      <h2 style="margin:0 0 8px">استنساخ احترافي</h2>
      ${owner ? `<p class="hint" style="margin:0 0 14px">الاستنساخ الاحترافي بيمشي على محرك إيليفن لابس، بنفس العينة: من ١٠ ثوانٍ لـ٥ دقائق، بصوتك الطبيعي.</p>
      <div class="row">
        <button class="btn primary" id="pro-go" type="button">ارفع عينتك للاستنساخ الاحترافي</button>
        <a href="#/settings" class="btn ghost">الإعدادات</a>
      </div>` : `<p class="hint" style="margin:0 0 14px">ابعت تسجيل صوتك على واتساب، ونجهّز لك استنساخك يدوياً — من غير رفع ملفات ولا تسجيل من الموقع.</p>
      <button class="btn primary wa-clone" type="button" disabled aria-disabled="true">
        ابعت تسجيلك على واتساب
      </button>
      <p class="hint soon-note">Coming Soon — بيفتح أول ما محرك الاستنساخ الاحترافي يتوصل.</p>
      <p class="hint" style="margin:12px 0 0">التسجيل من ٣٠ ثانية لدقيقتين، في مكان هادي، بصوتك الطبيعي.</p>`}
    </div>`;

  /* ---------- free or professional: two tabs, one page ---------- */
  let cloneMode = 'free';
  /* the tab decides which card you see; the mode decides which engine the one
     shared form is asking for, so the pro card only sets the mode and hands you
     the same fields */
  const applyMode = want => {
    cloneMode = want;
    const cb = $('#clone-btn');
    if (cb) cb.textContent = want === 'pro' ? 'استنسخ احترافي' : 'استنساخ';
  };
  const ctabs = $('#clone-tabs');
  if (ctabs) ctabs.onclick = e => {
    const b = e.target.closest('[data-ctab]'); if (!b || b.disabled) return;
    const want = b.dataset.ctab;
    ctabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.ctab === want));
    document.querySelectorAll('[data-cpane]').forEach(pane => {
      if (pane.dataset.cpane === want) pane.removeAttribute('hidden'); else pane.setAttribute('hidden', '');
    });
    applyMode(want);
  };
  const proGo = $('#pro-go');
  if (proGo) proGo.onclick = () => {
    document.querySelectorAll('[data-cpane]').forEach(pane => {
      if (pane.dataset.cpane === 'free') pane.removeAttribute('hidden'); else pane.setAttribute('hidden', '');
    });
    applyMode('pro');
    const box = document.getElementById('new-sample');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ---------- one sample, two ways in ---------- */
  let sample = null;
  let recorder = null, chunks = [], recTimer = null, recStarted = 0;

  const note = (html, kind = 'info') => {
    const box = $('#rec-note');
    if (!box) return;
    box.className = 'notice ' + kind;
    box.innerHTML = html;
    box.hidden = false;
  };
  const clearNote = () => { const box = $('#rec-note'); if (box) box.hidden = true; };
  const fmt = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');

  /* the browser records webm/opus or mp4/aac; both are re-encoded here to
     16 kHz mono WAV, so the record path and the upload path hand the server
     exactly the same kind of file */
  async function toWav(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const buf = await blob.arrayBuffer();
    const ctx = new AC();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const rate = 16000;
    const frames = Math.max(1, Math.ceil(decoded.duration * rate));
    const off = new OfflineAudioContext(1, frames, rate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    if (ctx.close) ctx.close();
    const pcm = rendered.getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, pcm.length * 2, true);
    let o = 44;
    for (let i = 0; i < pcm.length; i++, o += 2) {
      const v = Math.max(-1, Math.min(1, pcm[i]));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    }
    return { blob: new Blob([out.buffer], { type: 'audio/wav' }), seconds: rendered.duration };
  }

  async function acceptBlob(blob, source, label) {
    const el = source === 'record' ? $('#rec-audio') : $('#up-audio');
    const info = $('#rec-info');
    try {
      if (info && source === 'record') info.textContent = 'جارٍ تجهيز العينة…';
      const wav = await toWav(blob);
      sample = { blob: wav.blob, seconds: wav.seconds, source };
      if (el) {
        el.src = URL.createObjectURL(wav.blob);
        el.hidden = false;
      }
      if (source === 'record') {
        const box = $('#rec-result');
        if (box) box.hidden = false;
        if (info) info.textContent = `مدة العينة ${fmt(wav.seconds)}`;
      } else {
        const fn = $('#file-name');
        if (fn) fn.textContent = `${label} · ${fmt(wav.seconds)} · جاهزة للاستنساخ`;
      }
      const st = $('#clone-status'); if (st) st.textContent = '';
      if (wav.seconds < 10) note('العينة أقصر من ١٠ ثوانٍ. سجّل أو ارفع مقطعاً أطول شوية.', 'warn');
      else if (wav.seconds > 300) note('العينة أطول من ٥ دقائق. اختصرها قبل الاستنساخ.', 'warn');
      else clearNote();
    } catch (e) {
      if (info && source === 'record') info.textContent = '';
      note('المتصفح مش قادر يقرأ الصوت ده. جرّب ملف WAV أو MP3، أو سجّل من الميكروفون مباشرة.', 'err');
    }
  }

  const recStart = $('#rec-start');
  const recStop = $('#rec-stop');
  if (recStart) recStart.onclick = async () => {
    clearNote();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return note('المتصفح ده مش بيدعم التسجيل من الميكروفون. استخدم رفع ملف من جهازك.', 'err');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
      const mime = (window.MediaRecorder ? types.find(t => MediaRecorder.isTypeSupported(t)) : '') || '';
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks = [];
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size) acceptBlob(blob, 'record', 'تسجيل');
      };
      recorder.start(250);
      recStarted = Date.now();
      recStart.hidden = true; recStop.hidden = false;
      const timer = $('#rec-timer');
      recTimer = setInterval(() => {
        const s = (Date.now() - recStarted) / 1000;
        if (timer) timer.textContent = fmt(s);
        if (s >= 300 && recorder && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch (e) {
      recStart.hidden = false; recStop.hidden = true;
      note('المتصفح مش سامح بالميكروفون. من إعدادات المتصفح اسمح بالميكروفون للموقع، أو ارفع ملف من جهازك.', 'err');
    }
  };
  if (recStop) recStop.onclick = () => {
    if (recorder && recorder.state === 'recording') recorder.stop();
    clearInterval(recTimer);
    recStop.hidden = true; recStart.hidden = false;
  };
  const redo = $('#rec-redo');
  if (redo) redo.onclick = () => {
    sample = null;
    const box = $('#rec-result'); if (box) box.hidden = true;
    const au = $('#rec-audio'); if (au) { au.removeAttribute('src'); au.hidden = true; }
    const timer = $('#rec-timer'); if (timer) timer.textContent = '00:00';
    clearNote();
  };

  const drop = $('#drop'), input = $('#file-input');
  if (drop && input) {
    drop.onclick = () => input.click();
    input.onchange = () => { const f = input.files[0]; if (f) acceptBlob(f, 'upload', f.name); };
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => {
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) acceptBlob(f, 'upload', f.name);
    });
  }

  const cloneBtn = $('#clone-btn');
  if (cloneBtn) cloneBtn.onclick = async () => {
    if (!sample) return toast('سجّل من الميكروفون أو ارفع ملف أولاً', 'err');
    if (!$('#consent').checked) return toast('أكد موافقتك على استنساخ صوتك', 'err');
    if (sample.seconds < 10) return toast('العينة أقصر من ١٠ ثوانٍ', 'err');
    if (sample.seconds > 300) return toast('العينة أطول من ٥ دقائق', 'err');
    const fd = new FormData();
    fd.append('sample', sample.blob, 'sample.wav');
    fd.append('consent', 'true');
    fd.append('name', $('#clone-name').value || 'صوتي');
    fd.append('dialect', $('#clone-dialect').value);
    cloneBtn.disabled = true;
    $('#clone-status').textContent = 'جارٍ الاستنساخ… قد يستغرق دقيقة';
    const panel = document.getElementById('cloneProgress');
    if (panel && window.VelaCloneProgress) {
      panel.hidden = false;
      VelaCloneProgress.init(panel, { startTimer: true });
      VelaCloneProgress.set(0, 'done');
      VelaCloneProgress.set(1, 'active', 'جارٍ بناء النموذج… قد يستغرق دقيقة');
    }
    try {
      await api('/api/clone', { method: 'POST', body: fd });
      if (panel && window.VelaCloneProgress) {
        VelaCloneProgress.set(1, 'done');
        VelaCloneProgress.set(2, 'active', 'بنولّد أول جملة بصوتك');
      }
      await boot();
      toast('تم استنساخ صوتك', 'ok');
    } catch (e) {
      /* engine trouble is never spelled out to a user: no keys, no tunnels, no settings */
      const engineTrouble = ['no_clone_engine', 'clone_engine_down', 'provider_limit', 'provider_auth'].includes(e.code);
      const plain = engineTrouble
        ? (cloneMode === 'pro'
          ? (isEn() ? 'Professional cloning needs the ElevenLabs key. Add it in Settings.' : 'الاستنساخ الاحترافي محتاج مفتاح إيليفن لابس. ضيفه من الإعدادات.')
          : (isEn() ? 'Cloning is paused for a moment, try again shortly.' : 'الاستنساخ متوقف مؤقتاً، جرّب بعد شوية.'))
        : e.message;
      if (panel && window.VelaCloneProgress) VelaCloneProgress.set(1, 'error', plain);
      toast(plain, 'err');
      $('#clone-status').textContent = '';
      cloneBtn.disabled = false;
    }
  };
}

/* ---------------- history ---------------- */
function dayLabel(d) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((today - that) / 86400000);
  if (diff === 0) return isEn() ? 'Today' : 'النهارده';
  if (diff === 1) return isEn() ? 'Yesterday' : 'امبارح';
  return d.toLocaleDateString(isEn() ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
}

function historyGroups(items) {
  if (!items.length) return `<div class="empty">${isEn() ? 'Nothing yet. Your first voiceover will appear here.' : 'لا شيء بعد. أول تعليق لك سيظهر هنا.'}</div>`;
  const days = new Map();
  for (const h of items) {
    const d = new Date(h.createdAt);
    const key = d.toDateString();
    if (!days.has(key)) days.set(key, { d, rows: [] });
    days.get(key).rows.push(h);
  }
  return [...days.values()].map(({ d, rows }) => `
    <div class="day-block">
      <div class="day-head"><b>${esc(dayLabel(d))}</b><span class="mono">${rows.length} ${isEn() ? (rows.length === 1 ? 'clip' : 'clips') : 'مقطع'}</span></div>
      ${historyList(rows)}
    </div>`).join('');
}

function viewHistory() {
  const items = state.history || [];
  const ready = items.filter(h => h.url).length;
  const chars = items.reduce((a, h) => a + (h.chars || 0), 0);
  const voices = new Set(items.map(h => h.voiceName).filter(Boolean)).size;
  main.innerHTML = `
    <section class="page-head">
      <div><h1>${isEn() ? 'My history' : 'سجلي'}</h1>
      </div>
      <a class="btn ghost" href="#/studio">${isEn() ? 'New voiceover' : 'تعليق جديد'}</a>
    </section>
    <div class="stat-row">
      <div class="stat"><b>${fmtNum(items.length)}</b><span>${isEn() ? 'clips' : 'مقطع'}</span></div>
      <div class="stat"><b>${fmtNum(chars)}</b><span>${isEn() ? 'characters voiced' : 'حرفاً منطوقاً'}</span></div>
      <div class="stat"><b>${fmtNum(voices)}</b><span>${isEn() ? 'voices used' : 'صوت مستخدم'}</span></div>
    </div>
    ${items.length ? historyGroups(items) : `<div class="card">${historyGroups(items)}</div>`}`;
}

/* ---------------- admin ---------------- */
function engineLabel() {
  const e = state.me?.engine || {};
  const map = { demo: isEn() ? 'Demo' : 'تجريبي', gemini: 'Gemini TTS', elevenlabs: 'ElevenLabs', minimax: 'MiniMax', voicetut: isEn() ? 'VoiceTut-TTS (ours)' : 'محركنا الخاص' };
  const gen = ['gemini', 'elevenlabs', 'minimax'].find(k => e[k] && e[k].ready);
  if (gen) return map[gen];
  return map[state.me?.cloneEngine || 'demo'] || '—';
}

/* ---------------- settings: the user's own engine keys ---------------- */
const ENGINE_META = {
  gemini: {
    name: 'Gemini TTS',
    descAr: 'أصوات المكتبة تُقرأ بأصوات Gemini. له حد مجاني يومي من Google، والمفتاح مجاني.',
    descEn: 'Library voices are spoken by Gemini. It has a free daily quota and a free key.',
    whereAr: 'من Google AI Studio',
    whereEn: 'from Google AI Studio',
    link: 'https://aistudio.google.com/apikey'
  },
  elevenlabs: {
    name: 'ElevenLabs',
    descAr: 'استنساخ صوتك من عيّنة قصيرة، وقراءة أي نص بصوتك.',
    descEn: 'Clone your voice from a short sample and read any text in it.',
    whereAr: 'من إعدادات حسابك في ElevenLabs',
    whereEn: 'from your ElevenLabs account settings',
    link: 'https://elevenlabs.io/app/settings/api-keys'
  },
  minimax: {
    name: 'MiniMax',
    descAr: 'استنساخ سريع ودعم قوي للعربية.',
    descEn: 'Fast cloning with strong Arabic support.',
    whereAr: 'من لوحة MiniMax',
    whereEn: 'from the MiniMax console',
    link: 'https://platform.minimax.io/'
  }
};

function keyStatus(k) {
  if (!k.exists) return { cls: '', ar: 'بدون مفتاح', en: 'No key' };
  if (k.ok === true) return { cls: 'ok', ar: 'يعمل', en: 'Working' };
  if (k.ok === false) return { cls: 'no', ar: 'لا يعمل', en: 'Not working' };
  return { cls: '', ar: 'محفوظ', en: 'Saved' };
}

function keyCard(k) {
  const meta = ENGINE_META[k.engine];
  const st = keyStatus(k);
  const when = k.updatedAt ? new Date(k.updatedAt).toLocaleDateString(isEn() ? 'en-GB' : 'ar-EG') : '';
  return `<div class="card key-card" data-engine="${k.engine}">
    <div class="key-head">
      <h2>${esc(meta.name)}</h2>
      <span class="pill ${st.cls}">${isEn() ? st.en : st.ar}</span>
    </div>
    <p class="hint">${isEn() ? meta.descEn : meta.descAr}</p>
    ${k.exists ? `<p class="hint mono" dir="ltr" style="font-size:12px">••••••••••••••••  ·  ${esc(when)}${k.testedAt ? '  ·  ' + (isEn() ? 'tested' : 'تم اختباره') + ' ' + esc(new Date(k.testedAt).toLocaleDateString(isEn() ? 'en-GB' : 'ar-EG')) : ''}</p>` : ''}
    ${k.lastError ? `<p class="hint err-line">${esc(k.lastError)}</p>` : ''}
    <label class="field"><span>${k.exists ? (isEn() ? 'Replace the key' : 'استبدال المفتاح') : (isEn() ? 'API key' : 'مفتاح API')}</span>
      <input type="password" dir="ltr" autocomplete="off" spellcheck="false" data-key-input="${k.engine}" placeholder="${isEn() ? 'paste the key here' : 'الصق المفتاح هنا'}" /></label>
    <div class="row">
      <button class="btn primary" data-save="${k.engine}">${isEn() ? 'Save and test' : 'حفظ واختبار'}</button>
      ${k.exists ? `<button class="btn ghost" data-test="${k.engine}">${isEn() ? 'Test' : 'اختبار'}</button>
      <button class="btn danger" data-del="${k.engine}">${isEn() ? 'Remove' : 'حذف'}</button>` : ''}
      <a class="btn ghost" href="${meta.link}" target="_blank" rel="noopener">${isEn() ? 'Get a key' : 'من أين أحصل على المفتاح'}</a>
    </div>
    <div class="hint" data-msg="${k.engine}"></div>
  </div>`;
}

async function viewSettings() {
  if (!state.me || !state.me.user) { try { state.me = await api('/api/me'); renderChrome(); } catch {} }
  const isOwner = state.me?.user?.role === 'admin';
  const data = isOwner ? await api('/api/me/keys') : { keys: [] };
  main.innerHTML = `
    <section class="page-head">
      <div>
        <h1>${isEn() ? 'Settings' : 'الإعدادات'}</h1>
      </div>
    </section>
    <div class="card acct-card">
      <div class="acct-line">
        <div class="avatar">${esc((state.me?.user?.name || '?').trim().charAt(0))}</div>
        <div>
          <b>${esc(state.me?.user?.name || '')}</b>
          <div class="hint">${esc(state.me?.user?.email || '')} · ${state.me?.user?.role === 'admin' ? (isEn() ? 'Owner account' : 'حساب المالك') : (isEn() ? 'Standard account' : 'حساب عادي')}</div>
        </div>
      </div>
    </div>
    ${isOwner ? `<div class="key-grid">${data.keys.map(keyCard).join('')}</div>` : `<div class="card">
      <h2>${isEn() ? 'Engine keys' : 'مفاتيح المحركات'}</h2>
      <p class="hint">${isEn()
        ? 'Your key was entered once when you created the account and it is kept encrypted on the server. It is not shown here and it cannot be read back. If it stops working, ask the owner to replace it.'
        : 'مفتاحك اتسجل مرة واحدة وقت إنشاء الحساب ومحفوظ مشفّراً على الخادم. لا يظهر هنا ولا يمكن قراءته مرة أخرى. لو توقف عن العمل، اطلب من المالك استبداله.'}</p>
    </div>`}
`;

  const msg = (engine, text, kind) => {
    const el = main.querySelector(`[data-msg="${engine}"]`);
    if (el) { el.textContent = text; el.className = 'hint ' + (kind === 'ok' ? 'ok-line' : kind === 'err' ? 'err-line' : ''); }
  };

  main.querySelectorAll('[data-save]').forEach(btn => btn.onclick = async () => {
    const engine = btn.dataset.save;
    const input = main.querySelector(`[data-key-input="${engine}"]`);
    const key = (input?.value || '').trim();
    if (!key) return msg(engine, isEn() ? 'Paste the key first.' : 'الصق المفتاح أولاً.', 'err');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = isEn() ? 'Testing…' : 'جارٍ الاختبار…';
    try {
      await api('/api/me/keys', { method: 'POST', body: JSON.stringify({ engine, key }) });
      const me = await api('/api/me');
      state.me = me; renderChrome();
      toast(isEn() ? 'Key saved and working' : 'تم حفظ المفتاح ويعمل', 'ok');
      await viewSettings();
    } catch (e) {
      msg(engine, e.message, 'err');
      toast(e.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });

  main.querySelectorAll('[data-test]').forEach(btn => btn.onclick = async () => {
    const engine = btn.dataset.test;
    btn.disabled = true;
    msg(engine, isEn() ? 'Testing…' : 'جارٍ الاختبار…', '');
    try {
      const r = await api('/api/me/keys/test', { method: 'POST', body: JSON.stringify({ engine }) });
      msg(engine, (r.ok ? (isEn() ? 'Working' : 'يعمل') : (isEn() ? 'Failed' : 'فشل')) + (r.detail ? ' · ' + r.detail : ''), r.ok ? 'ok' : 'err');
      toast(r.ok ? (isEn() ? 'Key works' : 'المفتاح يعمل') : (isEn() ? 'Key failed' : 'المفتاح لا يعمل'), r.ok ? 'ok' : 'err');
      const me = await api('/api/me'); state.me = me; renderChrome();
    } catch (e) {
      msg(engine, e.message, 'err');
    } finally { btn.disabled = false; }
  });

  main.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const engine = btn.dataset.del;
    if (!confirm(isEn() ? 'Remove this key?' : 'حذف هذا المفتاح؟')) return;
    try {
      await api('/api/me/keys/' + engine, { method: 'DELETE' });
      const me = await api('/api/me'); state.me = me; renderChrome();
      toast(isEn() ? 'Key removed' : 'تم حذف المفتاح', 'ok');
      await viewSettings();
    } catch (e) { toast(e.message, 'err'); }
  });
}

/* ---------------- key activation step ---------------- */
function openKeyGate() {
  const me = state.me;
  if (!me || !me.user) return;
  const modal = document.getElementById('key-modal');
  if (!modal) return;
  document.getElementById('key-email').textContent = me.user.email || '';
  const input = document.getElementById('key-value');
  const err = document.getElementById('key-error');
  const submit = document.getElementById('key-submit');
  input.value = '';
  input.type = 'password';
  err.hidden = true;
  modal.hidden = false;

  document.getElementById('key-eye').onclick = () => {
    input.type = input.type === 'password' ? 'text' : 'password';
  };
  document.getElementById('key-paste').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { input.value = text.trim(); input.focus(); }
    } catch {
      input.focus();
      err.hidden = false;
      err.textContent = isEn() ? 'Paste it with Ctrl+V or long-press in the field.' : 'الصق المفتاح بـ Ctrl+V أو ضغطة طويلة داخل الحقل.';
    }
  };
  document.getElementById('key-skip').onclick = () => { modal.hidden = true; };
  submit.onclick = async () => {
    const key = (input.value || '').trim();
    if (!key) { err.hidden = false; err.textContent = isEn() ? 'Paste the key first.' : 'الصق المفتاح أولاً.'; return; }
    submit.disabled = true;
    const label = submit.textContent;
    submit.textContent = isEn() ? 'Checking the key…' : 'جارٍ التحقق من المفتاح…';
    try {
      await api('/api/me/keys', { method: 'POST', body: JSON.stringify({ engine: 'gemini', key }) });
      state.me = await api('/api/me');
      modal.hidden = true;
      renderChrome();
      toast(isEn() ? 'Key activated, welcome' : 'تم تفعيل المفتاح، أهلاً بك', 'ok');
      route();
    } catch (e) {
      err.hidden = false;
      err.textContent = e.message;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  };
}

async function viewAdmin() {
  const tabs = [['overview', 'نظرة عامة'], ['voices', 'الأصوات'], ['tones', 'النبرات'], ['users', 'المستخدمون'], ['settings', 'الإعدادات']];
  main.innerHTML = `
    <section class="page-head"><div><h1>لوحة التحكم</h1></div></section>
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
          <div class="stat"><b>${o.chars.toLocaleString(loc())}</b><small>حرف تم توليده</small></div>
          <div class="stat"><b>${o.todayCount}</b><small>تعليق اليوم</small></div>
        </div>
      </div>
      <div class="card">
        <h2>حالة المحركات</h2>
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
      </div>
      <div class="card">
        <h2>الأصوات الحالية</h2>
        <table><thead><tr><th>الاسم</th><th>المحرك</th><th>الاحتياط</th><th>اللهجة</th><th>النوع</th><th>الظهور</th><th></th></tr></thead><tbody>
        ${v.voices.map(x => `<tr>
          <td>${esc(vname(x))} ${x.mine ? '<span class="pill">مستنسخ</span>' : ''}</td>
          <td>${esc(x.provider)}</td>
          <td>${x.fallbackProvider ? `<span class="pill ok">${esc(x.fallbackProvider)}</span>` : '<span class="pill">—</span>'}</td>
          <td>${dialectName(x.dialect)}</td>
          <td>${x.gender === 'female' ? 'نسائي' : 'رجالي'}</td>
          <td>${x.scoped ? `<span class="pill ${x.library ? 'ok' : ''}">${x.library ? 'متاح للكل' : 'خاص بي'}</span> <button class="btn ghost" data-vis="${x.id}" data-vis-to="${x.library ? 0 : 1}">${x.library ? 'اخفيه عن الكل' : 'اعرضه للكل'}</button>` : '<span class="pill">—</span>'}</td>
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
    body.querySelectorAll('[data-vis]').forEach(b => b.onclick = async () => {
      try {
        await api('/api/admin/voices/' + b.dataset.vis, { method: 'PATCH', body: JSON.stringify({ isLibrary: Number(b.dataset.visTo) }) });
        toast(b.dataset.visTo === '1' ? 'الصوت بقى متاح للكل' : 'الصوت بقى خاص بيك', 'ok');
        await boot(); viewAdmin();
      } catch (e) { toast(e.message, 'err'); }
    });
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
        ${u.you && u.users.some(x => x.signupIp && x.signupIp !== u.you) ? `<p class="hint">IP جلستك الحالية: <span dir="ltr">${esc(u.you)}</span> — يختلف عن IP تسجيل بعض الحسابات.</p>` : ''}
        <p class="hint">${u.users.length} حساباً. الحصة اليومية ثابتة: ١٠٬٠٠٠ حرف و١٠ توليدات، تتجدد ١٠:٠٠ صباحاً بتوقيت القاهرة. حساب المالك بلا حدود.</p>
        <table><thead><tr><th>الاسم</th><th>البريد</th><th>التسجيل</th><th>IP التسجيل</th><th>آخر نشاط</th><th>توليدات</th><th>الدور</th><th>المفاتيح</th><th>استنساخ</th><th>الحالة</th><th></th></tr></thead><tbody>
        ${u.users.map(x => `<tr>
          <td>${esc(x.name)}</td><td dir="ltr" style="font-size:12px">${esc(x.email)}</td>
          <td class="hint">${x.createdAt ? new Date(x.createdAt).toLocaleDateString(loc()) : '—'}</td>
          <td dir="ltr" style="font-size:12px">${esc(x.signupIp || '—')}</td>
          <td dir="ltr" style="font-size:12px">${esc(x.lastSeenIp || '—')}${x.lastSeenAt ? `<div class="hint" style="margin:0">${new Date(x.lastSeenAt).toLocaleString(loc())}</div>` : ''}</td>
          <td>${x.generations || 0}</td>
          <td><span class="pill ${x.role === 'admin' ? 'ok' : ''}">${x.role === 'admin' ? 'مالك' : 'مستخدم'}</span></td>
          <td>${['gemini', 'elevenlabs', 'minimax'].map(e => {
            const k = x.keys && x.keys[e];
            return `<span class="pill ${k ? (k.ok === false ? 'no' : 'ok') : ''}" title="${esc(e)}">${e === 'gemini' ? 'G' : e === 'elevenlabs' ? 'EL' : 'MM'} ${k ? '✓' : '—'}</span>`;
          }).join(' ')}</td>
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
            <td>${esc(x.voice)}</td><td>${esc(x.provider)}</td><td class="hint">${new Date(x.createdAt).toLocaleDateString(loc())}</td>
            <td><button class="btn danger" data-reset="${x.userId}">إعادة ضبط</button></td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">لا استنساخات بعد</div>'}
      </div>`;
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
        
        <label class="field"><span>اسم الموقع</span><input id="s-name" value="${esc(o.settings.site_name)}" /></label>
        <label class="field"><span>محرك الاستنساخ</span>
          <select id="s-clone">
            ${['auto', 'elevenlabs', 'minimax', 'demo'].map(v => `<option value="${v}" ${o.settings.clone_engine === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <button class="btn primary" id="s-save">حفظ</button>
      </div>
      <div class="card">
        <h2>مفاتيح المحركات</h2>
        
        <table><thead><tr><th>المحرك</th><th>المتغير</th><th>ما يفعله</th></tr></thead><tbody>
          <tr><td>ElevenLabs</td><td dir="ltr" class="mono">ELEVENLABS_API_KEY</td><td>استنساخ فوري + توليد بـ ٣٢ لغة</td></tr>
          <tr><td>MiniMax</td><td dir="ltr" class="mono">MINIMAX_API_KEY</td><td>استنساخ سريع + عربية</td></tr>
          <tr><td>Gemini</td><td dir="ltr" class="mono">GEMINI_API_KEY</td><td>أصوات المكتبة والتوليد. الاستنساخ يحتاج باقة مدفوعة من Google</td></tr>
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
