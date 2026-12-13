"""Load a research item's Markdown drafts into its workspace store, as builder drafts.

Usage: python -I import_draft.py <workspace id | all> [--force] [--dry-run]

Reads the "drafts" list of the workspace in <Research>/builder-packs/workspaces.json (the Research folder as packpaths.py
finds it; the builder's own workspaces.json is the fallback until the desktop's linked folder lands, #63) ({file, name, archived}) and writes, under
<research item>/builder/store/: drafts/<id>.json per file (the first one is "main") and meta/drafts.json (the tab order).
- Sections come from the headings: the shallowest heading level used more than once. A lone top heading names the draft.
- Each paragraph becomes a point ("Your point"), so the text stays editable as it was written. Deeper headings stay
  inside the text as Markdown headings.
- A paragraph that cites [citekey, p. N] or names a card id uses those cards: they go into the section's evidence tray
  and the paragraph links to them. A "[[cards: A; B]]" line links the paragraph above it. A "VISUAL BRIEF:" paragraph (and
  its bullet list) becomes a Visual element in the tray. Citations with no card are listed.
- A paragraph that is one Markdown table becomes a Table element (#158): wide when a "<!-- table: wide -->" line sits
  right above it, and an italic line right under it is its caption.
Never overwrites an existing store unless --force. Reads the drafts and the built pack-data.json only.
"""
import importlib.util
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("packpaths", HERE / "packpaths.py")
paths = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(paths)
REPO = paths.research_dir() or HERE.parents[1]
# a citekey is publisher + keyword, year optional (cisa2017notpetya, dragosfrostygoop); in a draft only citations inside [ ] count
CITE = re.compile(r"\b([a-z][a-z0-9]{3,}),\s*((?:p\.|§)\s*[\d§,\s\-–]+)")
BRACKETS = re.compile(r"\[([^\[\]]+)\]")
ID_RE, BYID = None, set()
QUOTE_TYPES = ("behaviour", "finding", "quote", "evidence", "incident", "claim", "source")


def pages(loc):
    out = set()
    for a, b in re.findall(r"(\d+)\s*[-–]\s*(\d+)", loc or ""):
        out.update(range(int(a), int(b) + 1))
    out.update(int(x) for x in re.findall(r"\d+", re.sub(r"\d+\s*[-–]\s*\d+", "", loc or "")))
    return out


def card_index(cards):
    idx = {}
    for c in cards:
        keys = set()
        m = re.match(r"([a-z][a-z0-9]{3,}?)(?:-[A-Z]\d|-F\d|\s+F\d|$)", c["id"])
        if m:
            keys.add(m.group(1))
        for k, loc in CITE.findall(c.get("citation", "") or ""):
            keys.add(k)
        for k in keys:
            idx.setdefault(k, []).append(c)
    return idx


def match(idx, key, loc):
    want = pages(loc)
    cands = idx.get(key, [])
    def pg(c):
        return pages((c.get("loc") or "") + "," + " ".join(l for _, l in CITE.findall(c.get("citation", "") or "")))
    near = [c for c in cands if want and want & pg(c)]
    pick = near or [c for c in cands if c["id"] == key]
    rank = {t: i for i, t in enumerate(QUOTE_TYPES)}
    return sorted(pick, key=lambda c: rank.get(c["type"], 99))[:2]


def add_card(sec, cid, uid):  # a card on the section (in its evidence tray), once
    if not any(e.get("ref") == cid for e in sec["elements"]):
        sec["elements"].append({"uid": uid, "kind": "card", "ref": cid, "text": "", "details": False})


WIDE_RE = re.compile(r"^[ \t]*<!--\s*table:\s*wide\s*-->[ \t]*$", re.I | re.M)
WIDE_KEEP = "\x00table-wide\x00"
SEP_RE = re.compile(r"^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$")


def table_block(b):  # a block that is one Markdown table -> the Table element's fields, else None
    lines = b.split("\n")
    wide = lines[0].strip() == WIDE_KEEP
    rows = lines[1:] if wide else lines
    if len(rows) < 2 or not all(r.lstrip().startswith("|") for r in rows) or not SEP_RE.match(rows[1]):
        return None
    out = {"md": "\n".join(r.rstrip() for r in rows)[:20000], "caption": ""}
    if wide:
        out["wide"] = True
    return out


