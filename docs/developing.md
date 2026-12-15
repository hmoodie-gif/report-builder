# Developing Report Builder

For people who build packs, change the engine or run the tests. Newcomers start with the [README](../README.md).

## Where packs are found

`packpaths.py`, one function every tool uses: `packs/` here, then each folder in `RB_PACK_DIRS` (separated by `;` on Windows, `:` elsewhere), then `<research folder>/builder-packs/` (`RB_RESEARCH`, or this repo cloned at `<research folder>/tools/report-builder`). The first folder holding `<name>/pack.json` wins. This repo ships only `base` and `artex`; both build on a fresh clone. Keep your own packs outside the repo, in a folder named in `RB_PACK_DIRS`.

| Pack (in this repo) | Cards from |
|---|---|
| `artex` | `packs/artex/evidence/`: findings, adversarial check, Censys run. The worked example; its plan and draft are in `packs/artex/example/store/` |
| `base` | none: a runtime builder whose cards live in its own database (the page the plugin publishes) |

The maintainer's own report packs live in a private research repository and are not part of this one.

## How a draft works

- **Library, Elements, Framework** share one left panel, which widens or drags to any width. There is no Claude tab: coaching, writing craft and title ideas run in the chat beside the builder, which reads the focus document, and come back as suggestions with Accept and Dismiss.
- A **section** has a framework badge (Met, Partly, Missing), a **claim** line, a paper **Write area** (the report: paragraphs, images, cards put into the text) and an **evidence tray** (cards and notes to self, never in the report).
- A paragraph links to the cards it **uses**: drag a card onto it, or use **Use in ¶**, **Insert quote** (word for word, with its citation) or **Cite** from the tray.
- **Canvas** and **Report output** show the same draft. The **Framework** tab reads, edits, checks coverage and asks Claude to review.
- Draft review and Framework review run in the page where it can ask Claude (`sample`). An empty runtime builder opens on a first-run screen (name it, plan it, load evidence); in the Claude desktop app Settings offers Install as app, and the installed app can back every save up to the report folder (`DATA-MODEL.md`). The mic dictates into the box you are writing in.

Element roles: `ELEMENTS.md`. Store layout: `DATA-MODEL.md`. Pack contract: `PACK-SPEC.md`.

## Prerequisites

- **Python 3.11 or later** (`.python-version` pins 3.11; checked on 3.11 and 3.13). Standard library only for building; the tests drive a browser.
- **Node.js 20 LTS or later** for the MCP App and its tests. `.nvmrc` pins 22, which the checks on GitHub use: reading a PDF needs Node.js 22.13 or later, so on an older one the tests that read a PDF are skipped and one test checks the plain refusal instead.
- **A Chromium for the tests:** `python -m pip install -r requirements-dev.txt`, then `python -m playwright install chromium` (add `--with-deps` on Linux). The runners in `tests/` find it through `tests/browser.py`: `RB_CHROME` if you set it, then Playwright's Chromium, then an installed Google Chrome.
- **Git.**
- On Windows consoles set `PYTHONUTF8=1`, or the cp1252 console breaks on `→` in test output.

Setup, side by side:

| Step | PowerShell (Windows) | bash (Linux, macOS) |
|---|---|---|
| UTF-8 output | `$env:PYTHONUTF8 = "1"` | not needed |
| Build one pack | `python -I build.py base` | `python3 -I build.py base` |
| Test dependencies | `python -m pip install -r requirements-dev.txt; python -m playwright install chromium` | `python3 -m pip install -r requirements-dev.txt && python3 -m playwright install --with-deps chromium` |
| Build and test every pack | `python -I check_all.py` | `python3 -I check_all.py` |
| MCP App tests | `cd mcp; npm ci; npm test` | `cd mcp && npm ci && npm test` |

## Build and test

```powershell
python -I build.py <pack>          # -> <pack folder>/dist/report-builder.html (git-ignored)
python -I check_all.py             # every pack found (it lists them and where from): build, smoke test, overflow test; a pass becomes dist/stable.html
```

