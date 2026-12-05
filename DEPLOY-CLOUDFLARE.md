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

## المسارات

- `/api/health` → `{"ok":true,"store":"postgres","runtime":"workers"}`
- `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`
- `/api/me`, `/api/voices`, `/api/tones`, `/api/tts`, `/api/history`, `/api/clone`
- `/api/admin/overview|users|settings|voices|tones|clones` (admin فقط، 403 لغيره)
- `/audio/<generationId>.wav` من جدول `audio_files`

## ملاحظة عن Vercel

إعداد Vercel جاهز في المستودع (`api/index.js` + `vercel.json`) لكن التسجيل توقف عند تحقق الهاتف (رمز SMS) — وهو شيء لا يستطيع الوكيل استلامه. Cloudflare هو العنوان الدائم العامل حالياً.
