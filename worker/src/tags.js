/* Emotion tags for the studio.

   A tag is a delivery instruction, never spoken text. Each tag carries what the
   engines actually accept:
   - ElevenLabs: audio tags like [angry] (eleven v3 models), plus stability/style
     in voice_settings for every model.
   - MiniMax: the `emotion` field in voice_setting (speech-2.x models).
   - Gemini: an Arabic style instruction prepended to the prompt.
   - demo: pitch/speed shaping only, labelled as demo.

   Positions are character offsets into the clean, spoken text. The editor keeps
   them; nothing here ever writes a tag into the text the user hears. */

export const TAGS = [
  { id: 'angry', name: 'Angry',      nameAr: 'غاضب',   hint: 'صوت عالٍ وحاد',        elTag: 'angry',      emotion: 'angry',     stability: 0.2, style: 0.85, speed: 1.06, pitch: 1.06 },
  { id: 'sad', name: 'Sad',        nameAr: 'حزين',   hint: 'هادئ مكسور',           elTag: 'sad',        emotion: 'sad',       stability: 0.35, style: 0.7, speed: 0.9,  pitch: 0.95 },
  { id: 'whisper', name: 'Whisper',    nameAr: 'هامس',   hint: 'همس قريب من الميكروفون', elTag: 'whispers',  emotion: 'neutral',   stability: 0.6, style: 0.55, speed: 0.92, pitch: 0.98, quiet: true },
  { id: 'excited', name: 'Excited',    nameAr: 'متحمس',  hint: 'طاقة عالية وسريع',      elTag: 'excited',    emotion: 'happy',     stability: 0.25, style: 0.9, speed: 1.1,  pitch: 1.08 },
  { id: 'scared', name: 'Scared',     nameAr: 'خائف',   hint: 'مرتجف ومتوتر',          elTag: 'scared',     emotion: 'fearful',   stability: 0.2, style: 0.8, speed: 1.05, pitch: 1.1 },
  { id: 'sarcastic', name: 'Sarcastic',  nameAr: 'ساخر',   hint: 'تهكم بارد',             elTag: 'sarcastic',  emotion: 'neutral',   stability: 0.4, style: 0.75, speed: 0.97, pitch: 1.02 },
  { id: 'serious', name: 'Serious',    nameAr: 'جاد',    hint: 'رسمي وواضح',            elTag: 'serious',    emotion: 'neutral',   stability: 0.75, style: 0.3, speed: 0.98, pitch: 0.97 },
  { id: 'friendly', name: 'Friendly',   nameAr: 'ودود',   hint: 'دافئ وقريب',            elTag: 'friendly',   emotion: 'happy',     stability: 0.55, style: 0.5, speed: 1.0,  pitch: 1.02 },
  { id: 'moved', name: 'Moved',      nameAr: 'متأثر',  hint: 'صوت مبحوح من التأثر',   elTag: 'sad',        emotion: 'sad',       stability: 0.3, style: 0.8, speed: 0.88, pitch: 0.96 },
  { id: 'cheerful', name: 'Cheerful',   nameAr: 'مرح',    hint: 'خفيف وضاحك',            elTag: 'happy',      emotion: 'happy',     stability: 0.35, style: 0.85, speed: 1.05, pitch: 1.07 },
  { id: 'surprised', name: 'Surprised',  nameAr: 'مفاجأ',  hint: 'اندهاش فوري',           elTag: 'surprised',  emotion: 'surprised', stability: 0.25, style: 0.85, speed: 1.02, pitch: 1.09 },
  { id: 'neutral', name: 'Neutral',    nameAr: 'محايد',  hint: 'قراءة مباشرة بلا انفعال', elTag: 'neutral',   emotion: 'neutral',   stability: 0.7, style: 0.25, speed: 1.0,  pitch: 1.0 }
];

export const TAG_BY_ID = Object.fromEntries(TAGS.map(t => [t.id, t]));

export function publicTags() {
  return TAGS.map(t => ({ id: t.id, nameAr: t.nameAr, name: t.name, hint: t.hint }));
}

/* Normalise a client-supplied list into [{tagId, position}] sorted, deduped,
   clamped to the text. Anything unknown is dropped, never guessed at. */
