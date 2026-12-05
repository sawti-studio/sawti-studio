# أقصر طريق للنشر

## أ) AI Studio Starter Tier (مجاني، بلا بطاقة، حساب Google فقط)
1. افتح aistudio.google.com وسجّل الدخول بحسابك.
2. من القائمة الجانبية اختر **Build**.
3. داخل مربع الطلب اضغط أيقونة **(+)** ثم **Import from GitHub** واختر المستودع `sawti-studio`.
4. انتظر حتى تظهر المعاينة الحية على اليمين.
5. اضغط **Publish** أعلى اليمين.
6. اضغط **Get started** ثم **Continue** (يُنشئ Google المشروع تلقائياً، بلا فواتير).
7. اكتب الاسم المجاني للنطاق، مثل `sawti`، ثم **Continue with free URL**.
8. اضغط **Publish your app** وانتظر دقيقة → يصبح الرابط `https://sawti.ai.studio`.
9. من Settings → Environment أضف: `ELEVENLABS_API_KEY` و`MINIMAX_API_KEY` و`ADMIN_EMAIL` و`ADMIN_PASSWORD` و`DATABASE_URL` (إن استخدمت Postgres)، ثم أعد النشر.

ملاحظات: الحد تطبيقان منشوران لكل حساب. النطاق المجاني `*.ai.studio` بالأسبقية. لا تحتاج بطاقة.

## ب) Render + Neon (بلا بطاقة أيضاً، لو رفض AI Studio الكود)
1. افتح neon.tech → Sign up مجاناً (بلا بطاقة) → **New Project** → انسخ **Connection string** (تبدأ بـ `postgresql://`).
2. افتح render.com → Sign up بحساب GitHub (بلا بطاقة).
3. **New** → **Web Service** → اربط المستودع `sawti-studio`.
4. Runtime: **Docker** (يستخدم Dockerfile الموجود) أو Node: Build `npm install` وStart `node server.js`.
5. Plan: **Free**.
6. **Environment** أضف: `DATABASE_URL` (من Neon) و`ADMIN_EMAIL` و`ADMIN_PASSWORD` و`ELEVENLABS_API_KEY` و`MINIMAX_API_KEY`.
7. **Create Web Service** وانتظر دقيقتين → رابط `https://<name>.onrender.com`.
8. ملاحظة: الخدمة المجانية تنام بعد 15 دقيقة خمول وتصحو في نحو دقيقة، وقرصها مؤقت، لذلك قاعدة البيانات يجب أن تكون Neon.

## ج) أوامر الرفع إلى GitHub (من جهازك)
```bash
cd sawti-studio
git init
git add .
git commit -m "Sawti Studio: Arabic voice cloning and voiceover platform"
git branch -M main
# أنشئ مستودعاً فارغاً باسم sawti-studio على github.com ثم:
git remote add origin https://github.com/<اسمك>/sawti-studio.git
git push -u origin main
```
بدون سطر أوامر: github.com → New repository → Upload files → اسحب كل الملفات ما عدا `node_modules` و`data`.
