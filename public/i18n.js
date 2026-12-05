(function () {
'use strict';
/* Arabic/English interface layer.

   Arabic is the source language of the markup. English is written by hand in
   this dictionary, phrase by phrase, so nothing here is machine translated.
   A missing phrase stays in Arabic rather than turning into broken English.

   The switcher flips <html lang/dir>, remembers the choice for guests in
   localStorage and for signed-in users on the server, and a MutationObserver
   translates whatever the views render next. */

const DICT = {
  'الاستنساخ قيد التطوير، وممكن تحصل مشاكل مؤقتة في الاستنساخ.': 'Cloning is under development, and you may hit temporary issues with cloning.',
  /* shell */
  'صوتي ستوديو': 'Vela Voice Studio',
  'تعليق صوتي واستنساخ أصوات': 'Voiceover and voice cloning',
  'الاستوديو': 'Studio',
  'مكتبة الأصوات': 'Voice library',
  'صوتي المستنسخ': 'My cloned voice',
  'سجلي': 'History',
  'لوحة التحكم': 'Developer',
  'سجلك': 'History',
  'حصتك اليومية': 'Daily quota',
  'دخول / حساب جديد': 'Sign in / Sign up',
  'مالك المنصة': 'Platform owner',
  'حساب مستخدم': 'User account',
  'خروج': 'Sign out',

  /* auth */
  'تسجيل الدخول': 'Sign in',
  'ادخل إلى استوديوك الصوتي': 'Enter your studio',
  'إنشاء حساب': 'Create account',
  'إنشاء الحساب': 'Create account',
  'حساب واحد، صوت واحد مستنسخ': 'One account, one cloned voice',
  'الاسم': 'Name',
  'البريد الإلكتروني': 'Email',
  'كلمة المرور': 'Password',
  'دخول': 'Sign in',
  'أنشئ حساباً': 'Create one',
  'ما عندك حساب؟': 'No account yet?',
  'أهلاً بك': 'Welcome',
  'اسمك': 'Your name',

  /* gate */
  'منصة عربية للتعليق الصوتي واستنساخ صوتك مرة واحدة، بأصوات ونبرات تختارها أنت.':
    'An Arabic-first studio for voiceover and cloning your voice once, with voices and tones you choose.',
  'ابدأ الآن': 'Start now',
  'اكتب النص، واختر الصوت والنبرة، واستلم التعليق': 'Write the text, pick a voice and tone, get the voiceover',
  'سجّل بحساب واحد لتحصل على استنساخ واحد لصوتك، ومكتبة أصوات، ونبرات أداء جاهزة، وسجل لكل ما أنتجته.':
    'One account gives you one clone of your voice, a voice library, ready-made delivery tones, and a history of everything you made.',

  /* studio */
  'اختر الصوت والنبرة، اكتب النص، ثم ولّد التعليق.': 'Pick a voice and a tone, write the text, then generate.',
  'المحرك:': 'Engine:',
  '١. الصوت': '1. Voice',
  '٢. النبرة': '2. Tone',
  '٣. النص والتوليد': '3. Text and generation',
  'اختر نبرة الأداء': 'Pick a delivery tone',
  'الثبات': 'Stability',
  'التعبير': 'Style',
  'السرعة': 'Speed',
  'الطبقة': 'Pitch',
  'الصوت المختار': 'Selected voice',
  'حتى ٣٠٠٠ حرف في المرة. العربية الفصحى واللهجات مدعومة حسب الصوت.':
    'Up to 3,000 characters per run. Standard Arabic and dialects work depending on the voice.',
  'وسوم المشاعر': 'Emotion tags',
  'تُغيّر الأداء فقط، ولا تُقرأ في الصوت أبداً': 'Changes delivery only, never spoken aloud',
  'عند المؤشر': 'At cursor',
  'بداية السطر': 'Line start',
  '✨ وسوم تلقائية': '✨ Auto tags',
  'مسح': 'Clear',
  'توليد التعليق': 'Generate voiceover',
  'توليد الصوت': 'Generate Audio',
  'النص المحسن': 'Enhanced text',
  'استنساخ الصوت': 'Voice cloning',
  'عينة واحدة، من ١٠ ثوانٍ إلى ٥ دقائق. سجّل من الميكروفون الآن، أو ارفع ملفاً جاهزاً من جهازك.': 'One sample, 10 seconds to 5 minutes. Record from your microphone now, or upload a ready file from your device.',
  '١. سجّل من الميكروفون': '1. Record from the microphone',
  'اقرأ فقرة كاملة بصوتك الطبيعي. الميكروفون على بعد ١٥–٢٠ سم، وفي مكان هادي.': 'Read a full paragraph in your natural voice, microphone 15-20 cm away, in a quiet place.',
  '● ابدأ التسجيل': '● Start recording',
  '■ وقف التسجيل': '■ Stop recording',
  'أعد التسجيل': 'Record again',
  '٢. ارفع ملفاً من جهازك': '2. Upload a file from your device',
  'WAV أو MP3 أو M4A، حتى ٢٠ ميجابايت، من ١٠ ثوانٍ إلى ٥ دقائق.': 'WAV, MP3 or M4A, up to 20 MB, 10 seconds to 5 minutes.',
  'اضغط للاختيار أو اسحب الملف هنا': 'Click to choose or drag the file here',
  'نحوّله تلقائياً للصيغة التي يقبلها المحرك': 'We convert it to the format the engine accepts',
  'اسم الصوت': 'Voice name',
  'اللهجة': 'Dialect',
  'التسجيل من ٣٠ ثانية لدقيقتين، في مكان هادي، بصوتك الطبيعي.': '30 seconds to 2 minutes, in a quiet place, in your natural voice.',
  'ابعت تسجيل صوتك على واتساب، ونجهّز لك استنساخك يدوياً — من غير رفع ملفات ولا تسجيل من الموقع.': 'Send your recording on WhatsApp and we prepare your clone by hand, with no uploads and no recording on the site.',
  'Coming Soon — بيفتح أول ما محرك الاستنساخ الاحترافي يتوصل.': 'Coming Soon — it opens once the professional cloning engine is connected.',
  'فشل': 'Failed',
  'جارٍ استنساخ صوتك': 'Cloning your voice',
  'رفع العينة': 'Uploading the sample',
  'ملف واحد، من ١٠ ثوانٍ إلى ٥ دقائق': 'One file, 10 seconds to 5 minutes',
  'تدريب الصوت': 'Training the voice',
  'جارٍ بناء النموذج… قد يستغرق دقيقة': 'Building the model… this can take a minute',
  'أول جملة': 'First sentence',
  'نولّد جملة تجريبية لتسمع صوتك': 'We generate a test sentence so you hear your voice',
  'إماراتية': 'Emirati', 'كويتية': 'Kuwaiti', 'قطرية': 'Qatari', 'بحرينية': 'Bahraini',
  'عمانية': 'Omani', 'أردنية': 'Jordanian', 'سورية': 'Syrian', 'فلسطينية': 'Palestinian',
  'سودانية': 'Sudanese', 'ليبية': 'Libyan', 'تونسية': 'Tunisian', 'جزائرية': 'Algerian',
  'مغربية': 'Moroccan', 'إنجليزي': 'English', 'مصرية': 'Egyptian', 'سعودية': 'Saudi',
  'شامية': 'Levantine', 'عراقية': 'Iraqi', 'فصحى': 'Standard Arabic',
  'الاستنساخ المجاني مجاني بالكامل.': 'Free cloning is completely free.',
  'حكّاء وراوٍ': 'Narrator', 'دعم فني': 'Support', 'مقدّم فيديو وتدريب': 'Presenter & training',
  'مستشار موثوق': 'Trusted advisor', 'كونسيرج ومساعد تنفيذي': 'Concierge', 'خدمة عملاء': 'Customer service',
  'إعلاني تجاري': 'Commercial', 'مذيع وبودكاست': 'Broadcaster & podcast', 'رفيق ومساعد رقمي': 'Digital companion',
  'معلّم': 'Teacher', 'مدرّب تحفيزي': 'Motivational coach', 'شخصية تمثيلية': 'Character',
  'وثائقي قوي': 'Strong documentary', 'سرد شخصي': 'Personal narration', 'إعلاني سريع': 'Fast commercial',
  'بودكاست هادئ': 'Calm podcast', 'سرد دافئ': 'Warm narration', 'راوي وقور': 'Dignified narrator',
  'أخبار رسمي': 'Formal news', 'درامي عاطفي': 'Emotional drama', 'حكاية للأطفال': 'Kids storytelling',
  'أؤكد أن هذا الصوت صوتي، وأن لي الحق في استخدامه، وأوافق على استنساخه واستخدامه لتوليد تعليق صوتي على هذه المنصة.': 'I confirm this voice is mine, that I have the right to use it, and I agree to clone it and use it to generate voiceover on this platform.',
  'المزيد': 'More',
  'جارٍ تجهيز العينة…': 'Preparing the sample…',
  'المضبوط': 'Enhanced',
  'اللي كتبته': 'You wrote',
  'الوسوم': 'Tags',
  'كل شيء في شاشة واحدة: الصوت، النبرة، النص، والتوليد.': 'Everything in one screen: voice, tone, text and generation.',
  '١': '1', '٢': '2', '٣': '3',
  'المتبقي: ∞': 'Left: ∞',
  'المفتاح يعمل ومعه موديل TTS': 'Key works and includes a TTS model',
  'استنساخ مجاني': 'Free cloning',
  'استنساخ احترافي': 'Professional cloning',
  'ابعت تسجيلك على واتساب': 'Send your recording on WhatsApp',
  'حصتك غير محدودة': 'Unlimited quota',
  'آخر ما أنتجته': 'Latest',
  'أحدث خمسة': 'Newest five',
  'تجريبي': 'Demo',
  'صوتك المستنسخ': 'Your clone',
  'كل اللهجات': 'All dialects',
  'مصرية': 'Egyptian',
  'سعودية': 'Saudi',
  'شامية': 'Levantine',
  'عراقية': 'Iraqi',
  'يمنية': 'Yemeni',
  'لبنانية': 'Lebanese',
  'فصحى': 'Standard',
  'الكل': 'All',
  'رجالي': 'Male',
  'نسائي': 'Female',
  'أطفال': 'Kids',

  /* generation result */
  'التعليق جاهز': 'Voiceover ready',
  'تنزيل الملف': 'Download',
  'المتبقي من حصتك اليوم': 'Left on today’s quota',
  'تم التحويل تلقائياً إلى محرك الاحتياط': 'Switched to the backup engine automatically',
  'اكتب نصاً أولاً': 'Write some text first',
  'اختر صوتاً': 'Pick a voice',
  'جارٍ التوليد…': 'Generating…',
  'تم التوليد': 'Generated',
  'تم التوليد على محرك الاحتياط': 'Generated on the backup engine',
  'فشل': 'Failed',

  /* tags */
  'لا وسوم في النص. اضغط وسماً من الأعلى ليُكتب في موضع المؤشر بصيغة [وسم]، أو استخدم «وسوم تلقائية».':
    'No tags in the text. Click a tag above to write it as [tag] at the cursor, or use “Auto tags”.',
  'اقتراحات من تحليل النص': 'Suggestions from the text',
  'أُضيف 2 وسماً تلقائياً إلى النص': '2 tags added to the text',
  'تراجع': 'Undo',
  'الوسوم الآن جزء من النص: عدّلها أو احذفها كأي نص، أو اضغط «تراجع» لإزالتها كلها.':
    'The tags are part of the text now: edit or delete them like any text, or press Undo to remove them all.',
  'لم أجد إشارات انفعال واضحة — النص يبدو محايداً.': 'No clear emotion cues — the text reads neutral.',
  'طبّق المحدد': 'Apply selected',
  'إلغاء': 'Cancel',
  'تم التراجع عن الوسوم المضافة': 'Tags removed',

  /* history */
  'كل تعليق أنتجته، جاهز للاستماع أو التنزيل.': 'Everything you generated, ready to play or download.',
  'لا شيء بعد. أول تعليق لك سيظهر هنا.': 'Nothing yet. Your first voiceover will appear here.',
  'لا شيء بعد.': 'Nothing yet.',

  /* library */
  'لا نتائج': 'No results',

  /* my voice */
  'استنساخ واحد لكل مستخدم. العينة من ١٠ ثوانٍ إلى ٥ دقائق، وبجودة نظيفة.':
    'One clone per user. A clean sample of 10 seconds to 5 minutes.',
  'صوتك جاهز': 'Your voice is ready',
  'استُنسخ في': 'Cloned on',
  'على محرك': 'with engine',
  'استخدمه في الاستوديو': 'Use it in the studio',
  'لتغيير الصوت المستنسخ، تواصل مع إدارة المنصة لإعادة ضبطه.':
    'To change your cloned voice, ask the platform admin to reset it.',
  'الاستنساخ غير مهيأ بعد: لا يوجد مفتاح لمحرك الاستنساخ. أضف مفتاح ElevenLabs أو MiniMax من لوحة التحكم، ثم أعد المحاولة.':
    'Cloning is not configured yet: no cloning engine key. Add an ElevenLabs or MiniMax key in admin, then try again.',
  'ارفع عينة صوتك': 'Upload your voice sample',
  'تسجيل واضح، بدون موسيقى أو ضجيج، بلهجتك الطبيعية.':
    'A clean recording, no music or noise, in your natural dialect.',
  'اسحب ملفاً هنا أو اضغط للاختيار': 'Drag a file here or click to choose',
  'WAV أو MP3 · حتى ٢٠ ميجابايت · ١٠ ثوانٍ إلى ٥ دقائق':
    'WAV or MP3 · up to 20 MB · 10 seconds to 5 minutes',
  'اسم الصوت': 'Voice name',
  'اللهجة': 'Dialect',
  'النوع': 'Gender',
  'صوتي': 'My voice',
  'أؤكد أن هذا الصوت صوتي، وأن لي الحق في استخدامه، وأوافق على استنساخه واستخدامه لتوليد تعليق صوتي على هذه المنصة.':
    'I confirm this voice is mine, that I have the right to use it, and I agree to clone it and use it for voiceover on this platform.',
  'استنسخ صوتي': 'Clone my voice',
  'كيف نحافظ على جودة الاستنساخ': 'How to keep the clone clean',
  'سجّل في غرفة هادئة، والميكروفون على بعد ١٥–٢٠ سم.': 'Record in a quiet room with the mic 15–20 cm away.',
  'اقرأ فقرة كاملة بإيقاعك الطبيعي، بدون تمثيل مبالغ.': 'Read a full paragraph at your natural pace, without over-acting.',
  'الأفضل دقيقة إلى دقيقتين من الكلام المتصل.': 'One to two minutes of continuous speech works best.',
  'لا تستنسخ صوت شخص آخر بدون إذن مكتوب منه.': 'Never clone someone else’s voice without their written permission.',
  'اختر ملفاً صوتياً': 'Choose an audio file',
  'أكد موافقتك على استنساخ صوتك': 'Confirm your consent to clone your voice',
  'جارٍ الاستنساخ… قد يستغرق دقيقة': 'Cloning… this can take a minute',
  'تم استنساخ صوتك': 'Your voice was cloned',

  /* admin */
  'كل ما يخص المكتبة والمحركات والمستخدمين.': 'Everything about the library, engines and users.',
  'نظرة عامة': 'Overview',
  'الأصوات': 'Voices',
  'النبرات': 'Tones',
  'المستخدمون': 'Users',
  'الإعدادات': 'Settings',
  'الدخول بحساب Google': 'Sign in with Google',
  'أو بالبريد وكلمة المرور': 'or with email and password',
  'أو بالبريد': 'Use email instead',
  'أو': 'or',
  'خطوة أخيرة: مفتاح Gemini': 'One last step: your Gemini key',
  'مفتاح Gemini API': 'Gemini API key',
  'احصل على مفتاح مجاني': 'Get a free key',
  'مجاني، بحد 10 توليدات يومياً': 'Free, up to 10 generations a day',
  'تفعيل والدخول للاستوديو': 'Activate and open the studio',
  'أضيفه لاحقاً من الإعدادات': 'I will add it later from Settings',
  'إظهار': 'Show',
  'لصق': 'Paste',
  'المفاتيح': 'Keys',
  'يعمل': 'Working',
  'لا يعمل': 'Not working',
  'محفوظ': 'Saved',
  'حفظ واختبار': 'Save and test',
  'اختبار': 'Test',
  'استبدال المفتاح': 'Replace the key',
  'مفتاح API': 'API key',
  'الصق المفتاح هنا': 'Paste the key here',
  'من أين أحصل على المفتاح': 'Get a key',
  'كيف يعمل': 'How it works',
  'محرك غير معروف': 'Unknown engine',
  'جارٍ الاختبار…': 'Testing…',
  'جارٍ التحميل…': 'Loading…',
  'مستخدم': 'users',
  'صوت في المكتبة': 'voices in the library',
  'استنساخ': 'Clone',
  'تعليق مُنتج': 'voiceovers',
  'حرف تم توليده': 'characters generated',
  'اليوم': 'today',
  'حالة المحركات': 'Engine status',
  'المفتاح يُقرأ من متغيرات البيئة على الخادم. لا يظهر في المتصفح أبداً.':
    'The key is read from server environment variables. It never reaches the browser.',
  'المحرك': 'Engine',
  'التوليد': 'Generation',
  'الحالة': 'Status',
  'مدعوم': 'Supported',
  'غير مدعوم': 'Not supported',
  'أصوات مكتبة فقط': 'Library voices only',
  'مهيأ': 'Ready',
  'بدون مفتاح': 'No key',
  'محرك الاستنساخ الحالي': 'Current cloning engine',
  'إضافة صوت': 'Add a voice',
  'أضف أي صوت من حسابك على المحرك: الصق معرّف الصوت (voice id) واسمه ولهجته.':
    'Add any voice from your engine account: paste its voice id with a name and dialect.',
  'الاسم بالعربية': 'Arabic name',
  'المعرّف على المحرك': 'Engine voice id',
  'الطابع': 'Style',
  'محرك الاحتياط': 'Backup engine',
  'بدون': 'None',
  'معرّف الصوت على محرك الاحتياط': 'Backup voice id',
  'اختياري': 'Optional',
  'إضافة الصوت': 'Add voice',
  'أضف أصوات ElevenLabs الجاهزة': 'Add ElevenLabs preset voices',
  'أضف أصوات Gemini الستة': 'Add the six Gemini voices',
  'التوليد يبدأ بمحرك الصوت الأساسي؛ إن فشل (انقطاع، حصة، صوت غير متاح) يُعاد الطلب تلقائياً على محرك الاحتياط بنفس النص، بدون أن يلاحظ المستخدم.':
    'Generation starts on the voice’s own engine; if it fails (outage, quota, voice unavailable) the same text is retried on the backup engine without the user noticing.',
  'الأصوات الحالية': 'Current voices',
  'الاحتياط': 'Backup',
  'مستنسخ': 'Clone',
  'أرشفة': 'Archive',
  'أرشفة هذا الصوت؟': 'Archive this voice?',
  'تمت إضافة الصوت': 'Voice added',
  'نبرة جديدة': 'New tone',
  'النبرة تضبط الثبات، التعبير، السرعة، والطبقة.': 'A tone sets stability, style, speed and pitch.',
  'الوصف': 'Description',
  'إضافة النبرة': 'Add tone',
  'ثبات': 'Stab.',
  'تعبير': 'Style',
  'طبقة': 'Pitch',
  'حذف': 'Delete',
  'حذف هذه النبرة؟': 'Delete this tone?',
  'تمت إضافة النبرة': 'Tone added',
  'حساباً. الحصة اليومية بالحروف.': 'accounts. Daily quota is in characters.',
  'الدور': 'Role',
  'الحصة اليومية': 'Daily quota',
  'مالك': 'Owner',
  'مسموح': 'Allowed',
  'ممنوع': 'Blocked',
  'موقوف': 'Suspended',
  'نشط': 'Active',
  'منع': 'Block',
  'سماح': 'Allow',
  'تفعيل': 'Enable',
  'إيقاف': 'Suspend',
  'الاستنساخات': 'Clones',
  'إعادة الضبط تسمح للمستخدم بالاستنساخ مرة أخرى.': 'Reset lets the user clone again.',
  'المستخدم': 'User',
  'الصوت': 'Voice',
  'التاريخ': 'Date',
  'إعادة ضبط': 'Reset',
  'لا استنساخات بعد': 'No clones yet',
  'تم تحديث الحصة': 'Quota updated',
  'إعادة ضبط استنساخ هذا المستخدم؟': 'Reset this user’s clone?',
  'تمت إعادة الضبط': 'Reset done',
  'إعدادات المنصة': 'Platform settings',
  'اسم الموقع ومحركات التوليد والاستنساخ.': 'Site name, generation engines and cloning engine.',
  'اسم الموقع': 'Site name',
  'حفظ': 'Save',
  'تم الحفظ': 'Saved',
  'كيف تضيف مفاتيح المحركات': 'How to add engine keys',
  'المفاتيح تُضبط على الخادم كمتغيرات بيئة، ثم يُعاد تشغيل الخدمة.':
    'Keys are set on the server as environment variables, then the service restarts.',
  'المتغير': 'Variable',
  'ما يفعله': 'What it does',
  'استنساخ فوري + توليد بـ ٣٢ لغة': 'Instant cloning + generation in 32 languages',
  'استنساخ سريع + عربية': 'Fast cloning + Arabic',
  'أصوات مكتبة، بدون استنساخ': 'Library voices, no cloning',
  'تعذر تحميل المنصة': 'Could not load the studio',
  'صوتاً متاحاً. اختر صوتاً لاستخدامه في الاستوديو.': 'voices available. Pick one to use in the studio.',

  /* tag names */
  'غاضب': 'Angry',
  'حزين': 'Sad',
  'هامس': 'Whisper',
  'متحمس': 'Excited',
  'خائف': 'Scared',
  'ساخر': 'Sarcastic',
  'جاد': 'Serious',
  'ودود': 'Friendly',
  'متأثر': 'Moved',
  'مرح': 'Cheerful',
  'مفاجأ': 'Surprised',
  'محايد': 'Neutral'
};

/* second pass: everything the first dictionary missed (studio, clone, history,
   settings, admin, toasts and the messages the server sends back) */
Object.assign(DICT, {
  'حساب بالبريد': 'Sign in with email',
  'الدخول بحساب Google': 'Continue with Google',
  'أو بالبريد وكلمة المرور': 'or with email and password',
  'حساب واحد، صوت واحد مستنسخ': 'One account, one cloned voice',
  'إنجليزي': 'English',
  'تعذر تشغيل العينة': 'Could not play the sample',
  'العينة لسه بتتجهز، جرّب تاني بعد شوية': 'This sample is still being prepared, try again shortly',
  'النسخة المضبوطة': 'Enhanced version',
  'كويتية': 'Kuwaiti', 'قطرية': 'Qatari', 'بحرينية': 'Bahraini', 'أردنية': 'Jordanian',
  'سورية': 'Syrian', 'فلسطينية': 'Palestinian', 'ليبية': 'Libyan', 'تونسية': 'Tunisian', 'جزائرية': 'Algerian',
  'رصيد الكوتا اليومي': 'Daily quota',
  'غير محدود': 'Unlimited',
  'باقي لك النهارده': 'Left today',
  'التجديد اليومي': 'Renews daily',
  'إعدادات الاستوديو والحساب': 'Studio and account settings',
  'تسجيل الخروج': 'Sign out',
  'حروف النهارده': 'Characters today',
  'توليدات النهارده': 'Generations today',
  'فيديوهات النهارده': 'Generations today',
  'أضف مفتاح المحرك مرة واحدة لتبدأ التوليد': 'Add your engine key once to start generating',
  'احفظ المفتاح': 'Save key',
  'هات مفتاح': 'Get a key',
  'اختار الصوت': 'Pick a voice',
  'صوت': 'voice',
  'اللغة': 'Language',
  'عربي': 'Arabic',
  'النبرة': 'Tone',
  'اختر نبرة': 'Pick a tone',
  'أبطأ': 'Slower',
  'أسرع': 'Faster',
  'الثبات': 'Stability',
  'التعبير': 'Expression',
  'السرعة': 'Speed',
  'الطبقة': 'Pitch',
  'اكتب نصاً أطول شوية الأول': 'Write a bit more text first',
  'جارٍ ضبط النص…': 'Enhancing…',
  'مفيش نتيجة': 'No results',
  'تعذر ضبط النص': 'Could not enhance the text',
  'ده مش شكل مفتاح كامل. الصق المفتاح كله.': 'That is not a full key. Paste the whole key.',
  'بنتأكد من المفتاح…': 'Checking the key…',
  'تم حفظ المفتاح. تقدر تولّد دلوقتي.': 'Key saved. You can generate now.',
  'تعذر حفظ المفتاح': 'Could not save the key',
  'يحلّل النص…': 'Analysing the text…',
  'تراجع': 'Undo',
  'الوسوم الآن جزء من النص: عدّلها أو احذفها كأي نص، أو اضغط «تراجع» لإزالتها كلها.':
    'The tags are now part of the text: edit or delete them like any text, or press Undo to remove them all.',
  'تظهر هنا بعد ما تضغط ✨ ضبط النص': 'Appears here after you press ✨ Enhance text',
  'النسخة المضبوطة تظهر هنا، وتختار تستخدمها أو تسيب الأصلية زي ما هي.':
    'The enhanced version appears here; use it, or keep the original as it is.',
  'المستخدمة الآن: المضبوطة': 'In use: enhanced',
  'المستخدمة الآن: الأصلية': 'In use: original',
  'سيب الأصلي': 'Keep original',
  'استخدمها': 'Use it',
  'النسخة المضبوطة بقت في الصندوق': 'The enhanced version is now in the box',
  'حرف': 'char',
  'تم التحويل تلقائياً إلى محرك الاحتياط': 'Switched to the backup engine automatically',
  'لا توجد أصوات أطفال على المحرك الحالي. القسم جاهز، ويُملأ عند إضافة صوت طفل مصمم.':
    'No kids voices on the current engine. The section is ready and fills up once a designed kids voice is added.',
  'لا أصوات في هذا التصنيف بعد.': 'No voices in this category yet.',
  'اسمع عينة': 'Play a sample',
  'حساب بلا حدود': 'Unlimited account',
  'لا شيء بعد. أول تعليق لك سيظهر هنا.': 'Nothing yet. Your first voiceover will appear here.',
  'صوتك المستنسخ': 'My cloned voice',
  'استنساخ الصوت': 'Voice cloning',
  'استنساخ مجاني': 'Free cloning',
  'استنسخ احترافي': 'Professional cloning',
  'العينة أقصر من ١٠ ثوانٍ. سجّل أو ارفع مقطعاً أطول شوية.': 'The sample is shorter than 10 seconds. Record or upload a longer clip.',
  'العينة أطول من ٥ دقائق. اختصرها قبل الاستنساخ.': 'The sample is longer than 5 minutes. Shorten it before cloning.',
  'المتصفح مش قادر يقرأ الصوت ده. جرّب ملف WAV أو MP3، أو سجّل من الميكروفون مباشرة.':
    'The browser cannot read this audio. Try a WAV or MP3 file, or record from the microphone.',
  'المتصفح ده مش بيدعم التسجيل من الميكروفون. استخدم رفع ملف من جهازك.':
    'This browser does not support microphone recording. Upload a file from your device instead.',
  'تسجيل': 'Record',
  'المتصفح مش سامح بالميكروفون. من إعدادات المتصفح اسمح بالميكروفون للموقع، أو ارفع ملف من جهازك.':
    'The browser is not allowing the microphone. Allow it in the browser settings, or upload a file from your device.',
  'سجّل من الميكروفون أو ارفع ملف أولاً': 'Record from the microphone or upload a file first',
  'العينة أقصر من ١٠ ثوانٍ': 'The sample is shorter than 10 seconds',
  'العينة أطول من ٥ دقائق': 'The sample is longer than 5 minutes',
  'بنولّد أول جملة بصوتك': 'Generating the first sentence in your voice',
  'النهارده': 'Today',
  'امبارح': 'Yesterday',
  'تعليق جديد': 'New voiceover',
  'مقطع': 'clips',
  'حرفاً منطوقاً': 'characters spoken',
  'صوت مستخدم': 'voices used',
  'محركنا الخاص': 'Our own engine',
  'أصوات المكتبة تُقرأ بأصوات Gemini. له حد مجاني يومي من Google، والمفتاح مجاني.':
    'Library voices are read by Gemini. Google gives it a free daily limit, and the key is free.',
  'من Google AI Studio': 'From Google AI Studio',
  'استنساخ صوتك من عيّنة قصيرة، وقراءة أي نص بصوتك.': 'Clone your voice from a short sample and read any text in it.',
  'من إعدادات حسابك في ElevenLabs': 'From your ElevenLabs account settings',
  'استنساخ سريع ودعم قوي للعربية.': 'Fast cloning and strong Arabic support.',
  'من لوحة MiniMax': 'From the MiniMax dashboard',
  'تم اختباره': 'Tested',
  'مفاتيح المحركات': 'Engine keys',
  'مفتاحك اتسجل مرة واحدة وقت إنشاء الحساب ومحفوظ مشفّراً على الخادم. لا يظهر هنا ولا يمكن قراءته مرة أخرى. لو توقف عن العمل، اطلب من المالك استبداله.':
    'Your key was entered once when the account was created and is kept encrypted on the server. It is not shown here and cannot be read back. If it stops working, ask the owner to replace it.',
  'تم حفظ المفتاح ويعمل': 'Key saved and working',
  'المفتاح يعمل': 'The key works',
  'المفتاح لا يعمل': 'The key does not work',
  'حذف هذا المفتاح؟': 'Delete this key?',
  'تم حذف المفتاح': 'Key deleted',
  'الصق المفتاح بـ Ctrl+V أو ضغطة طويلة داخل الحقل.': 'Paste the key with Ctrl+V or a long press inside the field.',
  'جارٍ التحقق من المفتاح…': 'Checking the key…',
  'تم تفعيل المفتاح، أهلاً بك': 'Key activated, welcome',
  'جارٍ التحميل…': 'Loading…',
  'مثال: يوسف': 'e.g. Youssef',
  'وثائقي، إعلاني، بودكاست…': 'Documentary, advertising, podcast…',
  'متاح للكل': 'Available to all',
  'خاص بي': 'Private to me',
  'اخفيه عن الكل': 'Make it private',
  'اعرضه للكل': 'Make it public',
  'الظهور': 'Visibility',
  'راوي وثائقي': 'Documentary narrator',
  'هادئ ورزين…': 'Calm and composed…',
  'المستخدمون': 'Users',
  'الاستنساخات': 'Clones',
  'إعادة ضبط': 'Reset',
  'لا استنساخات بعد': 'No clones yet',
  'إعدادات المنصة': 'Platform settings',
  'اسم الموقع': 'Site name',
  'محرك الاستنساخ': 'Cloning engine',
  'تعذر تحميل المنصة': 'Could not load the platform',
  'إضافة صوت': 'Add a voice',
  'الأصوات الحالية': 'Current voices',
  'نبرة جديدة': 'New tone',
  'النبرات': 'Tones',
  'إضافة النبرة': 'Add tone',
  'الوصف': 'Description',
  'حذف': 'Delete',
  'أرشفة': 'Archive',
  'مستنسخ': 'Cloned',
  'الاسم بالعربية': 'Arabic name',
  'المعرّف على المحرك': 'Engine voice id',
  'المحرك': 'Engine',
  'اللهجة': 'Dialect',
  'النوع': 'Gender',
  'الطابع': 'Style',
  'محرك الاحتياط': 'Backup engine',
  'معرّف الصوت على محرك الاحتياط': 'Backup engine voice id',
  'أضف أصوات ElevenLabs الجاهزة': 'Add the ready ElevenLabs voices',
  'أضف أصوات Gemini الستة': 'Add the six Gemini voices',
  'بدون': 'None',
  'محرك الاستنساخ الحالي:': 'Current cloning engine:',
  'حالة المحركات': 'Engine status',
  'المحرك التجريبي (بدون صوت بشري)': 'Demo engine (no human voice)',
  'غير مدعوم': 'Not supported',
  'أصوات مكتبة فقط': 'Library voices only',
  'مهيأ': 'Ready',
  'بدون مفتاح': 'No key',
  'اختر صوتاً من المكتبة أو صوتك المستنسخ': 'Pick a voice from the library or your own cloned voice',
  'اكتب نصاً أولاً': 'Write some text first',
  'أضف مفتاح محرك من الإعدادات أولًا، وبعدها يعمل التوليد.': 'Add an engine key in Settings first, then generation works.',
  'سجّل الدخول أولاً': 'Sign in first',
  'تعذر إكمال الاستنساخ. جرّب تاني بعد شوية.': 'Could not finish the cloning. Try again in a moment.',
  'الاستنساخ الاحترافي محتاج مفتاح إيليفن لابس. ضيفه من الإعدادات.': 'Professional cloning needs the ElevenLabs key. Add it in Settings.',
  'عينة صوتك المستنسخ غير موجودة. أعد الاستنساخ.': 'Your cloned voice sample is missing. Clone again.',
  'الصوت غير موجود': 'Voice not found',
  'غير متاح': 'Not available',
  'غير مصرح': 'Not allowed',
  'صوت غير موجود': 'Voice not found'
});


const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
const toLatin = (s) => s.replace(/[٠-٩]/g, d => AR_DIGITS[d] || d);

/* dynamic phrases: numbers and counts */
const RULES = [
  [/^([٠-٩\d]+) حرفاً · ([٠-٩\d]+) كلمة · ([٠-٩\d]+) ثانية تقريباً$/, '$1 characters · $2 words · ~$3 sec'],
  [/^([٠-٩\d]+) حرفاً$/, '$1 characters'],
  [/^([٠-٩\d]+) كلمة$/, '$1 words'],
  [/^([٠-٩\d]+) صوتاً متاحاً لحسابك$/, '$1 voices on your account'],
  [/^([٠-٩\d]+) صوتاً متاحاً\. اختر صوتاً لاستخدامه في الاستوديو\.$/, '$1 voices available. Pick one to use in the studio.'],
  [/^([٠-٩\d]+) اقتراحاً — راجعها ثم طبّق$/, '$1 suggestions — review, then apply'],
  [/^أُضيف ([٠-٩\d]+) وسماً تلقائياً إلى النص$/, '$1 tags added to the text'],
  [/^أُضيف ([٠-٩\d]+) وسماً — عدّلها أو احذفها من النص كأي نص$/, '$1 tags added — edit or delete them like any text'],
  [/^أُضيف ([٠-٩\d]+) وسماً بصيغة \[وسم\]$/, '$1 tags written as [tag]'],
  [/^أُضيف وسم \[(.+)\] إلى النص$/, 'Tag [$1] added to the text'],
  [/^أُضيف ([٠-٩\d]+) صوتاً$/, '$1 voices added'],
  [/^أُضيف ([٠-٩\d]+) صوتاً · تجاهلنا ([٠-٩\d]+)$/, '$1 voices added · $2 skipped'],
  [/^([٠-٩\d]+) حساباً\. الحصة اليومية بالحروف\.$/, '$1 accounts. Daily quota is in characters.'],
  [/^([٠-٩\d]+) استنساخاً\. إعادة الضبط تسمح للمستخدم بالاستنساخ مرة أخرى\.$/, '$1 clones. Reset lets the user clone again.'],
  [/^([٠-٩\d]+) حرفاً · ([٠-٩\d]+) كلمة · ([٠-٩\d]+) ثانية معالجة$/, '$1 characters · $2 words · $3 sec processing'],
  [/^([٠-٩\d]+) حرفاً · (\S+) · ([٠-٩\d.]+) ثانية معالجة · (\S+)$/, '$1 characters · $2 · $3 sec processing · $4'],
  [/^المتبقي من حصتك اليوم ([٠-٩\d]+) حرف$/, '$1 characters left today'],
  [/^عندك استنساخ واحد بالفعل \(([^)]*)\)\..*$/, 'You already have one clone ($1). You can try both ways and hear the sample. To clone again, ask the platform owner to reset your voice first.'],
  [/^المحرك: (.+)$/, 'Engine: $1'],
  [/^خطأ ([٠-٩\d]+)$/, 'Error $1'],
  [/^سطر ([٠-٩\d]+)(.*)$/, 'Line $1$2'],
  [/^السبب: (.+)$/, 'Reason: $1'],
  [/^أُضيف وسم (.+)$/, 'Tag $1 added']
];

function translateString(raw) {
  if (!raw) return raw;
  const s = raw.trim();
  if (!s) return raw;
  let out = DICT[s];
  if (out) return raw.replace(s, toLatin(out));
  for (const [re, rep] of RULES) {
    if (re.test(s)) {
      const replaced = s.replace(re, rep);
      if (replaced !== s) return raw.replace(s, toLatin(replaced));
      break;
    }
  }
  return raw;
}

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

function translateNode(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    const next = translateString(node.nodeValue);
    if (next !== node.nodeValue) {
      if (node.__arOriginal == null) node.__arOriginal = node.nodeValue;
      node.nodeValue = next;
    }
    return;
  }
  if (node.nodeType !== 1) return;
  if (node.hasAttribute && node.hasAttribute('data-no-i18n')) return;
  for (const a of ATTRS) {
    if (node.hasAttribute && node.hasAttribute(a)) {
      const cur = node.getAttribute(a);
      const next = translateString(cur);
      if (next !== cur) {
        node.__arAttrs = node.__arAttrs || {};
        if (node.__arAttrs[a] == null) node.__arAttrs[a] = cur;
        node.setAttribute(a, next);
      }
    }
  }
  node.childNodes.forEach(translateNode);
}

