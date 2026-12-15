"""Check a Word file the builder wrote (lib/docx.js), with the standard library only.

Usage: python3 -I docx_check.py FILE.docx [--office] [--has TEXT ...]

check(data) -> a list of what is wrong (empty when the file is sound):
  - the zip opens and every entry's CRC-32 is right (zipfile checks it on read); the parts Word needs are there
  - every XML part is well-formed, and every part has a content type
  - every relationship id the document uses is in word/_rels/document.xml.rels; a relationship inside the file names a
    part that is there, one outside it is an http(s) address
  - every style id used is in word/styles.xml, every list a paragraph names is in word/numbering.xml
outline(data) -> the paragraphs and tables of word/document.xml in order, for a test to look through:
  {"kind": "p", "style", "text", "list": None | {"id", "level", "format"}, "links": [address], "bold": [text], "italic": [text],
   "code": [text], "images": n} and {"kind": "table", "style", "rows": [[cell text]]}
office(path) -> None when LibreOffice is not installed, else (ok, text): the file converted to plain text by LibreOffice
  headless (soffice on the PATH, or RB_SOFFICE). A file LibreOffice cannot open converts to nothing.
"""
import io
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
CT = "{http://schemas.openxmlformats.org/package/2006/content-types}"
PARTS = ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]


def _parts(data):
    """(names -> bytes, problems). Reading an entry checks its CRC-32."""
    bad, parts = [], {}
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as e:
        return {}, [f"not a zip file: {e}"]
    with z:
        names = z.namelist()
        if len(names) != len(set(names)):
            bad.append("an entry is named twice")
        if z.testzip() is not None:
            bad.append(f"CRC-32 does not match: {z.testzip()}")
        for i in z.infolist():
            if i.compress_type != zipfile.ZIP_STORED:
                bad.append(f"{i.filename}: not stored")
            try:
                parts[i.filename] = z.read(i)
            except Exception as e:  # a wrong CRC, a cut entry
                bad.append(f"{i.filename}: {e}")
    return parts, bad


def _xml(parts, bad):
    trees = {}
    for name, body in parts.items():
        if name.endswith(".xml") or name.endswith(".rels"):
            try:
                trees[name] = ET.fromstring(body)
            except ET.ParseError as e:
                bad.append(f"{name}: not well-formed XML ({e})")
    return trees


def check(data):
    parts, bad = _parts(data)
    if not parts:
        return bad or ["an empty file"]
    for p in PARTS:
        if p not in parts:
            bad.append(f"missing part: {p}")
    trees = _xml(parts, bad)
    if any(p not in trees for p in PARTS):
        return bad
    # content types: every part by its extension or by name
    types = trees["[Content_Types].xml"]
    by_ext = {d.get("Extension", "").lower() for d in types.iter(CT + "Default")}
    by_name = {o.get("PartName") for o in types.iter(CT + "Override")}
    for name in parts:
        if name != "[Content_Types].xml" and "/" + name not in by_name and name.rsplit(".", 1)[-1].lower() not in by_ext:
            bad.append(f"no content type for {name}")
    for o in by_name:
        if (o or "").lstrip("/") not in parts:
            bad.append(f"a content type names a part that is not there: {o}")
    # relationships
    for rels_name, base in (("_rels/.rels", ""), ("word/_rels/document.xml.rels", "word/")):
        ids = set()
        for r in trees[rels_name].iter(REL + "Relationship"):
            rid, target = r.get("Id"), r.get("Target", "")
            if not rid or rid in ids:
                bad.append(f"{rels_name}: relationship id missing or used twice: {rid}")
            ids.add(rid)
            if r.get("TargetMode") == "External":
                if not target.lower().startswith(("http://", "https://")):
                    bad.append(f"{rels_name}: a link that is not http(s): {target[:80]}")
            elif base + target not in parts:
                bad.append(f"{rels_name}: {rid} names a part that is not there: {target}")
    doc = trees["word/document.xml"]
    doc_rels = {r.get("Id"): r for r in trees["word/_rels/document.xml.rels"].iter(REL + "Relationship")}
    for el in doc.iter():
        for attr in (R + "id", R + "embed", R + "link"):
            rid = el.get(attr)
            if rid is not None and rid not in doc_rels:
                bad.append(f"document.xml uses a relationship that is not there: {rid}")
            elif rid is not None and el.tag == W + "hyperlink" and doc_rels[rid].get("TargetMode") != "External":
                bad.append(f"a hyperlink's relationship is not an outside address: {rid}")
    # styles
    styles = trees["word/styles.xml"]
    style_ids = {s.get(W + "styleId"): s.get(W + "type") for s in styles.iter(W + "style")}
    for s in styles.iter(W + "style"):
        for ref in ("basedOn", "next", "link"):
            e = s.find(W + ref)
            if e is not None and e.get(W + "val") not in style_ids:
                bad.append(f"styles.xml: {s.get(W + 'styleId')} names a style that is not there: {e.get(W + 'val')}")
    for tag, kind in (("pStyle", "paragraph"), ("rStyle", "character"), ("tblStyle", "table")):
        for e in doc.iter(W + tag):
            if style_ids.get(e.get(W + "val")) != kind:
                bad.append(f"document.xml uses a {kind} style that is not there: {e.get(W + 'val')}")
    # lists
    numbering = trees["word/numbering.xml"]
    abstract = {a.get(W + "abstractNumId") for a in numbering.iter(W + "abstractNum")}
    nums = {}
    for n in numbering.iter(W + "num"):
        a = n.find(W + "abstractNumId")
        nums[n.get(W + "numId")] = a.get(W + "val") if a is not None else None
        if nums[n.get(W + "numId")] not in abstract:
            bad.append(f"numbering.xml: list {n.get(W + 'numId')} names a definition that is not there")
    for e in doc.iter(W + "numId"):
        if e.get(W + "val") not in nums:
            bad.append(f"document.xml uses a list that is not there: {e.get(W + 'val')}")
    for e in doc.iter(W + "ilvl"):
        if not (e.get(W + "val") or "").isdigit() or int(e.get(W + "val")) > 8:
            bad.append(f"a list level Word does not have: {e.get(W + 'val')}")
    body = doc.find(W + "body")
    if body is None or body.find(W + "sectPr") is None:
        bad.append("document.xml: no body, or no page set-up")
    return bad


