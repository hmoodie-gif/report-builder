"""Word-for-word quote check for the report-builder plugin's skills: the builder's quote matcher (lib/quote-match.js)
in Python, held to the same shared test vectors (tests/quote-vectors.json).

The rule: Unicode NFKC, Markdown link targets and HTML tags removed, soft hyphens removed, lower case, then only letters a-z
and digits kept (and Japanese kana, CJK ideographs and Hangul when the quote holds any). So curly quotes, dashes, line breaks,
spacing, punctuation and link markup never decide a match; the words and their order do. Parts left out with an ellipsis
(... or …) must each appear, in order. A check only reports: it never removes or changes a card or a quote.

A source's text marks where each page or section starts, on a line of its own: <!-- page: N --> or <!-- section: N | heading -->
(a text with form feeds and no markers, as pdftotext writes it, is read page by page). A quote is checked under the location
its entry cites ("p. N", "pp. N-M" or "§N"). Statuses:
  verified   under the cited location            elsewhere  in the source, but under another location (found_at names it)
  not-found  not in the source word for word     no-text    no source text to check against
  located    (no quote) the cited marker exists  no-marker  (no quote) the cited location has no marker in the text

Usage:
  python3 check_quotes.py source SOURCE.md CARDS.json [--key CITEKEY]
      Checks every quote of every card against one source: the headline quote (quote, loc), the qualifying quote (cquote, cloc)
      and every `cites` entry ({key, loc, quote?}). With --key, only entries citing that citekey (a headline quote counts when
      the card's citation or source names it, or names nothing). An entry with no quote has its location checked.
  python3 check_quotes.py sources DIR CARDS.json
      The same, each entry against DIR/<citekey>.md (or .txt) for the citekey it cites; no file means no-text.
      CARDS.json: a list of cards (or {"cards": [...]}, or a batch of {"path": "cards/<id>", "data": {...}}).
      A file with a "<!-- BEGIN SOURCE TEXT -->" line is read from that line on (the agent brief above it is not the source).
  python3 check_quotes.py paragraph TEXT.txt CARDS.json
      Every quoted passage of four words or more in TEXT.txt ("..." or “...”) is checked against the cards' quote,
      cquote, quotes[].text and cites[].quote (never their body). Prints the `checks` list a suggestion carries.
Prints JSON. Exit code 0 when every quote passes, 1 when any fails, 2 on bad input.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

CJK = "぀-ヿ㐀-鿿가-힯"
DROP, DROP_CJK, HAS_CJK = re.compile(r"[^a-z0-9]"), re.compile("[^a-z0-9" + CJK + "]"), re.compile("[" + CJK + "]")
ELLIPSIS = re.compile(r"\.\s*\.\s*\.|…")
# the builder's marker rule, character for character (lib/quote-match.js): every part bounded, so hostile text cannot make it slow
MARKER = re.compile(r"<!--\s*(?:page:?\s*(\d{1,9})|section:?\s*(\d{1,9}(?:\.\d{1,9}){0,9}))\s*(?:\|[^<>]{0,400}?)?-->", re.I)
DASH = "-‐‑‒–—"
STATUS_ORDER = ["not-found", "elsewhere", "no-marker", "no-text", "verified", "located"]
PASS = ("verified", "located")


def normalise(text, cjk=False):
    s = unicodedata.normalize("NFKC", "" if text is None else str(text))
    s = re.sub(r"\]\([^)]*\)", "", s)
    s = re.sub(r"<[^>]+>", "", s).replace("­", "").lower()
    return (DROP_CJK if cjk else DROP).sub("", s)


def has_cjk(s):
    return bool(HAS_CJK.search(unicodedata.normalize("NFKC", str(s or ""))))


def split_locations(md):
    """{location: text} in the text's order; text before the first marker is under ''."""
    md, out, at, key = str(md or ""), {}, 0, ""
    for m in MARKER.finditer(md):
        out[key] = out.get(key, "") + md[at:m.start()]
        key = f"p. {int(m.group(1))}" if m.group(1) else "§" + m.group(2)
        at = m.end()
    out[key] = out.get(key, "") + md[at:]
    if "" in out and not out[""].strip() and len(out) > 1:
        del out[""]
    return out


