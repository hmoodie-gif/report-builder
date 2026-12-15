"""Check a pack's extracted data against the card contract (see PACK-SPEC.md; the published contract is schema/).

validate(manifest, data) -> (errors, warnings). build.py refuses to build a pack with errors.
A ref that names no card is a warning: the page shows it as a disabled chip (the evidence exists in a register but isn't a card).

check_card, check_table, check_manifest and check_draft (#51) give one document's problems as [{code, field, ...}], with the
reason codes of schema/reasons.json. They follow the page's own readers (rtCard, rtTable, rtManifest, sanitize in
engine/template.html) rule for rule: tests/test_schema.py and the runtime harness hold the three to the same answers on
tests/fixtures/schema/. reason_text(problem) is the plain sentence.
"""
import json
import math
import re
from pathlib import Path

CARD_STR = ("id", "type", "title", "body", "bodyFormat", "quote", "source", "loc", "citation", "cquote", "cloc", "sub", "snip",
            "itemSnip", "cardTitle", "drawerTitle", "search", "quoteFooter", "cquoteFooter", "quoteLabel")
DRAWER = {"body", "quote", "cquote", "quotes", "facts", "links", "chips"}
PILLS = {"ok", "mid", "no"}


ROLES = ("quote", "incident", "finding", "entity", "defence", "analysis", "limit", "source", "vulnerability")  # ELEMENTS.md
SRC_KEY = re.compile(r"[A-Za-z][A-Za-z0-9-]{2,63}")  # a source citekey (engine SRC_KEY)
CITE_LOC = re.compile(r"(?:pp?\.|§)\s?\S")  # a cites location (engine SRC_LOC)
CITE_ROLES = ("supports", "qualifies", "contradicts", "context")  # engine SRC_ROLES
# The pack format this builder reads (pack.json and a runtime builder's pack/manifest carry it as formatVersion; missing means 1).
# The same number is 'pack/manifest' in lib/formats.js, the registry of every document kind (#50); tests/test_formats.py keeps them equal.
PACK_FORMAT = 1
GLYPHS = ("square", "diamond", "triangle", "disc", "quote", "hexagon", "target", "ring", "half", "bracket", "shield")

# The shared contract (#51): reason codes and sentences, and the limits the page keeps (engine/template.html: RT_*, rtCard, rtTable, rtManifest, sanitize).
REASONS = json.loads((Path(__file__).resolve().parent / "schema" / "reasons.json").read_text(encoding="utf-8"))["reasons"]
CARD_FORMAT = TABLE_FORMAT = 1  # 'cards/*' and 'tables/*' in lib/formats.js; tests/test_schema.py keeps them equal
RT_ID = re.compile(r"(?=.{1,64}\Z)[A-Za-z0-9](?:[A-Za-z0-9._:-]| (?=[A-Za-z0-9._:-]))*")
RT_KEY = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,23}")
RT_URL = re.compile(r"https?://[^\s\"'<>]+", re.I)
RT_STR = ("title", "body", "quote", "source", "loc", "citation", "cquote", "cloc", "sub", "snip", "itemSnip", "cardTitle", "drawerTitle", "search",
          "quoteFooter", "cquoteFooter", "quoteLabel")
RT_RESERVED = {"id", "type", "ord", "gone", "bodyFormat", "quotes", "links", "facts", "detailFacts", "chips", "refs", "drawer", "meta", "cites", "confidence", "reliability", *RT_STR}
RT_TABS_RESERVED = ("build", "framework", "howto")  # tab ids the page keeps for its own tabs
SRC_EID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:~-]{0,99}")  # a cites entry's evidence id (engine SRC_EID)
SRC_CITES_MAX = 500
# a style's fields (#69, engine styleClean): None for free text of at most n characters, else the values it may take
STYLE = {"author": 80, "voice": ("name", "we", "none"), "language": ("en-AU", "en-GB", "en-US"), "dateFormat": re.compile(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}"),
         "uncertaintyScale": ("first-cti-sig", "icd-203", "phia", "none"), "reliabilityScale": ("admiralty", "none"), "mark": 24}
