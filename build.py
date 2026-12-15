"""Build one pack's report builder page.

Usage (from anywhere):  python -I build.py <pack> [fonts dir, ignored]
Finds the pack through packpaths.py (packs/ here, then RB_PACK_DIRS, then <Research>/builder-packs/) and writes, in the
pack's folder: dist/report-builder.html (git-ignored), dist/pack-data.json (the same cards and any sources, importable into a builder made
from the base template) and card-ids.md. Refuses to build when validate_pack.py finds problems.
A pack with "needsResearch": true reads the Research folder (extract(repo) gets it); with no Research folder found, the
build is skipped with exit code 3 (check_all.py reports "skipped").

A pack with "runtime": true in pack.json (packs/base) builds the base template: a page with no evidence baked in,
which loads its cards from its own artifact database. See engine/base-guide.md.
Every folder pack's cards then pass through the Vulnerability check (engine/vulns.py): a pack with a type whose role is
"vulnerability" gets one card per CVE ID its evidence names.
"""
import base64
from html import escape as html_escape
import importlib.util
import json
import os
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKIPPED = 3  # exit code: the pack needs the Research folder and none was found


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


HOWTO_PARTS = ("howto.js", "chapters.js")  # How to use (#164): the player and helpers, then the chapters


def howto_html():
    """The How to use tab (spec #164): engine/howto/ styles, scripts and screenshots (shots/*.webp, made by
    engine/howto/shoot.js), as one <style> and one <script> that load before the engine script."""
    import base64
    d = HERE / "engine" / "howto"
    imgs = {p.stem: base64.b64encode(p.read_bytes()).decode("ascii") for p in sorted((d / "shots").glob("*.webp"))}
    js = "const HOWTO_IMG = " + json.dumps(imgs) + ";\n" + "\n".join((d / f).read_text(encoding="utf-8") for f in HOWTO_PARTS)
    return ('<style id="rbHowto">\n' + (d / "howto.css").read_text(encoding="utf-8") + "</style>\n<script>\n"
            + in_script(js) + "\n</script>")


def font_faces():
    """The Console fonts (engine/fonts/fonts.json) as @font-face rules with data URIs, under their OFL notice."""
    d = HERE / "engine" / "fonts"
    spec = json.loads((d / "fonts.json").read_text(encoding="utf-8"))
    rules = [f"/* {spec['notice']} */"]
    for f in spec["faces"]:
        b64 = base64.b64encode((d / f["file"]).read_bytes()).decode("ascii")
        rules.append(f'@font-face{{font-family:"{f["family"]}";font-style:normal;font-weight:{f["weight"]};font-display:swap;'
                     f'src:url(data:font/woff2;base64,{b64}) format("woff2")}}')
    return "\n".join(rules)


_SCRIPT_OPENERS = re.compile(r"<(?=!--|script)", re.I)


def in_script(text):
    """JavaScript or JSON as it is written inside the page's <script>: nothing in it can end the script or change how the
    HTML parser reads the rest of it. "</" becomes "<\\/" (the same text in a string, a regular expression and JSON), and the
    "<" of "<!--" and of "<script" becomes "\\u003c" (the same character in a string, a template, a regular expression and
    JSON). Every file and every piece of data inlined into a script goes through here, and nowhere else."""
    return _SCRIPT_OPENERS.sub(r"\\u003c", text.replace("</", "<\\/"))


def lib(name):
    return (HERE / "lib" / name).read_text(encoding="utf-8")


