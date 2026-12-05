/* Emotion tags for the studio.

   A tag is a delivery instruction, never spoken text. Every tag in this list has
   a real counterpart on an engine we actually talk to:
   - own: our VoiceTut engine. It has no emotion input, only speed and guidance,
     so only the tags marked own:true are offered on it — those are the ones
     whose shaping really changes the audio.
   - elevenlabs: the audio tag is one of the tags documented for Eleven v3
     (elevenlabs.io/docs/best-practices/prompting/eleven-v3). It is sent as
     [tag] in front of the segment.
   - gemini: the English style phrase is sent as the style instruction.
   Tags with none of these stay out of the list entirely: nothing here is a
   label without a mechanism behind it.

   Positions are character offsets into the clean, spoken text. The editor keeps
   them; nothing here ever writes a tag into the text the user hears. */

export const TAGS = [
  { id: 'angry', name: 'Angry', nameAr: 'غاضب', hint: 'صوت عالٍ وحاد', elTag: 'angry', own: true , stability: 0.2, style: 0.85, speed: 1.06, pitch: 1.06},
  { id: 'sad', name: 'Sad', nameAr: 'حزين', hint: 'هادئ مكسور', elTag: 'sad', own: true , stability: 0.35, style: 0.7, speed: 0.9, pitch: 0.95},
  { id: 'whisper', name: 'Whisper', nameAr: 'هامس', hint: 'همس قريب من الميكروفون', elTag: 'whispers', own: true , stability: 0.6, style: 0.55, speed: 0.92, pitch: 0.98},
  { id: 'excited', name: 'Excited', nameAr: 'متحمس', hint: 'طاقة عالية وسريع', elTag: 'excited', own: true , stability: 0.25, style: 0.9, speed: 1.1, pitch: 1.08},
  { id: 'scared', name: 'Scared', nameAr: 'خائف', hint: 'مرتجف ومتوتر', elTag: 'alarmed', own: true , stability: 0.2, style: 0.8, speed: 1.05, pitch: 1.1},
  { id: 'sarcastic', name: 'Sarcastic', nameAr: 'ساخر', hint: 'تهكم بارد', elTag: 'sarcastic', own: true , stability: 0.4, style: 0.75, speed: 0.97, pitch: 1.02},
  { id: 'serious', name: 'Serious', nameAr: 'جاد', hint: 'رسمي وواضح', elTag: '', own: true , stability: 0.75, style: 0.3, speed: 0.98, pitch: 0.97},
  { id: 'friendly', name: 'Friendly', nameAr: 'ودود', hint: 'دافئ وقريب', elTag: 'warmly', own: true , stability: 0.55, style: 0.5, speed: 1.0, pitch: 1.02},
  { id: 'moved', name: 'Moved', nameAr: 'متأثر', hint: 'صوت مبحوح من التأثر', elTag: '', own: true , stability: 0.3, style: 0.8, speed: 0.88, pitch: 0.96},
  { id: 'cheerful', name: 'Cheerful', nameAr: 'مرح', hint: 'خفيف وضاحك', elTag: 'happy', own: true , stability: 0.35, style: 0.85, speed: 1.05, pitch: 1.07},
  { id: 'surprised', name: 'Surprised', nameAr: 'مفاجأ', hint: 'اندهاش فوري', elTag: 'surprised', own: true , stability: 0.25, style: 0.85, speed: 1.02, pitch: 1.09},
  { id: 'neutral', name: 'Neutral', nameAr: 'محايد', hint: 'قراءة مباشرة بلا انفعال', elTag: '', own: true , stability: 0.7, style: 0.25, speed: 1.0, pitch: 1.0},
  { id: 'delighted', name: 'Delighted', nameAr: 'سعيد جداً', hint: 'فرحة غامرة', elTag: 'delighted', own: false },
  { id: 'annoyed', name: 'Annoyed', nameAr: 'منزعج', hint: 'ضيق في الصوت', elTag: 'annoyed', own: false },
  { id: 'frustrated', name: 'Frustrated', nameAr: 'محبط', hint: 'إحباط مكتوم', elTag: 'frustrated', own: false },
  { id: 'frustrated_sigh', name: 'Frustrated sigh', nameAr: 'تنهيدة إحباط', hint: 'تنهيدة طويلة', elTag: 'frustrated sigh', own: false },
  { id: 'desperate', name: 'Desperate', nameAr: 'يائس', hint: 'يأس ولهفة', elTag: 'desperately', own: false },
  { id: 'panicking', name: 'Panicking', nameAr: 'مرعوب', hint: 'رعب وتوتر شديد', elTag: 'panicking', own: false },
  { id: 'nervous', name: 'Nervous', nameAr: 'متوتر', hint: 'تردد وتوتر', elTag: 'nervously', own: false },
  { id: 'curious', name: 'Curious', nameAr: 'فضولي', hint: 'سؤال وتشويق', elTag: 'curious', own: false },
  { id: 'thoughtful', name: 'Thoughtful', nameAr: 'متأمل', hint: 'تأمل هادئ', elTag: 'thoughtful', own: false },
  { id: 'amazed', name: 'Amazed', nameAr: 'مندهش', hint: 'دهشة كبيرة', elTag: 'amazed', own: false },
  { id: 'impressed', name: 'Impressed', nameAr: 'معجب', hint: 'إعجاب واضح', elTag: 'impressed', own: false },
  { id: 'alarmed', name: 'Alarmed', nameAr: 'مذعور', hint: 'فزع مفاجئ', elTag: 'alarmed', own: false },
  { id: 'appalled', name: 'Appalled', nameAr: 'مشمئز', hint: 'اشمئزاز وصدمة', elTag: 'appalled', own: false },
  { id: 'mischievous', name: 'Mischievous', nameAr: 'مشاغب', hint: 'خبث لطيف', elTag: 'mischievously', own: false },
  { id: 'sheepish', name: 'Sheepish', nameAr: 'خجول', hint: 'خجل مرتبك', elTag: 'sheepishly', own: false },
  { id: 'deadpan', name: 'Deadpan', nameAr: 'جامد', hint: 'بلا أي انفعال', elTag: 'deadpan', own: false },
  { id: 'dramatic', name: 'Dramatic', nameAr: 'درامي', hint: 'أداء مسرحي', elTag: 'dramatically', own: false },
  { id: 'reassuring', name: 'Reassuring', nameAr: 'مطمئن', hint: 'طمأنة دافئة', elTag: 'reassuring', own: false },
  { id: 'shouting', name: 'Shouting', nameAr: 'صارخ', hint: 'صوت مرفوع', elTag: 'shouting', own: false },
  { id: 'whispering', name: 'Whispering', nameAr: 'مهموس', hint: 'همس مستمر', elTag: 'whispering', own: false },
  { id: 'muttering', name: 'Muttering', nameAr: 'يتمتم', hint: 'كلام تحت النفس', elTag: 'muttering', own: false },
  { id: 'cracking_up', name: 'Cracking up', nameAr: 'منفجر بالضحك', hint: 'ضحك مش قادر يمسك نفسه', elTag: 'cracking up', own: false },
  { id: 'laughing', name: 'Laughing', nameAr: 'ضاحك', hint: 'ضحك واضح', elTag: 'laughing', own: false },
  { id: 'laughs_harder', name: 'Laughs harder', nameAr: 'يضحك أكثر', hint: 'ضحك متزايد', elTag: 'laughs harder', own: false },
  { id: 'giggles', name: 'Giggles', nameAr: 'ضحكة خفيفة', hint: 'ضحكة صغيرة', elTag: 'giggles', own: false },
  { id: 'chuckles', name: 'Chuckles', nameAr: 'ضحكة مكتومة', hint: 'ضحكة خفيفة مكتومة', elTag: 'chuckles', own: false },
  { id: 'snorts', name: 'Snorts', nameAr: 'شهقة ضحك', hint: 'شهقة ضحك مفاجئة', elTag: 'snorts', own: false },
  { id: 'stifling_laughter', name: 'Stifling laughter', nameAr: 'ضحك مكتوم', hint: 'بيحاول يمنع الضحك', elTag: 'stifling laughter', own: false },
  { id: 'wheezing', name: 'Wheezing', nameAr: 'لاهث', hint: 'ضحك لاهث', elTag: 'wheezing', own: false },
  { id: 'crying', name: 'Crying', nameAr: 'باكي', hint: 'بكاء واضح', elTag: 'crying', own: false },
  { id: 'sigh', name: 'Sigh', nameAr: 'تنهيدة', hint: 'تنهيدة قصيرة', elTag: 'sighs', own: false },
  { id: 'sighing', name: 'Sighing', nameAr: 'يتنهد', hint: 'تنهد متكرر', elTag: 'sighing', own: false },
  { id: 'inhales', name: 'Inhales', nameAr: 'شهيق', hint: 'شهيق مسموع', elTag: 'inhales deeply', own: false },
  { id: 'exhales', name: 'Exhales', nameAr: 'زفير', hint: 'زفير مسموع', elTag: 'exhales', own: false },
  { id: 'gulps', name: 'Gulps', nameAr: 'بلع الريق', hint: 'بلع ريق من التوتر', elTag: 'gulps', own: false },
  { id: 'clears_throat', name: 'Clears throat', nameAr: 'تنحنح', hint: 'تنحنح قبل الكلام', elTag: 'clears throat', own: false },
  { id: 'happy_gasp', name: 'Happy gasp', nameAr: 'شهقة فرح', hint: 'شهقة إعجاب', elTag: 'happy gasp', own: false },
  { id: 'woo', name: 'Woo', nameAr: 'هتاف', hint: 'هتاف حماسي', elTag: 'woo', own: false },
  { id: 'singing', name: 'Singing', nameAr: 'مغنّي', hint: 'أداء غنائي', elTag: 'singing', own: false },
  { id: 'clapping', name: 'Clapping', nameAr: 'تصفيق', hint: 'تصفيق حاد', elTag: 'clapping', own: false },
  { id: 'pause', name: 'Pause', nameAr: 'وقفة', hint: 'سكتة قصيرة', elTag: 'pause', own: false },
  { id: 'long_pause', name: 'Long pause', nameAr: 'وقفة طويلة', hint: 'سكتة طويلة', elTag: 'long pause', own: false },
  { id: 'short_pause', name: 'Short pause', nameAr: 'وقفة قصيرة', hint: 'سكتة خفيفة', elTag: 'short pause', own: false },
  { id: 'cautious', name: 'Cautious', nameAr: 'حذر', hint: 'حذر في الكلام', elTag: 'cautiously', own: false },
  { id: 'jumping_in', name: 'Jumping in', nameAr: 'مقاطعة', hint: 'دخول في الكلام', elTag: 'jumping in', own: false },
  { id: 'overlapping', name: 'Overlapping', nameAr: 'متداخل', hint: 'كلام متداخل', elTag: 'overlapping', own: false },
  { id: 'pacing', name: 'Pacing', nameAr: 'يتمشى', hint: 'كلام وأنت ماشي', elTag: 'pacing', own: false },
  { id: 'starting_to_speak', name: 'Starting to speak', nameAr: 'يبدأ الكلام', hint: 'بداية جملة', elTag: 'starting to speak', own: false },
  { id: 'calm', name: 'Calm', nameAr: 'هادئ', hint: 'سكينة وهدوء', elTag: '', own: false },
  { id: 'gentle', name: 'Gentle', nameAr: 'رقيق', hint: 'نعومة ورفق', elTag: '', own: false },
  { id: 'commanding', name: 'Commanding', nameAr: 'آمر', hint: 'سلطة وحسم', elTag: '', own: false },
  { id: 'mocking', name: 'Mocking', nameAr: 'مستهزئ', hint: 'استهزاء لاذع', elTag: '', own: false },
  { id: 'pleading', name: 'Pleading', nameAr: 'متوسل', hint: 'رجاء وإلحاح', elTag: '', own: false },
  { id: 'apologetic', name: 'Apologetic', nameAr: 'معتذر', hint: 'اعتذار نادم', elTag: '', own: false },
  { id: 'proud', name: 'Proud', nameAr: 'فخور', hint: 'فخر واضح', elTag: '', own: false },
  { id: 'ashamed', name: 'Ashamed', nameAr: 'خجلان', hint: 'خجل وندم', elTag: '', own: false },
  { id: 'jealous', name: 'Jealous', nameAr: 'غيران', hint: 'غيرة مكتومة', elTag: '', own: false },
  { id: 'hopeful', name: 'Hopeful', nameAr: 'متفائل', hint: 'أمل هادي', elTag: '', own: false },
  { id: 'hopeless', name: 'Hopeless', nameAr: 'بائس', hint: 'لا أمل', elTag: '', own: false },
  { id: 'grateful', name: 'Grateful', nameAr: 'شاكر', hint: 'امتنان دافئ', elTag: '', own: false },
  { id: 'lonely', name: 'Lonely', nameAr: 'وحيد', hint: 'وحدة حزينة', elTag: '', own: false },
  { id: 'tired', name: 'Tired', nameAr: 'متعب', hint: 'إرهاق واضح', elTag: '', own: false },
  { id: 'bored', name: 'Bored', nameAr: 'ملول', hint: 'فتور وملل', elTag: '', own: false },
  { id: 'amused', name: 'Amused', nameAr: 'مستمتع', hint: 'تسلية خفيفة', elTag: '', own: false },
  { id: 'confident', name: 'Confident', nameAr: 'واثق', hint: 'ثقة عالية', elTag: '', own: false },
  { id: 'shy', name: 'Shy', nameAr: 'خجول جداً', hint: 'خجل في الصوت', elTag: '', own: false },
  { id: 'tender', name: 'Tender', nameAr: 'حنون', hint: 'حنان قريب', elTag: '', own: false },
  { id: 'stern', name: 'Stern', nameAr: 'صارم', hint: 'حزم بلا قسوة', elTag: '', own: false },
  { id: 'playful', name: 'Playful', nameAr: 'مرحان', hint: 'لعب وخفة', elTag: '', own: false },
  { id: 'mysterious', name: 'Mysterious', nameAr: 'غامض', hint: 'غموض وهمس', elTag: '', own: false },
  { id: 'urgent', name: 'Urgent', nameAr: 'عاجل', hint: 'استعجال', elTag: '', own: false },
  { id: 'solemn', name: 'Solemn', nameAr: 'مهيب', hint: 'وقار رسمي', elTag: '', own: false },
  { id: 'nostalgic', name: 'Nostalgic', nameAr: 'حنين', hint: 'حنين للماضي', elTag: '', own: false },
  { id: 'romantic', name: 'Romantic', nameAr: 'رومانسي', hint: 'دفء رومانسي', elTag: '', own: false },
  { id: 'quiet_anger', name: 'Quiet anger', nameAr: 'غضب مكتوم', hint: 'غضب مكتوم منخفض', elTag: '', own: false },
  { id: 'excited_whisper', name: 'Excited whisper', nameAr: 'همس متحمس', hint: 'همس بطاقة', elTag: '', own: false },
  { id: 'sad_smile', name: 'Sad smile', nameAr: 'ابتسامة حزينة', hint: 'حزن مبتسم', elTag: '', own: false },
  { id: 'relieved', name: 'Relieved', nameAr: 'مرتاح', hint: 'ارتياح بعد ضغط', elTag: '', own: false },
  { id: 'shocked', name: 'Shocked', nameAr: 'مصدوم', hint: 'صدمة لحظية', elTag: '', own: false },
  { id: 'disgusted', name: 'Disgusted', nameAr: 'مقرف', hint: 'قرف واضح', elTag: '', own: false },
  { id: 'admiring', name: 'Admiring', nameAr: 'معجب بشدة', hint: 'إعجاب هامس', elTag: '', own: false },
  { id: 'worried', name: 'Worried', nameAr: 'قلق', hint: 'قلق في النفس', elTag: '', own: false },
  { id: 'firm', name: 'Firm', nameAr: 'حاسم', hint: 'حسم نهائي', elTag: '', own: false },
  { id: 'sorrowful', name: 'Sorrowful', nameAr: 'كئيب', hint: 'كآبة ثقيلة', elTag: '', own: false },
  { id: 'joyful', name: 'Joyful', nameAr: 'بهيج', hint: 'بهجة عالية', elTag: '', own: false },
  { id: 'ironic', name: 'Ironic', nameAr: 'تهكمي', hint: 'تهكم خفيف', elTag: '', own: false },
  { id: 'prayerful', name: 'Prayerful', nameAr: 'خشوع', hint: 'خشوع هادئ', elTag: '', own: false },
  { id: 'epic', name: 'Epic', nameAr: 'ملحمي', hint: 'أداء ملحمي', elTag: '', own: false },
  { id: 'broken', name: 'Broken', nameAr: 'منكسر', hint: 'صوت مكسور', elTag: '', own: false },
  { id: 'maternal', name: 'Maternal', nameAr: 'حنون كأم', hint: 'حنان أمومي', elTag: '', own: false },
  { id: 'authoritative', name: 'Authoritative', nameAr: 'موثوق', hint: 'ثقة الخبير', elTag: '', own: false },
  { id: 'conspiratorial', name: 'Conspiratorial', nameAr: 'همس المؤامرة', hint: 'همس متآمر', elTag: '', own: false },
  { id: 'surprised_quiet', name: 'Quietly surprised', nameAr: 'مفاجأ بهدوء', hint: 'دهشة هادئة', elTag: '', own: false },
  { id: 'sympathetic', name: 'Sympathetic', nameAr: 'متعاطف', hint: 'تعاطف دافئ', elTag: '', own: false },
  { id: 'teasing', name: 'Teasing', nameAr: 'مضايق بمرح', hint: 'مضايقة لطيفة', elTag: '', own: false },
  { id: 'triumphant', name: 'Triumphant', nameAr: 'منتصر', hint: 'انتصار', elTag: '', own: false },
  { id: 'defeated', name: 'Defeated', nameAr: 'منهزم', hint: 'انكسار الهزيمة', elTag: '', own: false },
];