def to_draft(md, idx, did):
    md = md.replace("\r\n", "\n")
    md = re.sub(r"^---\n.*?\n---\n", "", md, flags=re.S)  # front matter
    md = WIDE_RE.sub(WIDE_KEEP, md)  # the Report output's wide-table marker is kept (#158); any other comment is dropped below
    md = re.sub(r"<!--.*?-->", "", md, flags=re.S)  # notes to self in the Markdown stay out of the builder draft
    md = re.sub(r"\n(#{1,6} )", r"\n\n\1", md)  # a heading always starts its own block
    heads = re.findall(r"^(#{1,6}) ", md, re.M)
    levels = sorted({len(h) for h in heads})
    name, level = None, None
    for lv in levels:
        if sum(1 for h in heads if len(h) == lv) > 1:
            level = lv
            break
    if level is None:
        level = levels[-1] if levels else 2
    top = re.search(r"^(#{1,6}) (.+)$", md, re.M)
    if top and len(top.group(1)) < level or (top and len(top.group(1)) == level and md[:top.start()].strip() == "" and level == 1):
        name = re.sub(r"[*_`\\]", "", top.group(2)).strip()
    sections, cur, unresolved, n = [], None, [], 0

    def new(title):
        nonlocal cur
        cur = {"id": f"{did}-s{len(sections) + 1}", "title": title, "elements": []}
        sections.append(cur)

    for block in re.split(r"\n\s*\n", md):
        b = block.strip()
        if not b:
            continue
        m = re.match(r"^(#{1,6}) (.+)$", b.split("\n")[0])
        if m and len(m.group(1)) <= level:
            t = re.sub(r"[*_`\\]", "", m.group(2)).strip()
            if name and t == name and not sections:
                new("Introduction") if len(m.group(1)) < level else None
                rest = b.split("\n", 1)[1].strip() if "\n" in b else ""
                if not rest:
                    continue
                b = rest
            else:
                new(t)
                rest = b.split("\n", 1)[1].strip() if "\n" in b else ""
                if not rest:
                    continue
                b = rest
        if cur is None:
            new("Introduction")
        tbl = table_block(b)
        if tbl:  # a Markdown table (with the wide marker above it, if any): a Table element (#158)
            n += 1
            cur["elements"].append({"uid": f"{did}-t{n}", "kind": "table", **tbl})
            continue
        if WIDE_KEEP in b:  # a wide marker with no table right under it: dropped like any other comment
            b = b.replace(WIDE_KEEP, "").strip()
            if not b:
                continue
        last = cur["elements"][-1] if cur["elements"] else None
        cap = re.fullmatch(r"\*([^*\n]+)\*", b)
        if cap and last is not None and last["kind"] == "table" and not last["caption"]:  # an italic line right under a table is its caption
            last["caption"] = cap.group(1).strip()[:300]
            continue
        cards_line = re.fullmatch(r"\[\[cards?:\s*(.+?)\]\]", b)
        last_para = next((e for e in reversed(cur["elements"]) if e["kind"] == "note"), None)
        if cards_line:  # a "[[cards: A; B]]" line: the paragraph above uses those cards
            ids = [x.strip() for x in re.split(r"[;,]", cards_line.group(1)) if x.strip() in BYID]
            for cid in ids:
                n += 1
                add_card(cur, cid, f"{did}-c{n}")
                if last_para is not None:
                    last_para.setdefault("uses", [])
                    if cid not in last_para["uses"]:
                        last_para["uses"].append(cid)
            continue
        if re.match(r"(?i)^(visual brief|visual)\s*:", b) or (last_para is None and False):  # a note to self about a visual: a Visual element in the tray
            title = re.sub(r"(?i)^(visual brief|visual)\s*:\s*", "", b.split("\n")[0]).strip()[:200]
            n += 1
            cur["elements"].append({"uid": f"{did}-v{n}", "kind": "visual", "title": title or "Visual", "goal": "", "instructions": b[:20000]})
            cur["_visual"] = cur["elements"][-1]
            continue
        if cur.get("_visual") is not None and re.match(r"^[-*] ", b) and cur["elements"][-1] is cur["_visual"]:  # the brief's bullet list belongs to it
            cur["_visual"]["instructions"] = (cur["_visual"]["instructions"] + "\n\n" + b)[:20000]
            continue
        n += 1
        para = {"uid": f"{did}-p{n}", "kind": "note", "text": b}
        cur["elements"].append(para)
        used = []
        for cid in (ID_RE.findall(b) if ID_RE else []):  # card ids written in the text, such as [A-01] or M03
            cid = cid if isinstance(cid, str) else cid[0]
            if cid in BYID:
                used.append(cid)
        for key, loc in [kl for inner in BRACKETS.findall(b.replace("\\", "")) for kl in CITE.findall(inner)]:
            hits = match(idx, key, loc)
            if not hits:
                unresolved.append(f"{key}, {loc.strip()}")
            used += [c["id"] for c in hits]
        for cid in dict.fromkeys(used):
            n += 1
            add_card(cur, cid, f"{did}-c{n}")
        if used:
            para["uses"] = list(dict.fromkeys(used))[:40]
    for sec in sections:
        sec.pop("_visual", None)
    return name, sections, unresolved


