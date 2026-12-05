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

## Enabling voice cloning (needs an ElevenLabs key)

Gemini's free tier cannot clone. The Voices endpoint answers 403:
"Voice replication on model models/gemini-3.8-flash-tts requires Paid Quota Tier 1 or higher (current project tier: Free Quota Tier)."
Cloning therefore runs on ElevenLabs (Instant Voice Cloning) or MiniMax, whichever key the account holds.

### 1. Put the key where it belongs

- Per user (normal path): the user signs in, opens Settings (#/settings), pastes the key into the ElevenLabs card and presses "Save and test". The key is validated with `GET https://api.elevenlabs.io/v1/user`, sealed with AES-256-GCM under the `KEK` Worker secret, and stored in `user_keys` (user_id, engine='elevenlabs'). It is never returned to the browser, never logged, and only ever decrypted inside the Worker to make the call.
- Platform fallback (owner account only): `npx wrangler secret put ELEVENLABS_API_KEY --config wrangler.toml`. `keyringFor()` in `worker/src/index.js` uses server keys only when the account is admin and has no key of its own.

### 2. What changes in the clone flow

Nothing in the UI or the route. `POST /api/clone` picks the engine with `cloneEngine(env, kk)`:
- a saved ElevenLabs key wins over MiniMax and demo,
- `demo` means no cloning key exists, and the page says so instead of pretending.
The route already enforces: consent checkbox, one clone per user (`clones` table), 10s-5min sample, and a real provider clone whose id is written to `voices.eleven_voice_id`; the cloned voice then appears in the library and in the studio picker through `/api/voices`.

### 3. Test it with a real clip

1. Record 30 seconds of clean speech, 24 kHz mono WAV, no music, one speaker.
2. Sign in, open #/voice, upload the clip, tick the consent box, press "استنسخ صوتي".
3. Expect: a row in `clones`, a new row in `voices` with `provider='elevenlabs'` and a non-empty `eleven_voice_id`, and the voice selectable in #/studio.
4. Generate a short line in the studio with that voice and confirm a real WAV comes back (duration > 0, not a tone).
5. The consent line the speaker must read is shown on the clone page in Arabic and English; ElevenLabs' own consent flow applies on top of it.
