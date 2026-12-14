"""Test the base template (a runtime pack) in headless Chrome against an in-memory database.

Usage: python3 -I run_runtime.py [built.html]     (default: packs/base/dist/report-builder.html)

Every pass is listed in PASSES. sources.js: the Sources register (#44). quotecheck.js: the quote check (#45). csv.js: Import a spreadsheet (#52), the parser, mapping, preview, re-import and the Artex evidence CSVs, also through a host frame. style.js: the report's style (#69) read by every prompt, the dates and the header mark. schema.js: the published contract (#51), every parity fixture through rtCard, rtTable, rtManifest and sanitize. formats.js: format versions (#50), every stored kind saved back from tests/fixtures/formats/store, newer documents read-only, a test-only migration. plan-suggestions.js: Claude's suggestions for the plan (#109). claude-edits.js: the Claude edits tab, the Claude edit setting, the edit record and automatic Snapshots. plan.js and plan-draft.js: the Framework tab (Why, Sections, Flow, Review; starting the draft, Markdown, suggestions). runtime.js: an empty builder driven through the Evidence dialog, and a builder whose database already
holds evidence, a draft and some unsafe documents. saves.js (engine save paths, the same for every pack): oversize
drafts, failed writes, reloads with unsaved edits, canvas moves; and a draft list that arrives late. host.js (with host-stub.js, a fake window.__rbHost): links, theme, the compact view,
flush and the host's recovery copy, and a host that offers none of them. shell.js: the first-run screen, no Claude tab, the focus document,
Install as app and the folder backup against a fake desktop namespace. bundle.js (served over HTTP with pack-data.json and
seed-store.json beside the page): bundled evidence under the database's own, the seed written once, broken files ignored.
Prints every check; exits 1 on any FAIL or FATAL.
"""
import html
import json
import os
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

src = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "packs" / "base" / "dist" / "report-builder.html"
SEED = {
    "pack/manifest": {"title": "Seeded builder", "jira": {"key": "ABC-12", "url": "https://example.test/browse/ABC-12"},
                      "types": [{"k": "incident", "label": "Incident", "colour": "#F86F84", "tint": True}, {"k": "finding", "label": "Finding", "colour": "#FB923C"},
                                {"k": "source", "label": "Source", "colour": "#B985FF"}, {"k": "x}body{display:none", "label": "Bad", "colour": "#000000"},
                                {"k": "y", "label": "Bad colour", "colour": "red;background:url(https://example.test)"}],
                      "tabs": [{"id": "inc", "label": "Incidents", "tables": ["incidents", "missing"]}], "idPattern": "(", "frameworkExpand": "^report shape"},
    "cards/F-01": {"type": "finding", "title": "A finding", "ord": 2, "quote": "Quoted.", "source": "Src",
                   "links": [{"url": "javascript:alert(1)", "label": "x"}, {"url": "https://example.test/a", "label": "ok"}], "facts": [["When", "2026", "javascript:alert(1)"]]},
    "cards/INC-1": {"type": "incident", "title": "An incident", "ord": 3},
    "cards/S-02": {"type": "source", "title": "A source", "ord": 1},
    "cards/X-9": {"type": "x}body{display:none", "title": "Uses a refused type"},
    "cards/bad type": {"type": "nope", "title": "Unknown type"},
    "cards/N-1": {"type": "finding", "title": ""},
    "cards/N-2": {"type": "finding"},
    "tables/incidents": {"columns": [{"label": "Date"}, {"label": "What"}],
                         "rows": [{"cells": ["2026-01-02", {"t": "Thing", "link": "javascript:alert(1)"}], "open": "INC-1"}, {"cells": ["short row"]}]},
    "drafts/main": {"sections": [{"id": "s1", "title": "One", "elements": [{"uid": "a1", "kind": "card", "ref": "F-01", "text": "", "details": True}, {"uid": "a2", "kind": "card", "ref": "OLD-7", "text": "kept text"}]}]},
}
page = src.read_text(encoding="utf-8")
stub = (HERE / "runtime-stub.js").read_text(encoding="utf-8")
host_stub = (HERE / "host-stub.js").read_text(encoding="utf-8")
LIST = {"meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-two", "name": "Two"}, {"id": "d-three", "name": "Three"}]},
        "drafts/main": {"sections": []}, "drafts/d-two": {"sections": []}, "drafts/d-three": {"sections": []}}
