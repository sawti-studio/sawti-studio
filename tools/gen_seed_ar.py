import json, subprocess, os

vs = json.load(open('/tmp/voices.json'))
ar = [v for v in vs if v['language_code'] in ('ar-EG', 'ar-001')]

PERSONA = [
    ("Storyteller & Narrator", "حكّاء وراوٍ"),
    ("Advertising Pitch", "إعلاني تجاري"),
    ("Tech Support", "دعم فني"),
    ("Video Voiceover", "مقدّم فيديو وتدريب"),
    ("High-Trust Advisor", "مستشار موثوق"),
    ("Customer Support", "خدمة عملاء"),
    ("Concierge", "كونسيرج ومساعد تنفيذي"),
    ("News & Podcast", "مذيع وبودكاست"),
    ("Character & Theatrical", "شخصية تمثيلية"),
    ("Companion & Peer", "رفيق ومساعد رقمي"),
    ("Educational Tutor", "معلّم"),
    ("Coach & Motivational", "مدرّب تحفيزي"),
]
AR_NUM = "٠١٢٣٤٥٦٧٨٩"


def ar_label(p):
    for k, v in PERSONA:
        if p.startswith(k):
            return v
    return "صوت عربي"


def num_ar(n):
    return "".join(AR_NUM[int(c)] for c in str(n))


rows = []
for i, v in enumerate(sorted(ar, key=lambda x: (x['language_code'] != 'ar-EG', x['id']))):
    lab = ar_label(v.get('persona', ''))
    rows.append({
        "name": v['display_name'],
        "name_ar": f"{lab} {num_ar(i + 1)}",
        "dialect": "eg" if v['language_code'] == 'ar-EG' else "msa",
        "gender": v.get('gender', 'male'),
        "style": lab,
        "style_en": v.get('persona', ''),
        "provider": "gemini",
        "provider_voice_id": v['id'],
        "gemini_voice_id": v['id'],
        "sort": 200 + i,
    })

with open('/downloads/sawti/worker/src/seed-voices-ar.js', 'w', encoding='utf-8') as f:
    f.write("/* Arabic voices from the engine's own catalog (GET /v1beta/voices, ar-EG and ar-001).\n")
    f.write("   Generated from the provider list; gender, persona and accent come from the API. */\n")
    f.write("export default ")
    json.dump(rows, f, ensure_ascii=False, indent=1)
    f.write("\n")

print("seed rows:", len(rows))
print("by dialect:", {d: sum(1 for r in rows if r['dialect'] == d) for d in ('eg', 'msa')})
print("by gender:", {g: sum(1 for r in rows if r['gender'] == g) for g in ('male', 'female', 'neutral')})
json.dump(rows, open('/tmp/seed_ar.json', 'w'), ensure_ascii=False)
