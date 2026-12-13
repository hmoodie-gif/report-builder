"""The Vulnerability check: CVE IDs and stated CVSS in a report's evidence -> one Vulnerability card per CVE.

build.py calls add_vulnerability_cards(manifest, data) after a folder pack's extract.py, for every pack.
If the pack has a type with role "vulnerability", each CVE ID named in any card's text gets a card of that type:
- id and title = the CVE ID; refs = every card that names it (so those cards show it under "Referenced by");
- a CVSS score, version or vector only where the evidence states it in the same sentence as that CVE alone
  (never looked up or recalled); a stated v3.x vector is scored by the FIRST formula;
- flags (fact "Check") for a stated score that differs from its vector and for different scores across cards;
- a verbatim quote and citation from the first quoted card whose quote names the CVE; a link to the NVD record.
It only adds cards (and completes a pack's own card with the same CVE id); it never changes or removes another card.
"""
import math
import re

CVE = re.compile(r"\bCVE[-‐‑‒–—]\d{4}[-‐‑‒–—]\d{4,7}\b", re.I)
VECTOR = re.compile(r"(?<![\w/])(?:CVSS:(\d\.\d)/)?((?:[A-Z][A-Za-z]{0,2}:[A-Z]{1,2}/){3,}[A-Z][A-Za-z]{0,2}:[A-Z]{1,2})(?![\w/])")  # v2 has Au:
NUMBER = re.compile(r"(v\s?)?(?<![\d.])(\d{1,2}(?:\.\d)?)(?![\d])(?!\s*(?:%|percent))", re.I)
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z(\"“‘'])")
VERSIONS = {"2", "2.0", "3", "3.0", "3.1", "4", "4.0"}
TEXT_KEYS = ("title", "body", "quote", "cquote", "sub", "snip", "itemSnip", "cardTitle")

# CVSS v3.x base metric weights (FIRST, CVSS v3.1 specification, section 7.4)
W = {"AV": {"N": 0.85, "A": 0.62, "L": 0.55, "P": 0.2}, "AC": {"L": 0.77, "H": 0.44}, "UI": {"N": 0.85, "R": 0.62},
     "CIA": {"H": 0.56, "L": 0.22, "N": 0.0}}
PR = {"U": {"N": 0.85, "L": 0.62, "H": 0.27}, "C": {"N": 0.85, "L": 0.68, "H": 0.5}}


def find_cves(text):
    """CVE IDs in text, normalised (upper case, plain hyphens), first appearance order, no repeats."""
    out = []
    for m in CVE.finditer(text or ""):
        cid = re.sub(r"[‐‑‒–—]", "-", m.group(0)).upper()
        if cid not in out:
            out.append(cid)
    return out


def _roundup(x):  # CVSS v3.1 Roundup: the smallest one-decimal number >= x, without float noise
    i = round(x * 100000)
    return i / 100000.0 if i % 10000 == 0 else (math.floor(i / 10000) + 1) / 10.0


def score_v3(vector):
    """Base score of a CVSS v3.0/v3.1 vector (with or without the CVSS:3.x/ prefix), or None if it is not a full v3 base vector."""
    m = dict(p.split(":", 1) for p in re.sub(r"^CVSS:3\.[01]/", "", vector or "").split("/") if ":" in p)
    if (vector or "").startswith("CVSS:") and not re.match(r"CVSS:3\.[01]/", vector):
        return None
    try:
        s = m["S"]
        av, ac, ui, pr = W["AV"][m["AV"]], W["AC"][m["AC"]], W["UI"][m["UI"]], PR[s][m["PR"]]
        c, i, a = (W["CIA"][m[k]] for k in ("C", "I", "A"))
    except KeyError:
        return None
    iss = 1 - (1 - c) * (1 - i) * (1 - a)
    impact = 6.42 * iss if s == "U" else 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15
    expl = 8.22 * av * ac * pr * ui
    if impact <= 0:
        return 0.0
    return _roundup(min(impact + expl, 10)) if s == "U" else _roundup(min(1.08 * (impact + expl), 10))


def rating(score, version=""):
    """Qualitative severity: v3/v4 None, Low, Medium, High, Critical; v2 Low, Medium, High."""
    if str(version).startswith("2"):
        return "Low" if score < 4 else "Medium" if score < 7 else "High"
    return "None" if score == 0 else "Low" if score < 4 else "Medium" if score < 7 else "High" if score < 9 else "Critical"


def _vector_version(prefix, body):
    if prefix:
        return prefix
    return "2.0" if "Au:" in body else "4.0" if "AT:" in body else "3" if "S:" in body and "PR:" in body else ""


