"""Where the builder finds packs: the one place every tool asks (build.py, check_all.py, new_pack.py, import_draft.py,
make_artifact.py, tests/smoke_debug.py; lib/workspaces.js mirrors it for the MCP App).

Packs are looked for, in this order (the first folder holding <name>/pack.json wins):
  1. packs/ in this folder: the packs that ship with the builder (base, artex)
  2. every folder in RB_PACK_DIRS (environment, separated by os.pathsep: ";" on Windows, ":" elsewhere)
  3. <Research>/builder-packs/, where <Research> is RB_RESEARCH, else the folder two levels up when this builder sits at
     <Research>/tools/report-builder 

Private packs live in the Research repo's builder-packs/ and are never committed here. A pack's extract.py that needs
an engine helper (engine/corpus_cards.py) finds the builder through RB_BUILDER, which build.py sets before it runs one.
"""
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent


def research_dir():
    """The Research folder, or None: RB_RESEARCH if set, else <here>/../.. when this builder sits at <Research>/tools/report-builder."""
    v = os.environ.get("RB_RESEARCH", "").strip()
    if v:
        p = Path(v).expanduser().resolve()
        return p if p.is_dir() else None
    guess = HERE.parents[1]
    return guess if (guess / "tools" / "report-builder").resolve() == HERE else None


def pack_roots():
    """[(where, folder)] in search order, each folder once; folders that don't exist are left out."""
    roots = [("builder", HERE / "packs")]
    for d in os.environ.get("RB_PACK_DIRS", "").split(os.pathsep):
        if d.strip():
            roots.append(("RB_PACK_DIRS", Path(d.strip()).expanduser().resolve()))
    r = research_dir()
    if r:
        roots.append(("Research", r / "builder-packs"))
    out, seen = [], set()
    for where, folder in roots:
        if folder.is_dir() and folder.resolve() not in seen:
            seen.add(folder.resolve())
            out.append((where, folder))
    return out


def all_packs():
    """({name: (folder, where)}, [shadowed (name, folder, where)]): every pack found, the first of each name winning."""
    found, shadowed = {}, []
    for where, root in pack_roots():
        for p in sorted(root.iterdir()):
            if (p / "pack.json").is_file():
                if p.name in found:
                    shadowed.append((p.name, p, where))
                else:
                    found[p.name] = (p, where)
    return found, shadowed


def find_pack(name):
    """The folder of pack <name>, or None."""
    for _, root in pack_roots():
        if (root / name / "pack.json").is_file():
            return root / name
    return None


def where_to_look():
    """One line naming the folders searched, for error messages."""
    return "looked in " + ", ".join(str(f) for _, f in pack_roots()) + " (add folders with RB_PACK_DIRS, or set RB_RESEARCH)"