# grading (engine gradeRead): a card's confidence and reliability, and the wording a style may give the reliability grades
GRADE_CONF, GRADE_REL, GRADE_LABEL_MAX = ("high", "moderate", "low"), {"source": tuple("ABCDEF"), "info": tuple("123456")}, 60
RT_CLS = re.compile(r"[a-z][a-z-]{0,15}")
DRAFT_FW, DRAFT_DONE, IMAGE_ASSET = re.compile(r"[\w.-]{1,64}", re.A), re.compile(r"[\w-]{1,40}", re.A), re.compile(r"[0-9a-f]{32}")


def reason_text(x):
    """The plain sentence for one problem {code, field, ...} (schema/reasons.json)."""
    return re.sub(r"\{(\w+)\}", lambda m: str(x.get(m.group(1), "")), REASONS[x["code"]]["message"])


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def _js_falsy(v):  # what JavaScript counts as false: the page's `v || ...`
    return v is None or v is False or v == "" or (isinstance(v, (int, float)) and not isinstance(v, bool) and (v == 0 or v != v))


def _url(v):
    return isinstance(v, str) and bool(RT_URL.fullmatch(v))


def _show(v):
    return json.dumps(v, ensure_ascii=False, default=str)[:40]


class _Out(list):
    def add(self, code, field="", **kw):
        self.append({"code": code, "field": field, **kw})

    def text(self, d, k, n, field=None):  # an optional string field: a string of n characters at most
        if k not in d:
            return
        if not isinstance(d[k], str):
            self.add("not-text", field or k)
        elif len(d[k]) > n:
            self.add("too-long", field or k, max=n)

    def lst(self, d, k, field=None):  # an optional list field -> the list, or None (absent or not a list)
        if k not in d:
            return None
        if not isinstance(d[k], list):
            self.add("wrong-shape", field or k, shape="a list")
            return None
        return d[k]

    def keep(self, items, ok, field, most):  # the entries the page keeps: bad ones are left out, then the first `most`
        good = [x for x in items if ok(x)]
        if len(good) < len(items):
            self.add("bad-entry", field, value=_show(next(x for x in items if not ok(x))))
        if len(good) > most:
            self.add("too-many", field, max=most)
        return good[:most]

    def options(self, f, field):  # a filter's options [{k, label}]
        o = self.lst(f, "options", field)
        for x in self.keep(o or [], lambda x: isinstance(x, dict) and isinstance(x.get("k"), str) and x["k"] != "", field, 200):
            self.text(x, "k", 200, field)
            self.text(x, "label", 200, field)