FW_MD = """# Report framework: test

**The report in one sentence:** Getting into OT took no OT-specific exploit.

## Why we did this research

Our stance: you do not need to know who is coming.

## Reader and the decision they face

- **Reader:** OT security lead at a utility
- **Decision:** Which steps to test first.

## Report shape

### 1. Edge devices are the way in

- **Claim:** Eleven incidents started at the edge.
- **Evidence:** F-01, INC-1
- **Reader takeaway:** Your edge inventory is your first OT control.

### 2. The pivot uses paths the business built

- **Claim:** Sixteen incidents crossed over remote access.
- **Ask:** Run one test.
"""
PLAN = {"pack/manifest": {"title": "Plan builder", "types": [{"k": "incident", "label": "Incident", "colour": "#F86F84"}, {"k": "finding", "label": "Finding", "colour": "#FB923C"},
                                                               {"k": "source", "label": "Source", "colour": "#B985FF"}], "frameworkExpand": "^report shape"},
        "cards/F-01": {"type": "finding", "title": "Edge devices first", "ord": 1}, "cards/INC-1": {"type": "incident", "title": "An incident at the edge", "ord": 2},
        "cards/S-02": {"type": "source", "title": "A source that disagrees", "ord": 3},
        "meta/framework": {"md": FW_MD, "base": None, "updatedAt": "2026-12-01T00:00:00.000Z"}}
# The Claude edits tab (#115, #116): a pending suggestion, one with its own entry, an accepted one, a direct edit with why and its Snapshot,
# another draft's entry, and 19 automatic Snapshots plus a named one (so the 20 cap is crossed during the test)
CK_SNAP = {"name": "Draft 1", "sections": [{"id": "s1", "title": "Edge", "elements": [{"uid": "n1", "kind": "note", "text": "Old text."}]},
                                          {"id": "s2", "title": "Pivot", "elements": [{"uid": "n2", "kind": "note", "text": "The pivot."}]}]}
CK_SEED = {
    "pack/manifest": {"title": "Edits builder", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C"}, {"k": "incident", "label": "Incident", "colour": "#F86F84"}]},
    "cards/F-01": {"type": "finding", "title": "Edge devices first", "ord": 1}, "cards/F-02": {"type": "finding", "title": "Remote access re-used", "ord": 2},
    "cards/INC-1": {"type": "incident", "title": "An incident", "ord": 3},
    "meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-two", "name": "Two"}]},
    "drafts/main": {"name": "Draft 1", "sections": [{"id": "s1", "title": "Edge", "elements": [{"uid": "n1", "kind": "note", "text": "Edge devices were the way in."}, {"uid": "c1", "kind": "card", "ref": "F-01", "text": ""}]},
                                                    {"id": "s2", "title": "Pivot", "elements": [{"uid": "n2", "kind": "note", "text": "The pivot."}]}]},
    "drafts/d-two": {"sections": []},
    "suggestions/sg-aaaa000001": {"v": 1, "draft": "main", "section": "s1", "change": "add_paragraph", "text": "Edge devices came first.", "uses": ["F-01"], "checks": [],
                                  "reason": "The section has no paragraph that uses its evidence.", "by": "Claude", "createdAt": "2026-12-07T02:00:00.000Z"},
    "suggestions/sg-aaaa000002": {"v": 1, "draft": "main", "section": "s2", "change": "add_card", "card": "F-02", "reason": "Backs the pivot claim.", "by": "Claude", "createdAt": "2026-12-07T01:00:00.000Z"},
    "claudeEdits/ce-00000000a5": {"v": 1, "draft": "main", "kind": "suggestion", "state": "suggested", "at": "2026-12-07T01:00:00.000Z", "by": "Claude",
                                  "why": {"reason": "Backs the pivot claim.", "request": "", "relies": ["F-02"]}, "snapshot": None, "suggestion": "sg-aaaa000002",
                                  "sections": [{"id": "s2", "title": "Pivot", "before": {"paras": [], "cards": []}, "after": {"paras": [], "cards": ["F-02"]}}]},
    "claudeEdits/ce-00000000a2": {"v": 1, "draft": "main", "kind": "suggestion", "state": "accepted", "at": "2026-12-05T00:00:00.000Z", "by": "Claude",
                                  "why": {"reason": "<img src=x onerror=alert(1)>", "request": "", "relies": []}, "snapshot": None, "suggestion": "sg-aaaa000009",
                                  "sections": [{"id": "s2", "title": "Pivot", "before": {"paras": [], "cards": []}, "after": {"paras": [], "cards": ["INC-1"]}}]},
    "claudeEdits/ce-00000000a3": {"v": 1, "draft": "main", "kind": "direct", "state": "applied", "at": "2026-12-06T10:00:00.000Z", "by": "Claude",
                                  "why": {"reason": "Lead with the evidence first.", "request": "tighten the opening", "relies": ["F-01"]}, "snapshot": "main~1", "suggestion": None,
                                  "sections": [{"id": "s1", "title": "Edge", "before": {"paras": ["Old text."], "cards": []}, "after": {"paras": ["Edge devices were the way in."], "cards": ["F-01"]}},
                                               {"id": "s3", "title": "New section", "before": None, "after": {"paras": ["Added."], "cards": []}}]},
    "claudeEdits/ce-00000000a4": {"v": 1, "draft": "d-two", "kind": "direct", "state": "applied", "at": "2026-12-04T00:00:00.000Z", "by": "Claude",
                                  "why": {"reason": "Other draft.", "request": "", "relies": []}, "snapshot": None, "suggestion": None, "sections": []},
    "claudeEdits/bad id!": {"v": 1, "draft": "main", "kind": "direct"},
    "snapshotIndex/main": {"v": 1, "list": [{"n": n, "name": "Before Claude's edit", "at": "2026-12-06T09:59:00.000Z", "auto": True} for n in range(1, 20)] + [{"n": 30, "name": "Kept by name", "at": "2026-12-01T00:00:00.000Z", "auto": False}]},
    **{f"snapshots/main~{n}": {"v": 1, "name": "Before Claude's edit", "at": "2026-12-06T09:59:00.000Z", "auto": True, "draft": CK_SNAP, "canvas": None} for n in range(1, 20)},
    "snapshots/main~30": {"v": 1, "name": "Kept by name", "at": "2026-12-01T00:00:00.000Z", "auto": False, "draft": CK_SNAP, "canvas": None},
}
# The report's style (#69): the PLAN seed, one Claude edits entry (a date the page shows), and a recording sample host
STYLE = {**PLAN, "claudeEdits/ce-0000000001": {"v": 1, "draft": "main", "kind": "direct", "state": "applied", "at": "2026-12-06T10:00:00.000Z", "by": "Claude",
                                               "why": {"reason": "A date to show.", "request": "", "relies": []}, "snapshot": None, "suggestion": None, "sections": []}}