def run(ws, force=False, dry=False):
    folder = REPO / ws["folder"]
    store = folder / "builder" / "store"
    if (store / "meta" / "drafts.json").exists() and not force:
        print(f"{ws['id']}: already has drafts in {store.relative_to(REPO)}; use --force to replace them")
        return
    pdir = paths.find_pack(ws["pack"]) or HERE / "packs" / ws["pack"]
    data = pdir / "dist" / "pack-data.json"
    cards = json.loads(data.read_text(encoding="utf-8"))["cards"] if data.exists() else []
    idx = card_index(cards)
    global ID_RE, BYID
    BYID = {c["id"] for c in cards}
    try:
        ID_RE = re.compile(json.loads((pdir / "pack.json").read_text(encoding="utf-8"))["idPattern"])
    except Exception:
        ID_RE = None
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    index, report = [], []
    for i, d in enumerate(ws.get("drafts", [])):
        f = folder / d["file"]
        if not f.exists():
            report.append(f"  missing file {d['file']}")
            continue
        did = "main" if not index else re.sub(r"[^A-Za-z0-9_-]", "-", Path(d["file"]).stem)[:64]
        title, sections, unresolved = to_draft(f.read_text(encoding="utf-8"), idx, did)
        name = (d.get("name") or title or Path(d["file"]).stem)[:60]
        doc = {"v": 1, "name": name, "sections": sections, "updatedAt": now, "importedFrom": ws["folder"] + "/" + d["file"]}
        entry = {"id": did, "name": name}
        if did != "main":
            entry["createdAt"] = now
        if d.get("archived"):
            entry["archived"] = True
        index.append(entry)
        els = sum(len(s["elements"]) for s in sections)
        cardsn = sum(1 for s in sections for e in s["elements"] if e["kind"] == "card")
        report.append(f"  {name}: {len(sections)} sections, {els - cardsn} paragraphs, {cardsn} cards"
                      + (f"; {len(unresolved)} citation(s) with no card: {', '.join(sorted(set(unresolved))[:8])}" if unresolved else ""))
        size = len(json.dumps(doc, ensure_ascii=False).encode("utf-8"))
        if size > 256 * 1024:
            report.append(f"  !! {name} is {size // 1024} KiB, over the 256 KiB limit: not written")
            index.pop()
            continue
        if not dry:
            (store / "drafts").mkdir(parents=True, exist_ok=True)
            (store / "drafts" / f"{did}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    if not dry and index:
        (store / "meta").mkdir(parents=True, exist_ok=True)
        (store / "meta" / "drafts.json").write_text(json.dumps({"v": 1, "drafts": index, "updatedAt": now}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{ws['id']}: {len(index)} draft(s){' (dry run)' if dry else ' -> ' + str(store.relative_to(REPO))}")
    print("\n".join(report))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    reg_file = REPO / "builder-packs" / "workspaces.json"
    reg = json.loads((reg_file if reg_file.is_file() else HERE / "workspaces.json").read_text(encoding="utf-8"))["workspaces"]
    for ws in reg:
        if ws.get("kind") == "builder" and (args[0] == "all" or ws["id"] == args[0]):
            run(ws, "--force" in sys.argv, "--dry-run" in sys.argv)