def check_card(c, types, current=CARD_FORMAT):
    """One card against the contract. types: the manifest's type keys. -> [{code, field, ...}]; a 'skip' code comes alone."""
    out = _Out()
    if not isinstance(c, dict):
        out.add("card-not-object"); return out
    if not isinstance(c.get("id"), str) or not RT_ID.fullmatch(c["id"]):
        out.add("card-id", "id"); return out
    if not isinstance(c.get("type"), str) or c["type"] not in types:
        t = c.get("type")
        out.add("card-type", "type", value=json.dumps("" if t is None else t if isinstance(t, str) else str(t), ensure_ascii=False)[:40]); return out
    if not isinstance(c.get("title"), str) or not c["title"].strip():
        out.add("card-title", "title"); return out
    if _is_int(c.get("v")) and c["v"] > current:
        out.add("card-newer", "v", value=c["v"]); return out
    if "v" in c and not (_is_int(c["v"]) and c["v"] >= 1):
        out.add("bad-version", "v", value=_show(c["v"]))
    if "ord" in c and not (isinstance(c["ord"], (int, float)) and not isinstance(c["ord"], bool) and math.isfinite(c["ord"])):
        out.add("wrong-shape", "ord", shape="a number")
    for k in RT_STR:
        out.text(c, k, 60000 if k == "body" else 20000)
    if "bodyFormat" in c and c["bodyFormat"] not in ("text", "md"):
        out.add("body-format", "bodyFormat")
    for x in out.keep(out.lst(c, "quotes") or [], lambda x: isinstance(x, dict) and isinstance(x.get("text"), str) and x["text"] != "", "quotes", 40):
        out.text(x, "text", 20000, "quotes"); out.text(x, "src", 400, "quotes")
    for x in out.keep(out.lst(c, "links") or [], lambda x: isinstance(x, dict) and _url(x.get("url")), "links", 40):
        if len(x["url"]) > 2000:
            out.add("too-long", "links", max=2000)
        out.text(x, "label", 300, "links")
    for k in ("facts", "detailFacts"):
        f = out.lst(c, k)
        if f is None:
            continue
        if any(not (isinstance(x, list) and len(x) in (2, 3)) for x in f):
            out.add("card-facts", k)
        good = [x for x in f if isinstance(x, list) and len(x) >= 2]
        if len(good) > 60:
            out.add("too-many", k, max=60)
        for x in good[:60]:
            for i, n in ((0, 200), (1, 4000)):
                if isinstance(x[i], str) and len(x[i]) > n:
                    out.add("too-long", k, max=n)
            if len(x) >= 3 and not _url(x[2]):
                out.add("bad-entry", k, value=_show(x[2]))
            elif len(x) >= 3 and len(x[2]) > 2000:
                out.add("too-long", k, max=2000)
    for g in out.keep(out.lst(c, "chips") or [], lambda x: isinstance(x, dict), "chips", 20):
        out.text(g, "title", 200, "chips")
        out.keep(out.lst(g, "ids", "chips") or [], lambda x: isinstance(x, str) and bool(RT_ID.fullmatch(x)), "chips", 200)
    out.keep(out.lst(c, "refs") or [], lambda x: isinstance(x, str) and bool(RT_ID.fullmatch(x)), "refs", 200)
    cites = out.lst(c, "cites")
    _check_cites(out, cites or [])
    _check_grading(out, c)
    for x in out.lst(c, "drawer") or []:
        if not (isinstance(x, str) and x in DRAWER):
            out.add("card-drawer", "drawer", value=_show(x))
    if "meta" in c:
        m = c["meta"]
        if not isinstance(m, dict):
            out.add("wrong-shape", "meta", shape="an object")
        else:
            if len(m) > 40:
                out.add("too-many", "meta", max=40)
            for k, v in list(m.items())[:40]:
                if len(k) > 60:
                    out.add("too-long", "meta", max=60)
                if not isinstance(v, (str, int, float, bool)):
                    out.add("bad-entry", "meta", value=_show(v))
                elif isinstance(v, str) and len(v) > 2000:
                    out.add("too-long", "meta", max=2000)
    return out


def _check_grading(out, d, field=""):  # confidence and reliability on a card, or on a draft element's grading (field names the element's)
    if "confidence" in d and not (isinstance(d["confidence"], str) and d["confidence"] in GRADE_CONF):
        out.add("grading", field or "confidence")
    if "reliability" in d:
        r = d["reliability"]
        if not isinstance(r, dict) or any(k in r and not (isinstance(r[k], str) and r[k] in GRADE_REL[k]) for k in GRADE_REL):
            out.add("grading", field or "reliability")


def _check_cites(out, cites):  # a card's cites [{key, loc, quote?, role?, eid?}], as the page's rtCites reads them
    good = 0
    for i, x in enumerate(cites[:SRC_CITES_MAX * 4]):
        ok = isinstance(x, dict)
        key = x["key"].strip() if ok and isinstance(x.get("key"), str) else ""
        loc = x["loc"][:120].strip() if ok and isinstance(x.get("loc"), str) else ""
        if not SRC_KEY.fullmatch(key) or not CITE_LOC.match(loc):
            out.add("cite-entry", "cites", value=i + 1); continue
        if good >= SRC_CITES_MAX:
            out.add("too-many", "cites", max=SRC_CITES_MAX); break
        good += 1
        if len(x["loc"]) > 120:
            out.add("too-long", "cites", max=120)
        if isinstance(x.get("quote"), str) and len(x["quote"]) > 20000:
            out.add("too-long", "cites", max=20000)
        elif "quote" in x and not isinstance(x["quote"], str):
            out.add("not-text", "cites.quote")
        if "role" in x and x["role"] not in CITE_ROLES:
            out.add("cite-role", "cites", value=i + 1)
        if not (isinstance(x.get("eid"), str) and SRC_EID.fullmatch(x["eid"])) and not _js_falsy(x.get("eid")):
            out.add("cite-eid", "cites", value=i + 1)


def _style_problems(st):
    out = _Out(); _check_style(out, st); return out