This repository runs no automated checks on GitHub: run `check_all.py` yourself. `check_all.py` also takes `--part=packs`, `base` or `apps` to run one part. Locally, always run it with no `--part`.

Use `$env:PYTHONUTF8 = "1"` on Windows. Run `check_all.py` after any engine change, never only one pack. `tests/smoke_debug.py <pack>` maps a smoke failure to its line. The base template has its own asserting test, `tests/run_runtime.py`. The example pack (ARTEX) has `tests/run_example.py`: card counts per type, each type's role, the tabs, a sample draft's Report output headings, the Framework tab opening on Why / Hypothesis, and no console errors, compared with `tests/example-expect.json`; any difference fails `check_all.py`. If the change is meant (new evidence), run `python -I tests/run_example.py packs/artex/dist/report-builder.html --update` and commit the file. Fonts: IBM Plex Sans Condensed and IBM Plex Mono are bundled in `engine/fonts/` and inlined into every page.

### The How to use tab

Every builder opens on **How to use** the first time. Its text, diagrams and player live in `engine/howto/` (`chapters.js` holds the chapters; `howto.js` the player and Show me; `howto.css`), and `build.py` pours them into every page. Its screenshots (`engine/howto/shots/*.webp`) come from the AI Attack Framework report with its example plan and drafts.

## Add a report

Use the **report-builder-pack** skill (`.claude/skills/report-builder-pack/`, loaded by Claude Code in this repo): "make a builder for <folder>". By hand:

1. `python -I scan_folder.py <folder>` to see what is there.
2. `python -I new_pack.py <name> --title ... --subtitle ... --into <your packs folder>` (without `--into` it writes to `<research folder>/builder-packs/` when one is found, else `packs/`), then fill in `pack.json` (every type names a `role`) and `extract.py` (`PACK-SPEC.md`). For a report with no registers, `engine/corpus_cards.py` builds cards from the corpus it cites.
3. `python -I build.py <name>`. Fix what `validate_pack.py` reports.
4. Write `framework.md` in the pack's folder (the page coaches you if it is missing) and record the mapping in its `MAPPING.md`.
5. Open it: `<pack folder>/dist/report-builder.html` in a browser, or `make_artifact.py` (below) for a Claude artifact. To load a research item's Markdown drafts into its store, list it in `<research folder>/builder-packs/workspaces.json` and run `python -I import_draft.py <id>`.

## The plugin (`plugin/`)

The release path for the builder as a Claude artifact: a Claude plugin whose skills make a builder artifact from the bundled base page, load evidence with quote checks, coach, suggest craft and titles, and review or edit a draft under the Claude edit setting. Newcomer docs: `plugin/README.md`.

- Edit the shared skill files in `plugin-src/` (`contracts.md`, `reading-the-report.md`, `check_quotes.py`) and `engine/base-guide.md`; `python -I plugin_build.py` copies them, and the last passing base page (`packs/base/dist/stable.html`), into the skills. `check_all.py` runs it, then `tests/test_plugin.py`, when every pack passed.
- `python -I tests/test_plugin.py`: manifest, skills, evals lists, the bundled page byte-identical to the last passing build, the quote checker's rule, and `claude plugin validate` where the CLI is installed.
- There is no published template builder. Every new builder is made from the page bundled in the plugin (`plugin/skills/make-builder/assets/`); `references/copy-from-template.md` says what to do when a session cannot publish that file.

## Publishing