# A host frame (spec #31): the page behind a fake window.__rbHost (host-stub.js) instead of the artifact runtime
HOST_FULL = {"display": {"mode": "inline", "available": ["inline", "fullscreen"], "theme": "light"}, "links": True, "context": True, "recover": True, "has": True}
HOST_REFUSE = {"display": {"mode": "inline", "available": ["inline", "fullscreen"]}, "refuseFull": True}
HOST_RECOVER = {"recover": {"rb-base": {"v": 1, "at": "2026-12-01T00:00:00.000Z", "keys": {
    "rb-base-dirty-v1:draft:main": json.dumps({"base": "2026-12-01T00:00:00.000Z", "at": "2026-12-01T00:00:00.000Z"}),
    "rb-base-v1": json.dumps({"sections": [{"id": "s9", "title": "Recovered edit", "elements": []}]})}}}}
SAVED = {"meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}]}, "drafts/main": {"sections": [], "updatedAt": "2026-12-01T00:00:00.000Z"}}
host = lambda case, cfg: f"window.__CASE__ = {json.dumps(case)}; window.__HOST__ = {json.dumps(cfg)};\n"
# Bundled evidence (contract 5, #118): pack-data.json and seed-store.json beside the page, served over HTTP so the page can fetch them
B_TYPES = [{"k": "finding", "label": "Finding", "colour": "#FB923C"}, {"k": "incident", "label": "Incident", "colour": "#F86F84"}, {"k": "many", "label": "Many", "colour": "#5AA6FF"}]
B_PACK = {"built": "2026-12-07", "pack": {"id": "ignored", "storage": "ignored", "title": "File title", "pageTitle": "File page title", "subtitle": "From the file", "types": B_TYPES,
                                          "tabs": [{"id": "refs", "label": "Refs", "tables": ["refs"]}], "idPattern": "\\b[A-Z]-\\d{2}\\b",
                                          "attack": {"server": "host:attack", "version": "v20.0", "domain": "both", "label": "ATT&CK v20.0"}},
          "cards": [{"id": "B-01", "type": "finding", "title": "Bundled one", "links": [{"url": "javascript:alert(1)", "label": "x"}]},
                    {"id": "B-02", "type": "finding", "title": "Bundled two"},
                    {"id": "B-03", "type": "incident", "title": "<img src=x onerror=alert(1)> in a title"},
                    {"id": "ackermann F1", "type": "finding", "title": "An id with a space"}]
                   + [{"id": f"M-{i:02d}", "type": "many", "title": f"Many {i}"} for i in range(1, 81)],
          "tables": {"refs": {"search": "Search rows", "columns": [{"label": "What"}, {"label": "Link"}],
                              "rows": [{"cells": [f"row {i}", {"t": "x", "link": "javascript:alert(1)"}]} for i in range(1000)]}}}
B_SEED = {"v": 1, "docs": {"meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-seed", "name": "Seeded draft"}]},
                           "drafts/d-seed": {"name": "Seeded draft", "sections": [{"id": "s1", "title": "Seeded section", "elements": [{"uid": "e1", "kind": "card", "ref": "B-01", "text": ""}]}]},
                           "drafts/main": {"sections": [{"id": "s1", "title": "From the seed", "elements": []}]},
                           "data/users/x": {"no": True}, "other/thing": {"no": True}}}
B_DB = {"pack/manifest": {"title": "Database title"}, "cards/B-02": {"type": "finding", "title": "Changed in the database", "ord": 2},
        "cards/D-01": {"type": "incident", "title": "Only in the database", "ord": 5000},
        "drafts/main": {"sections": [{"id": "s1", "title": "Already here", "elements": []}]}}