def parse_location(loc):
    out = []
    for part in re.split(r"[;,]|\band\b", str(loc or "")):
        p = part.strip()
        m = re.match(r"pp?\.?\s*(\d+)(?:\s*[" + DASH + r"]\s*(\d+))?", p, re.I)
        if m:
            a = int(m.group(1))
            b = int(m.group(2)) if m.group(2) else a
            out += [f"p. {n}" for n in range(a, min(b, a + 50) + 1)]
            continue
        m = re.match(r"§\s*(\d+(?:\.\d+)*)(?:\s*[" + DASH + r"]\s*§?\s*(\d+(?:\.\d+)*))?", p)
        if m:
            out.append("§" + m.group(1))
            if m.group(2):
                out.append({"to": "§" + m.group(2)})
    return out


def quote_parts(quote, cjk):
    return [x for x in (normalise(p, cjk) for p in ELLIPSIS.split(unicodedata.normalize("NFKC", str(quote or "")))) if x]


def find_parts(hay, parts):
    at, start = 0, -1
    for p in parts:
        i = hay.find(p, at)
        if i < 0:
            return None
        if start < 0:
            start = i
        at = i + len(p)
    return start


class Prepared:
    """A source's text, split and normalised once."""
    def __init__(self, text):
        text = text if isinstance(text, str) else ""
        self.empty = not text.strip()
        self.locs = split_locations(text)
        self.order = list(self.locs)
        self.marked = not (self.order == [""])
        self._norm = {}

    def norm(self, cjk):
        if cjk not in self._norm:
            self._norm[cjk] = [normalise(self.locs[k], cjk) for k in self.order]
        return self._norm[cjk]


def cited_indexes(order, loc):
    want, idx = parse_location(loc), []
    for i, w in enumerate(want):
        if isinstance(w, dict) or w not in order:
            continue
        a = order.index(w)
        nxt = want[i + 1] if i + 1 < len(want) else None
        if isinstance(nxt, dict) and nxt["to"] in order and order.index(nxt["to"]) > a:
            idx += range(a, order.index(nxt["to"]) + 1)
        else:
            idx.append(a)
    asked = [w for w in want if isinstance(w, str)]
    return asked, [w for w in asked if w not in order], sorted(set(idx))


def check_quote(quote, location, source):
    """-> {"status", "found_at"}: the same answer as checkQuote() in lib/quote-match.js."""
    src = source if isinstance(source, Prepared) else Prepared(source)
    if src.empty:
        return {"status": "no-text", "found_at": []}
    cjk = has_cjk(quote)
    parts, norm = quote_parts(quote, cjk), src.norm(cjk)
    asked, missing, idx = cited_indexes(src.order, location)
    if not parts:
        return {"status": "located" if asked and not missing else "no-marker", "found_at": [src.order[i] for i in idx]}
    if not src.marked:
        return {"status": "verified" if find_parts(norm[0], parts) is not None else "not-found", "found_at": []}
    if idx:
        here = "".join(norm[i] for i in idx)
        nxt = norm[idx[-1] + 1] if idx[-1] + 1 < len(norm) else ""
        s = find_parts(here + nxt, parts)
        if s is not None and s < len(here):
            return {"status": "verified", "found_at": [src.order[i] for i in idx]}
    found = [src.order[i] for i, t in enumerate(norm) if find_parts(t, parts) is not None]
    if not found:
        for i in range(len(norm) - 1):
            s = find_parts(norm[i] + norm[i + 1], parts)
            if s is not None and s < len(norm[i]):
                found.append(src.order[i])
    if found:
        return {"status": "elsewhere", "found_at": [x or "before the first marker" for x in found]}
    return {"status": "not-found", "found_at": []}


def in_text(quote, text):
    cjk = has_cjk(quote)
    parts = quote_parts(quote, cjk)
    return bool(parts) and find_parts(normalise(text, cjk), parts) is not None


def read_source(path):
    t = Path(path).read_text(encoding="utf-8")
    m = re.search(r"^<!-- BEGIN SOURCE TEXT -->[ \t]*\n", t, re.M)
    if m:
        t = t[m.end():]
    t = re.split(r"^<!-- END SOURCE TEXT -->", t, maxsplit=1, flags=re.M)[0]
    if "\f" in t and not MARKER.search(t):
        t = "".join(f"<!-- page: {n + 1} -->\n{p}" for n, p in enumerate(t.split("\f")))
    return t


def load_cards(path):
    raw = json.load(open(path, encoding="utf-8"))
    if isinstance(raw, dict):
        raw = raw.get("cards") or raw.get("ops") or [raw]
    out = []
    for c in raw:
        if isinstance(c, dict) and isinstance(c.get("data"), dict):
            d = dict(c["data"])
            d.setdefault("id", str(c.get("path", "")).split("/", 1)[-1])
            c = d
        if isinstance(c, dict):
            out.append(c)
    return out


