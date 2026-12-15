"""Test card edits on a built (folder) pack in headless Chrome against an in-memory database (#97).

Usage: python3 -I run_cardedits.py <built.html>

Four passes: edit, revert and remote changes (cardedits.js), then a load with an edit already saved in meta/cardedits; then a card graded
in the draft (grading.js), and a load of a draft that carries a grading.
Prints every check; exits 1 on any FAIL or FATAL.
"""
import html
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent

def find_chrome():
    """The shared lookup in tests/browser.py: RB_CHROME, then Playwright's Chromium, then Google Chrome."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("rb_browser", Path(__file__).resolve().parent / "browser.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.find_chrome()


src = Path(sys.argv[1])
page = src.read_text(encoding="utf-8")
stub = (HERE / "runtime-stub.js").read_text(encoding="utf-8")
test = (HERE / "cardedits.js").read_text(encoding="utf-8")
at = page.index("const BAKED = ")
baked = json.loads(re.sub(r";\s*(//.*)?$", "", page[at + len("const BAKED = "):page.index("\n", at)]))
vul = {t["k"] for t in baked["pack"]["types"] if t.get("role") == "vulnerability"}
first = next(c for c in baked["cards"] if c["type"] not in vul and c.get("title"))
SAVED = {"meta/cardedits": {"updatedAt": "2026-12-07T00:00:00.000Z", "edits": {first["id"]: {"fields": {"title": "Edited before the reload"}, "baseHash": "older", "editedAt": "2026-12-07"}}}}
bad = 0
# Grading on a built pack: the evidence is read-only, so a card's grading is kept on the draft's elements (grading.js)
gtest = (HERE / "grading.js").read_text(encoding="utf-8")
gfirst = next(c for c in baked["cards"] if c["type"] not in vul and c.get("title") and "confidence" not in c and "reliability" not in c)
GRADED = {"meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}]},
          "drafts/main": {"name": "Draft 1", "sections": [{"id": "s1", "title": "One", "elements": [
              {"uid": "g1", "kind": "card", "ref": gfirst["id"], "text": "", "details": False, "grading": {"confidence": "moderate", "reliability": {"source": "D"}}}]}]}}
for name, case, seed, test in (("card edits", "edit", None, test), ("card edits after a reload", "reload", SAVED, test),
                               ("grading in the draft", "folder", None, gtest), ("grading in the draft after a reload", "folder-reload", GRADED, gtest)):
    pre = "<script>\n" + f"window.__CASE__ = {json.dumps(case)};\n" + ("window.__SEED__ = " + json.dumps(seed).replace('</', '<\\/') + ";\n" if seed else "") + stub + "\n</script>\n"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        f = Path(d) / "test.html"
        f.write_text(pre + page + "\n<script>\n" + test + "\n</script>\n", encoding="utf-8")
        r = subprocess.run([find_chrome(), "--headless=new", "--disable-gpu", "--no-sandbox", f"--user-data-dir={d}/profile",
                            "--virtual-time-budget=30000", "--dump-dom", f.as_uri()], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
    m = re.search(r'<pre id="__out">(.*?)</pre>', r.stdout, re.S)
    text = html.unescape(m.group(1)) if m else "FATAL no output from the page " + r.stderr[-400:]
    fails = [l for l in text.splitlines() if l.startswith("FAIL") or l.startswith("FATAL")]
    print(f"== {src.parent.parent.name} {name}: {text.count(chr(10) + 'ok ') + text.startswith('ok ')} ok, {len(fails)} failed")
    print(text if fails else "", end="\n" if fails else "")
    bad += len(fails)
sys.exit(1 if bad else 0)
