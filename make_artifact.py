"""Make the files of a Builder artifact for one report: the base page with the report's evidence and drafts bundled beside it.

Usage (from anywhere):
  python -I tools/report-builder/make_artifact.py <pack> --out <dir> [--pack-data <file>] [--store <builder/store folder>]
                                                  [--framework <framework.md>] [--title "OT Attack Modules Builder"]

Writes three files to <dir> (docs/developing.md, "Publish a report as a Claude artifact"):
  index.html       the base template page (packs/base, rebuilt now), its <title> set to --title (default: the pack's pageTitle)
  pack-data.json   the pack's built evidence: --pack-data, else <pack folder>/dist/pack-data.json (run build.py <pack> first; packpaths.py finds the folder)
  seed-store.json  {"v": 1, "docs": {"<doc path>": {...}}}: every <store>/<collection>/<id>.json (the folder store's layout,
                   DATA-MODEL.md), plus --framework as meta/framework when the store has neither meta/framework nor meta/plan
The page reads pack-data.json as its read-only base library, under the artifact database's own cards, tables and
pack/manifest, and writes the seed documents into its database once (engine/template.html, rtLoadFile and rtSeed).
Exits 1, after writing, when a seed document is over the store's 256 KiB limit (it is left out) or a file is unusable.
"""
import argparse
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DOC_MAX = 256 * 1024
SEED_PATH = re.compile(r"^(?:meta|drafts|canvases|pack|cards|tables|suggestions|snapshots|snapshotIndex|claudeEdits)/[A-Za-z0-9][A-Za-z0-9._~:-]{0,127}$")  # engine RT_SEED_PATH


def doc_size(data):
    return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def seed_docs(store, framework):
    docs, problems = {}, []
    if store:
        for f in sorted(Path(store).glob("*/*.json")):
            path = f"{f.parent.name}/{f.stem}"
            if path == "meta/seeded" or not SEED_PATH.match(path):
                problems.append(f"{path}: not a document path the page seeds, left out")
                continue
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
            except ValueError as e:
                problems.append(f"{path}: not JSON ({e}), left out")
                continue
            if not isinstance(data, dict):
                problems.append(f"{path}: not a JSON object, left out")
                continue
            docs[path] = data
    if framework and "meta/framework" not in docs and "meta/plan" not in docs:
        docs["meta/framework"] = {"md": Path(framework).read_text(encoding="utf-8")}
    for path, data in list(docs.items()):
        n = doc_size(data)
        if n > DOC_MAX:
            problems.append(f"{path}: {n:,} bytes, over the 256 KiB document limit, left out")
            del docs[path]
    return docs, problems


def bundled_page(page, title):
    """The base page with its <title> set and the rb-bundled meta that lets it fetch pack-data.json and seed-store.json."""
    esc = title.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    page, n = re.subn(r"<title>.*?</title>", lambda m: f"<title>{esc}</title>\n<meta name=\"rb-bundled\" content=\"pack-data.json seed-store.json\">", page, count=1, flags=re.S)  # the page fetches only the files it names (rtFetchJson)
    if not n:
        sys.exit("The built base page has no <title>")
    return page


def seed_json(docs):
    return json.dumps({"v": 1, "docs": docs}, ensure_ascii=False, separators=(",", ":"))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("pack")
    ap.add_argument("--out", required=True)
    ap.add_argument("--pack-data")
    ap.add_argument("--store")
    ap.add_argument("--framework")
    ap.add_argument("--title")
    a = ap.parse_args()

    if not a.pack_data:
        spec = importlib.util.spec_from_file_location("packpaths", HERE / "packpaths.py")
        paths = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(paths)
    pack_data = Path(a.pack_data) if a.pack_data else (paths.find_pack(a.pack) or HERE / "packs" / a.pack) / "dist" / "pack-data.json"
    if not pack_data.is_file():
        sys.exit(f"No {pack_data}: run build.py {a.pack} first, or give --pack-data")
    data = json.loads(pack_data.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("cards"), list):
        sys.exit(f"{pack_data} is not a pack-data.json ({{built, pack, cards, tables}})")
    title = a.title or (data.get("pack") or {}).get("pageTitle") or (data.get("pack") or {}).get("title") or "Report Builder"

    r = subprocess.run([sys.executable, "-I", str(HERE / "build.py"), "base", ""], capture_output=True, text=True)
    if r.returncode:
        sys.exit("build.py base failed:\n" + r.stdout + r.stderr)
    page = bundled_page((HERE / "packs" / "base" / "dist" / "report-builder.html").read_text(encoding="utf-8"), title)

    docs, problems = seed_docs(a.store, a.framework)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page, encoding="utf-8", newline="\n")
    (out / "pack-data.json").write_bytes(pack_data.read_bytes())
    (out / "seed-store.json").write_text(seed_json(docs), encoding="utf-8")

    tables = data.get("tables") or {}
    print(f"{out}: index.html ({title}), pack-data.json ({len(data['cards'])} cards, {len(tables)} tables), seed-store.json ({len(docs)} documents)")
    for path in sorted(docs):
        print(f"  seed {path}: {doc_size(docs[path]):,} bytes")
    for p in problems:
        print("  PROBLEM " + p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