KEY = re.compile(r"\[\s*([A-Za-z][A-Za-z0-9-]{2,63})\s*(?:,\s*([^\]]*))?\]")


def entries(card):
    """The card's quotes and locations to check: [(field, key or '', loc, quote)]"""
    s = lambda k: card.get(k) if isinstance(card.get(k), str) else ""
    cit = KEY.search(s("citation"))
    head = cit.group(1) if cit else s("source").strip()
    out = []
    if s("quote").strip() or s("loc").strip():
        out.append(("quote", head, s("loc") or (cit.group(2) or "" if cit else ""), s("quote")))
    if s("cquote").strip():
        f = KEY.search(s("cquoteFooter"))
        out.append(("cquote", f.group(1) if f else head, s("cloc") or (f.group(2) or "" if f else ""), s("cquote")))
    for i, x in enumerate(card.get("cites") or []):
        if isinstance(x, dict) and isinstance(x.get("key"), str) and isinstance(x.get("loc"), str):
            out.append((f"cites[{i}]", x["key"].strip(), x["loc"], x.get("quote") if isinstance(x.get("quote"), str) else ""))
    return out


SAY = {"verified": "word for word at the cited location", "located": "no quote; the cited location is in the source",
       "elsewhere": "word for word, but not at the cited location", "not-found": "not in the source word for word",
       "no-text": "no source text to check against", "no-marker": "no quote, and the cited location is not marked in the source"}


def check_cards(cards, source_for, key=None):
    res = []
    for c in cards:
        for field, k, loc, quote in entries(c):
            if key and k and k != key:
                continue
            r = check_quote(quote, loc, source_for(k))
            note = SAY[r["status"]] + (f" (found at {', '.join(r['found_at'])})" if r["status"] == "elsewhere" else "")
            res.append({"id": c.get("id"), "field": field, "key": k, "loc": loc, "status": r["status"], "found_at": r["found_at"],
                        "pass": r["status"] in PASS, "note": note})
    return res


def check_paragraph(text, cards):
    spans = [m.group(1).strip() for m in re.finditer(r"[“\"]([^”\"]{12,1500})[”\"]", text)]
    spans = [s for s in spans if len(s.split()) >= 4][:20]
    out = []
    for q in spans:
        hit = None
        for c in cards:
            srcs = [c.get("quote"), c.get("cquote")] + [x.get("text") for x in c.get("quotes") or [] if isinstance(x, dict)] \
                + [x.get("quote") for x in c.get("cites") or [] if isinstance(x, dict)]
            if any(isinstance(s, str) and in_text(q, s) for s in srcs):
                hit = c.get("id")
                break
        out.append({"quote": q[:300], "verbatim": bool(hit), **({"card": hit} if hit else {})})
    return out


def main(argv):
    args = argv[1:]
    key = None
    if "--key" in args:
        i = args.index("--key")
        key = args[i + 1] if i + 1 < len(args) else None
        args = args[:i] + args[i + 2:]
        if not key:
            print(__doc__)
            return 2
    if len(args) != 3 or args[0] not in ("source", "sources", "paragraph"):
        print(__doc__)
        return 2
    cards = load_cards(args[2])
    if args[0] == "paragraph":
        res = check_paragraph(Path(args[1]).read_text(encoding="utf-8"), cards)
        print(json.dumps({"checks": res}, ensure_ascii=False, indent=1))
        return 1 if any(not r["verbatim"] for r in res) else 0
    if args[0] == "source":
        one = Prepared(read_source(args[1]))
        source_for = lambda k: one
    else:
        folder, seen = Path(args[1]), {}

        def source_for(k):
            if k not in seen:
                f = next((folder / f"{k}{x}" for x in (".md", ".txt") if k and re.fullmatch(r"[A-Za-z][A-Za-z0-9-]{2,63}", k) and (folder / f"{k}{x}").is_file()), None)
                seen[k] = Prepared(read_source(f) if f else "")
            return seen[k]
    res = check_cards(cards, source_for, key)
    tally = {s: n for s in STATUS_ORDER if (n := sum(r["status"] == s for r in res))}
    print(json.dumps({"checked": len(res), "failed": sum(not r["pass"] for r in res), "statuses": tally, "results": res}, ensure_ascii=False, indent=1))
    return 1 if any(not r["pass"] for r in res) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