def _text(el):
    out = []
    for e in el.iter():
        if e.tag == W + "t":
            out.append(e.text or "")
        elif e.tag == W + "br":
            out.append("\n")
        elif e.tag == W + "tab":
            out.append("\t")
    return "".join(out)


def outline(data):
    parts, _ = _parts(data)
    doc = ET.fromstring(parts["word/document.xml"])
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(parts["word/_rels/document.xml.rels"]).iter(REL + "Relationship")}
    numbering = ET.fromstring(parts["word/numbering.xml"])
    formats = {}  # abstract id -> [format per level]
    for a in numbering.iter(W + "abstractNum"):
        formats[a.get(W + "abstractNumId")] = [lv.find(W + "numFmt").get(W + "val") for lv in a.iter(W + "lvl")]
    num_fmt = {n.get(W + "numId"): formats.get(n.find(W + "abstractNumId").get(W + "val"), []) for n in numbering.iter(W + "num")}

    def para(p):
        ppr = p.find(W + "pPr")
        style = ppr.find(W + "pStyle").get(W + "val") if ppr is not None and ppr.find(W + "pStyle") is not None else ""
        lst = None
        if ppr is not None and ppr.find(W + "numPr") is not None:
            num, lvl = ppr.find(W + "numPr").find(W + "numId").get(W + "val"), int(ppr.find(W + "numPr").find(W + "ilvl").get(W + "val"))
            fm = num_fmt.get(num, [])
            lst = {"id": num, "level": lvl, "format": fm[lvl] if lvl < len(fm) else ""}
        marks = {"bold": [], "italic": [], "code": []}
        for r in p.iter(W + "r"):
            rpr = r.find(W + "rPr")
            if rpr is None:
                continue
            if rpr.find(W + "b") is not None:
                marks["bold"].append(_text(r))
            if rpr.find(W + "i") is not None:
                marks["italic"].append(_text(r))
            if rpr.find(W + "rStyle") is not None and rpr.find(W + "rStyle").get(W + "val") == "CodeChar":
                marks["code"].append(_text(r))
        return {"kind": "p", "style": style, "text": _text(p), "list": lst, "links": [rels.get(h.get(R + "id")) for h in p.iter(W + "hyperlink")],
                "images": len(list(p.iter(W + "drawing"))), **marks}

    out = []
    for el in doc.find(W + "body"):
        if el.tag == W + "p":
            out.append(para(el))
        elif el.tag == W + "tbl":
            st = el.find(W + "tblPr").find(W + "tblStyle")
            out.append({"kind": "table", "style": st.get(W + "val") if st is not None else "",
                        "rows": [[_text(tc) for tc in tr.iter(W + "tc")] for tr in el.iter(W + "tr")],
                        "links": [rels.get(h.get(R + "id")) for h in el.iter(W + "hyperlink")]})
    return out


def office(path):
    """The file as LibreOffice reads it: (True, its text), (False, why not), or None when LibreOffice is not installed."""
    exe = os.environ.get("RB_SOFFICE") or shutil.which("soffice") or shutil.which("libreoffice")
    if not exe:
        return None
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        src = Path(d) / "in.docx"
        shutil.copyfile(path, src)
        try:
            r = subprocess.run([exe, f"-env:UserInstallation={(Path(d) / 'profile').as_uri()}", "--headless", "--convert-to", "txt:Text (encoded):UTF8", "--outdir", d, str(src)],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=240)
        except subprocess.TimeoutExpired:
            return False, "LibreOffice did not finish in 240 s"
        out = Path(d) / "in.txt"
        if not out.exists():
            return False, "LibreOffice wrote nothing: " + (r.stderr or r.stdout)[-300:]
        return True, out.read_text(encoding="utf-8-sig", errors="replace")


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    path, has = argv[0], [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == "--has"]
    data = Path(path).read_bytes()
    bad = check(data)
    if not bad:
        text = "\n".join(b["text"] if b["kind"] == "p" else "\n".join("\t".join(r) for r in b["rows"]) for b in outline(data))
        bad += [f"the text is not in the document: {t}" for t in has if t not in text]
    if not bad and "--office" in argv:
        o = office(path)
        if o is None:
            print("note  LibreOffice is not installed: not opened in an office program")
        elif not o[0]:
            bad.append(o[1])
        else:
            norm = lambda s: " ".join(s.split())
            bad += [f"LibreOffice does not show: {t}" for t in has if norm(t) not in norm(o[1])]
            print(f"ok    LibreOffice opened it ({len(o[1])} characters of text)")
    for b in bad:
        print("FAIL  " + b)
    print(f"{'FAIL' if bad else 'ok'}    {path}: {len(data)} bytes")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