B_FILES = {"pack-data.json": json.dumps(B_PACK), "seed-store.json": json.dumps(B_SEED)}
case = lambda c: f"window.__CASE__ = {json.dumps(c)};\n"
# Format versions (#50): one saved document of every kind (tests/fixtures/formats/store, as the builder saved them before versions),
# documents from a newer builder, and a test-only drafts/* migration from 1 to 2
FX_DIR = HERE / "fixtures" / "formats" / "store"
FIXTURES = {f.relative_to(FX_DIR).with_suffix("").as_posix(): json.loads(f.read_text(encoding="utf-8")) for f in sorted(FX_DIR.rglob("*.json"))}
NEWER = {"pack/manifest": FIXTURES["pack/manifest"], "cards/F-01": FIXTURES["cards/F-01"],
         "cards/N-9": {"v": 4, "id": "N-9", "type": "finding", "title": "A card from the future"},
         "meta/drafts": {"v": 7, "drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-exec", "name": "Exec"}, {"id": "d-three", "name": "Three"}]},
         "drafts/main": {"v": 99, "name": "Draft 1", "sections": [{"id": "s1", "title": "From the future", "elements": [], "newThing": True}], "updatedAt": "2027-01-01T00:00:00.000Z"},
         "drafts/d-exec": {"sections": [{"id": "s1", "title": "Exec", "elements": []}]}, "drafts/d-three": {"sections": []},
         "canvases/d-three": {"v": 5, "items": [], "updatedAt": "2027-01-01T00:00:00.000Z"},
         "meta/plan": {"v": 3, "why": {"kj": "From the future"}, "sections": [], "updatedAt": "2027-01-01T00:00:00.000Z"}}
MIGRATE = {"meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-two", "name": "Two"}]},
           "drafts/main": {"sections": [{"id": "s1", "title": "One", "elements": []}]}, "drafts/d-two": {"v": 2, "sections": [{"id": "s1", "title": "Two", "elements": []}]}}
MIGRATION = ("window.__MIGRATED__ = 0; window.__RB_FORMAT_TEST__ = {'drafts/*': [d => { window.__MIGRATED__++; "
             "return {...d, sections: (d.sections || []).map(s => ({...s, title: s.title + ' (v2)'}))}; }]};\n")


def serve(folder):
    """A static server for one pass's folder, on a free local port. Returns (server, base URL)."""
    import functools
    import http.server
    import threading

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=folder))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


# the Builder artifact shell (#111, #114, #117): shell.js, with a fake desktop namespace in runtime-stub.js when one is given
shell = lambda case, desk=None: f"window.__CASE__ = {json.dumps(case)};" + (f" window.__DESKTOP__ = {json.dumps(desk)};" if desk else "") + "\n"
bad = 0
FLOW = "window.__RB_FLOW__ = true;\n"  # Flow is on the backlog (hidden by default); its tests switch it on
PASSES = [(n, sd, sc, ex, None) for n, sd, sc, ex in (("framework plan", PLAN, "plan.js", FLOW), ("framework to draft and Markdown", PLAN, "plan-draft.js", FLOW + f"window.FW_MD_FOLDER = {json.dumps(FW_MD)};\n"), ("empty builder", None, "runtime.js", ""), ("seeded builder", SEED, "runtime.js", ""), ("claude edits", CK_SEED, "claude-edits.js", ""), ("plan suggestions", PLAN, "plan-suggestions.js", ""), ("style", STYLE, "style.js", "window.__SAMPLE__ = {json: {}};\n"), ("save paths", None, "saves.js", ""),
                                  ("slow draft list", LIST, "saves.js", 'window.__CASE__ = "slowmeta"; window.__DELAY__ = {"meta/drafts": 6000};\n'),
                                  ("host frame", None, "host.js", host("frame", HOST_FULL)), ("host refuses full screen", None, "host.js", host("refuse", HOST_REFUSE)),
                                  ("host recovery copy", SAVED, "host.js", host("recover", HOST_RECOVER)), ("host without the new ops", None, "host.js", host("none", {})),
                                  ("first run", None, "shell.js", shell("firstrun")), ("first run hidden", None, "shell.js", shell("firstrun-hide")),
                                  ("first run with a title", {"pack/manifest": {"title": "Titled builder"}}, "shell.js", shell("titled")),
                                  ("first run with a card", {"cards/F-01": {"type": "finding", "title": "A finding"}}, "shell.js", shell("carded")),
                                  ("first run with a draft", {"drafts/main": {"sections": [{"id": "s1", "title": "One", "elements": []}]}}, "shell.js", shell("drafted")),
                                  ("install as app", None, "shell.js", shell("install", {"install": "available"})),
                                  ("folder backup", None, "shell.js", shell("backup", {"install": "installed", "fs": True, "perm": "granted"})),
                                  ("folder backup, access denied", None, "shell.js", shell("denied", {"fs": True, "perm": "denied"})),
                                  ("folder backup, access not asked yet", None, "shell.js", shell("prompt", {"fs": True, "perm": "prompt"})),
                                  # How to use (#164): opens by itself on a builder's first open, then not again
                                  ("how to use", None, "howto-tab.js", 'window.__CASE__ = "first";\n'),
                                  ("how to use, second open", None, "howto-tab.js", 'window.__CASE__ = "second"; try { localStorage.setItem("rb-base-howto-seen-v1", "1"); } catch (e) {}\n'))]
