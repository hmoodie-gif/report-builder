# Changelog

All notable changes to Report Builder are listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). The builder's version lives in `VERSION`; the page shows it at the foot of its Settings menu. The plugin (`plugin/.claude-plugin/plugin.json`) and the MCP App (`mcp/package.json`) carry the same number from 1.0.0 on; the release tag is `v` plus that number. Updates are occasional (see `CONTRIBUTING.md`).

## [Unreleased]

### Removed
- Development history that does not help anyone build or use the builder: the plans (`PLAN*.md`), `BACKLOG.md`, the certification checklists (`CERTIFY*.md`), the decision records (`docs/adr/`), `CLAUDE.md`, the agent process skills and their setup (`.claude/skills/` except `report-builder-pack`, `.claude/settings.json`, `docs/agents/`, `scripts/cloud-setup.sh`), research notes (`docs/research/`), mockups, the design-system export (`design-system/`, the build uses `engine/design-console.css`) and an old framework snapshot of the example. Dated decision notes were taken out of the docs and code comments that stay.
- The paused Electron desktop app (`desktop/`). The four files the builder, the MCP App and the tests share moved to `lib/` (`formats.js`, `quote-match.js`, `store.js`, `workspaces.js`); the MCP bundle and the ChatGPT plugin carry them as `lib/`.
- All GitHub workflows are gone from this repository (`.github/workflows/check.yml`, `nightly.yml`, `release.yml`): a public repo should not run code from pull requests, so the checks are run privately before changes land and the release files are built and attached by hand (`docs/developing.md`, Publishing). Run `python -I check_all.py` yourself before opening a pull request. The README badge went with them.

## [1.0.0] - 2026-12-08

The first public release. One version number for the builder (`VERSION`), the Claude plugin and the MCP App and ChatGPT plugin (`mcp/package.json`).