def _check_style(out, st):  # a manifest's style (#69), as the page's styleClean reads it
    if not isinstance(st, dict):
        out.add("wrong-shape", "style", shape="an object"); return
    for k, v in st.items():
        rule = STYLE.get(k)
        if k == "reliabilityLabels":  # {source: {A..F: text}, info: {"1".."6": text}}, any subset
            ok = isinstance(v, dict) and all(g in GRADE_REL and isinstance(v[g], dict) and all(x in GRADE_REL[g] and isinstance(t, str) for x, t in v[g].items()) for g in v)
            if not ok:
                out.add("style-value", "style", value=k)
            elif any(len(t) > GRADE_LABEL_MAX for g in v.values() for t in g.values()):
                out.add("too-long", "style", max=GRADE_LABEL_MAX)
        elif rule is None:
            out.add("style-field", "style", value=_show(k))
        elif isinstance(rule, int):
            if not isinstance(v, str):
                out.add("style-value", "style", value=k)
            elif len(v) > rule:
                out.add("too-long", "style", max=rule)
        elif not (isinstance(v, str) and (rule.fullmatch(v) if hasattr(rule, "fullmatch") else v in rule)):
            out.add("style-value", "style", value=k)


def _check_cell(out, x):
    if isinstance(x, str):
        if len(x) > 4000:
            out.add("too-long", "cells", max=4000)
        return
    if not isinstance(x, dict):
        out.add("bad-entry", "cells", value=_show(x)); return
    out.text(x, "t", 4000, "cells"); out.text(x, "sub", 2000, "cells"); out.text(x, "title", 300, "cells")
    if "cls" in x and not (isinstance(x["cls"], str) and RT_CLS.fullmatch(x["cls"])):
        out.add("bad-entry", "cells", value=_show(x["cls"]))
    if "pill" in x and x["pill"] not in ("ok", "mid", "no"):
        out.add("bad-entry", "cells", value=_show(x["pill"]))
    if "link" in x:
        if not _url(x["link"]):
            out.add("bad-entry", "cells", value=_show(x["link"]))
        elif len(x["link"]) > 2000:
            out.add("too-long", "cells", max=2000)


def check_table(t, current=TABLE_FORMAT):
    """One table (PACK-SPEC "Tables") -> [{code, field, ...}]; a 'skip' code comes alone."""
    out = _Out()
    if not isinstance(t, dict) or not isinstance(t.get("columns"), list) or not isinstance(t.get("rows"), list) or not t["columns"]:
        out.add("table-shape"); return out
    if _is_int(t.get("v")) and t["v"] > current:
        out.add("table-newer", "v", value=t["v"]); return out
    if "v" in t and not (_is_int(t["v"]) and t["v"] >= 1):
        out.add("bad-version", "v", value=_show(t["v"]))
    cols = t["columns"]
    if len(cols) > 20:
        out.add("too-many", "columns", max=20)
    for col in cols[:20]:
        if not isinstance(col, dict):
            out.add("bad-entry", "columns", value=_show(col)); continue
        out.text(col, "label", 120, "columns"); out.text(col, "title", 300, "columns")
    good = out.keep(out.lst(t, "filters") or [], lambda f: isinstance(f, dict) and isinstance(f.get("id"), str) and bool(RT_KEY.fullmatch(f["id"])), "filters", 6)
    for f in good:
        out.text(f, "label", 80, "filters"); out.options(f, "filters")
    fids = [f["id"] for f in good[:6]]
    if len(t["rows"]) > 3000:
        out.add("too-many", "rows", max=3000)
    for r in t["rows"][:3000]:
        if not isinstance(r, dict) or not isinstance(r.get("cells"), list):
            out.add("bad-entry", "rows", value=_show(r)[:40]); continue
        if len(r["cells"]) != min(len(cols), 20):
            out.add("table-row-cells", "rows", value=len(r["cells"]), max=min(len(cols), 20)); continue
        for x in r["cells"]:
            _check_cell(out, x)
        if "open" in r and not (isinstance(r["open"], str) and RT_ID.fullmatch(r["open"])):
            out.add("bad-entry", "rows", value=_show(r["open"]))
        out.text(r, "search", 4000, "rows")
        if "tags" in r:
            if not isinstance(r["tags"], dict):
                out.add("wrong-shape", "rows", shape="an object"); continue
            for fid in fids:
                v = r["tags"].get(fid)
                vals = v if isinstance(v, list) else [] if _js_falsy(v) else [v]
                out.keep(vals, lambda x: isinstance(x, str), "rows", 60)
    out.text(t, "intro", 400); out.text(t, "search", 120)
    if "cls" in t and not (isinstance(t["cls"], str) and RT_CLS.fullmatch(t["cls"])):
        out.add("bad-entry", "cls", value=_show(t["cls"]))
    return out