def find_cvss(text):
    """CVSS statements in a passage: [{"score": float|None, "version": str, "vector": str}], in order. Only what is written."""
    text = text or ""
    out = []
    for m in VECTOR.finditer(text):
        body = m.group(2)
        if not body.startswith("AV:") and "/AV:" not in body:
            continue
        out.append((m.start(), {"score": None, "version": _vector_version(m.group(1), body), "vector": m.group(0)}))
    plain = VECTOR.sub(lambda m: " " * len(m.group(0)), text)
    for m in re.finditer(r"CVSS", plain, re.I):
        w = plain[m.end(): m.end() + 50]
        w = re.split(r"CVSS|CVE[-‐‑‒–—]|\.\s|[;\n]", w, maxsplit=1, flags=re.I)[0]
        for i, st in enumerate(_scores(w)):
            out.append((m.start() + i / 10, st))
    return [x for _, x in sorted(out, key=lambda t: t[0])]


def _scores(w):
    """Scores in the words after one "CVSS". A number is a version, not a score, when it has a "v" ("v3.1"), names the
    standard ("CVSS 4.0 vector") or comes before another number ("CVSS 3.1: 8.8"); "(v2)" after a score is its version."""
    toks = list(NUMBER.finditer(w))
    items, pending = [], ""
    for i, n in enumerate(toks):
        val, start = n.group(2), n.start(1) if n.group(1) else n.start(2)
        if n.group(1):
            if items and not items[-1]["version"] and re.fullmatch(r"\s*\(\s*", w[items[-1]["_end"]:start]):
                items[-1]["version"] = val
            else:
                pending = val
            continue
        nxt = toks[i + 1] if i + 1 < len(toks) else None
        if val in VERSIONS and not items and ((nxt and not nxt.group(1)) or re.match(r"\s*(?:vector|specification|standard|calculator|metric|framework)", w[n.end():], re.I)):
            pending = val
            continue
        if 0 <= float(val) <= 10:
            items.append({"score": float(val), "version": pending, "vector": "", "_end": n.end()})
    for x in items:
        del x["_end"]
    return items


def _major(version):
    return version[:1] or "?"


def _texts(card):
    for k in TEXT_KEYS:
        if isinstance(card.get(k), str):
            yield card[k]
    for q in card.get("quotes") or []:
        if isinstance(q, dict) and isinstance(q.get("text"), str):
            yield q["text"]
    for k in ("facts", "detailFacts"):
        for f in card.get(k) or []:
            if isinstance(f, (list, tuple)) and len(f) > 1:
                yield str(f[1])


def _fmt(x):
    return f"{x:.1f}"


