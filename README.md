# حسابنا (Hsabna)

تطبيق ويب متكامل (PWA) بالدارجة المغربية لتتبع المصاريف المشتركة والديون الشخصية بين الأصدقاء الثلاثة: **أسامة**، **حسام**، و**حمزة**.

---

## المميزات الأساسية
- حسابات دقيقة بالسنتيم الصحيح (`integer centimes`) لتفادي أخطاء الفاصلة العائمة.
- دعم 4 أنواع عمليات: **مصروف مشترك**، **خلصت على شي واحد**، **سلفت الفلوس**، و**رجعت الفلوس** (مع منع تسجيل مبلغ أكبر من الدين الحالي).
- خصم تلقائي للديون المتبادلة + وضع تسوية مبسط لتقليل عدد التحويلات.
- دخول آمن بالصورة الشخصية وكلمة السر الخاصة لكل صديق **بدون بريد إلكتروني** عبر Edge Function (`hsabna-auth`) وتشفير `PBKDF2-SHA256` مع حماية ضد المحاولات المتكررة (Rate Limiting).
- مزامنة حية بين الهواتف الثلاثة عبر **Supabase Realtime** مع سياسات **Row Level Security (RLS)**، سجل التعديلات (Audit Log)، وإشعارات داخل التطبيق.
- قابل للتثبيت كتطبيق هاتف على **Android** و **iPhone** (PWA) مع طابور حفظ تلقائي عند انقطاع الأنترنت (`Offline Queue`).

---

## إعداد Supabase خطوة بخطوة

### 1. إنشاء مشروع جديد والحصول على المفاتيح
1. ادخل إلى [Supabase Dashboard](https://supabase.com/dashboard) وأنشئ مشروعاً جديداً.
2. من **Project Settings → API** انسخ:
   - `Project URL` (`VITE_SUPABASE_URL`)
   - `anon public key` (`VITE_SUPABASE_ANON_KEY`)

### 2. تشغيل ملف قاعدة البيانات (`supabase/schema.sql`)
1. افتح الملف `supabase/schema.sql`.
2. في القسم **9** في أسفل الملف، غيّر الأكواد الثلاثة الافتراضية (`OUSSAMA_PRIVATE_CODE_2026`، `HOUSSAM_PRIVATE_CODE_2026`، `HAMZA_PRIVATE_CODE_2026`) إلى 3 أكواد سرية خاصة بكم.
3. انسخ محتوى `supabase/schema.sql` بالكامل وشغّله داخل **SQL Editor** في Supabase.
4. أعطِ لكل صديق كود التفعيل السري ديالو بشكل خاص (الكود يخدم مرة واحدة فقط).

### 3. نشر دالة المصادقة (`hsabna-auth`)
ثبّت Supabase CLI ثم اربط المشروع وانشر الدالة بدون تحقق JWT المسبق (حيث تتحقق الدالة بنفسها من كلمات السر والأكواد والجلسات):

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy hsabna-auth --no-verify-jwt
```

> توفر منصة Supabase تلقائياً متغيرات `SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY` داخل بيئة Edge Functions. لا تضع أبداً `service_role` في متغيرات الواجهة الأمامية (`VITE_*`).

### 4. تفعيل الحساب لأول مرة على الهواتف الثلاثة
1. يفتح كل صديق التطبيق ويختار **تفعيل لأول مرة**.
2. يختار اسمه (أسامة / حسام / حمزة)، يدخل كود التفعيل الخاص به، ويختار كلمة السر الشخصية ديالو.
3. بعد التفعيل يحترق الكود تلقائياً، ومن بعد يدخل كل صديق غير باختيار صورته وإدخال كلمة السر والضغط على **دخول**.

---

## النشر على Vercel

1. ارفع المشروع إلى مستودع GitHub.
2. افتح [Vercel](https://vercel.com) واختر **Add New → Project** ثم استورد المستودع.
3. تأكد من إعدادات البناء:
   - Framework Preset: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. في **Environment Variables** أضف:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. اضغط **Deploy**.

---

## تثبيت التطبيق على الهاتف (PWA)
- **Android (Chrome):** افتح الرابط ← القائمة (⋮) ← **تثبيت التطبيق / Install app**.
- **iPhone (Safari):** افتح الرابط ← زر المشاركة ← **إضافة إلى الشاشة الرئيسية / Add to Home Screen**.

---

## التشغيل المحلي والاختبارات

```bash
npm install
cp .env.example .env
# أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY داخل .env
npm test
npm run lint
npm run build
```
