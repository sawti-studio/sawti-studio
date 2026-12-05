/* ---------------- cloned voices (list) ---------------- */
function cloneCard(v) {
  const clone = state.me.clone || {};
  const sample = clone.sampleUrl || null;
  const name = v ? vname(v) : (clone.name || 'صوتي');
  return `<div class="card clone-card">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div>
        <h2 style="margin:0">${esc(name)}</h2>
        <p class="hint" style="margin:6px 0 0">${clone.createdAt ? `استُنسخ في ${new Date(clone.createdAt).toLocaleString('ar-EG')}` : ''}${clone.provider ? ` على محرك ${esc(clone.provider)}` : ''}</p>
      </div>
      <span class="pill ok">${isEn() ? 'ready' : 'جاهز'}</span>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-use-clone="${esc(v ? v.id : '')}" type="button">${isEn() ? 'Use it in the studio' : 'استخدمه في الاستوديو'}</button>
    </div>
    ${sample ? `<div style="margin-top:14px">
      <p class="hint" style="margin:0 0 6px">${isEn() ? 'A sample of your cloned voice:' : 'عيّنة من صوتك المستنسخ:'}</p>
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
      <div><h1>صوتك المستنسخ</h1><p>الأصوات المستنسخة على حسابك. كل صوت تسمعه وتنزّله من هنا، وتستخدمه في الاستوديو.</p></div>
    </section>
    ${hasClone ? (mine.length ? mine.map(cloneCard).join('') : cloneCard(null)) : `
      <div class="card">
        <h2>مفيش صوت مستنسخ بعد</h2>
        <p class="hint">الاستنساخ يبدأ من تاب «استنساخ الصوت»: سجّل من الميكروفون أو ارفع ملفاً، وبعدها يظهر صوتك هنا.</p>
        <a class="btn primary" href="#/clone" style="margin-top:10px">افتح استنساخ الصوت</a>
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
  main.querySelectorAll('[data-use-clone]').forEach(b => b.onclick = () => {
    const id = b.dataset.useClone || (state.voices.find(v => v.mine) || {}).id;
    if (id) state.selectedVoice = id;
    location.hash = '#/studio';
  });
}

/* ---------------- cloning flow ---------------- */
function viewClone() {
  const clone = state.me.clone;
  const ready = state.me.cloneEngine !== 'demo';
  main.innerHTML = `
    <section class="page-head">
      <div><h1>استنساخ الصوت</h1><p>عينة واحدة، من ١٠ ثوانٍ إلى ٥ دقائق. سجّل من الميكروفون الآن، أو ارفع ملفاً جاهزاً من جهازك.</p></div>
    </section>
    <div class="card" id="new-sample">
      ${clone ? `<div class="notice info" style="margin-bottom:14px">
        <span>عندك استنساخ واحد بالفعل (${esc(clone.name || '')}). تقدر تجرّب الطريقتين وتشوف العينة، وإعادة الاستنساخ تحتاج ضبط الصوت من إدارة المنصة.</span>
        <a href="#/voice" class="btn ghost">صوتك المستنسخ</a>
      </div>` : ''}
      ${ready ? '' : `<div class="notice err" style="margin-bottom:14px">
        <span><b>الاستنساخ محتاج محرك استنساخ.</b>
        مفتاح Gemini المجاني لا يستنسخ الأصوات، ومحركنا الخاص غير متصل الآن. العينة تُقبل وتُفحص من هنا، والاستنساخ نفسه يشتغل أول ما يتوفر محرك.</span>
        <a href="#/settings" class="btn ghost">الإعدادات</a>
      </div>`}

      <div class="sample-paths">
        <div class="path-card">
          <b>١. سجّل من الميكروفون</b>
          <p class="hint">اقرأ فقرة كاملة بصوتك الطبيعي. الميكروفون على بعد ١٥–٢٠ سم، وفي مكان هادي.</p>
          <div class="row">
            <button class="btn primary" id="rec-start" type="button">● ابدأ التسجيل</button>
            <button class="btn ghost" id="rec-stop" type="button" hidden>■ وقف التسجيل</button>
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
    </div>`;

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
      if (panel && window.VelaCloneProgress) VelaCloneProgress.set(1, 'error', e.message);
      toast(e.message, 'err');
      $('#clone-status').textContent = '';
      cloneBtn.disabled = false;
    }
  };
}