export function normalizeTags(raw, textLength) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(raw) ? raw : []) {
    const tagId = String(item && item.tagId || '');
    if (!TAG_BY_ID[tagId]) continue;
    let pos = Number(item.position);
    if (!Number.isFinite(pos)) pos = 0;
    pos = Math.max(0, Math.min(textLength, Math.floor(pos)));
    const key = tagId + '@' + pos;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tagId, position: pos });
  }
  return out.sort((a, b) => a.position - b.position);
}

/* Split spoken text at tag positions into segments the engine can render with
   different delivery. Text is preserved exactly: concatenating segments gives
   back the original string. */
export function segment(text, tags) {
  const clean = String(text || '');
  const list = normalizeTags(tags, clean.length);
  if (!list.length) return [{ text: clean, tag: null, tagId: null, start: 0 }];
  const marks = list.filter(t => t.position < clean.length || clean.length === 0);
  /* a tag written at the very end (the common case: click a tag with the caret
     at the end of the text) has no text after it. It still has to do something,
     so it styles the whole take instead of leaving an empty segment behind. */
  if (!marks.length) {
    const t = TAG_BY_ID[list[list.length - 1].tagId];
    return [{ text: clean, tag: t, tagId: t.id, start: 0 }];
  }
  const parts = [];
  const first = marks[0];
  if (first.position > 0) parts.push({ text: clean.slice(0, first.position), tag: null, tagId: null, start: 0 });
  for (let i = 0; i < marks.length; i++) {
    const from = marks[i].position;
    const to = i + 1 < marks.length ? marks[i + 1].position : clean.length;
    if (to <= from) continue;
    const t = TAG_BY_ID[marks[i].tagId];
    parts.push({ text: clean.slice(from, to), tag: t, tagId: t.id, start: from });
  }
  return parts.length ? parts : [{ text: clean, tag: null, tagId: null, start: 0 }];
}

/* Voice settings for one segment: the tag shapes delivery, the tone is the base. */
export function deliveryFor(tag, tone) {
  const base = {
    stability: tone ? Number(tone.stability) : 0.5,
    style: tone ? Number(tone.style) : 0.4,
    speed: tone ? Number(tone.speed) : 1.0,
    pitch: tone ? Number(tone.pitch) : 1.0
  };
  if (!tag) return base;
  return {
    stability: Math.min(1, Math.max(0, (base.stability * 0.35) + (tag.stability * 0.65))),
    style: Math.min(1, Math.max(0, (base.style * 0.3) + (tag.style * 0.7))),
    speed: Math.min(2, Math.max(0.5, base.speed * tag.speed)),
    pitch: Math.min(2, Math.max(0.5, base.pitch * tag.pitch))
  };
}

/* ---------------- auto tags ----------------
   Rule based Arabic analysis. It proposes, the user decides. Every proposal
   carries the cue that produced it so the editor can show why. */

const CUES = [
  { tagId: 'whisper',   words: ['همس', 'بهمس', 'أسرّ', 'اسر', 'بصوت منخفض', 'بصوت واطي', 'بهدوء شديد', 'ببطء شديد'] },
  { tagId: 'angry',     words: ['غاضب', 'غضب', 'كفى', 'مستحيل', 'توقف', 'اخرج', 'اخرجي', 'اسكت', 'صراخ', 'أصرخ', 'اصرخ', 'حقير', 'خيانة', 'كرهت'] },
  { tagId: 'sad',       words: ['حزين', 'حزن', 'فقدت', 'رحل', 'رحلت', 'وداع', 'دموع', 'أبكي', 'ابكي', 'وحيد', 'ألم', 'الم', 'وجع', 'اشتقت', 'مكسور'] },
  { tagId: 'moved',     words: ['من كل قلبي', 'متأثر', 'لا أستطيع أن أصف', 'عزيزي', 'يعني لي الكثير', 'شكراً من القلب', 'غالية', 'غالي'] },
  { tagId: 'excited',   words: ['رائع', 'مذهل', 'لا أصدق', 'أخيراً', 'اخيرا', 'مبروك', 'هائل', 'ممتاز', 'يا إلهي', 'يا الهي', 'بجنون'] },
  { tagId: 'scared',    words: ['خائف', 'خوف', 'مرعب', 'رعب', 'ارتجف', 'قلق', 'أرجوك', 'ارجوك', 'أنقذني', 'انقذني', 'خطر'] },
  { tagId: 'sarcastic', words: ['طبعاً', 'طبعا', 'أكيد', 'اكيد', 'يا سلام', 'بالطبع', 'كما توقعنا', 'طبعاً طبعاً', 'عظيم جداً'] },
  { tagId: 'serious',   words: ['انتبه', 'مهم', 'تحذير', 'قرار', 'يجب', 'رسمياً', 'رسميا', 'أعلن', 'اعلن', 'نعلن'] },
  { tagId: 'friendly',  words: ['أهلاً', 'اهلا', 'مرحباً', 'مرحبا', 'صديقي', 'يسعدني', 'أهلاً بكم', 'شكراً لك'] },
  { tagId: 'cheerful',  words: ['هههه', 'هاها', 'ضحك', 'مزحة', 'مرح', 'يلا بينا'] }
];

