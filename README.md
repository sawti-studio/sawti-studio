# صوتي ستوديو — Sawti Studio

منصة تعليق صوتي عربي واستنساخ أصوات: حسابات، استنساخ واحد لكل مستخدم، مكتبة أصوات ونبرات يديرها المالك، واستوديو توليد.

## تشغيل محلي
```bash
npm install
cp .env.example .env      # ضع مفاتيح المحركات
ADMIN_EMAIL=owner@sawti.app ADMIN_PASSWORD=كلمة-قوية npm start
# http://localhost:3000
```
عند أول تشغيل يُنشأ حساب المالك ويُكتب في `data/admin-credentials.txt`.

## المحركات
| المحرك | الاستنساخ | التوليد | متغير البيئة |
|---|---|---|---|
| ElevenLabs | فوري (ثوانٍ) | 32+ لغة | `ELEVENLABS_API_KEY` |
| MiniMax | سريع | عربية | `MINIMAX_API_KEY` |
| Gemini TTS | — | أصوات مكتبة فقط | `GEMINI_API_KEY` |
| تجريبي | — | نغمة توضيحية | يعمل دائماً |

التوليد يبدأ بمحرك الصوت، وإن فشل يُعاد تلقائياً على محرك الاحتياط المسجّل لنفس الصوت. الاستنساخ يتم على المحرك الأساسي ويُنسخ أيضاً على المحرك الثاني إن وُجد مفتاحه، ليكون الاحتياط صوتاً حقيقياً.

## التخزين (SQLite أو Postgres)
- بدون `DATABASE_URL`: SQLite محلي في `data/sawti.db` — أسرع بداية، لكن الملف يعيش على القرص فقط.
- مع `DATABASE_URL`: نفس المخطط والكود يعملان على Postgres (Neon/Supabase/Render). الحسابات والاستنساخات والسجل تبقى بعد أي إعادة تشغيل أو نشر جديد.
- الصوت المولَّد يُحفظ في `data/audio` كملفات. على استضافة بقرص مؤقت (Render free) تبقى السجلات في Postgres لكن الملفات الصوتية القديمة قد تُفقد بعد إعادة النشر؛ استخدم قرصاً دائماً أو تخزين كائنات إن أردت الاحتفاظ بها.

## النشر على Vercel (مجاني، بلا بطاقة)
- المستودع عام على GitHub، وVercel يستورده مباشرة: Add New → Project → Import Git Repository.
- متغيرات البيئة المطلوبة: `DATABASE_URL` (Neon أو أي Postgres) و`ADMIN_EMAIL` (اختياري).
- `vercel.json` يوجّه `/api/*` و`/audio/*` إلى `api/index.js` (تطبيق Express نفسه)، و`public/` يُخدم كملفات ثابتة.
- الصوت المولَّد يُخزَّن في جدول `audio_files` داخل Postgres لأن بيئة Vercel بلا قرص دائم؛ العينات المرفوعة للاستنساخ تُكتب مؤقتاً في `/tmp` وتُرسل للمحرك مباشرة.
- مدة الملف الصوتي تُحسب من ترويسة WAV أو من تدفق MP3 بدون ffprobe.

## النشر
- **Docker / Cloud Run / Render / Fly**: `docker build -t sawti . && docker run -p 8080:8080 -v sawti:/data -e DATABASE_URL=... --env-file .env sawti`
- **AI Studio Starter Tier**: ارفع المشروع كمشروع Node، واضبط المتغيرات في الإعدادات، ثم Publish.
- **بدون حساب (معاينة)**: `npx cloudflared tunnel --url http://localhost:3000` أو `ssh -R 80:localhost:3000 nokey@localhost.run` يعطيك رابطاً مؤقتاً.

## البنية
- `server.js` — Express API: جلسات، أدوار، حصص، توليد، استنساخ، إدارة.
- `src/providers.js` — محوّل المحركات: ElevenLabs + MiniMax + Gemini + تجريبي، مع سلسلة احتياط.
- `src/db.js` + `src/store.js` — مخزن واحد بمحركين: SQLite (WAL) افتراضياً، وPostgres عند وجود `DATABASE_URL`.
- `public/` — واجهة عربية RTL بدون أدوات بناء.
