"""Build every pack and run its tests: the one command to run after any engine change.

Usage: python -I check_all.py <fonts dir> [--part=packs|base|apps]

For each pack found (packpaths.py: packs/ here, then RB_PACK_DIRS, then <Research>/builder-packs/; the list is printed
first, with where each pack came from): build it, then run the smoke test (built packs) or the runtime test (the base template),
and compare a built pack's smoke output with tests/out/<pack>-last-good.txt when that file exists.
Then the MCP App's tests (mcp/: the server over stdio, and the base page under a stand-in MCP Apps host in Chromium),
skipped with a note when mcp/node_modules is missing (run `npm ci` in mcp/ once) or Node is not installed.
When everything passed: the plugin (plugin_build.py copies the tested base page in, tests/test_plugin.py checks the plugin),
then the ChatGPT plugin (mcp/pack-openai.js rewrites openai-plugin/ from it).
The example pack (ARTEX, the public pack that ships) also runs tests/run_example.py: its facts must match tests/example-expect.json, or the check fails.
--part runs one part, for the Check workflow's three parallel jobs (#193); run the whole thing after an engine change, as before:
  packs  the engine unit tests, then every baked pack (build, smoke, example, card edits, overflow)
  base   the base template and any other runtime pack (build, runtime test)
  apps   builds the packs without testing them, then the MCP App tests, the plugin and the ChatGPT plugin
Ends with a summary of the packs tested and skipped. Exits 1 if any build or test fails. Packs whose smoke output differs from the last good one are listed at the end (not a failure). To accept the new output as the baseline, copy tests/out/<pack>-now.txt over <pack>-last-good.txt.
"""
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("packpaths", HERE / "packpaths.py")
paths = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(paths)
args = [a for a in sys.argv[1:] if not a.startswith("--")] or [""]  # fonts dir optional: the Console design uses IBM Plex Sans Condensed and IBM Plex Mono
PARTS = ("packs", "base", "apps")
part = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--part=")), None)
if part not in PARTS + (None,):
    sys.exit(f"check_all: --part must be one of {', '.join(PARTS)} (got {part!r})")
EXAMPLE = "artex"  # the public example pack: a difference from tests/example-expect.json fails (#77)
py, failed, changed, skipped, tested = [sys.executable, "-I"], [], [], [], []
(HERE / "tests" / "out").mkdir(exist_ok=True)
if part in (None, "packs"):  # the engine unit tests
    if subprocess.run(py + [str(HERE / "tests" / "test_vulns.py")]).returncode:  # engine unit tests
        failed.append("engine: tests/test_vulns.py")
    if subprocess.run(py + [str(HERE / "tests" / "test_import_tables.py")]).returncode:  # import_draft.py makes Table elements from tables (#158)
        failed.append("engine: tests/test_import_tables.py")
    if subprocess.run(py + [str(HERE / "tests" / "test_roles.py")]).returncode:  # element roles and glyphs agree across template, validator, CSS and docs
        failed.append("engine: tests/test_roles.py")
    if subprocess.run(py + [str(HERE / "tests" / "test_style_literals.py")]).returncode:  # no prompt names a fixed language variant or author (#69)
        failed.append("engine: tests/test_style_literals.py")
    if subprocess.run(py + [str(HERE / "tests" / "test_formats.py")]).returncode:  # format versions agree across the registry, validator, fixtures and example store
        failed.append("engine: tests/test_formats.py")
    node = shutil.which("node")
    if not node:  # the quote matcher's shared vectors (#45) run under Node
        failed.append("engine: tests/quote-match.js (Node is not on the PATH)")
    elif subprocess.run([node, str(HERE / "tests" / "quote-match.js")]).returncode:
        failed.append("engine: tests/quote-match.js")
    if node and subprocess.run([node, str(HERE / "tests" / "indicators.js")]).returncode:  # the indicator recogniser's shared vectors, and its time bound on hostile input
        failed.append("engine: tests/indicators.js")
    if subprocess.run(py + [str(HERE / "tests" / "test_schema.py")]).returncode:  # the published contract (schema/) agrees with validate_pack.py on the parity fixtures (#51)
        failed.append("engine: tests/test_schema.py")
sys.stdout.reconfigure(line_buffering=True)  # so these lines come before the builds' own output
packs, shadowed = paths.all_packs()
print("Packs found:")
for name, (pdir, where) in packs.items():
    print(f"  {name:<16} {where:<13} {pdir}")
for name, pdir, where in shadowed:
    print(f"  {name:<16} {where:<13} {pdir}  (not used: a pack of the same name was found first)")
if not paths.research_dir() and not any(w == "RB_PACK_DIRS" for _, w in packs.values()):
    print("  private packs: skipped, not configured (set RB_PACK_DIRS or RB_RESEARCH, or keep this folder at <Research>/tools/report-builder)")