export const TAG_BY_ID = Object.fromEntries(TAGS.map(t => [t.id, t]));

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
  /* tags that only exist on another engine carry no shaping numbers: they fall
     back to the tone's own values instead of turning the speed into NaN */
  const t = {
    stability: tag.stability == null ? base.stability : tag.stability,
    style: tag.style == null ? base.style : tag.style,
    speed: tag.speed == null ? 1 : tag.speed,
    pitch: tag.pitch == null ? 1 : tag.pitch
  };
  return {
    stability: Math.min(1, Math.max(0, (base.stability * 0.35) + (t.stability * 0.65))),
    style: Math.min(1, Math.max(0, (base.style * 0.3) + (t.style * 0.7))),
    speed: Math.min(2, Math.max(0.5, base.speed * t.speed)),
    pitch: Math.min(2, Math.max(0.5, base.pitch * t.pitch))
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


/* what each tag can really do on a given provider */
const PROVIDER_ENGINE = { voicetut: 'own', demo: 'own', elevenlabs: 'elevenlabs', gemini: 'gemini' };

export function tagEngines(tag) {
  const out = [];
  if (tag.own) out.push('own');
  if (tag.elTag) out.push('elevenlabs');
  out.push('gemini');
  return out;
}

export function tagWorksOn(tag, provider) {
  const engine = PROVIDER_ENGINE[provider];
  return !!engine && tagEngines(tag).includes(engine);
}

export function publicTags() {
  return TAGS.map(t => ({
    id: t.id, nameAr: t.nameAr, name: t.name, hint: t.hint, engines: tagEngines(t)
  }));
}