function restoreArabic(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    if (node.__arOriginal != null) { node.nodeValue = node.__arOriginal; node.__arOriginal = null; }
    return;
  }
  if (node.nodeType !== 1) return;
  if (node.__arAttrs) {
    for (const [a, v] of Object.entries(node.__arAttrs)) node.setAttribute(a, v);
    node.__arAttrs = null;
  }
  node.childNodes.forEach(restoreArabic);
}

let currentLang = 'ar';
let observer = null;

function lang() { return currentLang; }
function isEn() { return currentLang === 'en'; }

function applyI18n(root = document.body) {
  if (currentLang !== 'en') return;
  translateNode(root);
}

function setLang(next, opts = {}) {
  currentLang = next === 'en' ? 'en' : 'ar';
  const html = document.documentElement;
  html.lang = currentLang;
  html.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
  html.classList.toggle('lang-en', currentLang === 'en');
  html.classList.toggle('lang-ar', currentLang === 'ar');
  try { localStorage.setItem('sawti_lang', currentLang); } catch {}
  document.querySelectorAll('[data-lang-btn]').forEach(b => {
    b.classList.toggle('on', b.dataset.langBtn === currentLang);
  });
  if (currentLang === 'en') {
    applyI18n(document.body);
  } else {
    restoreArabic(document.body);
  }
  document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: currentLang } }));
}