for name, (pdir, where) in packs.items():
    runtime = json.loads((pdir / "pack.json").read_text(encoding="utf-8")).get("runtime") is True
    if part == ("base" if not runtime else "packs"):  # the other part's pack
        continue
    code = subprocess.run(py + [str(HERE / "build.py"), name, args[0]]).returncode
    if code == 3:  # build.py SKIPPED: the pack reads the Research folder and none was found
        skipped.append(name); continue
    if code:
        failed.append(f"{name}: build"); continue
    built = pdir / "dist" / "report-builder.html"
    if part == "apps":  # built for the MCP App tests and the plugins; its own tests run in the other two parts
        continue
    tested.append(name)
    if runtime:
        if subprocess.run(py + [str(HERE / "tests" / "run_runtime.py"), str(built)]).returncode:
            failed.append(f"{name}: runtime test")
        else:  # passed: the page the plugin bundles (plugin_build.py)
            shutil.copyfile(built, pdir / "dist" / "stable.html")
        continue
    now, good = HERE / "tests" / "out" / f"{name}-now.txt", HERE / "tests" / "out" / f"{name}-last-good.txt"
    if subprocess.run(py + [str(HERE / "tests" / "run_smoke.py"), str(built), str(now)]).returncode:
        failed.append(f"{name}: smoke test")
    elif good.exists():
        if subprocess.run(py + [str(HERE / "tests" / "compare.py"), str(good), str(now)]).returncode:
            changed.append(name)  # not a failure (an engine change may mean it), but it must be looked at
    if name == EXAMPLE and subprocess.run(py + [str(HERE / "tests" / "run_example.py"), str(built)]).returncode:
        failed.append(f"{name}: example checks (tests/example-expect.json)")
    if subprocess.run(py + [str(HERE / "tests" / "run_cardedits.py"), str(built)]).returncode:  # card edits laid over the baked cards (#97)
        failed.append(f"{name}: card edits test")
    if subprocess.run(py + [str(HERE / "tests" / "run_overflow.py"), str(built)]).returncode:
        failed.append(f"{name}: overflow (sideways scroll)")
    if not any(f.startswith(name + ":") for f in failed):  # passed: this becomes dist/stable.html, the build the MCP App opens
        shutil.copyfile(built, pdir / "dist" / "stable.html")
# The MCP App (mcp/): runs after the packs, so the base page it opens is freshly built. Optional: a Python-only setup skips it.
mcp, npm = HERE / "mcp", shutil.which("npm")
apps = part in (None, "apps")
if not apps:
    pass
elif not (mcp / "node_modules").is_dir():
    print("\nMCP App tests skipped: mcp/node_modules is missing (run `npm ci` in mcp/ to include them)")
elif not npm:
    print("\nMCP App tests skipped: npm is not on the PATH")
else:
    # openai-plugin/ is generated: write it from the current source first, so a branch that changed the engine is never
    # stuck on test 59 (stale copy) and the run can reach plugin_build.py. CI then fails only if the result isn't committed.
    subprocess.run([shutil.which("node") or "node", "pack-openai.js"], cwd=mcp)
    print("\nMCP App tests (mcp/, npm test)")
    if subprocess.run([npm, "test"], cwd=mcp).returncode:
        failed.append("mcp: npm test")
# The plugin (plugin/): bundles the base page that just passed, then checks the plugin. Only when everything above passed.
if apps and not failed and (HERE / "plugin").is_dir():
    print("\nPlugin (plugin_build.py, tests/test_plugin.py)")
    if subprocess.run(py + [str(HERE / "plugin_build.py")]).returncode or subprocess.run(py + [str(HERE / "tests" / "test_plugin.py")]).returncode:
        failed.append("plugin")
# The ChatGPT plugin (openai-plugin/) copies the plugin's page that plugin_build.py has just written, so it is rewritten
# here too: otherwise an engine change leaves it one build behind, and mcp's npm test fails on the next run and in CI.
# Commit plugin/ and openai-plugin/ together (the Check workflow fails if either differs from what this writes).
if apps and not failed and (mcp / "node_modules").is_dir() and shutil.which("node"):
    print("\nChatGPT plugin (mcp/pack-openai.js)")
    if subprocess.run([shutil.which("node"), "pack-openai.js"], cwd=mcp).returncode:
        failed.append("openai-plugin: pack-openai.js")
print("\nPacks tested: " + (", ".join(tested) or "none") + "; skipped: " + (", ".join(skipped) or "none"))
if part in (None, "packs") and EXAMPLE not in tested:
    failed.append(f"{EXAMPLE}: the example pack was not built and tested")
if skipped:
    print("\nSKIPPED (they read the Research folder; set RB_RESEARCH to include them): " + ", ".join(skipped))
if changed:
    print("\nSMOKE OUTPUT DIFFERS FROM LAST GOOD (review the diff above; if intended, copy tests/out/<pack>-now.txt over <pack>-last-good.txt): " + ", ".join(changed))
print("\nFAILED: " + "; ".join(failed) if failed else "\nall packs built and tested" if not part else f"\npart {part}: passed")
sys.exit(1 if failed else 0)