def add_vulnerability_cards(manifest, data):
    """-> (data with Vulnerability cards added, a one-line note for the build log or "")."""
    cards = data.get("cards") or []
    vtype = next((t["k"] for t in manifest.get("types", []) if t.get("role") == "vulnerability"), None)
    vkeys = {t["k"] for t in manifest.get("types", []) if t.get("role") == "vulnerability"}
    found = {}  # CVE -> {"cards": [ids], "scores": [(card, score, version)], "vectors": [(card, vector, version)], "quote": card}
    for c in cards:
        if c.get("type") in vkeys or not c.get("id"):
            continue  # a card with no id is the validator's to report
        for text in _texts(c):
            for cid in find_cves(text):
                f = found.setdefault(cid, {"cards": [], "scores": [], "vectors": [], "quote": None, "src": set()})
                if c["id"] not in f["cards"]:
                    f["cards"].append(c["id"])
                src = c.get("src")
                f["src"].update([src] if isinstance(src, str) else src or [])
                if (f["quote"] is None or "citation" not in f["quote"]) and cid in find_cves(c.get("quote", "")):
                    f["quote"] = {k: c[k] for k in ("quote", "loc", "citation", "source") if c.get(k)}
                    f["quote"].setdefault("citation", "")
                if f["quote"] is None:
                    q = next((q for q in c.get("quotes") or [] if isinstance(q, dict) and cid in find_cves(q.get("text", ""))), None)
                    if q:
                        f["quote"] = {"quote": q["text"], **({"source": q["src"]} if q.get("src") else {})}
            for sent in SENTENCE.split(text):
                ids = find_cves(sent)
                if len(ids) != 1:
                    continue
                for st in find_cvss(sent):
                    f = found[ids[0]]
                    if st["score"] is not None and (c["id"], st["score"], st["version"]) not in f["scores"]:
                        f["scores"].append((c["id"], st["score"], st["version"]))
                    if st["vector"] and (c["id"], st["vector"], st["version"]) not in f["vectors"]:
                        f["vectors"].append((c["id"], st["vector"], st["version"]))
    if not found:
        return data, ""
    if not vtype:
        return data, (f"{len(found)} CVE id(s) in the evidence ({', '.join(sorted(found)[:6])}{'…' if len(found) > 6 else ''}) "
                      "but no type with role 'vulnerability' in pack.json, so no Vulnerability cards")
    cards = list(cards)
    by_id = {c.get("id"): i for i, c in enumerate(cards)}
    added, scored, clash = [], 0, []
    for cid in sorted(found):
        f = found[cid]
        stated = sorted({s for _, s, _ in f["scores"]})
        versions = sorted({v for _, _, v in f["scores"] + f["vectors"] if v})
        computed = sorted({x for x in (score_v3(v) for _, v, _ in f["vectors"]) if x is not None})
        checks = []
        groups = {}
        for _, s_, v_ in f["scores"]:
            groups.setdefault(_major(v_), set()).add(s_)
        if any(len(g) > 1 for g in groups.values()):
            checks.append("The evidence gives different scores: " + ", ".join(map(_fmt, stated)) + ". Check each source and NVD.")
        v3 = sorted(groups.get("3", set()) | groups.get("?", set()))
        if v3 and computed and any(s not in computed for s in v3):
            checks.append(f"A stated score ({', '.join(map(_fmt, v3))}) differs from the score of its vector ({', '.join(map(_fmt, computed))}). Check the source and NVD.")
        if not stated and not computed:
            checks.append("No CVSS score stated in the evidence. Resolve the CVE on NVD or the vendor advisory before publication.")
        ver = versions[0] if len(versions) == 1 else ""
        if len(stated) == 1:
            sub = f"CVSS {_fmt(stated[0])} · {rating(stated[0], ver)}"
        elif stated and not any(len(g) > 1 for g in groups.values()):  # one score per CVSS version
            sub = " · ".join(f"CVSS {_fmt(s_)}" + (f" (v{v_})" if v_ else "") for _, s_, v_ in dict.fromkeys(f["scores"]))
        elif stated:
            sub = f"CVSS {_fmt(stated[0])} to {_fmt(stated[-1])} · scores differ"
        elif len(computed) == 1:
            sub = f"CVSS {_fmt(computed[0])} · {rating(computed[0], ver)} (from the vector)"
        else:
            sub = "No CVSS score stated"
        scored += bool(stated or computed)
        facts = [["CVE", cid]]
        if f["scores"]:
            facts.append(["CVSS score", "; ".join(f"{_fmt(s)} ({c})" for c, s, _ in f["scores"])])
        if versions:
            facts.append(["CVSS version", ", ".join(versions)])
        if f["vectors"]:
            facts.append(["CVSS vector", "; ".join(dict.fromkeys(v for _, v, _ in f["vectors"]))])
        if computed:
            facts.append(["Score from the vector", ", ".join(map(_fmt, computed))])
        if len(stated) == 1 or (not stated and len(computed) == 1):
            facts.append(["Severity", rating((stated or computed)[0], ver)])
        if checks:
            facts.append(["Check", " ".join(checks)])
        n = len(f["cards"])
        card = {"id": cid, "type": vtype, "title": cid, "sub": sub,
                "body": f"Named in {n} card{'s' if n != 1 else ''} of this report's evidence. "
                        "Any CVSS score here is as the evidence states it, never looked up. Resolve the CVE on NVD or the vendor advisory before publication.",
                "facts": facts, "links": [{"url": f"https://nvd.nist.gov/vuln/detail/{cid}", "label": "NVD record"}],
                "refs": list(f["cards"]), "chips": [{"title": "Named in", "ids": list(f["cards"])}], "search": " ".join([cid] + [str(x[1]) for x in facts])}
        if f["src"]:
            card["src"] = sorted(f["src"])
        q = f["quote"]
        if q:
            card.update({k: v for k, v in q.items() if v})
        at = by_id.get(cid)
        own = cards[at] if at is not None else None
        if own is None:
            added.append(card)
        elif own.get("type") in vkeys:  # the pack made this card itself: keep what it says, add what it lacks (on a copy)
            own = cards[at] = dict(own)
            for k, v in card.items():
                if k == "refs":
                    own["refs"] = list(dict.fromkeys((own.get("refs") or []) + v))
                elif k not in own:
                    own[k] = v
        else:
            clash.append(cid)
    data = dict(data, cards=cards + added)
    note = f"{len(found)} CVE{'s' if len(found) != 1 else ''} found -> Vulnerability cards ({scored} with a CVSS score from the evidence)"
    if clash:
        note += f"; not made for {', '.join(clash)}: a card of another type already has that id"
    return data, note