The release files (the MCP App's `.mcpb`, and zips of the Claude plugin and the ChatGPT plugin) are built by the maintainer and attached to the GitHub release by hand: this repository runs no GitHub workflows. Build and test them on Node.js 22.13 or later (`.nvmrc` pins 22): on an older one the tests that read a PDF from the bundle are skipped. To make them: raise the version in `VERSION`, `plugin/.claude-plugin/plugin.json` and `mcp/package.json` (with `npm install --package-lock-only` for the lock file), move the changelog's Unreleased entries under the new version, run `npm run pack:openai` in `mcp/`, run `python -I check_all.py`, commit, and tag `v<version>`. Then in `mcp/` run `npm ci`, `npm test` and `npm run test:bundle`, copy `dist/tia-report-builder-<version>.mcpb` to `report-builder.mcpb`, zip the contents of `plugin/` as `report-builder-claude-plugin.zip` and of `openai-plugin/` as `report-builder-chatgpt-plugin.zip`, and upload the three files to the release for that tag.

## Publish a report as a Claude artifact

A **Builder artifact** is the base template page published as the analyst's own private artifact. A report whose evidence is too big for the artifact database (for example 1,500 cards and tables, over the 256 KiB document limit) ships it as files beside the page instead:

```
python -I build.py <pack> ""                          # or give --pack-data a pack-data.json built elsewhere
python -I make_artifact.py <pack> --out <dir> \
    --store <report folder>/builder/store \
    --framework <report folder>/framework.md --title "My Report Builder"
```

It writes three files to `<dir>`:

- `index.html`: the base page, rebuilt from this checkout, its `<title>` set to `--title` (the artifact's name).
- `pack-data.json`: the pack's built evidence. The page fetches it on load and shows it as the read-only base library; the database's own `cards/*`, `tables/*` and `pack/manifest` keys win over it (a card edited in the page is saved to the database and then replaces its bundled copy). Cleaned like database data.
- `seed-store.json`: `{"v": 1, "docs": {...}}`, the report's drafts, draft list, canvases and plan from its `builder/store/` folder, plus the framework as `meta/framework` when the store has no `meta/framework` or `meta/plan`. The first visit by someone who can write copies each document that does not exist yet into the database, then writes `meta/seeded`, so it happens once. The script refuses (exit 1, the document left out) any document over 256 KiB.

Publish the folder as a new private artifact (`publish_files`, every file, capabilities `db`, `user`, `sample`, `downloads`, `dictation`, `desktop`). To ship new evidence later, rebuild and republish `pack-data.json` only: drafts live in the database and are not touched. The folder-built builder keeps working unchanged. Check it first in the artifact viewer (`artifact-emulator` skill) with `CAPS=db,user,sample,downloads`.

## Files

| Path | What |
|---|---|
| `engine/template.html` | The page. No report-specific words in it |
| `engine/design-console.css` | The Report Builder Console design |
| `engine/corpus_cards.py` | Cards from the corpus for packs with no registers |
| `build.py`, `validate_pack.py`, `check_all.py` | Build, contract check, build and test every pack |
| `scan_folder.py`, `new_pack.py`, `import_draft.py` | Inventory a folder; scaffold a pack; load Markdown drafts into a workspace |
| `packs/artex/example/store/` | The worked example's plan and full draft (the seed `make_artifact.py --store` and the plugin's `open-example` skill use) |
| `plugin/` | The Claude plugin: builder, example, evidence loading, coaching, edits, and the three report-writing skills |
| `.claude/skills/report-builder-pack/` | The skill that maps a research folder onto a pack with the Python tools |
| `make_artifact.py` | The files of a Builder artifact for one report: page, bundled evidence, seed ("Publish a report as a Claude artifact") |
| `packpaths.py` | Where packs are found: `packs/`, `RB_PACK_DIRS`, `<Research>/builder-packs/` |
| `lib/` | Code the page, the MCP App and the tests share: format versions, the quote matcher, the indicator recogniser and defang rule, the export rules, the Word renderer (`docx.js`: a Markdown parser, a WordprocessingML writer and a zip writer, no library), the folder store, where workspaces are found |
| `mcp/` | The builder as an MCP App inside Claude: a local stdio server and the page bridge (`mcp/README.md`) |
| `tests/` | Smoke, overflow and runtime tests, and helpers |
