# النشر الدائم على Cloudflare Workers

العنوان العام (دائم، بدون كرت، بدون بطاقة):

    https://sawti-studio.0exjcf.workers.dev

- الاستضافة: Cloudflare Workers (خطة Free) — الحساب `0exjcf@mail.instinct.com`
- قاعدة البيانات: Neon Postgres (Frankfurt) — كل شيء دائم فيها: المستخدمون، الأصوات، النسخ، سجل التوليد، وملفات الصوت نفسها (جدول `audio_files`)
- الملفات الثابتة: مجلد `public/` مرفوع مع الـ Worker عبر ربط `ASSETS`
- السر الوحيد المطلوب: `DATABASE_URL` (يُضبط بـ `wrangler secret put DATABASE_URL`، لا يُحفظ في المستودع)

## إعادة النشر

```bash
npm install
npx wrangler deploy --config wrangler.toml
```

يحتاج متغيري بيئة عند التنفيذ: `CLOUDFLARE_API_TOKEN` و `CLOUDFLARE_ACCOUNT_ID`.

## المتغيرات

| الاسم | النوع | الوظيفة |
| --- | --- | --- |
| `DATABASE_URL` | secret | سلسلة اتصال Neon Postgres |
| `OWNER_EMAILS` | var في `wrangler.toml` | `nodamohand1@gmail.com` — يُرقّى تلقائياً إلى admin عند التسجيل |
| `AUDIO_IN_DB` | var | مضبوط ضمنياً على Workers: الصوت يُخزَّن في `audio_files` ويُقدَّم من `/audio/<id>.wav` |
| `ELEVENLABS_API_KEY` / `MINIMAX_API_KEY` / `GEMINI_API_KEY` | secret | مفاتيح محركات الصوت. بدونها يعمل الموقع بالمحرك التجريبي (نغمة، وليس صوتاً بشرياً) |
| `DEFAULT_ENGINE` | var | `elevenlabs` افتراضياً، ثم `minimax` كاحتياطي |
| `ELEVENLABS_DEFAULT_VOICE_ID` / `MINIMAX_DEFAULT_VOICE_ID` | var | معرّف الصوت الذي تُنطق به أصوات المكتبة قبل ربط كل صوت بمعرّفه |

## تسلسل المحركات (جاهز، المفتاح هو الناقص فقط)

1. يُجرَّب محرك الصوت نفسه إن كان له مفتاح.
2. ثم `DEFAULT_ENGINE` (ElevenLabs افتراضياً)، ثم المحرك الآخر كاحتياطي.
3. المحرك التجريبي يعمل فقط حين لا يوجد أي مفتاح. مع وجود مفتاح لا يتحول الفشل إلى نغمة أبداً: يرجع خطأ واضح، ويُسجَّل في السجل بحالة `error`.

بمجرد وصول مفتاح ElevenLabs:

```bash
cd sawti
printf '%s' "$KEY" | npx wrangler secret put ELEVENLABS_API_KEY --config wrangler.toml
npx wrangler secret put ELEVENLABS_DEFAULT_VOICE_ID --config wrangler.toml   # معرّف صوت من حساب ElevenLabs
npx wrangler deploy --config wrangler.toml
```

اختبار التسلسل محلياً بدون أي مفتاح حقيقي: `node worker/test-engines.mjs`.

## المسارات

- `/api/health` → `{"ok":true,"store":"postgres","runtime":"workers"}`
- `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`
- `/api/me`, `/api/voices`, `/api/tones`, `/api/tts`, `/api/history`, `/api/clone`
- `/api/admin/overview|users|settings|voices|tones|clones` (admin فقط، 403 لغيره)
- `/audio/<generationId>.wav` من جدول `audio_files`

## ملاحظة عن Vercel

إعداد Vercel جاهز في المستودع (`api/index.js` + `vercel.json`) لكن التسجيل توقف عند تحقق الهاتف (رمز SMS) — وهو شيء لا يستطيع الوكيل استلامه. Cloudflare هو العنوان الدائم العامل حالياً.

## وسوم المشاعر (Emotion tags)

تُكتب داخل النص نفسه بين قوسين مربعين، في أي موضع من الجملة:

    اهدأ يا رجل. [غاضب] أنا غاضب من هذا الكلام! [هامس] لا تخبر أحداً.

- المحرك يقرأ الوسم كأداء ولا ينطقه أبداً: الخادم يزيل الوسوم قبل الإرسال (`worker/src/tags.js` -> `parseInline`).
- ما يُحسب من حصة المستخدم هو النص المنطوق فقط، دون الوسوم.
- الوسم يُترجم لما يقبله كل محرك: ElevenLabs (audio tags مثل `[angry]` في موديلات v3 + stability/style)، MiniMax (حقل `emotion`)، Gemini (تعليمة أداء عربية).
- نص فيه أكثر من وسم يُقسَّم إلى مقاطع، يُولَّد كل مقطع بأدائه، ثم تُدمج المقاطع في ملف واحد (WAV يُدمج كـ PCM، MP3 يُلصق بايتاً ببايت).
- زر «وسوم تلقائية» يحلّل النص بقواعد عربية (`proposeTags`) ويعرض اقتراحات بأسبابها؛ لا يُكتب أي وسم إلا بعد موافقة المستخدم.
- الوسوم تُحفظ مع كل توليد في عمود `generations.tags` وتظهر في السجل.