def check_manifest(m, current=PACK_FORMAT):
    """The keys a runtime builder's pack/manifest may set (DATA-MODEL.md, "Runtime pack"; every one optional), as the page reads
    them; pack.json is the same plus its required keys, which validate() checks. -> [{code, field, ...}]"""
    out = _Out()
    if not isinstance(m, dict):
        out.add("wrong-shape", "manifest", shape="an object"); return out
    for k in ("title", "pageTitle", "subtitle", "unknownRefHint", "citedByTitle", "built"):
        out.text(m, k, 200)
    if "exportSlug" in m and not (isinstance(m["exportSlug"], str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", m["exportSlug"])):
        out.add("manifest-slug", "exportSlug")
    if "quoteCite" in m and m["quoteCite"] not in ("none", "card"):
        out.add("manifest-quote-cite", "quoteCite")
    for k in ("idPattern", "frameworkExpand"):
        if k in m:
            v, ok = m[k], isinstance(m[k], str) and 0 < len(m[k]) <= 300
            if ok:
                try:
                    re.compile(v)
                except re.error:
                    ok = False
            if not ok:
                out.add("manifest-pattern", k)
    j = m.get("jira")
    if not _js_falsy(j) and not (isinstance(j, dict) and isinstance(j.get("key"), str) and re.fullmatch(r"[A-Z][A-Z0-9]+-[0-9]+", j["key"])
                  and _url(j.get("url")) and j["url"].startswith("https://") and j["url"].endswith("/" + j["key"])):
        out.add("manifest-jira", "jira")
    if "formatVersion" in m:
        fv = m["formatVersion"]
        if not (_is_int(fv) and fv >= 1):
            out.add("bad-version", "formatVersion", value=_show(fv))
        elif fv > current:
            out.add("manifest-newer", "formatVersion", value=fv, max=current)
    if "style" in m:
        _check_style(out, m["style"])
    seen = []
    for t in out.lst(m, "types") or []:
        if not isinstance(t, dict):
            out.add("bad-entry", "types", value=_show(t)); continue
        k = t.get("k")
        if not (isinstance(k, str) and RT_KEY.fullmatch(k)) or k in ("note", "gone"):
            out.add("type-key", "types", value=_show(k)); continue
        if k in seen:
            out.add("dup-key", "types", value=k); continue
        if not (isinstance(t.get("colour"), str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", t["colour"])):
            out.add("type-colour", "types", value=k); continue
        if not (isinstance(t.get("label"), str) and t["label"][:60].strip()):
            out.add("type-label", "types", value=k); continue
        if len(seen) >= 16:
            out.add("too-many", "types", max=16); continue
        seen.append(k)
        if len(t["label"]) > 60:
            out.add("too-long", "types", max=60)
        if "role" in t and not (isinstance(t["role"], str) and t["role"] in ROLES):
            out.add("type-role", "types", value=k)
        if "glyph" in t and not (isinstance(t["glyph"], str) and t["glyph"] in GLYPHS):
            out.add("type-glyph", "types", value=k)
    ids = []
    for f in out.lst(m, "filters") or []:
        if not isinstance(f, dict):
            out.add("bad-entry", "filters", value=_show(f)); continue
        fid, fld = f.get("id"), f.get("field")
        if not (isinstance(fid, str) and RT_KEY.fullmatch(fid)) or not (isinstance(fld, str) and RT_KEY.fullmatch(fld)) or fld in RT_RESERVED:
            out.add("manifest-filter", "filters", value=_show(fid)); continue
        if fid in ids:
            out.add("dup-key", "filters", value=fid); continue
        if len(ids) >= 6:
            out.add("too-many", "filters", max=6); continue
        ids.append(fid)
        out.text(f, "label", 80, "filters"); out.text(f, "aria", 120, "filters"); out.options(f, "filters")
    ids = []
    for t in out.lst(m, "tabs") or []:
        if not isinstance(t, dict):
            out.add("bad-entry", "tabs", value=_show(t)); continue
        tid = t.get("id")
        if not (isinstance(tid, str) and RT_KEY.fullmatch(tid)) or tid in RT_TABS_RESERVED:
            out.add("manifest-tab", "tabs", value=_show(tid)); continue
        if tid in ids:
            out.add("dup-key", "tabs", value=tid); continue
        if len(ids) >= 8:
            out.add("too-many", "tabs", max=8); continue
        ids.append(tid)
        out.text(t, "label", 40, "tabs")
        out.keep(out.lst(t, "tables", "tabs") or [], lambda x: isinstance(x, str) and bool(RT_KEY.fullmatch(x)), "tabs", 8)
    return out


def check_draft(d):
    """One draft (drafts/<id>, DATA-MODEL.md) as the page reads it in a runtime builder, where a card element's ref only has to be a card id
    (an unknown one is kept as "no longer in the library"). -> [{code, field, ...}]"""
    out = _Out()
    if not isinstance(d, dict) or not isinstance(d.get("sections"), list):
        out.add("wrong-shape", "sections", shape="a list"); return out
    for s in d["sections"]:
        if not isinstance(s, dict):
            out.add("bad-entry", "sections", value=_show(s)); continue
        if s.get("title") is not None and not isinstance(s["title"], str):
            out.add("not-text", "title")
        if "claim" in s:
            if not isinstance(s["claim"], str):
                out.add("not-text", "claim")
            elif s["claim"].strip() and len(s["claim"]) > 300:
                out.add("too-long", "claim", max=300)
        if "fw" in s and not (isinstance(s["fw"], str) and DRAFT_FW.fullmatch(s["fw"])):
            out.add("bad-entry", "fw", value=_show(s["fw"]))
        done = out.lst(s, "done")
        if done is not None:
            good = out.keep(done, lambda x: isinstance(x, str) and bool(DRAFT_DONE.fullmatch(x)), "done", 10 ** 9)
            if len(set(good)) > 12:
                out.add("too-many", "done", max=12)
        els = s["elements"] if isinstance(s.get("elements"), list) else s["items"] if isinstance(s.get("items"), list) else None
        if els is None:
            if "elements" in s or "items" in s:
                out.add("wrong-shape", "elements", shape="a list")
            els = []
        for it in els:
            if not isinstance(it, dict):
                out.add("bad-entry", "elements", value=_show(it)); continue
            kind = it.get("kind")
            if kind == "card":
                if not (isinstance(it.get("ref"), str) and RT_ID.fullmatch(it["ref"])):
                    out.add("bad-entry", "elements", value=_show(it.get("ref"))); continue
                out.text(it, "detailsText", 20000)
                if "grading" in it:
                    if not isinstance(it["grading"], dict):
                        out.add("grading", "grading")
                    else:
                        _check_grading(out, it["grading"], "grading")
            elif kind == "note":
                uses = out.lst(it, "uses")
                if uses is not None:
                    good = out.keep(uses, lambda x: isinstance(x, str) and bool(RT_ID.fullmatch(x)), "uses", 10 ** 9)
                    if len(set(good)) > 40:
                        out.add("too-many", "uses", max=40)
            elif kind == "visual":
                for k, n in (("title", 200), ("goal", 4000), ("instructions", 20000)):
                    v = it.get(k)
                    if isinstance(v, str) and len(re.sub(r"\s+", " ", v) if k == "title" else v) > n:
                        out.add("too-long", k, max=n)
            elif kind == "table":
                if isinstance(it.get("md"), str) and len(it["md"]) > 20000:
                    out.add("too-long", "md", max=20000)
                if isinstance(it.get("caption"), str) and len(re.sub(r"\s*\n\s*", " ", it["caption"])) > 300:
                    out.add("too-long", "caption", max=300)
            elif kind == "image":
                if not (isinstance(it.get("asset"), str) and IMAGE_ASSET.fullmatch(it["asset"])):
                    out.add("bad-entry", "elements", value=_show(it.get("asset"))); continue
                for k in ("caption", "alt"):
                    if isinstance(it.get(k), str) and len(it[k]) > 300:
                        out.add("too-long", k, max=300)
            else:
                out.add("draft-kind", "elements", value=_show(kind))
    return out


def validate(manifest, data):
    p, w = [], []
    for k in ("id", "title", "pageTitle", "subtitle", "storage", "exportSlug", "idPattern", "unknownRefHint", "citedByTitle", "types"):
        if not manifest.get(k):
            p.append(f"manifest: missing '{k}'")
    runtime = manifest.get("runtime") is True  # the base template: its evidence and its ticket arrive later, in the artifact database
    j = manifest.get("jira") or {}
    if not j:
        pass  # optional: a report need not link to a Jira ticket
    elif not re.fullmatch(r"[A-Z][A-Z0-9]+-\d+", str(j.get("key", ""))):
        p.append("manifest: 'jira.key' must look like PROJ-123 when 'jira' is given")
    elif not str(j.get("url", "")).startswith("https://") or not str(j["url"]).endswith("/" + j["key"]):
        p.append(f"manifest: 'jira.url' must be an https link ending in /{j['key']}")
    if manifest.get("quoteCite", "none") not in ("none", "card"):
        p.append("manifest: quoteCite must be 'none' or 'card'")
    st = manifest.get("style")  # the builder's default style (#69): the page keeps only the fields it knows, so a typo would pass silently
    if st is not None:
        known = {"author": None, "mark": None, "dateFormat": None, "voice": ("name", "we", "none"), "language": ("en-AU", "en-GB", "en-US"),
                 "uncertaintyScale": ("first-cti-sig", "icd-203", "phia", "none"), "reliabilityScale": ("admiralty", "none")}
        if not isinstance(st, dict):
            p.append("manifest: 'style' must be an object")
        else:
            for k, v in st.items():
                if k == "reliabilityLabels":
                    if any(x["code"] != "style-field" for x in _style_problems({k: v})):
                        p.append("manifest: style.reliabilityLabels must be {source: {A to F: text}, info: {\"1\" to \"6\": text}}, each at most 60 characters")
                elif k not in known:
                    p.append(f"manifest: style has an unknown field {k!r} (known: {', '.join(known)})")
                elif known[k] and v not in known[k]:
                    p.append(f"manifest: style.{k} must be one of {', '.join(known[k])}")
                elif not known[k] and not isinstance(v, str):
                    p.append(f"manifest: style.{k} must be a string")
    fv = manifest.get("formatVersion", 1)
    if not isinstance(fv, int) or isinstance(fv, bool) or fv < 1:
        p.append(f"manifest: formatVersion must be a whole number of 1 or more, not {fv!r}")
    elif fv > PACK_FORMAT:
        p.append(f"manifest: formatVersion {fv} is newer than this builder reads (format {PACK_FORMAT}): update the Report Builder to build this pack")
    if "attack" in manifest:
        w.append("manifest: 'attack' is ignored: the builder does not check ATT&CK IDs")
    if p:
        return p, w
    try:
        re.compile(manifest["idPattern"])
    except re.error as e:
        p.append(f"manifest: idPattern is not a valid regex ({e})")
    types = [t["k"] for t in manifest["types"]]
    if len(set(types)) != len(types):
        p.append("manifest: duplicate type keys")
    for t in manifest["types"]:
        if t.get("k") in ("note", "gone") or not re.fullmatch(r"[A-Za-z][\w-]{0,23}", str(t.get("k", ""))):
            p.append(f"manifest: type key {t.get('k')!r} must be letters, digits, _ or - (and not 'note' or 'gone', which the page keeps for itself)")
        if t.get("role") not in ROLES:
            p.append(f"manifest: type {t.get('k')} needs a role, one of {', '.join(ROLES)} (ELEMENTS.md)")
        if "glyph" in t and t["glyph"] not in GLYPHS:
            p.append(f"manifest: type {t.get('k')} has an unknown glyph {t['glyph']!r} (known: {', '.join(GLYPHS)})")
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", t.get("colour", "")):
            p.append(f"manifest: type {t.get('k')} needs a #RRGGBB colour")
        if not t.get("label"):
            p.append(f"manifest: type {t.get('k')} needs a label")
    # what the existing checks above don't cover, from the shared reader rules (#51): warnings, so an older pack still builds
    covered = {"type-key", "type-colour", "type-label", "type-role", "type-glyph", "manifest-quote-cite", "manifest-jira", "bad-version", "manifest-newer",
               "style-field", "style-value"}  # style: the check above, as errors
    for x in check_manifest(manifest):
        if x["code"] not in covered and (x["code"], x["field"]) not in {("dup-key", "types"), ("manifest-pattern", "idPattern"), ("wrong-shape", "style")}:
            w.append(f"manifest: {reason_text(x)}")
    cards = data.get("cards") or []
    if not cards and not runtime:
        p.append("data: no cards")
    ids = [c.get("id") if isinstance(c, dict) else None for c in cards]
    for i in {i for i in ids if ids.count(i) > 1 and isinstance(i, str)}:
        p.append(f"cards: duplicate id {i}")
    idset = set(i for i in ids if isinstance(i, str))
    tset = set(types)
    for c in cards:
        cid = c.get("id", "?") if isinstance(c, dict) else "?"
        for x in check_card(c, tset):  # the page's own rules (schema/card.schema.json); a shortened or dropped part is a warning
            (w if x["code"] in ("too-long", "too-many", "bad-entry", "cite-entry", "cite-role", "cite-eid", "grading") or x["field"] == "cites.quote" else p).append(f"card {cid}: {reason_text(x)}")
        if not isinstance(c, dict):
            continue
        for r in c.get("refs", []) if isinstance(c.get("refs"), list) else []:
            if r not in idset:
                w.append(f"card {cid}: refs {r!r} is not a card id")
        for g in c.get("chips", []) if isinstance(c.get("chips"), list) else []:
            for r in g.get("ids", []) if isinstance(g, dict) and isinstance(g.get("ids"), list) else []:
                if r not in idset:
                    w.append(f"card {cid}: chips {r!r} is not a card id")
        if manifest.get("quoteCite") == "card" and c.get("quote") and not c.get("citation"):
            p.append(f"card {cid}: has a quote but no citation (manifest quoteCite is 'card')")
    for f in manifest.get("filters", []):
        opts = data.get("filterOptions", {}).get(f["id"]) or f.get("options")
        if opts is not None:
            have = {o["k"] for o in opts}
            seen = {v for c in cards if isinstance(c, dict) for v in ([c.get(f["field"])] if isinstance(c.get(f["field"]), str) else c.get(f["field"], [])) if v}
            for v in sorted(seen - have):
                p.append(f"filter {f['id']}: cards use {v!r} which is not in its options")
    tables = data.get("tables", {})
    for name, T in (tables.items() if isinstance(tables, dict) else []):  # every table, as the page reads it (#51); a row of the wrong width is the tab check's error below
        for x in check_table(T):
            if x["code"] != "table-row-cells":
                w.append(f"table {name}: {reason_text(x)}")
    for t in manifest.get("tabs", []):
        for name in t.get("tables", []):
            T = tables.get(name)
            if not T:
                p.append(f"tab {t['id']}: table {name!r} is not in the data")
                continue
            n = len(T.get("columns", []))
            for i, r in enumerate(T.get("rows", [])):
                if len(r.get("cells", [])) != n:
                    p.append(f"table {name} row {i}: {len(r.get('cells', []))} cells for {n} columns")
                    break
            for r in T.get("rows", []):
                if r.get("open") and r["open"] not in idset:
                    p.append(f"table {name}: row opens unknown card {r['open']!r}")
                    break
            for f in T.get("filters", []):
                have = {o["k"] for o in f["options"]}
                for r in T["rows"]:
                    for v in (r.get("tags", {}).get(f["id"], [])):
                        if v not in have:
                            p.append(f"table {name}: filter {f['id']} option {v!r} missing")
                            break
    srcs = data.get("sources")  # optional Sources register (DATA-MODEL.md, "Sources"): the page shows these read-only
    if srcs is not None:
        if not isinstance(srcs, list):
            p.append("sources: must be a list")
            srcs = []
        keys = set()
        for i, x in enumerate(srcs):
            k = x.get("key") if isinstance(x, dict) else None
            if not isinstance(k, str) or not SRC_KEY.fullmatch(k):
                p.append(f"sources[{i}]: citekey {k!r} must be 3 to 64 letters, digits or -, starting with a letter")
                continue
            if k in keys:
                p.append(f"sources: duplicate citekey {k}")
            keys.add(k)
            if x.get("kind", "manual") not in ("web", "pdf", "manual"):
                p.append(f"sources {k}: kind must be web, pdf or manual")
            for f in ("title", "publisher", "date", "url", "accessed", "licence", "text"):
                if f in x and not isinstance(x[f], str):
                    p.append(f"sources {k}: {f} must be a string")
            if not x.get("title"):
                w.append(f"sources {k}: no title")
            if x.get("url") and not re.match(r"https?://", x["url"]):
                p.append(f"sources {k}: url must start with http:// or https://")
    return p, w
