"""Searches the DTC database: exact code lookup + BM25 text search (Arabic and English)."""
import json
import math
import re
from collections import Counter
from pathlib import Path

DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "dtc_codes.json"
CODE_RE = re.compile(r"(?<![A-Za-z0-9])([PCBUpcbu][0-9A-Fa-f]{4})(?![A-Za-z0-9])")

_AR_DIACRITICS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u0640]")
STOP = set("""
في من على الى الي عن مع هل ما ماذا لماذا ليه ايه اي كان كانت هو هي انا انت لو لما عند عندي
بس كده ده دي دا و او ثم لا مش the a an and or of to in is it my i me for on with at by what why how
car vehicle when does do did mean means keep السياره العربيه عربيتي سيارتي عربيه سياره ممكن ازاي
""".split())

# Maps everyday / Egyptian wording to terms that appear in the database.
EXPAND = {
    "تشيك": "mil", "تشك": "mil",
    "بتسخن": "ارتفاع حرارة overheating coolant", "سخونه": "ارتفاع حرارة overheating coolant",
    "سخن": "حرارة overheating", "بيسخن": "ارتفاع حرارة overheating coolant",
    "بنزين": "وقود fuel", "سولار": "وقود fuel diesel",
    "فرامل": "فرامل ABS brake", "فرمل": "فرامل ABS brake",
    "رعشه": "اهتزاز misfire rough idle", "بترعش": "اهتزاز misfire rough idle",
    "بتفرقع": "misfire اشتعال", "بتقطع": "misfire تعثر hesitation",
    "تقطيع": "misfire تعثر hesitation", "مش بتدور": "لا تدور crank no start",
    "مبتدورش": "لا تدور crank no start", "ما بتدور": "لا تدور crank no start",
    "مش بتشتغل": "لا تدور crank no start", "مبتشتغلش": "لا تدور crank no start", "مش شغاله": "لا تدور crank no start",
    "بتهتز": "اهتزاز vibration", "اهتزاز": "vibration", "بتصفر": "صفير noise", "صوت": "noise",
    "عادم": "exhaust انبعاثات emissions", "دخان": "exhaust smoke",
    "كتالست": "catalytic محفز", "كاتاليست": "catalytic محفز", "اوكسجين": "oxygen sensor",
    "اكسجين": "oxygen sensor", "حساس": "sensor", "بطاريه": "battery voltage", "بطارية": "battery voltage",
    "دينامو": "alternator charging", "جير": "transmission ناقل الحركة", "فتيس": "transmission ناقل الحركة",
    "اوتوماتيك": "transmission ناقل الحركة", "كمبيوتر": "ecm pcm module", "تكييف": "hvac a/c",
    "رولانتي": "idle", "تسارع": "acceleration", "عداد": "cluster instrument", "عدادات": "cluster instrument",
}

def normalize(text: str) -> str:
    text = _AR_DIACRITICS.sub("", str(text).lower())
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ى", "ي"), ("ة", "ه"), ("ؤ", "و"), ("ئ", "ي")):
        text = text.replace(a, b)
    return text

def tokenize(text: str):
    out = []
    for t in re.findall(r"\w+", normalize(text)):
        if t in STOP or len(t) < 2:
            continue
        if re.fullmatch(r"[a-z]+", t):
            if t.endswith("ing") and len(t) > 5:
                t = t[:-3]
            elif t.endswith("s") and len(t) > 3 and not t.endswith("ss"):
                t = t[:-1]
            if t.endswith("e") and len(t) > 3:
                t = t[:-1]
            out.append(t)
            continue
        out.append(t)
        if t.startswith("ال") and len(t) > 4:
            out.append(t[2:])
    return out

def expand_query(text: str):
    norm = normalize(text)
    toks = tokenize(text)
    extra = []
    for key, val in EXPAND.items():
        if normalize(key) in norm:
            extra += tokenize(val)
    return toks + extra


class Database:
    def __init__(self, path: Path = DATA_FILE):
        raw = json.loads(path.read_text(encoding="utf-8"))
        self.records = raw["records"]
        self.glossary = raw["glossary"]
        self.reference = raw["reference"]
        self.by_code = {r["code"]: r for r in self.records}

        # Each record becomes one document; important fields are repeated to weigh them more.
        self.docs = []
        for r in self.records:
            parts = []
            for lang in ("en", "ar"):
                d = r[lang]
                parts += [d["description"]] * 3 + [d["symptoms"]] * 3 + [d["causes"]] * 2
                parts += [d["group"], d["subsystem"], d["system"], d["action"]]
            self.docs.append(tokenize(" ".join(parts)))
        self.gdocs = [tokenize(f'{g["term"]} {g["full_name"]} {g["en"]} {g["ar"]}') for g in self.glossary]
        self._build_index()

    def _build_index(self):
        self.n = len(self.docs)
        self.avgdl = sum(len(d) for d in self.docs) / max(self.n, 1)
        df = Counter()
        for d in self.docs:
            df.update(set(d))
        self.idf = {t: math.log(1 + (self.n - c + 0.5) / (c + 0.5)) for t, c in df.items()}
        self.tf = [Counter(d) for d in self.docs]

    def _bm25(self, qtokens, i, k1=1.5, b=0.75):
        score, dl, tf = 0.0, len(self.docs[i]), self.tf[i]
        for t in set(qtokens):
            f = tf.get(t)
            if f:
                score += self.idf[t] * f * (k1 + 1) / (f + k1 * (1 - b + b * dl / self.avgdl))
        return score

    def search(self, query: str, top_k: int = 4, min_score: float = 4.0):
        """Returns (exact_code_matches, unknown_codes, text_matches, glossary_matches)."""
        codes = [c.upper() for c in CODE_RE.findall(query)]
        exact = [self.by_code[c] for c in dict.fromkeys(codes) if c in self.by_code]
        unknown = [c for c in dict.fromkeys(codes) if c not in self.by_code]

        q = expand_query(CODE_RE.sub(" ", query))
        scored = []
        if q:
            scored = sorted(((self._bm25(q, i), i) for i in range(self.n)), reverse=True)
        taken = {r["code"] for r in exact}
        text = []
        for s, i in scored:
            if s < min_score or len(text) >= top_k:
                break
            if self.records[i]["code"] not in taken:
                text.append(self.records[i])

        gl = []
        raw = set(tokenize(query))
        for g in self.glossary:
            for alt in str(g["term"]).split("/"):
                alt_tokens = set(tokenize(alt))
                if alt_tokens and len(alt.strip()) > 1 and alt_tokens <= raw:
                    gl.append(g)
                    break
        return exact, unknown, text, gl[:2]

    def related(self, records, limit=3):
        have = {r["code"] for r in records}
        out = []
        for r in records:
            for c in r["related"]:
                if c in self.by_code and c not in have and c not in {o["code"] for o in out}:
                    out.append(self.by_code[c])
        return out[:limit]

    def summary(self):
        by = lambda key: dict(Counter(r["en"][key] for r in self.records))
        return {
            "total_codes": len(self.records),
            "by_system": by("system"),
            "by_severity": by("severity"),
            "by_code_type": by("type"),
            "glossary_terms": len(self.glossary),
            "languages": ["ar", "en"],
        }
