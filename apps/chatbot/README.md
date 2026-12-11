# Veyroai — مساعد تشخيص أعطال السيارات

شات بوت يجيب من قاعدة بيانات **130 كود عطل OBD-II** (عربي + إنجليزي) ويشرح: المعنى، الخطورة، الأعراض، الأسباب، الإجراء، وهل تكمل القيادة.

## التشغيل (Windows)
1. انسخ `.env.example` باسم `.env` وضع مفتاح الـ API مكان `YOUR_API_KEY_HERE`.
2. شغّل `run.bat` — يثبّت المكتبات ويفتح `http://localhost:8000` تلقائيًا.

(Mac/Linux: `./run.sh`)

بدون مفتاح، أو لو فشل الاتصال بالنموذج، يعمل البوت بوضع بديل يجيب مباشرة من قاعدة البيانات.

## كيف يعمل
1. **بحث:** كود مذكور (مثل P0301) يُجلب مباشرة، والأعراض تُبحث بـ BM25 في النصين العربي والإنجليزي مع فهم الكلمات الدارجة (بتسخن، مش بتدور، التشيك…).
2. **توليد:** الصفوف المسترجعة تُرسل للنموذج كسياق، وتعليماته تمنعه من اختراع أكواد أو خطوات غير موجودة.
3. **أمان:** المفتاح في `.env` على الخادم فقط، ولا يظهر في الصفحة.

## API
- `GET /start_session` · `POST /chat` · `GET /health` · `GET /dataset/summary`
- `/chat` يرجع: `response`, `session_id`, `mode` (`llm` أو `dataset`), `matches` (الأكواد المطابقة).

## تعديل البيانات
عدّل ملفات الإكسل في `data/source/` ثم شغّل `python tools/build_data.py` ليُعاد بناء `data/dtc_codes.json` و`dtc_codes.csv`.

## ملاحظات على البيانات
- أعمدة الأعراض/الأسباب/الإجراء لأربعة أكواد (C0035 وC0040 وC0045 وC0050) كانت مزاحة في الشيت الإنجليزي، وتُصحَّح تلقائيًا داخل `tools/build_data.py`.
- أكواد C وB وU معانيها تختلف بين الشركات، وبعض الأكواد الجديدة لم تُراجع أونلاين (مذكورة في شيت الملاحظات) والبوت ينبّه على ذلك.
- الخطورة تقدير عام من معدّ الملف، وليست من المعيار.

## ربطه بتطبيق VEYRO

شغّل خدمة Python من جذر المشروع:

```powershell
python -m pip install -r apps/chatbot/backend/requirements.txt
python -m uvicorn backend.main:app --app-dir apps/chatbot --host 127.0.0.1 --port 8000
```

ضَع `VEYRO_GATEWAY_TOKEN` في `apps/chatbot/.env`. استخدم نفس قيمة الرمز
في `CHATBOT_API_KEY` داخل `apps/api/.env`، واضبط:

```dotenv
CHATBOT_API_URL=http://127.0.0.1:8000/veyro/diagnostic-chat
CHATBOT_PROVIDER_MODE=veyro_rag
CHATBOT_AUTH_HEADER=Authorization
CHATBOT_AUTH_SCHEME=Bearer
CHATBOT_TIMEOUT_MS=12000
```

عنوان التشغيل ده مناسب لما الخدمتين شغّالين على نفس الجهاز. شغّل واجهة VEYRO
بوضع `NEXT_PUBLIC_VEYRO_DATA_SOURCE=api`. المساعد يقرأ اللغة وسياق الفحص من
الـAPI ويسترجع الأكواد من ملفات البيانات. لتفعيل النموذج، حط `OPENAI_API_KEY`
في ملف إعدادات الشات بوت المحلي. عنوان `OPENAI_BASE_URL` اختياري لو بتستخدم
مزود متوافق. `GET /health` يوضح هل مفتاح النموذج متضبط.
