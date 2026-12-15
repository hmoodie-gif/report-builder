"""Check the plugin (plugin/): manifest, skills, commands, the bundled page and the quote checker.

Usage: python -I tests/test_plugin.py
Plain Python, no test framework. Prints each check; exits 1 on any FAIL. Runs `claude plugin validate` too when the
Claude Code CLI is on the PATH (skipped with a note otherwise).
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
PLUGIN = HERE / "plugin"
fails = []


def check(ok, what):
    print(("ok    " if ok else "FAIL  ") + what)
    if not ok:
        fails.append(what)


# manifest
try:
    man = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
except Exception as e:
    man = {}
    check(False, f"plugin.json parses ({e})")
check(man.get("name") == "report-builder", "plugin.json name is report-builder")
check(bool(re.fullmatch(r"\d+\.\d+\.\d+", str(man.get("version", "")))), "plugin.json version is x.y.z")
check(isinstance(man.get("description"), str) and 20 < len(man["description"]) <= 300, "plugin.json description is set (under 300 characters)")
check(isinstance(man.get("author"), dict) and man["author"].get("name") == "Threat Informed Advisory", "plugin.json author is Threat Informed Advisory")
check(man.get("license") == "Apache-2.0" and (PLUGIN / "LICENSE").read_text(encoding="utf-8") == (HERE / "LICENSE").read_text(encoding="utf-8"), "licence: Apache-2.0 and LICENSE equals the repo's")
check(str(man.get("repository", "")).startswith("https://github.com/"), "plugin.json repository is a GitHub URL")
readme = (PLUGIN / "README.md").read_text(encoding="utf-8")
words = len(re.sub(r"```.*?```", "", readme, flags=re.S).split())
check(words >= 40, f"README has at least 40 words outside code ({words})")
check(not (PLUGIN / "bin").exists(), "no top-level bin/ (chat and Cowork refuse a plugin with one)")
check(not any(p.name in (".DS_Store", "Thumbs.db", "desktop.ini", "__MACOSX", "__pycache__") for p in PLUGIN.rglob("*")), "no system or cache files in plugin/")


def front(path):
    t = path.read_text(encoding="utf-8")
    m = re.match(r"---\n(.*?)\n---\n", t, re.S)
    if not m:
        return None, t
    fm = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(":")
        fm[k.strip()] = v.strip().strip('"')
    return fm, t[m.end():]


# the repo is a plugin marketplace: people install from its GitHub link
mk = HERE / ".claude-plugin" / "marketplace.json"
mkt = json.loads(mk.read_text(encoding="utf-8")) if mk.exists() else {}
check([p.get("source") for p in mkt.get("plugins", []) if p.get("name") == "report-builder"] == ["./plugin"], "marketplace.json lists report-builder from ./plugin")

# skills
skills = sorted(p for p in (PLUGIN / "skills").iterdir() if p.is_dir())
check({p.name for p in skills} == {"make-builder", "load-evidence", "coach-section", "writing-craft", "title-ideas", "edit-draft", "install-desktop-app", "framework", "open-example", "open-report",
                                    "report-writing", "report-writing-orchestrator", "report-writing-review"}, "the thirteen skills are there")
for sk in skills:
    fm, body = front(sk / "SKILL.md")
    check(fm is not None and fm.get("name") == sk.name, f"{sk.name}: SKILL.md front matter names it")
    d = (fm or {}).get("description", "")
    check(40 <= len(d) <= 1024 and "Use when" in d, f"{sk.name}: description says when to use it (40 to 1024 characters, {len(d)})")
    check(len(body.splitlines()) < 500, f"{sk.name}: SKILL.md under 500 lines")
    check((sk / "evals.md").exists() and (sk / "evals.md").read_text(encoding="utf-8").count("\n|") >= 4, f"{sk.name}: evals.md lists prompts and expected writes")
    for ref in re.findall(r"`((?:references|scripts|assets)/[A-Za-z0-9_./-]+)`", body):
        check((sk / ref).exists(), f"{sk.name}: {ref} exists")
for cmd in ("new", "load-evidence", "edit", "install", "framework", "example"):
    p = PLUGIN / "commands" / f"{cmd}.md"
    fm, _ = front(p) if p.exists() else (None, "")
    check(bool(fm and fm.get("description")), f"command {cmd}: has a description")

# the bundled page is the last passing build, and every generated file is current
dist = HERE / "packs" / "base" / "dist"
built = dist / "stable.html" if (dist / "stable.html").exists() else dist / "report-builder.html"
page = PLUGIN / "skills" / "make-builder" / "assets" / "report-builder.html"
check(built.exists() and page.exists() and page.read_bytes() == built.read_bytes(), f"bundled page is byte-identical to {built.relative_to(HERE)}")
check(subprocess.run([sys.executable, "-I", str(HERE / "plugin_build.py"), "--check"], capture_output=True).returncode == 0, "plugin_build.py --check: generated files are current")
EXAMPLE = PLUGIN / "skills" / "open-example" / "assets" / "artex-example"
for p in PLUGIN.rglob("*"):
    if p.is_file() and p != page and p.parent != EXAMPLE and p.stat().st_size > 256 * 1024:
        check(False, f"{p.relative_to(PLUGIN)} is under 256 KiB (directory review limit)")
    if p.is_file() and p.stat().st_size > 5 * 1024 * 1024:
        check(False, f"{p.relative_to(PLUGIN)} is under 5 MiB (directory hard limit)")
if page.exists() and page.stat().st_size > 256 * 1024:
    print(f"note  the bundled page is {page.stat().st_size // 1024} KiB: over the directory's 256 KiB file limit, so a submission is held for a reviewer (not blocked)")

# the Artex example (open-example): the three files of one builder, the bundled-files meta, the seed, the full sources
ex_page = EXAMPLE / "index.html"
check(ex_page.exists() and 'name="rb-bundled"' in ex_page.read_text(encoding="utf-8"), "example page names its bundled files (rb-bundled meta)")
check(ex_page.exists() and re.sub(r"<title>.*?</title>\n<meta name=\"rb-bundled\"[^>]*>", "", ex_page.read_text(encoding="utf-8"), count=1, flags=re.S)
      == re.sub(r"<title>.*?</title>", "", page.read_text(encoding="utf-8"), count=1, flags=re.S), "example page is the bundled base page plus its title and meta, nothing else")
try:
    ex_pack = json.loads((EXAMPLE / "pack-data.json").read_text(encoding="utf-8"))
    ex_seed = json.loads((EXAMPLE / "seed-store.json").read_text(encoding="utf-8"))
except Exception as e:
    ex_pack, ex_seed = {}, {}
    check(False, f"example pack-data.json and seed-store.json parse ({e})")
ids = {c.get("id") for c in ex_pack.get("cards", [])}
check(len(ids) > 300, f"example evidence has its cards ({len(ids)})")
docs = ex_seed.get("docs", {})
check((ex_pack.get("pack", {}).get("style") or {}).get("language") == "en-AU", "example pack sets its own style (#69): TIA's report, Australian English")
# the chat skills write in the report's style (#69): reading-the-report.md says how, and each skill that writes for the report points to it
reading_md = (HERE / "plugin-src" / "reading-the-report.md").read_text(encoding="utf-8")
check("meta/style" in reading_md and "The report's style" in reading_md, "reading-the-report.md: reads meta/style and says how to apply it")
for name in ("coach-section", "writing-craft", "title-ideas", "edit-draft", "framework"):
    check("report's style" in (PLUGIN / "skills" / name / "SKILL.md").read_text(encoding="utf-8"), f"{name}: writes in the report's style")
check({"drafts/main", "meta/drafts", "meta/plan"} <= set(docs), "example seed holds the draft, the draft list and the plan")
listed = [d.get("id") for d in docs.get("meta/drafts", {}).get("drafts", [])]
check(listed == ["main"] and "drafts/main" in docs, f"example draft list holds only the report, Draft 5 ({listed})")
for did in listed:
    refs = [e.get("ref") for s in docs.get(f"drafts/{did}", {}).get("sections", []) for e in s.get("elements", []) if e.get("kind") == "card"]
    check(refs and all(r in ids for r in refs), f"every card example draft {did} places is in its evidence ({len(refs)})")
seed_text = json.dumps(docs, ensure_ascii=False)
check(not re.search(r"\b(Heath|Lina|hmoodie|Notes for Heath)\b|Ty to confirm", seed_text), "example draft and plan carry no reviewer names or notes")
srcs = PLUGIN / "skills" / "open-example" / "references" / "artex-sources"
check((srcs / "sources.csv").exists() and len(list((srcs / "sources").glob("*.md"))) >= 39, "example sources: sources.csv and the full text of each source")
with tempfile.TemporaryDirectory() as tmp:
    r = subprocess.run([sys.executable, "-I", str(PLUGIN / "skills" / "open-example" / "scripts" / "prepare_example.py"), str(Path(tmp) / "ex"), "AI <Frameworks> Demo"], capture_output=True, text=True)
    got = Path(tmp) / "ex"
    check(r.returncode == 0 and all((got / n).exists() for n in ("index.html", "pack-data.json", "seed-store.json")), "prepare_example.py writes the three files" + ("" if r.returncode == 0 else ": " + r.stderr))
    if r.returncode == 0:
        new = (got / "index.html").read_text(encoding="utf-8")
        check("<title>AI &lt;Frameworks&gt; Demo</title>" in new and re.sub(r"<title>[^<]*</title>", "", new, count=1) == re.sub(r"<title>[^<]*</title>", "", ex_page.read_text(encoding="utf-8"), count=1), "prepare_example.py changes only the title")
        check((got / "pack-data.json").read_bytes() == (EXAMPLE / "pack-data.json").read_bytes(), "prepare_example.py copies the evidence unchanged")

# prepare_page.py sets only the title
with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "p.html"
    r = subprocess.run([sys.executable, "-I", str(PLUGIN / "skills" / "make-builder" / "scripts" / "prepare_page.py"), "Water <Sector> Report", str(out)], capture_output=True, text=True)
    ok = r.returncode == 0 and out.exists()
    new = out.read_text(encoding="utf-8") if ok else ""
    check(ok and "<title>Water &lt;Sector&gt; Report</title>" in new, "prepare_page.py writes the escaped title")
    check(ok and re.sub(r"<title>[^<]*</title>", "", new, count=1) == re.sub(r"<title>[^<]*</title>", "", page.read_text(encoding="utf-8"), count=1), "prepare_page.py changes nothing but the title")

    # the quote checker: the builder's matching rule (lib/quote-match.js), held to the shared vectors; failures reported, never dropped
    import importlib.util
    spec = importlib.util.spec_from_file_location("check_quotes", HERE / "plugin-src" / "check_quotes.py")
    cq = importlib.util.module_from_spec(spec); spec.loader.exec_module(cq)
    vec = json.loads((HERE / "tests" / "quote-vectors.json").read_text(encoding="utf-8"))
    bad = [c["name"] for c in vec["cases"] if cq.check_quote(c["quote"], c["location"], c["source"]) != {"status": c["status"], "found_at": c["foundAt"]}]
    bad += ["normalise " + n["text"] for n in vec["normalise"] if cq.normalise(n["text"]) != n["expect"]]
    bad += ["split" for x in vec["split"] if list(cq.split_locations(x["text"])) != x["expect"]]
    check(not bad, "check_quotes.py passes the shared quote vectors" + (": " + ", ".join(bad) if bad else ""))
    # text built to make a careless marker rule slow: the same answer as the builder's rule, inside the time allowed
    import time
    tv, slow = vec["timing"], []
    for t in tv["cases"]:
        n = tv["chars"] - len(t["head"])
        text = t["head"] + (t["repeat"] * (n // len(t["repeat"]) + 1))[:n]
        t0 = time.perf_counter()
        keys, st = list(cq.split_locations(text)), cq.check_quote("words that are not in the text", "p. 1", text)["status"] if t.get("quote") else "not-found"
        ms = (time.perf_counter() - t0) * 1000
        if keys != t["expect"] or st != "not-found" or ms >= tv["ms"]:
            slow.append(f"{t['name']} ({keys} {st}, {ms:.0f} ms)")
    check(not slow, "check_quotes.py reads text built to slow the marker rule in good time" + (": " + ", ".join(slow) if slow else ""))
    src = Path(tmp) / "src.txt"
    src.write_text("Page one text.\fThe actor used the vendor’s  remote\naccess account in “three of four” cases.\fLast page.", encoding="utf-8")
    cards = Path(tmp) / "cards.json"
    cards.write_text(json.dumps([
        {"id": "F-01", "quote": "the vendor's remote access account", "loc": "p. 2"},
        {"id": "F-02", "quote": "the Vendor's remote-access account", "loc": "p. 2"},
        {"id": "F-03", "quote": "The actor used ... three of four", "loc": "p. 2"},
        {"id": "F-04", "quote": "the vendor's remote access account", "loc": "p. 3"},
        {"id": "F-05", "quote": "an invented sentence that is not there", "loc": "p. 2"},
        {"id": "F-06", "title": "no quote"},
        {"id": "F-07", "quote": "Page one text", "loc": "p. 1", "cites": [{"key": "other-2026", "loc": "p. 3", "quote": "Last page"}, {"key": "other-2026", "loc": "p. 9", "quote": "Last page"}, {"key": "other-2026", "loc": "p. 2"}]}]), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(HERE / "plugin-src" / "check_quotes.py"), "source", str(src), str(cards)], capture_output=True, text=True)
    out = json.loads(r.stdout) if r.stdout.strip().startswith("{") else {}
    got = [(x["id"], x["field"], x["status"]) for x in out.get("results", [])]
    check(r.returncode == 1 and got == [("F-01", "quote", "verified"), ("F-02", "quote", "verified"), ("F-03", "quote", "verified"), ("F-04", "quote", "elsewhere"),
                                       ("F-05", "quote", "not-found"), ("F-07", "quote", "verified"), ("F-07", "cites[0]", "verified"), ("F-07", "cites[1]", "elsewhere"), ("F-07", "cites[2]", "located")],
          "check_quotes source: headline and cites quotes checked at their locations, every one reported" + ("" if r.returncode == 1 else ": " + r.stdout[:400] + r.stderr[:400]))
    check("p. 2" in next((x["note"] for x in out.get("results", []) if x["id"] == "F-04"), ""), "check_quotes source: the wrong page names where the quote is")
    sd = Path(tmp) / "srcs"; sd.mkdir()
    (sd / "other-2026.md").write_text("brief: Last page\n<!-- BEGIN SOURCE TEXT -->\n<!-- page: 3 -->\nLast page.\n", encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(HERE / "plugin-src" / "check_quotes.py"), "sources", str(sd), str(cards)], capture_output=True, text=True)
    out = json.loads(r.stdout) if r.stdout.strip().startswith("{") else {}
    f7 = [(x["field"], x["status"]) for x in out.get("results", []) if x["id"] == "F-07"]
    check(f7 == [("quote", "no-text"), ("cites[0]", "verified"), ("cites[1]", "elsewhere"), ("cites[2]", "no-marker")], f"check_quotes sources: each entry against its own source's text, the brief above BEGIN SOURCE TEXT left out ({f7})")
    r = subprocess.run([sys.executable, "-I", str(HERE / "plugin-src" / "check_quotes.py"), "sources", str(sd), str(cards), "--key", "other-2026"], capture_output=True, text=True)
    out = json.loads(r.stdout) if r.stdout.strip().startswith("{") else {}
    check([x["field"] for x in out.get("results", []) if x["id"] == "F-07"] == ["quote", "cites[0]", "cites[1]", "cites[2]"] and not [x for x in out.get("results", []) if x["key"] not in ("other-2026", "")], "check_quotes --key: only that source's entries (and a headline quote that names no source)")
    para = Path(tmp) / "para.txt"
    para.write_text('TIA saw it: the actor "used the vendor’s remote access account" twice, and "logged in from abroad every night".', encoding="utf-8")
    cards.write_text(json.dumps([{"id": "F-02", "quote": "The actor used the vendor's remote access account in three of four cases."}]), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(HERE / "plugin-src" / "check_quotes.py"), "paragraph", str(para), str(cards)], capture_output=True, text=True)
    ch = json.loads(r.stdout)["checks"] if r.stdout.strip().startswith("{") else []
    check(r.returncode == 1 and [c["verbatim"] for c in ch] == [True, False] and ch[0].get("card") == "F-02", "check_quotes paragraph: a matching quote names its card, a failing one is kept")

# claude plugin validate, where the CLI is installed
claude = shutil.which("claude")
if claude:
    r = subprocess.run([claude, "plugin", "validate", str(PLUGIN)], capture_output=True, text=True)
    check(r.returncode == 0, "claude plugin validate passes" + ("" if r.returncode == 0 else ":\n" + r.stdout + r.stderr))
else:
    print("note  claude plugin validate skipped: the Claude Code CLI is not on the PATH")

print("\n" + (f"{len(fails)} FAILED" if fails else "plugin: all checks passed"))
sys.exit(1 if fails else 0)