const SENTENCE_END = /[.!؟?…\n]+/;

export function splitSentences(text) {
  const clean = String(text || '');
  const out = [];
  let start = 0;
  for (let i = 0; i < clean.length; i++) {
    if (SENTENCE_END.test(clean[i])) {
      let end = i + 1;
      while (end < clean.length && SENTENCE_END.test(clean[end])) end++;
      const piece = clean.slice(start, end);
      if (piece.trim()) out.push({ text: piece, start });
      start = end;
      i = end - 1;
    }
  }
  const tail = clean.slice(start);
  if (tail.trim()) out.push({ text: tail, start });
  return out;
}

export function proposeTags(text) {
  const clean = String(text || '');
  const sentences = splitSentences(clean);
  const proposals = [];
  for (const s of sentences) {
    const low = s.text.toLowerCase();
    let best = null;
    for (const cue of CUES) {
      const hit = cue.words.find(w => low.includes(w));
      if (!hit) continue;
      const score = hit.length + (cue.tagId === 'angry' && /!{1,}/.test(s.text) ? 3 : 0);
      if (!best || score > best.score) best = { tagId: cue.tagId, cue: hit, score };
    }
    if (!best) {
      const bangs = (s.text.match(/!/g) || []).length;
      const qs = (s.text.match(/[؟?]/g) || []).length;
      if (bangs >= 2) best = { tagId: 'angry', cue: 'علامات تعجب متكررة', score: 2 };
      else if (qs >= 2) best = { tagId: 'surprised', cue: 'أسئلة متتابعة', score: 2 };
      else if (/…|\.\.\./.test(s.text)) best = { tagId: 'moved', cue: 'وقفة وتأمل', score: 1 };
    }
    if (!best) continue;
    proposals.push({
      tagId: best.tagId,
      position: s.start,
      excerpt: s.text.trim().slice(0, 70),
      reason: best.cue
    });
  }
  /* collapse repeats of the same tag on consecutive sentences */
  const out = [];
  for (const p of proposals) {
    const prev = out[out.length - 1];
    if (prev && prev.tagId === p.tagId) continue;
    out.push(p);
  }
  return out.slice(0, 12);
}

/* ---------------- inline bracket form ----------------
   The owner's format: the tag lives inside the text as [غاضب] or [هامس], anywhere
   in a sentence, and the engine reads it as performance, never as words.
   parseInline strips known markers out of the spoken text and records where each
   one sat, plus a clean-index -> raw-index map so the editor can put a marker
   back at the same place. Unknown brackets stay in the text and are spoken. */

export const MARKER_RE = /\[([^\[\]]{1,24})\]/g;

export function tagByLabel(label) {
  const s = String(label || '').trim();
  if (!s) return null;
  const low = s.toLowerCase();
  return TAGS.find(t => t.nameAr === s)
    || TAGS.find(t => t.name === s)
    || TAGS.find(t => t.id === low)
    || TAGS.find(t => t.name.toLowerCase() === low)
    || null;
}

export function parseInline(text) {
  const raw = String(text || '');
  let clean = '';
  const tags = [];
  const map = [];
  let last = 0;
  MARKER_RE.lastIndex = 0;
  let m;
  while ((m = MARKER_RE.exec(raw))) {
    const between = raw.slice(last, m.index);
    for (let i = 0; i < between.length; i++) map.push(last + i);
    clean += between;
    const tag = tagByLabel(m[1]);
    if (tag) {
      tags.push({ tagId: tag.id, position: clean.length, rawPosition: m.index, marker: m[0] });
    } else {
      clean += m[0];
      for (let i = 0; i < m[0].length; i++) map.push(m.index + i);
    }
    last = m.index + m[0].length;
  }
  const tail = raw.slice(last);
  for (let i = 0; i < tail.length; i++) map.push(last + i);
  clean += tail;
  return { raw, clean, tags, map };
}