def build(pack, fonts_dir=None):
    paths = load(HERE / "packpaths.py", "packpaths")
    pdir = paths.find_pack(pack)
    if pdir is None:
        sys.exit(f"{pack}: no such pack; {paths.where_to_look()}")
    manifest = json.loads((pdir / "pack.json").read_text(encoding="utf-8"))
    repo = paths.research_dir()
    if manifest.get("needsResearch") is True and repo is None:
        print(f"{pack}: skipped, it reads the Research folder and none was found (set RB_RESEARCH)")
        sys.exit(SKIPPED)
    os.environ["RB_BUILDER"] = str(HERE)  # how a pack outside this folder finds engine helpers (engine/corpus_cards.py)
    data = load(pdir / "extract.py", f"extract_{pack}").extract(repo)
    if manifest.get("runtime") is not True:  # the Vulnerability check: one card per CVE named in the evidence (engine/vulns.py)
        data, note = load(HERE / "engine" / "vulns.py", "vulns").add_vulnerability_cards(manifest, data)
        if note:
            print(f"{pack}: {note}")
    problems, warnings = load(HERE / "validate_pack.py", "validate_pack").validate(manifest, data)
    if problems:
        print(f"{pack}: {len(problems)} problem(s)")
        for x in problems[:40]:
            print("  -", x)
        sys.exit(1)
    refs = [x for x in warnings if "is not a card id" in x]
    if refs:
        unknown = sorted({x.split("'")[1] for x in refs})
        print(f"{pack}: {len(refs)} reference(s) to {len(unknown)} id(s) that aren't cards (shown as disabled chips): {', '.join(unknown[:12])}{'…' if len(unknown) > 12 else ''}")
    for x in [x for x in warnings if x not in refs][:40]:  # the rest: parts the page drops or shortens (reason codes, schema/reasons.json)
        print(f"{pack}: warning: {x}")
    for f in manifest.get("filters", []):
        opts = data.get("filterOptions", {}).get(f["id"])
        if opts is not None:
            f["options"] = opts
    framework = data.get("framework") or ""
    if not framework.strip() and (pdir / "framework.md").exists():
        framework = (pdir / "framework.md").read_text(encoding="utf-8")
    runtime = manifest.get("runtime") is True
    tpl_fw = (HERE / "engine" / "framework-template.md").read_text(encoding="utf-8")
    if not runtime:  # a runtime builder fills these in the page, from the title and ticket it has at the time
        tpl_fw = tpl_fw.replace("{{TITLE}}", manifest["title"])
    out = {"built": data.get("built", ""), "pack": manifest, "cards": data["cards"], "tables": data.get("tables", {}),
           "framework": framework, "frameworkTemplate": tpl_fw}
    if data.get("sources"):  # optional: the report's Sources register, with each source's text (DATA-MODEL.md, "Sources"); shown read-only
        out["sources"] = data["sources"]
    out["version"] = (HERE / "VERSION").read_text(encoding="utf-8").strip()  # one source of truth, shown at the foot of Settings
    guide = ""
    if runtime:
        out["runtime"] = True
        guide = ('<script type="text/markdown" id="rbGuide">\n'
                 + (HERE / "engine" / "base-guide.md").read_text(encoding="utf-8").replace("</", "<\\/") + "</script>")
    if not framework.strip() and not runtime:
        print(f"{pack}: no framework yet; the page will coach the author (see {pdir / 'framework.md'})")
    design = manifest.get("design", "")
    if design not in ("", "console"):
        sys.exit(f"{pack}: unknown design {design!r} (known: console)")
    fonts_css = font_faces() if design == "console" else ""  # IBM Plex, bundled: the page loads no fonts from the network (#76)
    design_css = ('<style id="rbDesign">\n' + (HERE / "engine" / "design-console.css").read_text(encoding="utf-8") + "</style>") if design else ""
    howto = howto_html()
    tpl = (HERE / "engine" / "template.html").read_text(encoding="utf-8")
    html = tpl
    for mark, value in (("/*__FONTS__*/", fonts_css), ("/*__PAGE_TITLE__*/", html_escape(manifest["pageTitle"])), ("<!--__GUIDE__-->", guide), ("<!--__DESIGN__-->", design_css), ("<!--__HOWTO__-->", howto),
                        ("/*__FORMATS__*/", in_script(lib("formats.js"))),
                        ("/*__QUOTE_MATCH__*/", in_script(lib("quote-match.js"))),
                        ("/*__DEFANG__*/", in_script(lib("defang.js"))),
                        ("/*__EXPORT__*/", in_script(lib("export.js"))),
                        ("/*__DOCX__*/", in_script(lib("docx.js"))),
                        ("/*__BLUEPRINTS__*/null", in_script(json.dumps(json.loads((HERE / "engine" / "blueprints" / "blueprints.json").read_text(encoding="utf-8")), ensure_ascii=False))),
                        ("/*__REASONS__*/null", in_script(json.dumps(json.loads((HERE / "schema" / "reasons.json").read_text(encoding="utf-8")), ensure_ascii=False))),
                        ("/*__DATA__*/null", in_script(json.dumps(out, ensure_ascii=False)))):
        if html.count(mark) != 1:
            sys.exit(f"engine/template.html: expected the placeholder {mark} exactly once")
        html = html.replace(mark, value)
    (pdir / "dist").mkdir(exist_ok=True)
    if not runtime:
        (pdir / "dist" / "pack-data.json").write_text(json.dumps({"built": out["built"], "pack": manifest, "cards": data["cards"], "tables": out["tables"],
                                                                 **({"sources": out["sources"]} if "sources" in out else {})},
                                                                ensure_ascii=False), encoding="utf-8")
    target = pdir / "dist" / "report-builder.html"
    target.write_text(html, encoding="utf-8", newline="\n")  # the same bytes on every OS (the plugin bundles this page)
    labels = {t["k"]: t["label"] for t in manifest["types"]}
    lines = [f"# {manifest['title']}: card ids", "", "Generated by build.py. Use these ids in a draft's `ref`.", ""]
    for t in manifest["types"]:
        ids = [c["id"] for c in data["cards"] if c["type"] == t["k"]]
        lines.append(f"- **{labels[t['k']]}** ({len(ids)}): " + ", ".join(f"`{i}`" for i in ids))
    (pdir / "card-ids.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    counts = {labels[t["k"]]: sum(1 for c in data["cards"] if c["type"] == t["k"]) for t in manifest["types"]}
    srcs = f" | {len(out['sources'])} sources" if "sources" in out else ""
    print(f"{pack}: {len(data['cards'])} cards {counts}{srcs} | html bytes: {len(html)} -> {target}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
