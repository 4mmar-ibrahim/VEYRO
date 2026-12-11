"""Builds data/dtc_codes.json and data/dtc_codes.csv from the two source workbooks.
Run again after editing the .xlsx files:  python tools/build_data.py
"""
import json
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "source"
EN = SRC / "OBD2_DTC_Database_EN.xlsx"
AR = SRC / "OBD2_DTC_Database_AR.xlsx"

en = pd.read_excel(EN, sheet_name="DTC Codes", header=3).fillna("")
ar = pd.read_excel(AR, sheet_name="أكواد الأعطال", header=3).fillna("")
assert len(en) == len(ar), "EN and AR sheets must have the same rows"
assert en["DTC Code"].tolist() == ar["الكود"].tolist(), "EN and AR codes are out of order"

def related(s):
    return [c.strip() for c in str(s).split(",") if c.strip()]

records = []
for (_, e), (_, a) in zip(en.iterrows(), ar.iterrows()):
    records.append({
        "code": str(e["DTC Code"]).strip().upper(),
        "priority": int(e["Priority"]),
        "related": related(e["Related Codes"]),
        "en": {
            "type": e["Code Type"], "system": e["System"], "subsystem": e["Subsystem"],
            "group": e["Component Group"], "description": e["Fault Description"],
            "severity": e["Severity"], "symptoms": e["Symptoms"], "causes": e["Common Causes"],
            "action": e["Recommended Action"], "drive": e["Can I keep driving?"],
        },
        "ar": {
            "type": a["نوع الكود"], "system": a["النظام"], "subsystem": a["النظام الفرعي"],
            "group": a["المجموعة"], "description": a["الوصف"],
            "severity": a["الخطورة"], "symptoms": a["الأعراض"], "causes": a["الأسباب الشائعة"],
            "action": a["الإجراء المطلوب"], "drive": a["هل أكمل القيادة؟"],
        },
    })

# --- Data correction -------------------------------------------------------------
# In the English sheet, the four ABS wheel-speed-sensor rows have their Symptoms / Common Causes /
# Recommended Action columns shifted by one (the Arabic sheet is correct). Fixed here so answers
# are right. If you fix the Excel file itself, delete this block.
EN_SYMPTOMS_FIX = "ABS warning light on, ABS/ESP not working, sometimes the traction-control light"
for r in records:
    if r["code"] in {"C0035", "C0040", "C0045", "C0050"}:
        e = r["en"]
        if e["symptoms"].startswith("Dirty or faulty sensor"):          # still shifted -> repair
            first_step = e["causes"].split(".")[0].strip()
            e["causes"], e["action"] = e["symptoms"], f'{first_step}. {e["action"]}'
            e["symptoms"] = EN_SYMPTOMS_FIX

ge = pd.read_excel(EN, sheet_name="Glossary", header=2).fillna("")
ga = pd.read_excel(AR, sheet_name="مسرد المصطلحات", header=2).fillna("")
glossary = [
    {"term": str(x.iloc[0]), "full_name": str(x.iloc[1]),
     "en": str(x.iloc[2]), "ar": str(y.iloc[2])}
    for (_, x), (_, y) in zip(ge.iterrows(), ga.iterrows())
]

def kv(path, sheet):
    df = pd.read_excel(path, sheet_name=sheet, header=None).fillna("")
    return [[str(r[0]), str(r[1])] for _, r in df.iloc[2:].iterrows() if str(r[0]).strip()]

reference = {
    "how_to_read": {"en": kv(EN, "How to Read a Code"), "ar": kv(AR, "طريقة قراءة الكود")},
    "notes": {"en": kv(EN, "Notes & Sources"), "ar": kv(AR, "ملاحظات ومصادر")},
}

out = ROOT / "data"
(out / "dtc_codes.json").write_text(
    json.dumps({"records": records, "glossary": glossary, "reference": reference},
               ensure_ascii=False, indent=1), encoding="utf-8")

flat = []
for r in records:
    row = {"code": r["code"], "priority": r["priority"], "related": ", ".join(r["related"])}
    for lang in ("en", "ar"):
        for k, v in r[lang].items():
            row[f"{k}_{lang}"] = v
    flat.append(row)
pd.DataFrame(flat).to_csv(out / "dtc_codes.csv", index=False, encoding="utf-8-sig")
print(f"OK: {len(records)} codes, {len(glossary)} glossary terms")
