# Pack spec

**The published contract** is the JSON Schema in [`schema/`](schema/): [`pack.schema.json`](schema/pack.schema.json) (this file's `pack.json`), [`manifest.schema.json`](schema/manifest.schema.json) (the keys a runtime builder's `pack/manifest` may set), [`card.schema.json`](schema/card.schema.json), [`table.schema.json`](schema/table.schema.json) and [`draft.schema.json`](schema/draft.schema.json), with every limit the page keeps (lengths, counts, id patterns). Point an editor at them to check files as you write. Each way to break the contract has a stable reason code and a plain sentence in [`schema/reasons.json`](schema/reasons.json); `validate_pack.py` and the page give the same codes, and `tests/test_schema.py` with `tests/schema.js` hold the schema, the validator and the page to the same answers on `tests/fixtures/schema/`. A part the page would drop or shorten (an over-long field, a link that is not http(s), too many entries) is a `validate_pack.py` warning; a card the page would leave out is an error.

A pack is a folder `<name>/` with `pack.json` (what the report is called and how to show it) and `extract.py` (reads the report's files, returns cards). `validate_pack.py` checks both; `build.py` refuses to build on errors.

**Where a pack lives.** `build.py` finds it through `packpaths.py`: `packs/` in the builder (only the packs that ship: `base`, `artex`), then each folder in `RB_PACK_DIRS`, then `<Research>/builder-packs/` (`RB_RESEARCH`, or the builder sitting at `<Research>/tools/report-builder`). A private report's pack goes in the Research repo's `builder-packs/`, never in the builder repo. `build.py` writes `dist/` and `card-ids.md` into the pack's own folder.

**Paths.** `extract(repo_root)` gets the Research folder `build.py` found, or `None`. A pack in `<Research>/builder-packs/<name>/` should find its files from where it sits (`Path(__file__).resolve().parents[2]` is the Research folder), so it builds from any `RB_PACK_DIRS` setting. A pack that relies on `repo_root` sets `"needsResearch": true` in `pack.json`: with no Research folder found, `build.py` skips it (exit code 3) and `check_all.py` lists it as skipped. To use an engine helper (`engine/corpus_cards.py`), load it from the folder in the `RB_BUILDER` environment variable, which `build.py` sets before it runs `extract.py`.

## `extract.py`

```python
def extract(repo_root) -> {
    "built": "2026-10-28",            # shown in the header ("evidence built ...")
    "cards": [...],                   # see below
    "tables": {"name": {...}},        # reference tables, see below
    "framework": "markdown text",     # optional. If blank, build.py uses framework.md in the pack's folder; if that is missing too the page coaches the author into writing one
    "filterOptions": {"<filter id>": [{"k": "...", "label": "..."}]},  # optional; default is the unique values on the cards
    "sources": [{"key": "cisa-volt-2024", "title": "...", "publisher": "...", "date": "...", "url": "https://...", "accessed": "...",
                 "licence": "", "kind": "web", "text": "<!-- page: 1 -->\n..."}],  # optional: the Sources register (DATA-MODEL.md, "Sources"), shown read-only
}
```

Read-only on the report's files. Presentation choices (subtitles, snippets, which facts to list) live here, in Python.

## Card

Required: `id` (unique string), `type` (a key from `pack.json` types), `title`.

| Field | Used for |
|---|---|
| `body`, `bodyFormat` (`text` or `md`) | Drawer text and the card's default snippet. The text "Add to report" puts in the report. |
| `quote`, `source`, `loc` | The quote shown in the drawer and put in report output. `quoteFooter` overrides the line under the quote (default `source · loc`). `quoteLabel` overrides its heading. |
| `citation` | Text added after the quote in report output when the manifest has `quoteCite: "card"`, for example `[censys2025, p. 3]` |
| `cquote`, `cloc`, `cquoteFooter` | Qualifying quote (drawer only) |
| `cites` [{key, loc, quote?, role?, eid?}] | Every source the card rests on, beyond its headline quote: citekey, `p. N` or `§N`, the exact words, `supports`/`qualifies`/`contradicts`/`context` (default `supports`) and the evidence register row id. Drives the Sources register's counts (`DATA-MODEL.md`, "Which sources a card cites"); the report still prints only the headline quote. |
| `confidence`, `reliability` | Optional grading. `confidence`: `high`, `moderate` or `low`, the analyst's confidence in what the card says. `reliability`: `{source: "A" to "F", info: "1" to "6"}` (either part alone is fine), the source's reliability and the information's credibility on the Admiralty code. Shown and set in Details, filtered in the Library, and added after the card's citation when a draft's export has **Show grading** on (`DATA-MODEL.md`, "Grading"). A value off the scales is left out with the reason code `grading`. Neither name can be a filter's field. |
| `quotes` [{text, src}] | Several quotes (drawer block `quotes`) |
| `links` [{url, label}] | Source links (drawer block `links`) |
| `facts` [[label, value] or [label, value, url]] | The key/value list in the drawer |
| `detailFacts` (same shape) | Extra lines "Add to report" puts in the report, under the body. None by default. |
| `chips` [{title, ids}] | Clickable id chips in the drawer (empty groups are skipped) |
| `refs` [ids] | What this card cites. Drives "Cited by" on the cited cards. An id that isn't a card shows as a disabled chip (a warning at build, not an error). |
| `sub` | One-line subtitle on the library card |
| `snip` | Snippet on the library card. Omit for the first 170 characters of `body`. `""` for none. |
| `itemSnip` | Snippet on the draft element. Omit for the first 200 characters of `body` (none if `snip` is `""`). |
| `cardTitle`, `drawerTitle` | Shorter title for the library card, different title for the drawer |
| `search` | Extra text the library search matches |
| `drawer` | Order of drawer blocks. Default: `body, quote, cquote, quotes, facts, links, chips`. |
| any field named by a filter | For example `theme` (string) or `mods` (list) |
| `meta` | Free-form; library search matches its values |

## `pack.json`

| Key | Meaning |
|---|---|
| `formatVersion` | The pack format, a whole number (1 today; missing means 1). `validate_pack.py` refuses a pack whose format is newer than the builder reads, and names it, so an older builder never builds a pack it would misread. A runtime builder's `pack/manifest` carries the same key. See `DATA-MODEL.md`, "Format versions". |
| `id`, `title`, `pageTitle`, `subtitle` | Header and artifact title |
| `mark` | Optional short mark (up to 6 characters) in a box beside the title; none when left out |
| `jira` | `{key, url}`: optional. When given, `url` must be https and end in `/<key>`; it shows as a link in the header. |
| `design` | `"console"` gives the built page the Report Builder Console look (`engine/design-console.css`): grey ISA-101 field, element colours with glyphs, a Settings menu at the far top right, dark on every load. Every pack in this repo uses it. |
| `runtime` | `true` only in `packs/base`: the built page is the base template. It bakes in no cards and loads its evidence from its own artifact database (`DATA-MODEL.md`, "Runtime pack"). The other keys are then the defaults a builder starts with. |
| `jiraBase` | Runtime pack only: the link prefix that Report settings puts before a ticket key. |
| `storage` | Prefix of the browser storage keys. Changing it orphans viewers' local copies. |
| `exportSlug` | File name prefix for "Download .md" |
| `idPattern` | Regex source matching a card id inside text, so ids in notes and the framework become chips |
| `unknownRefHint`, `citedByTitle` | Tooltip for an id that isn't a card; heading of the "cited by" list |
| `quoteCite` | `none`, or `card` to add each card's `citation` after its quote in the report |
| `style` | Optional: this builder's default style (`{author, voice, language, dateFormat, uncertaintyScale, reliabilityScale, reliabilityLabels, mark}`, any subset; `DATA-MODEL.md`, "Style"). A report's own `meta/style` wins field by field; a field set in neither takes the built-in default (no author, voice "we", `en-US`, FIRST CTI SIG, mark "Report Builder"). The Artex pack sets TIA's author and Australian English; a private TIA pack sets `{"author": "TIA", "voice": "name", "language": "en-AU", "dateFormat": "en-AU", "mark": "TIA"}`. `validate_pack.py` refuses an unknown field or value. |
| `frameworkExpand` | Regex source for a framework section whose `###` sub-headings get their own jump-to entry |
| `attack` | Not read: the builder does not check ATT&CK IDs. `validate_pack.py` warns when a pack still has one. |
| `types` | `[{k, label, colour: "#RRGGBB", role, glyph?, tint?}]` in library order. `k` is letters, digits, `_` or `-`, and not `note` or `gone` (the page keeps those for "Your point" and for a card that left the library). `tint` highlights that card type (old look only). The first colour also colours framework sub-headings (old look only). With `"design": "console"`, a type may also take `glyph`: one of `square`, `diamond`, `triangle`, `disc`, `quote`, `hexagon`, `target`, `ring`, `half`, `bracket`, `shield`; without it, types take them in that order. `role` is required: one of `quote incident finding entity defence analysis limit source vulnerability` (see `ELEMENTS.md`; the build makes a `vulnerability` type's cards itself); `glyph` overrides the role's glyph. |
| `filters` | `[{id, field, label, aria, options?}]`: drop-downs in the library. `field` may hold a string or a list. `options` is `[{k, label}]`; without it (and without `filterOptions` from the extractor) the options are the values found on the cards. |
| `tabs` | `[{id, label, tables: [names]}]`: reference tabs after Build (and Framework, if there is one) |

## Tables

```
{"intro": "{n} of {total} rows ...", "search": "placeholder (omit for no search box)", "cls": "cov" (optional),
 "filters": [{"id", "label", "options": [{"k", "label"}]}],
 "columns": [{"label", "title"?}],
 "rows": [{"open": "<card id>", "search": "hidden text", "tags": {"<filter id>": ["value"]}, "cells": [...]}]}
```

A cell is a string or `{t, sub, cls, pill, title, link, q, strong, faint}`: `cls` is a CSS class (`num`, `yes`, `part`, `no`), `pill` is `ok`/`mid`/`no`, `q` styles a quote, `sub` is a second muted line, `link` adds an "Open source" link. A row with `open` opens that card's drawer when selected.

## Framework: what the report guide reads

The guide on each draft section is built from the framework markdown. Under the `##` heading that `frameworkExpand` matches (normally "Report shape"), every `### N. Title` is an entry. Inside it, every top-level bullet `- **Label:** text` is a step (nested bullets belong to the step above). The bullet labelled **Evidence** lists card ids: those ids become chips that tick when the card is on the section, with an "Add the missing" button. Every other label (Claim, Reader takeaway, Point, Must do, ...) becomes a step the author ticks by hand. The Coach button (needs the `sample` capability) sends the entry and the section's cards to Claude and gets gaps and questions back, never prose. A framework with no such entries hides the guide and the coach. Nothing in the engine names a label other than Evidence.

## Draft export

"Export draft" and the Report output tab produce the same Markdown: section titles as `##`, your own points as text, each card as `###` heading + details (if switched on) + the card's report text + quote. An image element becomes `![alt](/_blob/<id>)` plus its caption in italics. Export draft also offers the same report as one HTML file (Download .html) and on paper (Print or save as PDF): there an image is inside the file itself.