function initLang() {
  let saved = 'ar';
  try { saved = localStorage.getItem('sawti_lang') || 'ar'; } catch {}
  setLang(saved, { reload: false });
  if (!observer && window.MutationObserver) {
    observer = new MutationObserver(muts => {
      if (currentLang !== 'en') return;
      for (const m of muts) {
        if (m.type === 'childList') m.addedNodes.forEach(translateNode);
        else if (m.type === 'characterData') translateNode(m.target);
        else if (m.type === 'attributes' && m.target) translateNode(m.target);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
}


RULES.push(
  [/^اكتب هنا النص الذي تريد سماعه بصوت (.+)\.\.\.$/, 'Type the text you want to hear in the voice of $1...'],
  [/^(.+) حرفاً · (.+) كلمة · (.+) ثانية تقريباً$/, '$1 characters · $2 words · about $3 seconds'],
  [/^· هيتولّد على (.+) أجزاء$/, '· rendered in $1 parts'],
  [/^باقي لك (.+) من (.+) حرف النهارده$/, '$1 of $2 characters left today'],
  [/^باقي (.+) من (.+)$/, '$1 of $2 left'],
  [/^(.+) من (.+) حرف$/, '$1 of $2 characters'],
  [/^أُضيف (.+) وسماً — عدّلها أو احذفها من النص كأي نص$/, 'Added $1 tags — edit or delete them in the text like any text'],
  [/^أُضيف (.+) وسماً تلقائياً إلى النص$/, 'Added $1 tags to the text automatically'],
  [/^أُضيف \[(.+)\] إلى النص$/, 'Added [$1] to the text'],
  [/^مدة العينة (.+)$/, 'Sample length $1'],
  [/^(.+) · (.+) · جاهزة للاستنساخ$/, '$1 · $2 · ready to clone'],
  [/^(\d+) استنساخاً\. إعادة الضبط تسمح للمستخدم بالاستنساخ مرة أخرى\.$/, '$1 clones. Resetting lets the user clone again.'],
  [/^(\d+) حساباً\. الحصة اليومية ثابتة: ١٠٬٠٠٠ حرف و١٠ توليدات، تتجدد ١٠:٠٠ صباحاً بتوقيت القاهرة\. حساب المالك بلا حدود\.$/,
    '$1 accounts. The daily quota is fixed: 10,000 characters and 10 generations, renewing at 10:00 Cairo time. The owner account has no limits.'],
  [/^وصلت حد التوليدات اليومي: (.+) توليدات\..*$/, 'You reached the daily generation limit: $1 generations. It renews at 10:00 Cairo time.'],
  [/^رصيد الحروف اليومي لا يكفي: متبقٍ (.+) حرف من (.+)، والنص (.+) حرفاً\..*$/, 'Not enough characters left today: $1 of $2 remaining, and the text is $3 characters.'],
  [/^وصلت حد التوليدات اليومي: (.+) (?:فيديوهات|توليدات)\..*$/, 'You reached the daily generation limit: $1 generations. It renews at 10:00 Cairo time.'],
  [/^حصة Gemini خلصت دلوقتي\..*$/, 'The Gemini quota is used up right now. Try again shortly or use another key from Settings.'],
  [/^انتهى حد طلبات Gemini المجاني لهذا اليوم \((.+)\)\..*$/, 'The free Gemini requests for today are used up ($1). It renews at 10:00 Cairo time.'],
  [/^أقصى طول للنص (.+) حرف$/, 'The maximum text length is $1 characters'],
  [/^(\d+) صوتاً متاحاً\. اختر صوتاً لاستخدامه في الاستوديو\.$/, '$1 voices available. Pick one to use in the studio.']
);

window.SawtiI18n = { lang, isEn, setLang, applyI18n, initLang };

})();
