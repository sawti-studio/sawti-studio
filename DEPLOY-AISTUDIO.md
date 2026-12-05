# النشر على Google AI Studio Starter Tier

Starter Tier ينشر تطبيقاً كامل الوظائف (Node + Cloud Run + Firebase Auth + Firestore + Cloud SQL) بحساب Google فردي، بدون بطاقة وبدون حساب فواتير، وبحد تطبيقين منشورين. المصدر:
- https://aistudio.google.com/docs/aistudio-deploying
- https://cloud.google.com/blog/topics/developers-practitioners/the-starter-tier-for-google-ai-studio-explained

## الطريق أ — البناء داخل AI Studio (بدون أي حساب آخر)
1. افتح https://aistudio.google.com/ بحساب Google الخاص بالمالك، واختر Build.
2. الصق نص المواصفات أدناه في أول رسالة. الوكيل سيبني React + Node + Firebase.
3. عند ظهور بطاقة Firebase اضغط Settings واختر منطقة قريبة (مثلاً europe-west1 أو me-central1 إن كانت متاحة).
4. بعد أن يعمل المعاينة: Publish → Get started → Continue with free URL → Publish your app.
5. أضف متغيرات البيئة من إعدادات التطبيق: ELEVENLABS_API_KEY و MINIMAX_API_KEY و ADMIN_EMAIL و ADMIN_PASSWORD.
6. الرابط الناتج يكون بصيغة *.run.app ويعمل للعامة.

> ملاحظة صريحة: وكيل AI Studio يكتب الكود بنفسه؛ المشروع في هذا المجلد هو المرجع الكامل (نفس الشاشات، نفس الـ API، نفس منطق الاستنساخ الواحد لكل مستخدم). المواصفات أدناه مكتوبة لتطابق هذا المرجع سلوكياً.

## نص المواصفات للصق في AI Studio

ابنِ منصة ويب عربية (RTL) للتعليق الصوتي واستنساخ الأصوات، اسمها "صوتي ستوديو"، بهذه المتطلبات:

الحسابات: تسجيل بالبريد وكلمة مرور، جلسات بكوكي، أدوار user/admin. المشرف الأول من متغيري ADMIN_EMAIL و ADMIN_PASSWORD.

الاستنساخ: كل مستخدم يستنسخ صوته مرة واحدة فقط. ارفع عينة 10 ثوانٍ إلى 5 دقائق (wav/mp3، حتى 20MB)، مع موافقة صريحة. خزّن معرّف الصوت من المزوّد في قاعدة البيانات، وامنع الاستنساخ الثاني بقيد UNIQUE على user_id. لا تخزّن العينة في المتصفح.

المكتبة: جدول أصوات (اسم عربي، لهجة، نوع، طابع، مزوّد، معرّف الصوت على المزوّد، محرك احتياط ومعرّفه). المشرف يضيف ويعدّل ويؤرشف الأصوات والنبرات في أي وقت من لوحة تحكم.

الاستوديو: اختيار الصوت واللهجة والنبرة، محرر نص حتى 3000 حرف مع عدّاد أحرف وكلمات ومدة متوقعة، زر توليد يعيد ملف صوتي، سجل بكل عملية، وحصة يومية بالحروف لكل مستخدم.

المحركات: محوّل واحد بثلاثة مشغلات — ElevenLabs (استنساخ فوري + multilingual v2) وMiniMax (voice_clone + speech-2.8-hd) وGemini TTS (أصوات مكتبة فقط، بدون استنساخ) — ومشغل تجريبي يعمل بدون مفاتيح. المفاتيح على الخادم فقط. التوليد يبدأ بمحرك الصوت، وإن فشل (انقطاع أو حصة أو صوت غير متاح) يُعاد تلقائياً على محرك الاحتياط المسجّل لنفس الصوت بنفس النص. الاستنساخ يتم على المحرك الأساسي ويُنسخ أيضاً على المحرك الثاني إن وُجد مفتاحه.

لوحة التحكم: إحصاءات، حالة كل محرك، إدارة المستخدمين (الحصة، منع الاستنساخ، الإيقاف)، إعادة ضبط استنساخ مستخدم، إدارة الأصوات والنبرات.

الواجهة: عربية RTL بخط Cairo/Tajawal، خلفية داكنة، تدرّج سماوي/بنفسجي، بطاقات زجاجية، شريط جانبي، متوافقة مع الجوال.

## الطريق ب — Cloud Run مباشرة (يحتاج مشروع Google Cloud مع فواتير)
```bash
gcloud run deploy sawti --source . --region europe-west1 --allow-unauthenticated \
  --set-env-vars ADMIN_EMAIL=...,ADMIN_PASSWORD=...,ELEVENLABS_API_KEY=...,MINIMAX_API_KEY=...
```
المشروع يحتوي Dockerfile جاهز (Node 22 + ffmpeg)، ويحتاج قرصاً دائماً أو Cloud SQL لحفظ /data.

## الطريق ج — أي مستضيف Node (Render/Railway/Fly)
- Render: render.yaml موجود. أضف قرصاً على /data وحدد المتغيرات.
- Fly: `fly launch --dockerfile Dockerfile` ثم `fly volumes create sawti_data --size 1` وربطها بـ /data.

## المفاتيح المطلوبة
| المتغير | من أين | ملاحظة |
|---|---|---|
| ELEVENLABS_API_KEY | حساب ElevenLabs (Starter 6$/شهر) | الاستنساخ الفوري والجودة الأعلى |
| MINIMAX_API_KEY | حساب MiniMax (Pay-as-you-go) | 1.50$ لكل صوت مستنسخ + سعر الحروف |
| ADMIN_EMAIL / ADMIN_PASSWORD | يختارها المالك | يُنشأ بها حساب المالك عند أول تشغيل |

لا تُرسل المفاتيح في محادثة. ضعها في متغيرات بيئة الخدمة فقط.

## بيانات دخول نسخة المعاينة المؤقتة
owner@sawti.app / OwnerPass123  (غيّرها قبل أي نشر حقيقي)