### Added
- `REQUESTED-FEEDBACK.md`: ten usability questions for people trying the builder, a **Feedback** issue form to answer them, and a work-in-progress note near the top of the README that links to them.
- Faster checks on pull requests (#193): the Check workflow runs three Windows jobs side by side (`check_all.py --part=packs`, `base`, `apps`) and does not start for a change that only touches plans and notes; a Nightly workflow runs the whole check in one job, with the extension bundle tests and a large page opened through the MCP App; it has no schedule of its own and is started each night from a scheduled task in Claude, or by hand. `python -I check_all.py` with no `--part` still runs everything.
- README opening rewritten for newcomers: the one-paragraph overview, Install, a first-run command that opens the AI Attack Framework example (`/report-builder:example`), then How to use in five steps, each with a GIF recorded from the How to use tab's diagrams (`docs/media/howto/`, re-recorded by `engine/howto/readme_gifs.js`).
- Import a spreadsheet (CSV or TSV) into a report, with no Python (#52, spec #49): in Evidence, pick a file or paste the rows, match each column to a card field (or a fixed text, or a pattern such as `{citekey}-{finding_id}`), including a `cites` column that names several sources, see the first five rows as cards with the reason any row would be skipped, then import. The mapping is saved with the report (`pack/manifest` `imports.csv`), so the same layout imports again in one click. A row whose id is already a card says so before it replaces that card's mapped fields, and **Replace existing cards** can be turned off; unchanged rows are not written. Tested on the Artex example's `findings.csv` (250 cards) and `evidence-register.csv` (1,022 rows).
- Published JSON Schema for the pack manifest, cards, tables and drafts (`schema/`, #51), with stable reason codes and sentences (`schema/reasons.json`) shared by the page and `validate_pack.py`, held together by parity fixtures (`tests/test_schema.py`, `tests/schema.js`). An import now lists every skipped card grouped by reason, and the cards it shortened, with **Download report**; `validate_pack.py` warns about parts the page would drop or shorten. The schema covers a card's `cites` and the manifest's `style`, with their own reason codes (`cite-entry`, `cite-role`, `cite-eid`, `style-field`, `style-value`).
- Release prep: a newcomer README (developer material moved to `docs/developing.md`), a licence check of every shipped dependency (`docs/release/licences.md`), a complete `NOTICE` (also copied into the plugin), and `openai-plugin/THIRD-PARTY-LICENSES.txt` with the licence text of each npm package the ChatGPT plugin bundles. Names, internal notes and private paths taken out of what a user sees in the Artex example.
- **How to use**, the new leftmost tab in every builder: a guide to the whole tool in 14 chapters, with animated diagrams, annotated screenshots of the AI Attack Framework report and a Show me button per chapter. It opens by itself the first time a builder is opened (#164-#168).
- ChatGPT desktop app plugin, ready for release (#143 to #148, spec #141): a **Report Builder** icon in ChatGPT's sidebar lists your reports and opens one full screen, with **New report**; each report's edit setting on the plugin's settings page as well as in the builder; ChatGPT edits a draft directly only under Edit directly, after a Snapshot, logged with why (`apply_edit`); its own copies of the report skills plus the shared writing skills and a setup skill; the page names ChatGPT, hides the Claude-only coach, and opens exports. New server tools for both hosts: `report_library`, `apply_edit`, `get_edit_setting`, `read_plan`, `suggest_plan`, `add_cards`. Install files for Claude and ChatGPT come from one release tag. Checklist: `CERTIFY-openai.md`. ADR 0014.
- Table element (#158): a Markdown table as its own piece of a section, shown formatted in Build (card IDs as chips, column alignment), with Edit table, spreadsheet paste and a caption. **Wide** lets a table run wider than the text in Report output; the Markdown export keeps it standard, with a `<!-- table: wide -->` line above a wide table. A paragraph holding a table offers **Make table element**, and `import_draft.py` makes Table elements from tables.
- Prerequisites and pinned toolchain (`.python-version`, `.nvmrc`), with every command in PowerShell and bash (#78).
- Versions, this changelog, and issue and pull request templates (#80).
- ChatGPT desktop app plugin (tracer): `openai-plugin/`, installed with `codex plugin marketplace add hmoodie-gif/report-builder`; the builder page asks ChatGPT for full screen, card and section views for inline (#142). It comes with the AI Attack Framework report (the Artex example: every card, its plan and full draft), seeded into the reports folder on first open.
- Example checks on the ARTEX pack (`tests/run_example.py`, `tests/example-expect.json`): a difference fails `check_all.py`; one browser lookup for every test runner (`tests/browser.py`), and pinned test dependencies (`requirements-dev.txt`) (#77).
- GitHub check on every pull request and push to main, on Windows (`.github/workflows/check.yml`) (#79); Linux checks dropped on 2026-12-08 (no Linux release for now).
- The Artex worked example ships with the install: "open the Artex example" (plugin skill `open-example`, command `/report-builder:example`) publishes it as your own private builder with its 341 evidence cards, plan and full draft; the full text of its 40 sources comes with the plugin for quote checks. From a clone: `make_artifact.py artex --store packs/artex/example/store`.
- Public report-writing skills in the plugin: `report-writing`, `report-writing-orchestrator`, `report-writing-review` (no organisation- or person-specific rules; set your own author, spelling standard and contact line).
- The `report-builder-pack` skill ships in `.claude/skills/`, so a clone has the whole pack-making process with the Python tools.
- The Artex example now ships one draft, Draft 5 of the AI attack frameworks report ("AI attack frameworks: more reach, no new ways in"), with its Framework tab rewritten to match. It replaces Drafts 3 and 4. Author and organisation names and the contact address are taken out.
- The AI Attack Framework example's Framework tab is filled out from the current draft: hypothesis and its history, key judgement, audience, reader actions, why now, questions to answer, and a plan for every section of the draft (#157).
- Sources register in every report (#44): one record per source (`sources/<citekey>`) with its text, marked by page or section (`sourcetext/<citekey>`, split into chunks over 256 KiB), in a Sources view of the library: add, edit and delete by hand, citekeys checked, delete only after a confirm naming the cards that cite it. Folder packs may supply a read-only `sources` list; the Artex example's 41 sources (39 with full text) come in its `pack-data.json`. Documented in `DATA-MODEL.md`, "Sources".
- Many-to-many sources (#44, Heath's decision of 8 December): a card may cite several sources through an optional `cites` list (`[{key, loc, quote?, role?, eid?}]`, role supports, qualifies, contradicts or context) beside its headline quote, and a source lists every card that cites it through any field (citation, quote, cquote, cite, cites, source). The Sources view shows "Cited by N cards, M quotes"; the AI Attack Framework example's 250 findings carry their 944 register quotes as `cites`.
- Quote check (#45, spec #43, ADR 0005): every quote a card holds (the headline quote, the qualifying quote and every `cites` entry) is checked word for word against its source's text under the cited page or section. Each card shows a badge (Verified, Found elsewhere with the page, Not found, No source text), its details list every entry, the Sources view gives each source's tally, and **Check quotes** in the library lists every quote to look at with a jump to its card. Results are worked out in the page and never stored; nothing on a card changes. One matcher (`desktop/lib/quote-match.js`) serves the page and the MCP server's `check_quote` (which now also checks the quote against the source text when the report holds it) and `add_cards`; `check_quotes.py` in the plugin follows the same rule, checks `cites` quotes too, and has a `sources <folder>` mode; shared test vectors hold both to it. The rule is the spec's: letters and digits in order, so case, punctuation, quote marks, dashes and spacing no longer fail a quote. In the AI Attack Framework example, 915 of the 944 `cites` quotes are verified at their cited location; the other 29 cite the one source with no text (Dragos).
- Framework skill in the chat: Claude suggests a narrower hypothesis, questions to answer, section plans and a draft key judgement, each shown on the Framework tab for Accept or Dismiss and logged in Claude edits (#109).
- Style settings per report (#69, ADR 0008): author, voice, spelling, date format, uncertainty scale and header mark, kept in `meta/style` and edited in Settings, Style, each field with "Use the default". A pack's `style` in `pack.json` is its default; the built-in default is neutral (no author, "we", US English, FIRST CTI SIG, mark "Report Builder"). Draft review, Framework review and plan card suggestions are built by one prompt helper that adds the style and fences the data; the chat skills read the same style. The Artex example sets TIA as author and Australian English.
- Format versions on every stored document (#50): each document carries `v` (the pack manifest `formatVersion`), old documents upgrade in memory through one registry of migrations (`desktop/lib/formats.js`) and are written in the new shape only on the next save, and a document from a newer builder opens read-only with a message. `validate_pack.py` refuses a pack with a newer `formatVersion`. Contributor steps in `DATA-MODEL.md`, "Format versions".
- References list and pre-export check (#46, spec #43): the export ends with a **References** appendix, one entry per source the report cites (from its Sources record: publisher, title, date, URL, accessed), by first citation or A to Z (Settings, References). Export draft first shows any unknown citekeys, citations with no location and card-id citations (`[M-03]`), each with Go to section, and always offers Export anyway; Check citations runs it on demand. Cite and Insert quote now write the card's citation or one built from its source and location, never the card id, and say so when a card has no source. The Artex example's Markdown export gains its References list (`tests/export-golden/` updated).
### Changed
- The IBM Plex fonts are bundled (`engine/fonts/`, SIL Open Font License 1.1) and inlined into every page, so a builder loads nothing from the network when it opens; Google Fonts and its MCP App CSP entries are gone. `PRIVACY.md` says what can leave the machine and when (#76).

### Changed
- One export model: the Markdown export (Copy, Download .md, Report output) is now rendered from a neutral model of the draft that the HTML and Word exports and the appendices will share. The output is unchanged, byte for byte (#56).

### Removed
- The plugin directory submission guide (`docs/release/plugin-submission.md`): the tool ships from GitHub only, not through Anthropic's plugin directory.
- ATT&CK ID checks: the Check ATT&CK IDs button, the pack `attack` block (now ignored, with a warning from `validate_pack.py`) and the MCP App's `mcp.*` ops. On the backlog (`BACKLOG.md`).

### Fixed
- Drag and drop in Build is lenient (#188): a card or element dropped anywhere in a section lands, not only exactly over the Write area. The heading, claim and margins place it in the Write area above or below the nearest element by the mouse's height; a paragraph's top or bottom edge places a card above or below it, and its middle still links the card to the paragraph. Same in the Claude artifact and the ChatGPT and MCP views.
- `check_all.py` now rewrites the ChatGPT plugin (`openai-plugin/`) after the Claude plugin, and the GitHub check fails if either folder differs from the build: an engine change no longer leaves the ChatGPT copy one build behind (mcp test 59 failing on main). It also writes it before the MCP tests, so a stale copy can no longer block the run.
- A save from another open tab of the same builder is no longer logged as "changed outside this page".
- Snapshots save in the desktop app and the MCP App (the store refused `~` in document paths).
- A builder published without bundled files no longer logs two "not found" errors on every load.
- On Windows, the MCP App read no card types from a built page (the page was written with CRLF line ends); builds now write LF on every OS.
- On Windows, a save waits out a brief file lock (a reader, the indexer, antivirus) instead of failing the rename.
- Builds no longer leave changes to the generated `card-ids.md` files in pull requests (#29).
- The MCP App's image test no longer fails now and then on Windows: it has a report of its own, so the export test's autosaved draft can no longer push the SVG out of view, and it scrolls each image into view because the page loads images lazily (#180).

### Changed
- The header's "TIA" mark is now an optional pack `mark` (none by default); the public pack is titled "AI Attack Framework report"; the base template's subtitle no longer names TIA.

## [0.1.0] - 2026-12-08 (internal, not released)

The first versioned state of the builder, summarised from the merged pull requests.

### Added
- One engine, one pack per report, built by `build.py` and checked by `check_all.py` (smoke, overflow at 1366 and 1920 px, runtime tests for the base template).
- Framework tab: Why / Hypothesis (working hypothesis, hypothesis history, intention, reader actions, questions to answer), Sections, Review, and a stage strip (#20, #42, #91, #122).
- The builder as a Claude artifact: base template with its own database, Claude edits tab with Suggest only and Edit directly, Snapshots and Restore, first-run steps, bundled evidence, Install as app with folder backup (#99).
- Claude plugin (`plugin/`): make a builder, load evidence with word-for-word quote checks, coach a section, writing craft, title ideas, edit a draft (#99).
- MCP App: local server, page bridge, live changes, Claude's tools arriving as suggestions, exports, inline card and section views, a Windows install bundle, and install from GitHub (#41, #88 to #90, #92, #93, #130).
- Desktop app (Electron) opening every workspace (#1, #2).
- Vulnerability element: CVE and CVSS cards found in the evidence (#26).
- Flow board drag, link all suggestions, and Edit this element (#100).

### Changed
- Details open in a left panel on every tab; Flow moved to the backlog; the Claude tab removed in favour of chat skills (#99, #125).
- Build: visual elements split from Evidence and notes (#121); the Write area follows the theme (#8).

### Fixed
- The suggest_edit quote check no longer flags any quoted text (#130).