PASSES += [("format versions: every kind saved back", FIXTURES, "formats.js", case("fixtures"), None),
           ("format versions: newer documents", NEWER, "formats.js", case("newer"), None),
           ("format versions: a test migration", MIGRATE, "formats.js", case("migrate") + MIGRATION, None)]
PASSES += [("bundled evidence", B_DB, "bundle.js", case("bundle"), B_FILES),
           ("bundled evidence, already seeded", {**B_DB, "meta/seeded": {"v": 1, "at": "2026-12-01T00:00:00.000Z"}}, "bundle.js", case("seeded"), B_FILES),
           ("bundled evidence, broken files", {"cards/D-01": {"type": "incident", "title": "Only in the database"}}, "bundle.js", case("broken"), {"pack-data.json": "{not json", "seed-store.json": "["}),
           # the files are there but the page does not name them (a builder published from the plugin's single page): not fetched
           ("bundled evidence, files not named by the page", {"cards/D-01": {"type": "incident", "title": "Only in the database"}}, "bundle.js", case("broken"), {**B_FILES, "__unnamed__": ""})]
# The published contract (#51): every case in tests/fixtures/schema/ through the page's own readers (schema.js)
import importlib.util as _ilu
_ts = _ilu.spec_from_file_location("rb_test_schema", HERE / "test_schema.py"); _tsm = _ilu.module_from_spec(_ts); _ts.loader.exec_module(_tsm)
PARITY = ("window.__PARITY__ = " + json.dumps(_tsm.load_fixtures()) + ";\nwindow.__REASONS__ = "
          + (HERE.parent / "schema" / "reasons.json").read_text(encoding="utf-8") + ";\n").replace("</", "<\\/")
PASSES.append(("schema parity", None, "schema.js", PARITY, None))
# The Sources register (#44): sources/<citekey> and sourcetext/<citekey>
S_TYPES = {"pack/manifest": {"title": "Sources builder", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C"}]}}
S_ADD = {**S_TYPES, "cards/F-01": {"type": "finding", "title": "Pre-positioning", "ord": 1, "quote": "The actors used living off the land techniques.", "loc": "p. 2", "citation": "[cisa-volt-2024, p. 2]"},
         "cards/F-02": {"type": "finding", "title": "Cited by its source field", "ord": 2, "source": "cisa-volt-2024", "loc": "p. 1"},
         "cards/F-03": {"type": "finding", "title": "Cites nothing in the register", "ord": 3, "citation": "[other-2020, p. 1]"},
         # many to many: three sources through citation, cquote and cites, with hostile cites entries the page must drop or clean
         "cards/F-04": {"type": "finding", "title": "Three sources", "ord": 4, "quote": "The actors used living off the land techniques.", "loc": "p. 2",
                        "citation": "[cisa-volt-2024, p. 2]; [mandiant-apt-2023, §2]", "cquote": "We saw no such activity.", "cloc": "§4", "cquoteFooter": "[mandiant-apt-2023, §4]",
                        "cites": [{"key": "dragos-yir-2025", "loc": "p. 7", "quote": "Volt Typhoon targets utilities.", "role": "context", "eid": "E-1"},
                                  {"key": "<img src=x onerror=window.__pwned=3>", "loc": "p. 1"}, {"key": "no-location-2024", "loc": "somewhere"}, {"key": "no-loc-2024"},
                                  {"key": "cisa-volt-2024", "loc": "p. 9", "role": "bogus", "quote": 5, "eid": "<b>"}, "a string", None, [1, 2],
                                  {"key": "cisa-volt-2024", "loc": "p. 2", "quote": "The actors used living off the land techniques."}]},
         "cards/F-05": {"type": "finding", "title": "Cited only through cites", "ord": 5,
                        "cites": [{"key": "mandiant-apt-2023", "loc": "§3", "quote": "A second quote.", "role": "qualifies"}, {"key": "mandiant-apt-2023", "loc": "§5"}]}}
S_SEED = {**S_TYPES, "cards/F-01": {"type": "finding", "title": "A finding", "citation": "[good-src, §1]"},
          "cards/F-02": {"type": "finding", "title": "Two sources, from a fresh load", "cites": [{"key": "good-src", "loc": "§2", "quote": "Some text"}, {"key": "chunked-src", "loc": "p. 2", "role": "contradicts"}]},
          "sources/evil-src": {"v": 1, "key": "evil-src", "title": "<img src=x onerror=window.__pwned=1>", "publisher": "<script>window.__pwned=2</script>", "url": "javascript:alert(1)", "kind": "bogus"},
          "sources/x": {"v": 1, "key": "x", "title": "Too short a citekey"},
          "sources/good-src": {"v": 1, "key": "good-src", "title": "A good source", "publisher": "CISA", "date": "2024", "kind": "web", "text": {"chunks": 1, "chars": 9}},
          "sourcetext/good-src": {"v": 1, "text": "Some text", "chunk": 1, "of": 1},
          "sources/chunked-src": {"v": 1, "key": "chunked-src", "title": "In two chunks", "kind": "pdf"},
          "sourcetext/chunked-src": {"v": 1, "text": "AAA", "chunk": 1, "of": 2}, "sourcetext/chunked-src~2": {"v": 1, "text": "<!-- page: 2 -->\nBBB", "chunk": 2, "of": 2},
          "sources/broken-src": {"v": 1, "key": "broken-src", "title": "A chunk is missing", "kind": "pdf"},
          "sourcetext/broken-src": {"v": 1, "text": "AAA", "chunk": 1, "of": 3}, "sourcetext/broken-src~2": {"v": 1, "text": "BBB", "chunk": 2, "of": 3}}
PASSES += [("sources register", S_ADD, "sources.js", case("add"), None), ("sources register, seeded", S_SEED, "sources.js", case("seeded"), None)]
# The quote check (#45): badges, the details list, Check quotes, and nothing written
Q_TEXT = "<!-- page: 1 -->\nCover.\n<!-- page: 2 -->\nThe actor’s loader — “built in Go” — reached 40 hosts.\n<!-- page: 3 -->\nThe operators moved to\nnew infrastructure in March.\n"
Q_SEED = {**S_TYPES, "sources/acme-report-2026": {"v": 1, "key": "acme-report-2026", "title": "Acme threat report", "kind": "pdf"},
          "sourcetext/acme-report-2026": {"v": 1, "text": Q_TEXT, "chunk": 1, "of": 1},
          "sources/notext-2026": {"v": 1, "key": "notext-2026", "title": "Held on paper only", "kind": "manual"},
          "cards/V-01": {"type": "finding", "title": "Verified", "ord": 1, "quote": "The actor's loader - \"built in Go\" - reached 40 hosts.", "loc": "p. 2", "citation": "[acme-report-2026, p. 2]"},
          "cards/E-01": {"type": "finding", "title": "On another page", "ord": 2, "quote": "moved to new infrastructure", "loc": "p. 2", "citation": "[acme-report-2026, p. 2]"},
          "cards/N-01": {"type": "finding", "title": "Not in the source", "ord": 3, "quote": "The actor deployed a wiper.", "loc": "p. 2", "citation": "[acme-report-2026, p. 2]"},
          "cards/M-01": {"type": "finding", "title": "Several cites", "ord": 4, "cites": [{"key": "acme-report-2026", "loc": "p. 2", "quote": "reached 40 hosts"},
                         {"key": "acme-report-2026", "loc": "p. 3", "quote": "The operators moved ... in March", "role": "contradicts"}, {"key": "acme-report-2026", "loc": "pp. 2-3", "quote": "40 hosts. The operators"}]},
          "cards/T-01": {"type": "finding", "title": "No text", "ord": 5, "quote": "Anything at all.", "loc": "p. 1", "citation": "[notext-2026, p. 1]"},
          "cards/L-01": {"type": "finding", "title": "A location only", "ord": 6, "citation": "[acme-report-2026, p. 1]"},
          "cards/Z-01": {"type": "finding", "title": "Cites nothing", "ord": 7, "body": "Our own point."},
          "drafts/main": {"sections": [{"id": "s1", "title": "One", "elements": [{"uid": "a1", "kind": "card", "ref": "N-01", "text": ""}]}]}}
PASSES += [("quote check", Q_SEED, "quotecheck.js", "", None)]
# The references list and the pre-export check (#46): three sources; main cites two (a third only on a supporting card), d-two holds every problem, d-three cites nothing
R_SEED = {**S_TYPES, "meta/settings": {"v": 1, "claudeEdits": "direct"},
          "sources/alpha-src-2024": {"v": 1, "key": "alpha-src-2024", "title": "Alpha & friends", "publisher": "Alpha Inc", "date": "2024", "kind": "web"},
          "sources/beta-src-2023": {"v": 1, "key": "beta-src-2023", "title": "Beta notes", "publisher": "Beta", "kind": "pdf"},
          "sources/gamma-src-2022": {"v": 1, "key": "gamma-src-2022", "title": "Gamma report", "publisher": "Gamma Labs", "date": "2022-05-01", "url": "https://gamma.test/report", "accessed": "2026-12-01", "kind": "web"},
          "cards/F-01": {"type": "finding", "title": "Cites gamma", "ord": 1, "quote": "Gamma saw it.", "loc": "p. 4", "citation": "[gamma-src-2022, p. 4]"},
          "cards/F-02": {"type": "finding", "title": "Cites beta, only supporting", "ord": 2, "cites": [{"key": "beta-src-2023", "loc": "p. 1"}]},
          "cards/F-03": {"type": "finding", "title": "No source at all", "ord": 3, "quote": "Unsourced words."},
          "cards/F-04": {"type": "finding", "title": "Source and location only", "ord": 4, "source": "beta-src-2023", "loc": "p. 9"},
          "cards/F-05": {"type": "finding", "title": "Cites a ghost", "ord": 5, "cites": [{"key": "ghost-2020", "loc": "p. 1"}]},
          "meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}, {"id": "d-two", "name": "Problems"}, {"id": "d-three", "name": "Plain"}]},
          "drafts/main": {"name": "Draft 1", "sections": [
              {"id": "s1", "title": "First", "elements": [{"uid": "m1", "kind": "card", "ref": "F-01", "text": "", "details": True}]},
              {"id": "s2", "title": "Second", "elements": [{"uid": "m2", "kind": "note", "text": "As Alpha found [alpha-src-2024, §2]."},
                                                           {"uid": "m3", "kind": "card", "ref": "F-02", "text": "", "details": False},
                                                           {"uid": "m4", "kind": "card", "ref": "F-03", "text": "", "details": False},
                                                           {"uid": "m5", "kind": "card", "ref": "F-04", "text": "", "details": False}]}]},
          "drafts/d-two": {"name": "Problems", "sections": [
              {"id": "t1", "title": "Problems", "elements": [{"uid": "p1", "kind": "note", "text": "Bad [nobody-2024, p. 3] and [alpha-src-2024] here."},
                                                             {"uid": "p2", "kind": "card", "ref": "F-05", "text": "Ghost text.", "details": False}]},
              {"id": "t2", "title": "Old style", "elements": [{"uid": "p3", "kind": "note", "text": "An old draft cited [M-03] like this, and [F-04] too."}]}]},
          "drafts/d-three": {"name": "Plain", "sections": [{"id": "u1", "title": "Plain", "elements": [{"uid": "q1", "kind": "note", "text": "No citations here."}]}]}}
PASSES += [("references and pre-export check", R_SEED, "references.js", "", None)]
# Blueprints and the publication export: three cards, one draft; first use order F-01, F-02, A-01
BP_SEED = {"pack/manifest": {"title": "Blueprint report", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C"}]},
           "cards/F-01": {"type": "finding", "title": "Edge first", "ord": 1, "source": "Vendor A advisory", "loc": "p. 2", "citation": "[vendora-adv-2026, p. 2]", "links": [{"url": "https://vendor-a.test/adv"}]},
           "cards/F-02": {"type": "finding", "title": "Only a source", "ord": 2, "source": "Vendor B blog"},
           "cards/A-01": {"type": "finding", "title": "Our view", "ord": 3},
           "meta/drafts": {"drafts": [{"id": "main", "name": "Draft 1"}]},
           "drafts/main": {"name": "Draft 1", "sections": [{"id": "s1", "title": "Edge", "elements": [
               {"uid": "b1", "kind": "card", "ref": "F-01", "text": "", "details": True},
               {"uid": "b2", "kind": "note", "text": "Seen at 203.0.113.9 last week.", "uses": ["F-02", "A-01"]}]}]}}
PASSES += [("blueprints and publication export", BP_SEED, "blueprints.js", "", None)]
# Import a spreadsheet (#52): a builder with two types, a filter, a card and a source; the Artex example's evidence CSVs as real input
import csv as _csv
CSV_SEED = {"pack/manifest": {"title": "CSV builder", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C"}, {"k": "incident", "label": "Incident", "colour": "#F86F84"}],
                              "filters": [{"id": "theme", "field": "theme", "label": "Theme"}]},
            "cards/F-01": {"type": "finding", "title": "Already here", "ord": 1},
            "sources/cisa-volt-2024": {"v": 1, "key": "cisa-volt-2024", "title": "Volt Typhoon advisory", "kind": "web"}}
_EV = HERE.parent / "packs" / "artex" / "evidence" / "cti"
def _csv_info():
    ft, rt_ = (_EV / "findings.csv").read_text(encoding="utf-8"), (_EV / "evidence-register.csv").read_text(encoding="utf-8")
    fr, rr = list(_csv.DictReader(ft.splitlines(True))), list(_csv.DictReader(rt_.splitlines(True)))
    f0 = fr[0]
    loc_ok = re.compile(r"^(?:pp?\.|§)\s?\S")
    return {"findings": {"text": ft, "rows": len(fr), "cols": len(fr[0]), "first": {"id": f"{f0['citekey']}-{f0['finding_id']}", "key": f0["citekey"], "title": f0["finding"].strip(),
                         "quote": f0["top_supporting_quote"].strip(), "loc": f0["top_supporting_page"].strip(), "citation": f"[{f0['citekey']}, {f0['top_supporting_page'].strip()}]", "url": f0["source_url"].strip()}},
            "register": {"text": rt_, "rows": len(rr), "badLoc": sum(1 for x in rr if not loc_ok.match(x["location"].strip()))}}
CSV_X = ("window.__CSV__ = " + json.dumps(_csv_info()) + ";\n").replace("</", "<\\/") if (_EV / "findings.csv").exists() else ""
PASSES += [("csv import", CSV_SEED, "csv.js", case("csv") + CSV_X, None),
           ("csv import in a host frame", {"pack/manifest": CSV_SEED["pack/manifest"]}, "csv.js", case("host") + "window.__HOST__ = {};\n", None)]
# The Artex example the plugin ships (open-example skill): its real files, on an empty database
EX = HERE.parent / "plugin" / "skills" / "open-example" / "assets" / "artex-example"
if (EX / "pack-data.json").exists() and (EX / "seed-store.json").exists():
    ex_pack, ex_seed = (EX / "pack-data.json").read_text(encoding="utf-8"), (EX / "seed-store.json").read_text(encoding="utf-8")
    GOLD = HERE / "export-golden"  # the example drafts' Markdown export, byte for byte (#56); RB_EXPORT_UPDATE=1 rewrites them
    ex_info = {"cards": len(json.loads(ex_pack)["cards"]), "sources": len(json.loads(ex_pack).get("sources", [])), "docs": sorted(json.loads(ex_seed)["docs"]), "update": os.environ.get("RB_EXPORT_UPDATE") == "1",
               "golden": {f.stem[len("artex-"):]: f.read_text(encoding="utf-8") for f in sorted(GOLD.glob("artex-*.md"))}}
    PASSES.append(("artex example", None, "example.js", f"window.__EXAMPLE__ = {json.dumps(ex_info)};\n", {"pack-data.json": ex_pack, "seed-store.json": ex_seed}))
else:
    print("note  artex example pass skipped: run plugin_build.py first")
for name, seed, script, extra, files in PASSES:
    if os.environ.get("RB_ONLY") and os.environ["RB_ONLY"] not in name:  # RB_ONLY="framework plan" runs only the passes whose name holds it
        continue
    test = (HERE / script).read_text(encoding="utf-8")
    named = '<meta name="rb-bundled" content="pack-data.json seed-store.json">\n' if files is not None and "__unnamed__" not in files else ""
    no_howto = "" if script == "howto-tab.js" else "window.__RB_NO_HOWTO__ = true;\n"  # every other pass starts on Build
    pre = named + "<script>\n" + no_howto + extra + ("window.__SEED__ = " + json.dumps(seed).replace('</', '<\\/') + ";\n" if seed else "") + (host_stub if script == "host.js" or "__HOST__" in extra else stub) + "\n</script>\n"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        f = Path(d) / "test.html"
        f.write_text(pre + page + "\n<script>\n" + test + "\n</script>\n", encoding="utf-8-sig")  # with a BOM: the page's <meta charset> sits past the first 1024 bytes, so without it Windows reads the file as cp1252 and "§" in a test breaks
        srv, url = None, f.as_uri()
        if files is not None:
            for fname, text in files.items():
                if fname != "__unnamed__":
                    (Path(d) / fname).write_text(text, encoding="utf-8")
            srv, base = serve(d)
            url = base + "test.html"
        try:
            r = subprocess.run([find_chrome(), "--headless=new", "--disable-gpu", "--no-sandbox", f"--user-data-dir={d}/profile",
                                "--virtual-time-budget=30000", "--dump-dom", url], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        finally:
            if srv:
                srv.shutdown()
    m = re.search(r'<pre id="__out">(.*?)</pre>', r.stdout, re.S)
    text = html.unescape(m.group(1)) if m else "FATAL no output from the page " + r.stderr[-400:]
    for l in [l for l in text.splitlines() if l.startswith("GOLDEN ")]:  # RB_EXPORT_UPDATE=1: the example drafts' exports, written as the new golden files
        did, md = l[len("GOLDEN "):].split(" ", 1)
        (HERE / "export-golden").mkdir(exist_ok=True)
        (HERE / "export-golden" / f"artex-{did}.md").write_bytes(json.loads(md).encode("utf-8"))
        print(f"wrote tests/export-golden/artex-{did}.md")
    text = "\n".join(l for l in text.splitlines() if not l.startswith("GOLDEN "))
    fails = [l for l in text.splitlines() if l.startswith("FAIL") or l.startswith("FATAL")]
    print(f"== {name}: {text.count(chr(10) + 'ok ') + text.startswith('ok ')} ok, {len(fails)} failed")
    print(text if fails or os.environ.get("RB_VERBOSE") else "", end="\n" if fails else "")
    bad += len(fails)
sys.exit(1 if bad else 0)
