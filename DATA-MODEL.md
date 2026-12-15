# Report builder: store layout

> **In a folder:** the same documents are JSON files, one per document path, in `<research item>/builder/store/` (`lib/store.js`), with the same limits. A Claude session can read and write them there directly; an open page picks changes up live.

The Build tab keeps its drafts in the artifact's shared document store (the `db` capability). The layout is the same for every pack; each pack is its own artifact, so each has its own store. This file is enough to write a draft into it with a JSON tool. Source of truth for the code is `engine/template.html` (`sanitize`, `sanitizeIndex`, `flush`, `applyMeta`).

## Documents

| Path | Holds |
|------|-------|
| `meta/drafts` | The list of drafts, in display order (the tab order). |
| `drafts/<id>` | One draft. |
| `meta/framework` | The framework as edited in the page. |
| `canvases/<draftId>` | The canvas around a draft. |
| `suggestions/<id>` | A change Claude suggests to a draft (MCP App tools), waiting for the analyst's Accept or Dismiss. See "Suggestions" below. |
| `meta/settings` | The report's **Claude edit setting** and the references list's order (`refOrder`, #46). See "Claude edits" below. |
| `meta/style` | The report's **style** (author, voice, spelling, date format, uncertainty scale, header mark). See "Style" below. |
| `claudeEdits/<id>` | The edit record: one entry per change Claude made or suggested, with why. See "Claude edits" below. |
| `snapshots/<draftId>~<n>`, `snapshotIndex/<draftId>` | **Snapshots** of a draft and their list. See "Claude edits" below. |
| `sources/<citekey>`, `sourcetext/<citekey>` (and `sourcetext/<citekey>~<n>`) | The report's **Sources** register: one record per source, and its text. Every pack. See "Sources" below. |
| `blueprints/<id>` | The report's own **Blueprints**, beside the built-in ones: a report shape with guidance and authoring rules that a draft can follow. Every pack. See "Blueprints" below. |
| `deletedCards/<card id>~<n>` | A card the MCP tool `delete_card` took out of a standalone report: `{v, card, at, by, reason, uses, data}`, `data` the card as it was. `restore_card` puts it back and deletes the record. Ids here are never handed out again by `add_cards`. The page does not read these yet. |
| `pack/manifest`, `cards/<card id>`, `tables/<name>` | **Runtime pack only** (a builder made from the base template): the evidence itself. See "Runtime pack" at the end. |

Document paths have an even number of segments, so both of these are documents. A document can't exceed 256 KiB. Every document carries its format version (`v`); see "Format versions" next.

## Format versions

Every stored document says which shape it is in, so an older document keeps opening after an update and a document from a newer builder is never damaged by an older one.

- **The field.** `v`, a whole number, on every document: `meta/drafts`, `drafts/*`, `canvases/*`, `meta/framework`, `meta/plan`, `meta/flow`, `meta/cardedits`, `meta/settings`, `meta/seeded`, `meta/artifact` (the MCP App's), `suggestions/*`, `claudeEdits/*`, `snapshots/*`, `snapshotIndex/*`, the focus document, `cards/*` and `tables/*`. The pack manifest uses `formatVersion` instead, in `pack.json` and in a runtime builder's `pack/manifest`. Every kind is at version 1 today. **A document without one is version 1**: everything saved before 8 December 2026 opens unchanged.
- **One registry.** `lib/formats.js` lists every kind with its current version and its ordered migrations, `(doc) => doc`, one per step (`migrations[0]` turns version 1 into 2). `build.py` puts it into the page; the MCP App's server requires it; `validate_pack.py` keeps the pack format as `PACK_FORMAT`, held equal by `tests/test_formats.py`.
- **Loading** runs the steps a document needs, in memory. Nothing is written on load: the upgraded shape reaches the store only with the next save the page (or tool) makes for its own reasons.
- **Saving** writes the current version (`fmtSave` in the page; the MCP App's suggestions and `meta/artifact`; `import_draft.py`). A Claude session writing a document writes `"v": 1`, and keeps the version of a document it changes.
- **A newer document** (its version above the page's) is read as well as the page can and never written over:
  - a draft, or a draft's canvas: that draft opens read-only, with "Saved by a newer Report Builder (format N). Update the builder to edit it." under the board head and "View only (newer format)" as the status. Unsaved local edits to it are kept and offered as a new draft. Other drafts stay editable;
  - `meta/plan` or `meta/flow`: the Framework tab is read-only and says so; `meta/drafts`: the list is read, and New draft, Rename, Archive and Delete wait; `meta/framework`, `meta/cardedits`, `meta/settings`, `snapshotIndex/*`: read, never written (a card edit or a change to the Claude edit setting says it was not saved; no new Snapshot is taken for a draft whose index is newer);
  - `cards/*`: left out of the library and listed in Evidence with the reason; `tables/*`, `suggestions/*`, `claudeEdits/*`: left out (never deleted); `pack/manifest`: read, and Evidence says it is newer and refuses to write it;
  - the MCP App's `read_draft` shows a newer draft with `newer_format`, and `suggest_edit` refuses it.
- **Tolerant reads stay as they are.** They do not change the shape, so they are not migrations: a draft section written with `items` loads as `elements`, a card element's old `note` loads as its `text` (saves write `elements` and `text`); a plan with a single `action` gets it as its priority reader action. Unknown keys are dropped by the page's cleaners (`sanitize`, `sanitizeCanvas`, `plSanitize`, `rtCard`, ...) as before.
- A Snapshot's `draft` carries the draft's own `v`, and a Restore reads it through the `drafts/*` migrations.

### Changing a stored shape (for contributors)

1. **Bump**: in `lib/formats.js`, add one migration to the kind's `migrations`: a pure function from the old shape to the new one that returns a new document (the version rises with it; `current` is the number of migrations plus one). For the pack manifest, also raise `PACK_FORMAT` in `validate_pack.py`.
2. **Change the writer and the cleaner** in `engine/template.html` (and `mcp/` if it reads the kind) to the new shape. They see only current documents: the migration has already run.
3. **Add a fixture**: keep the old document in `tests/fixtures/formats/store/<path>.json` (it is the input the migration must handle) and add one saved by the new builder beside it, under a new name.
4. **Add a test** in `tests/formats.js`: the old fixture loads in the new shape, nothing is written on load, and the next save writes the new version. `tests/test_formats.py` fails if a kind has no fixture. Then `python -I check_all.py ""`.

### `meta/drafts`

```json
{
  "drafts": [
    {"id": "main", "name": "Draft 1"},
    {"id": "d-k3x9a1bq", "name": "Executive cut", "createdAt": "2026-10-28T04:12:00.000Z"},
    {"id": "d-old", "name": "Old outline", "archived": true}
  ],
  "updatedAt": "2026-10-28T04:12:00.000Z"
}
```

- `id`: letters, digits, `_` and `-` only, 1 to 64 characters, unique. Anything else is ignored by the page. The page makes ids like `d-k3x9a1bq`. Pick any readable id, for example `claude-1`.
- `name`: up to 60 characters (longer names are cut). The list is authoritative for names and order. If a name is empty the page shows "Draft N".
- `createdAt`: optional ISO time. `main` has none.
- `archived`: optional, `true` only. An archived draft leaves the tabs and sits in the **Archive** drop-down after them, where anyone can open it, copy from it or restore it (Archive and Restore buttons beside Rename). Its document is unchanged. The page opens on the first draft that is not archived, and the 10-draft limit counts only drafts on the tabs.
- "New draft" is disabled at 10 drafts. A longer list written by someone else is still shown in full.
- If this document doesn't exist, the page behaves as if it were `{"drafts":[{"id":"main","name":"Draft 1"}]}`. The page creates it only when a user creates, renames or deletes a draft, never on load. If you write it first, include the `main` entry or Draft 1 disappears from the tabs (its document is kept).
- `set` replaces the whole document. Read it, add your entry, write it back.

### `meta/framework`

The report framework as edited in the page, one per report (every draft uses it). The page no longer edits it: the left panel's Read, Edit and Coverage views are gone, and it is read only to seed `meta/plan` while no plan is saved. An edit left unsaved from before is still finished on the next load.

```json
{"md": "# Report framework: …\n\n## Report shape\n\n### 1. A claim\n<!-- key: 1 -->\n\n- **Claim:** …\n- **Evidence:** A-02, M07\n", "base": "1x9k2c", "updatedAt": "2026-11-02T00:00:00.000Z"}
```

- `md`: the framework as Markdown, in the same format as the report folder's file (up to 200,000 characters). `null`, or no document: the page uses the built-in framework (the folder's file at build time).
- Each Report shape entry has `<!-- key: K -->` on the line after its heading: the key that a section's `fw` points to. A file without these comments uses the entry number (or a slug of the title), as before; the editor writes the comments on the first save, using those same keys, so links survive renaming and reordering. Readers never see the comments (`fwShow`).
- `base`: a hash of the built-in framework this copy was edited from. When a later build changes the folder's file, the page offers "Use the folder's version" or "Keep this copy". Nothing is merged.
- To bring the page's copy back to the report folder: Copy as Markdown or Download .md in the page, or ask a Claude session to read this document and write the file. Pages never write to report folders.

### `drafts/<id>`

```json
{
  "name": "Executive cut",
  "sections": [
    {
      "id": "s-intro",
      "title": "Why production stops",
      "elements": [
        {"uid": "i1", "kind": "card", "ref": "M-03", "text": "JLR shut down proactively.", "details": true, "detailsText": "Edited details for this element."},
        {"uid": "i2", "kind": "note", "text": "My own point goes here."}
      ]
    }
  ],
  "updatedAt": "2026-10-28T04:12:00.000Z"
}
```

- `name`: informational copy of the list name. The page rewrites it on save. The list wins.
- `sections`: ordered. Each section has `id` (string, unique within the draft), `title` (string, may be empty) and `elements` (ordered array). Two optional fields drive the report guide (never exported):
  - `fw`: the Section plan this section follows: the plan's `fwKey` (the number of a `### N. ...` heading under "Report shape", `"3"`, or a slug when the heading has no number) or, for a plan made in the Framework tab, the plan's `id` (`sp-…`). Letters, digits, `_`, `.`, `-`, 1 to 64 characters; anything else is dropped. "Start the draft from the framework" (Framework tab, and Build's empty draft) adds one section per plan that no section follows yet, in reading order: `title` = the plan's heading, `fw` = its `fwKey`, else its `id`, `claim` = its first judgement on one line, and its evidence wanted as cards in the tray (not in the report). It never changes a section already there. An entry the framework no longer has is kept and shown as "not in the framework now". A section can instead follow a blueprint's section: `fw` = `bp.<blueprint id>.<n>` (`bp.campaign.3`, see `meta/draftopts`), which shows that section's guidance where a Section plan's guide would; **Stop following** removes the `fw`.
  - `done`: the guide steps the author ticked, as keys: a judgement's id, `"closing"`, `"purpose"`, or another step's label in lower case. Up to 12. Ticks stored under the Markdown framework still count (`"claim"` for the first judgement, `"reader-takeaway"` for the closing judgement) and are cleared when the step is unticked. Evidence wanted is never stored: it ticks itself from the cards on the section.
  - Both are left out when unset, so a draft written before the guide is unchanged on load and on save.
- Elements come in five kinds (`card`, `note`, `image`, `table`, `visual`):
  - **Old drafts:** a section written with `items` loads as `elements` (when `elements` is absent), and a card's old `note` loads as its `text` (when `text` is absent). Saves write only `elements` and `text`. Because of this, **annotations written before this change are now report text and appear in Report output and the export.**
  - `{"uid", "kind":"card", "ref":"<card id>", "text":"", "details":false}`: a piece of evidence from the library, with the author's report text (`text`, Markdown, optional). In the page the text box is hidden until the pen button is pressed (UI-only state, not stored) and is always shown when `text` is not empty. `details` (optional boolean, default false) puts the card's details (its text, plus date, country, sub-sector, downtime, cost, actor and initial access for incidents) in the report output and export. **In the report or supporting:** a card element is in the report only when `details` is true or its `text` is not empty; any other card is *supporting*. Supporting cards are not in Report output or the export. They are not on the board or in Report output: they are small closed boxes in the **Elements** tab of the side panel (Elements, Framework, Claude), listing the supporting cards of the section you last clicked into, and "Add to report" turns `details` on. No stored field changes, so old drafts open as before, but a card that was in a draft with neither details nor text no longer exports until it is added to the report. Notes and images are always in the report. In the report a card reads: `### title`, its details (if on), its text (if any), then its quote. An unknown `ref` is dropped when the page loads, and lost on the next save.
  - `detailsText` (optional string, Markdown, up to 20000 characters): the author's edited details for this element only. Absent means the report uses the card's own details. When present it replaces them in Report output and the export (an empty string means the author cleared them). It is kept when `details` is switched off, so adding the details back restores the edit; removing the field restores the original. It is never written to the card, so the library, the Details panel and other elements of the same card still show the original. Dropped on load if it isn't a string, and only read on card elements. Drafts without it are unchanged.
  - `grading` (optional, `{confidence?, reliability?: {source?, info?}}`): the analyst's grading of the card in this draft, in a builder whose evidence is read-only ("Grading", below). Absent means the card's own grading, if it has one.
  - `{"uid", "kind":"note", "text":""}`: the author's own point.
  - `{"uid", "kind":"image", "asset":"<id>", "caption":"", "alt":""}`: an uploaded image (the `assets` capability). `asset` is the 32-character hex id the upload returned; the page shows it from `/_blob/<id>`. Never store a data URL: a draft document is capped at 256 KiB. An element whose `asset` is not 32 hex characters is dropped on load. `caption` and `alt` are cut to 300 characters. The report output shows the image with its caption; the Markdown export writes `![alt](/_blob/<id>)` and the caption on the next line in italics (the CMS needs the file itself separately). Removing the element does not delete the asset: a copied draft shares it.
  - `{"uid", "kind":"table", "md":"", "caption":"", "wide":true}`: a **table element**. `md` is one Markdown table (header row, separator row, body rows, every line starting with `|`; a `\|` is a pipe inside a cell; `:---:` and `---:` align a column), up to 20,000 characters. `caption` is one line, up to 300 characters. `wide` is present only when true. Always in the report. Build shows the table formatted, with Edit table for its Markdown (cells pasted from a spreadsheet become a table). Report output shows it, then the caption in italics; a wide table runs wider than the 880 px text column, centred on it, up to `min(view width, 1360 px)`, and scrolls inside its own box when wider still. The Markdown export writes `<!-- table: wide -->` on the line above a wide table, the table, then a blank line and `*caption*`; the page's Markdown renderer and `import_draft.py` read that marker back. A table element cannot go on the Canvas. A paragraph (`note`) that holds a Markdown table offers **Make table element**, which splits it into the text before, the table (with the wide marker and an italic caption line under it, if any) and the text after.
  - `{"uid", "kind":"visual", "title":"", "goal":"", "instructions":""}`: a **visual element**, the author's own note about a visual still to be built: `title` (one line, up to 200 characters), `goal` (the high-level aim, up to 4,000) and `instructions` (what the agent that builds it should follow, up to 20,000). It sits at its place in a section but is **never in the report**: not in Report output, the export or the Elements tab, and not sent to Claude prompts except as a title and goal in canvas title suggestions. Other kinds are cleaned the same way on load; a visual with other fields keeps only these three.
- `uid`: required, unique within the draft, letters, digits, `_` and `-` only. Other characters are stripped; a missing or duplicate uid is replaced, and the page then shows a different uid from the one you wrote.
- `updatedAt`: ISO time. Not read by the page.
- `page` (optional, written by the page on every save): `{"tab": "<random id of the page instance>", "sig": "<pageSig of the sections it wrote>"}`. A page that receives a draft whose `sections` still match `sig` knows another tab or window of the builder saved it, so it does not log the change as "changed outside this page". Any other writer (Claude, a script) need not touch it: a change to `sections` that keeps an old `page` no longer matches and is logged as usual.
- `drafts/main` is Draft 1, the original single draft. Its existing content is kept as is; it has no `name` until the page next saves it.

### `canvases/<draftId>`

The Canvas view's whiteboard for one draft: the loose items around the draft frame and where the frame sits. It is never exported and never read by Report output, coach or craft prompts. The draft itself stays in `drafts/<id>`; moving an item between the frame and the canvas writes both documents, the one that gains the item first (the draft for a move in, the canvas for a move out), so a failed second write leaves the item in both places, never in neither.

```json
{
  "frame": {"x": 0, "y": 0},
  "items": [
    {"uid": "c1", "kind": "card", "ref": "M-03", "x": -320, "y": 380},
    {"uid": "c2", "kind": "sticky", "text": "Maybe lead with JLR?", "colour": "orange", "w": 220, "x": -560, "y": 200},
    {"uid": "c3", "kind": "title", "text": "Why production stops, not why it starts", "x": -560, "y": -40}
  ],
  "groups": [
    {"id": "g-k3x9a1bq", "label": "Access vectors", "colour": "purple", "x": -1120, "y": -40, "w": 1040, "h": 430}
  ],
  "sections": [
    {"id": "k9d2x1", "title": "Alternative opening", "x": -1500, "y": 500, "elements": [{"uid": "e1", "kind": "note", "text": "Lead with the plant that stopped"}]}
  ],
  "updatedAt": "2026-11-02T00:00:00.000Z"
}
```

- `frame`: the draft frame's top-left on the canvas, in CSS px at 100% zoom. Missing: `{x:0, y:0}`.
- `items`: up to 400; extra ones are dropped on load. Each has `uid` (letters, digits, `_`, `-`, up to 64; a missing or duplicate uid is replaced), `kind`, and `x`, `y` (whole px, kept within ±10000).
  - `visual`: `title`, `goal` and `instructions` as for a draft visual element (same limits). A loose visual is dragged from the library or added with the Visual button; dropping it into a section, or "Put into the draft", makes the draft element, and taking that element out puts it back, with the same three fields.
- `card`: `ref` must be a card id of the pack, or the item is dropped. Optional `text`, `details` (true), `detailsText` and `grading`: a loose card has report text like an element in Build. Its details are only expanded for reading on the canvas, never switched into the report there. `details` and `detailsText` set while it was in the draft are kept and go back in with it.
  - `sticky`: `text` (up to 4000 characters), `colour` (`orange`, `purple`, `blue`, `green`, `red` or `grey`; anything else becomes `orange`), `w` (width, 160 to 600, default 220).
  - `title`: a title idea, `text` on one line, up to 200 characters.
  - Any other kind is dropped.
- `groups`: up to 40 labelled boxes. `id` (letters, digits, `_`, `-`; replaced when missing or a duplicate), `label` (one line, up to 80 characters), `colour` (the sticky colours; anything else becomes `purple`), `x`, `y`, and `w` (200 to 8000) and `h` (120 to 8000). Membership is **not stored**: an item belongs to the smallest group whose box holds the item's top-left corner plus 20 px across and 14 px down (where its grip is). Moving a group moves the items in it. A group put into the draft becomes a section: its label is the title (or, with no label, its first title idea), and its other items become elements in reading order (rows top to bottom, 60 px tolerance, then left to right). Title ideas become "Your point".
- `sections`: up to 20 whole sections **beside** the draft (not in the report). Each has the draft section's shape (`id`, `title`, optional `fw` and `done`, `elements`, all cleaned by the draft's own rules) plus `x`, `y` (the top-left on the canvas, within ±10000). A section has every tool a draft section has: its title, points, cards, images, ATT&CK check, coach and writing craft. Dropped on the draft frame, or put in with its menu, it becomes a draft section with its elements (new ids only where they clash). A draft section taken out (button or drag onto empty canvas) becomes one of these. Coverage of Section plans and the library's "On draft" count the draft only. Edits made inside one are saved to this document alone.
- A missing document means an empty canvas. The page writes it only after a change, never on load. "New draft → Copy" copies the canvas with new uids; deleting a draft deletes its canvas.
- Last writer wins, as for drafts. A change from another viewer waits while this viewer is typing in an item or moving one.

### `meta/draftopts`

Settings that belong to one draft, not the whole report: one document holding every draft's.

```json
{"v": 1,
 "drafts": {"main": {"blueprint": "campaign", "audience": "Tactical (SOC, detection engineers)", "format": "Long report", "pirs": [0, 2], "links": {"1": ["s4", "s7"]},
                     "pub": {"status": "Draft", "marking": "TLP:CLEAR", "asOf": "2026-12-14", "credit": "…", "suffix": "…", "evidence": true, "sources": true, "defang": true, "indicators": false},
                     "grading": true}},
 "updatedAt": "2026-12-14T00:00:00.000Z"}
```

- `blueprint`: the blueprint the draft follows: a built-in one or one of the report's own (`u-…`, a `blueprints/<id>` document, "Blueprints" below). The built-in ones come in three groups. **CTI Blueprints** (`executive`, `campaign`, `intrusion`, `threat-actor`) are adapted from MITRE Center for Threat-Informed Defense's CTI Blueprints (Apache-2.0, credited in `NOTICE`). **By audience** (`strategic`, `operational`, `tactical`, `technical`) are the builder's own starters, one for each audience level of the Framework's audience list, and are not taken from CTI Blueprints. **By subject** (`vulnerability`, Vulnerability exploitation) is the builder's own, written in the CTI Blueprints shape after OASIS CSAF 2.0, CISA's VEX product status, SSVC, the CISA KEV catalogue and NIST SP 800-40, reusing the CTI Blueprints shared sections and tables. `engine/blueprints/make_blueprints.py` writes `engine/blueprints/blueprints.json`, which `build.py` inlines into every page. Each has its use cases (audience, key decisions, decision-enabling data points), the questions a report of that kind answers, and its sections with guidance and, for some sections, a table to fill in; a starter also has the authoring rules (`rules`, "Blueprints" below).
- `audience`, `format`: this draft's own, over the plan's `why.audience` and `why.format` (empty = the plan's). `pirs`: the blueprint's questions ticked as answered, by index (0 to 59).
- `links`: this draft's own question links, over the blueprint's: `{"<question index>": [section ids]}` (index 0 to 59; up to 20 ids of this draft's sections, once each; an empty list means "not linked"). A question with no entry uses the blueprint's links (`pirSections`, "Blueprints" below). Left out when the draft has none; picking another blueprint clears it with the ticks. See "The question check" under "Blueprints".
- `pub`: the publication settings **Export draft → For publication** uses: `status` (`Draft` or `Final`; default Draft), `marking` (the handling line, such as a TLP label; empty = the report's style mark), `asOf` (`YYYY-MM-DD`, "Information current as of"), `credit` (a line under the header), `suffix` (added to the title after a colon), `evidence` (the Evidence appendix; default on) and `sources` (a Sources appendix built from the cards when the report has no References appendix; default on).
- `grading`: `true` when this draft's export shows each card's grading after its citation (**Show grading** in Export draft; "Grading", below). Left out when off.
- Edited in the Framework tab's **This draft** panel. **New draft → From a blueprint** makes a draft with one section per blueprint section (`fw` = `bp.<id>.<n>`, reference sections with their table); **Add the blueprint's sections** adds the ones a draft lacks, never changing a section already there. Guidance shows in Build and is never exported.
- Cleaned on load (`doSanitize`): unknown built-in blueprints (an id of the report's own shape, `u-…`, is kept even when no such blueprint is in the report, so a draft whose blueprint was deleted keeps its setting and the panel says the blueprint is gone), non-text values, out-of-range question numbers, bad dates and draft ids that are not draft ids are dropped. Same save path as `meta/plan`.

### `meta/plan`

The Framework tab's plan (Why, Section plans, Links), one per report, shared by every draft. Words: `GLOSSARY.md`.

```json
{"v": 1,
 "why": {"hyp": "…", "kj": "…", "conf": "Moderate", "basis": "…", "intent": "…", "audience": "…", "decision": "…", "action": "…", "whyNow": "…", "format": "Long report",
         "actions": [{"id": "a-1", "text": "…", "priority": true}], "questions": [{"id": "q-1", "text": "…", "sec": "sp-1"}],
         "hist": [{"text": "an earlier hypothesis", "at": "2026-12-07T08:00:00.000Z", "note": "what changed it"}]},
 "notes": [{"title": "Why we did this research", "md": "…"}],
 "sections": [{"id": "sp-1", "heading": "…", "kind": "judgement", "purpose": "", "judgements": [{"id": "j-1-1", "text": "…", "conf": "High", "like": ""}],
               "adds": "implication", "closing": "…", "evidence": ["A-02"], "steps": [{"label": "Ask", "text": "…"}], "notes": "", "fwKey": "1", "look": "…"}],
 "links": [{"id": "l-x", "from": "j-1-1", "to": "KJ", "kind": "supports"}, {"id": "l-y", "from": "B-12", "to": "sp-1", "kind": "counters", "res": "open", "note": ""}],
 "updatedAt": "2026-12-03T00:00:00.000Z"}
```

- **No document:** the page builds the plan in memory from the Markdown framework (`fwText()`), text unchanged: "The report in one sentence" → `why.kj`; Reader and Decision → `why.audience`, `why.decision`; each Report shape entry → a Section plan (`sp-<entry key>`, `fwKey` = the entry key, so draft sections that follow the entry by `fw` follow the plan): Claim → first judgement, Evidence → `evidence`, Reader takeaway → `closing`, any other step → `steps`. Every other part is kept word for word in `notes`. Nothing is written until the analyst edits; the first edit writes the whole plan.
- **Why / Hypothesis:** `hyp` is the working hypothesis; `intent` the intention; `actions` the reader actions (at most 12, exactly one `priority` when any exist, and `action` always equals the priority action's text, so older readers keep working); `questions` the optional questions to answer (at most 30; `sec` pins one to a Section plan, emptied when that plan goes); `hist` the hypothesis history, newest first, at most 20, kept by the page when the hypothesis field is left with a changed value (not within 10 minutes of the last kept wording). Each Section plan may carry `look` (where to look). An older plan with a single `action` gets it as the priority reader action, words unchanged; an older `decision` stays and is shown as kept from the earlier plan.
- `why.conf` and judgement `conf`: High, Moderate, Low or empty. `like`: a FIRST CTI SIG likelihood term, forward-looking judgements only. `adds`: `implication`, `change` (what would change it) or `watch`. `kind`: `judgement` or `none` (reference sections: heading and `purpose` only).
- `links[].from` is a judgement, Section plan, card or sticky id; `to` is `KJ` (the report's key judgement), a Section plan or a judgement. `kind`: `supports`, `qualifies` or `counters`. A Supports or Qualifies link from a card also puts the card in that plan's `evidence`. A `counters` link carries `res` (`open`, `answered`, `narrowed`, `aside`) and a `note`; it is shown only in the Framework tab and never removed by the page.
- Coverage of a Section plan in the current draft (Flow, the section's guide, the left panel's Framework tab): Missing when no section follows it; Met when the sections that follow it hold every card in `evidence`, words of their own, and every guide step ticked; otherwise Partly. Reference plans (`kind: none`) have none.
- Cleaned on load (`plSanitize`): unknown values dropped, text cut to size (4,000 characters for a field, 20,000 for a note), duplicate ids renewed, self-links and repeated links dropped. Same save path and limits as `meta/framework`.
- `base`: the hash of the report folder's framework (`FW_BASE`) when the plan was first saved; set on the first edit. When the folder's framework changes at a later build, the Framework tab says so and offers **Use the folder's version** (the plan is read again from the folder's file after a confirm; links to section plans it no longer has are dropped) or **Keep this copy** (`base` moves to the new hash). Never merged on its own.

#### The plan as Markdown

Copy as Markdown and Download .md (Framework tab, any step; Download needs the `downloads` capability) write the plan as a readable file the report folder can keep as its `framework.md`. The page reads the same shape back (a build's framework, or Use the folder's version) with its text unchanged; Flow positions and stickies are not in it.

```markdown
<the earlier framework's top part, or "# Framework: <title>">

## Why

- **Key judgement:** …
- **Confidence:** Moderate
- **Basis for confidence:** …
- **Audience:** …
- **Decision it supports:** …
- **One priority action:** …
- **Why now:** …
- **Format:** Long report

## <each earlier part kept in notes, word for word>

## Report shape

### 1. <message heading>
<!-- key: <fwKey, else the plan id> -->

- **Section kind:** No judgement (reference)      (reference sections only)
- **Purpose:** …
- **Judgement:** …
- **Confidence:** High                            (of the judgement above)
- **Likelihood:** Likely                          (forward-looking only)
- **Evidence:** A-02, B-07
- **Closing adds:** What to watch
- **Closing judgement:** …
- **<any other step>:** …

<section notes>

## Links

- `section 2, J1` **Supports** `key judgement`: <names, for reading>
- `B-12` **Counters** `section 1`: <names>
  **Answered:** <the note>
```

Lines of a value after the first are indented two spaces (blank lines too). In Links, nodes are `key judgement`, `section N`, `section N, JM` or a card id.

### `meta/flow`

Where the Flow's boxes sit, and its stickies and extra Elements, one per report. Never exported.

```json
{"pos": {"KJ": [200, 30], "sp-1": [200, 260], "A-02": [810, 260]}, "stickies": [{"id": "st-x", "text": "…"}], "items": ["B-07"], "updatedAt": "…"}
```

- `pos`: only boxes the analyst moved; the rest are laid out by the page (key judgement at the top, Section plans down the page in reading order, their Elements and stickies beside them). Arrange clears it. Positions are written when a drag ends, never during it.
- `items`: cards added to the Flow that are not yet linked or wanted by any plan.

### `meta/cardedits`

Built (folder) packs only. "Edit this element" on a built pack can't change the card, because its cards come from the report's own files and the builder never writes them. The edit is kept here instead, one document per pack, and laid over the baked card on load. A runtime pack edits `cards/<id>` instead and never writes this document.

```json
{"edits": {"A-02": {"fields": {"title": "New title", "facts": [["Sector", "Water"]], "loc": null}, "baseHash": "1x9k2", "editedAt": "…"}}, "updatedAt": "…"}
```

- `fields`: only the fields the analyst changed, with their whole new value; `null` takes the field off the card. Every value goes through `rtCard`'s checks before it is shown (untrusted, like a runtime card).
- `baseHash`: a hash of the baked card when the edit was made. When a rebuild changes the card, the hash no longer matches and the card says "Edited here; the source changed since". The edit is still applied and never dropped on its own.
- An edit whose card is no longer in the library is kept and not applied; the Settings menu names it. "Revert to the source" in Details takes one edit off. Settings → "Download card edits (CSV)" gives every edit with its source value, to carry a correction back into the register by hand.
- Code: `ceEdit`, `ceApply`, `ceCard`, `ceSync` in `engine/template.html`. The MCP server reads the same document, so Claude's tools see the edited card (`mcp/lib/evidence.js`).

## Blueprints

A **Blueprint** is a report shape a draft can follow: who it is for, the questions it must answer, and its sections with guidance on each. Every builder has the built-in ones (see `meta/draftopts`). A report can also hold its own, one `blueprints/<id>` document each, in every pack. Code: `bpSanitize`, `bpGet`, `bpAll`, `bpSave`, `bpDelete`, `bpFromPlan`, `bpExportJson`, `bpImportText` in `engine/template.html`; schema [`schema/blueprint.schema.json`](schema/blueprint.schema.json); test `tests/user-blueprints.js`.

```json
{"v": 1, "id": "u-weekly-note", "name": "Weekly note", "audience": "Tactical (SOC, detection engineers)", "format": "Short version or blog",
 "about": "The weekly note for the SOC.", "pirs": ["What changed this week?"], "pirSections": [["Summary", "Detections"]],
 "sections": [{"heading": "Summary", "guide": "Three lines at most.", "required": true},
              {"heading": "Detections", "guide": "One row per detection.", "required": false, "table": "| Detection | Status |\n| --- | --- |\n| | |"}],
 "rules": {"length": "600 words", "include": "Detections that shipped.", "exclude": "Vendor news.", "actions": "Start each action with a verb."},
 "updatedAt": "2026-12-01T00:00:00.000Z"}
```

- **The shape** is the built-in blueprints' (`name`, `audience`, `format`, `about`, `pirs` = the questions, `sections` with `heading`, `guide` as Markdown, `required` and an optional Markdown `table`, and optional `uses` = `[{audience, decisions, data}]`) plus `rules`, the authoring rules for the whole report: `length` (the length target), `include`, `exclude` (what to leave out) and `actions` (how reader actions are worded).
- **Question links** (`pirSections`, optional): for each question in `pirs`, by position, the headings of the sections meant to answer it, for example `[["Summary", "Detections"], []]`. A blueprint without it (every blueprint saved before the field existed) has no question linked and works as before; the format version is unchanged. `bpSanitize` keeps only headings the blueprint has, once each, up to 20 for a question, and keeps a question's links with it when an earlier question is dropped. A link is a heading, so it survives a reorder; the editor keeps a link through a new heading (it tracks the section, and writes the heading on Save) and drops it with a removed section. When two sections share a heading, a link means the first. Every built-in blueprint has them (`make_blueprints.py`: `Q(question, heading, …)` for the starters, `ANSWERED_IN` for the CTI Blueprints, whose links are the builder's own reading and not part of CTI Blueprints).
- **The question check.** One rule, `questionCheck` in `lib/export.js`, asked by the **This draft** panel, the Framework's Review step and `read_plan`. For each question of the blueprint a draft follows: its linked sections and a state. A linked blueprint section is found in the draft by position, as guidance is (`fw` = `bp.<id>.<n>`); the draft's own links (`meta/draftopts` `links`) name draft sections by id and replace the blueprint's for that question. A section is `written` when it has something in the report: a point with text, a card that is in the report (its details added, or report text of its own) and still exists, an image, or a table with a filled body row that is not just the table the blueprint section starts with. The blueprint's starter table is left out whichever link finds the section: the blueprint's, or the draft's own to a section that follows a blueprint section. Its title alone is not content. Otherwise it is `empty`; `canvas` when the linked section is parked on the draft's canvas (`canvases/<draftId>` `sections`) and so not in the report (shown as "on the canvas, not in the report"); or `missing` when it is in neither (shown as "section missing"; `read_plan` and the page name a section of the draft's own links that has gone "A section no longer in the draft"). The question is `answered` when every linked section is written, `open` when one is empty, on the canvas or missing, `not_linked` when it has none. Own links, like ticks, are keyed by question position: after the blueprint's questions are reordered or one is removed, a draft's ticks and own links stay with the position, not the question. The analyst's tick (`pirs`) stays and wins: a ticked question counts as answered whatever the check says, and the check still shows beside it. The check is a prompt and blocks nothing. The Review step lists the questions that are open and not ticked. Tests: `tests/question-check.js`, `mcp/test/question-check.test.js`.
- **Id** (the document id, repeated in `id`): `u-` then 1 to 38 lower-case letters, digits or `-`. The prefix keeps a report's blueprint from ever taking a built-in one's id. A draft follows it the same way as a built-in one: `meta/draftopts` `blueprint` = the id, and a section's `fw` = `bp.<id>.<n>`.
- **Groups of built-in blueprints.** `blueprints.json` has `groups` (`[{id, label, from, credit, source?}]`, in the order they are listed) and each built-in blueprint names one in `group`. `bpGroups()` is the one place the page works them out; a built-in blueprint that names no known group is listed last, never hidden. The group is for display only and belongs to built-in blueprints: it is not part of a `blueprints/<id>` document, `bpSanitize` drops it, and a copy made in the editor has none. A report's own blueprints are always their own group, "This report's own".
- **One lookup.** `bpGet(id)` gives a built-in blueprint or one of the report's own (marked `user: true`); `bpAll()` lists both, built-in first. New draft → From a blueprint, the **This draft** panel and the guidance on a section all go through them.
- **Untrusted.** Every document, and every imported file, goes through `bpSanitize`. It refuses, with the reason, a document that is not an object, has no name, has no `sections` list, has an id that breaks the rule, or was saved by a newer builder; a refused document is not offered and the panel names it. Anything else that does not fit is dropped or shortened: non-text values, a section without a heading, a table that is not a Markdown table, fields it does not know. Limits: name 120 characters, audience and format 300, about 600, 60 questions of 400, 60 sections (heading 200, guide 8,000, table 4,000), the rules 200 (length) and 2,000 each, 12 use cases, 200 blueprints in a report. Text is shown as text; `guide` is rendered as Markdown the way a Section plan's guide is.
- **Save this Framework as a blueprint** (the **This draft** panel) makes one from `meta/plan`: `audience`, `format` and the questions to answer from the Why (a question pinned to a Section plan is linked to that section), and one section per Section plan (`heading`; `guide` = its purpose, then its steps; `required` unless the plan is a reference section with no judgement). Judgements, evidence and notes belong to the report and are left out. The id is made from the name.
- **The editor** (**New blueprint**, or **Edit** on one of the report's own, in the **This draft** panel) is a left panel on the Framework tab. It works on a copy in memory and writes only on Save, through `bpSave`, so `bpSanitize` stays the one judge of a blueprint. A new blueprint's id is made from its name (a free one when the name is taken); an edited one keeps its id. It starts empty or as a copy of any blueprint: a built-in one is never written. Under each question a folded **Answered in** picker has one checkbox for each section. Fields the editor does not show (`uses`, a section's `table`) are kept as they were. Sections follow by position (`bp.<id>.<n>`), so moving a section changes which guidance a following draft shows on each: the editor says how many drafts follow. The authoring rules show with the guidance on each section in Build, and are never in the export.
- **Export blueprint** saves the document as a JSON file (`blueprint-<name>.json`, through `downloads.save`), with its `v`. **Import blueprint** reads such a file: a file that fails `bpSanitize` is refused with the reason and nothing is written; a file with no `id` gets one from its name; an id already in the report asks first (Replace it, Keep both under a new id, or Cancel).
- **Delete** asks first and says how many drafts follow the blueprint. Drafts are never changed: a draft that followed it keeps its sections and its `blueprint` setting, the panel says the blueprint is no longer in the report, and each section that followed it says so with **Stop following**. Importing the blueprint again brings the guidance back.
- **For Claude.** The MCP tool `read_plan` gives `draft_blueprints`: for each draft that follows a blueprint its id, name and where it is from (`built-in`, `report`, `gone`, or `newer` for one saved by a newer builder, which is not read), `archived` for an archived draft, and each blueprint's questions, section guidance and rules; a built-in one also has `group`, the name of the group it is listed under. Each draft that follows a blueprint also has `questions`, the question check for that draft ("The question check" under "Blueprints"): `[{n, question, ticked, state, answered, sections: [{heading, state}], own_links?}]`.

## Sources

The report's **Source** register: one record per document the evidence comes from, with its **Source text** when the analyst has it. Every pack has it, runtime or built. Shown in the library panel's **Sources** view (Library, then Sources): citekey, title, publisher and date, whether the text is held, and how many cards cite it; add, edit and delete there. The quote check and the references list read it through the engine API below. Code: `rtSource`, `rtSourceText`, `srcChunks`, `srcSave`, `srcDelete` in `engine/template.html`; test `tests/sources.js`.

### `sources/<citekey>`

```json
{"v": 1, "key": "cisa-volt-typhoon-2024", "title": "PRC State-Sponsored Actors Compromise and Maintain Persistent Access to U.S. Critical Infrastructure",
 "publisher": "CISA", "date": "2024-02-07", "url": "https://www.cisa.gov/news-events/cybersecurity-advisories/aa24-038a", "accessed": "2026-12-08",
 "licence": "US government work, public domain", "kind": "web", "text": {"chunks": 1, "chars": 48211}, "updatedAt": "2026-12-08T00:00:00.000Z"}
```

- **Citekey** (the document id, and `key`): letters, digits and `-`, 3 to 64 characters, starting with a letter: publisher plus keyword, with the date where known. A document whose id breaks the rule is not shown; the Sources view names it. The page refuses a new citekey that is already a source.
- `title` (up to 400 characters), `publisher` (200), `date` and `accessed` (free text, 40; ISO dates where known), `licence` (a note, 400), `url` (`http(s)` only; anything else is dropped), `kind`: `web`, `pdf` or `manual` (anything else reads as `manual`).
- `text` (optional): `{chunks, chars}`, a summary of the text the page wrote, so the list can say "Text held" without reading the text. A record without it (written by Claude, say) is checked once by reading its `sourcetext` document. `chars: 0` means the text was emptied on purpose.
- Untrusted like every database document: cleaned by `rtSource` on read, every string escaped when shown.

### `sourcetext/<citekey>`, `sourcetext/<citekey>~<n>`

```json
{"v": 1, "text": "<!-- page: 1 -->\nThe advisory text…\n\n<!-- page: 2 -->\n…", "chunk": 1, "of": 2}
```

- The source's words as Markdown, word for word, with a marker on its own line where each location starts: `<!-- page: N -->` (a PDF: N is the PDF page number, as the viewer shows it) or `<!-- section: N | heading -->` (a web page: cite as `§N`). A page marker may carry a note after `|`: `<!-- page: N | no text -->` marks a page with no text layer (a scan or an image), so the page keeps its place and nothing is ever found under it (`| unreadable` the same way, for a page a PDF reader could not read). A marker is read by one bounded rule everywhere (`lib/quote-match.js`): a number of at most 9 digits, a section of at most ten numbers, and a note of at most 400 characters with no `<` or `>` in it; anything else is plain text. The Research corpus convention.
- **Chunks.** A document is at most 256 KiB, so a long text is split, before a location marker where it can be (else at a line, else mid-line), into pieces under 240,000 bytes of JSON: chunk 1 is `sourcetext/<citekey>`, chunk *n* is `sourcetext/<citekey>~<n>`, each with `chunk` and the total `of` (at most 99). The text is the chunks joined in order, with nothing added between them. If any chunk is missing or out of step, the source counts as having **no text** (never part of one).
- **Write order.** The page writes the later chunks first and chunk 1 (which names `of`) last, deletes chunks past the new `of`, then writes `sources/<citekey>`. Write them in that order yourself, so an open page never reads a half-written text: it re-reads a text when the source's record changes.
- Delete: the record's text documents and the record. Cards that cite the source are never changed; the page names them before it deletes.
- **From a URL** (only where the builder runs with its MCP server: the MCP App and the ChatGPT plugin). The Sources view shows **Add from a URL** when the host offers the op `sources.fetchUrl`; a Builder artifact has no server, so the button is not drawn and pasting the text stays. Nothing is fetched until the analyst presses **Fetch**. The server makes one GET (`mcp/lib/fetch-source.js`: http and https only, no cookies or credentials, 10 MB and 20 seconds at most; private, loopback, link-local, metadata and reserved addresses are refused, for the first address and after every redirect, and the connection goes to the address that was checked, directly: no proxy is used, and the proxy settings in the environment are not read), reduces the page to readable text (`mcp/lib/html-text.js`: headings, paragraphs, lists, tables and preformatted text; scripts, styles, navigation and controls left out; `<main>` when the page has one) with a `<!-- section: N | heading -->` marker at each heading, numbered 1, 2, 3 in reading order (words before the first heading sit under section 1, labelled with the page's title), and answers `{meta: {key, title, publisher, date, url, accessed, kind: "web"}, sections, chars, text, next, done, token?}`; a text over 200,000 characters comes in pieces through `sources.fetchText {token, offset}`. `meta.key` is a proposed citekey (publisher or site, one or two keywords from the title, the year where known). The page cleans the answer with `rtSource`, fills the Add a source form (a taken citekey moves on to `-2`, `-3`) and saves only when the analyst adds it, through `srcSave` as any source. The fetched text is untrusted evidence text: it reaches the page only as escaped text. Code: `srcCanFetch`, `srcFetch`, `srcFormFill` in `engine/template.html`; tests `tests/sources-url.js`, `mcp/test/source-fetch.test.js`.
- **From a PDF** (the same two hosts). The Sources view shows **Add from a PDF** when the host offers the ops `sources.pdfBegin` and `sources.pdfRead` (the server offers them only on Node.js 22.13 or later, which pdf.js needs); in a Builder artifact the button is not drawn. The analyst picks a file in the page, which sends its bytes to the server as base64 pieces (`sources.pdfBegin {name, size}`, `sources.pdfPart {upload, offset, data}`), then asks for the text (`sources.pdfRead {upload}`); closing the form mid-way sends `sources.pdfCancel {upload}` so the server lets the bytes go. The server reads it with pdf.js on a thread of its own (`mcp/lib/pdf-source.js`: 50 MB, 2,000 pages, 8,000,000 characters and 45 seconds at most, no network, no OCR) and answers in the same shape as a fetched page, with `kind: "pdf"`, no `url`, `pages`, `noText` (the numbers of the pages with no text layer) and `unreadable` (those the reader could not read). The text has `<!-- page: N -->` where each page starts, N from 1 as a PDF viewer counts, `<!-- page: N | no text -->` for a page with none and `<!-- page: N | unreadable -->` for a page that could not be read. The title, publisher (the PDF's author) and date come from the PDF's own details when it has them. The form is filled and the analyst saves as for any source, so the record and its text are the documents above: the file is not stored, and neither is its path (its name becomes the proposed title only when the PDF gives none). The source record's shape is unchanged.
- **Passage picker** (every host, any source whose text is held). **Read** on a source's row shows its text in the left panel under its location headings (`p. N`, or `§N` and the heading). Select words and press **Make a quote card** (a builder that keeps its own cards): the Add a card form opens with the quote (white space run together, at most 4,000 characters), the location (`p. 2`, `pp. 2-3` or `§2-§3` when the selection crosses a marker), the citation `[citekey, location]`, the source line (publisher, title, date) and the link filled in; the analyst gives the title and saves. Code: `srcReadParts`, `srcPickNow`, `srcQuoteCard`.
- **From the chat** (MCP, standalone reports): `add_source_from_url` fetches a page by the rules above and registers it with its text in one step (a citekey is proposed unless one is given; the answer lists the sections, not the text). `add_source_from_pdf` does the same for a PDF on the disk, by the PDF rules above: it takes the full path of a regular file whose name ends in `.pdf` (network and device paths are refused, and the file must start as a PDF), and its answer gives the page count and the pages with no text, not the text. `add_source`, `update_source` and `delete_source` write and delete these documents by the same rules (the citekey rule, the field limits, the page's chunking and write order; a registered citekey is replaced only on request; `delete_source` names the cards that cite the source and waits for confirmation), `add_cards` with `register` adds the source its `source_text` comes from when the citekey is not registered yet, and `list_sources` reads the register with the cards that cite each source. Code: `mcp/lib/source-tools.js`; test `mcp/test/source-tools.test.js`.

### The report's own sources (folder packs and bundled files)

`extract.py` may return `"sources": [...]`, each entry the `sources/<citekey>` shape (without `v`) plus `text`, the whole text as one string. `build.py` bakes the list into the page and into `dist/pack-data.json`; a runtime page reads the same list from a bundled `pack-data.json` (the Artex example's 41 sources, 39 with text). These are read-only: editing one in the page saves a copy to `sources/<citekey>` (and its text to `sourcetext/*` only if the text changed), and the copy wins, as with the framework; "Back to the report's version" deletes the copy. With no copy in the store, the report's own text is used. Nothing is written until the analyst edits.

### Which sources a card cites

Many to many: a card may rest on several sources, and a source is cited by many cards. Nothing about the link is stored on the source; the page works it out from the cards each time the data applies.

- **`cites`** (optional card field): `[{key, loc, quote?, role?, eid?}]`, the sources the card rests on beyond its headline quote. `key` is a citekey (the `sources/<citekey>` rule: letters, digits and `-`, 3 to 64 characters, starting with a letter); `loc` is `p. N` or `§N` (required; `pp. N-M` and `§N.N` are fine); `quote` the source's exact words (optional); `role` one of `supports`, `qualifies`, `contradicts`, `context` (default `supports`); `eid` the id of the row in the report's own evidence register, when there is one (letters, digits and `._:~-`, up to 100). `rtCard` cleans it like any other field: an entry without a citekey or a location is dropped, a role it doesn't know reads as `supports`, a quote is cut at 20,000 characters, and a card keeps at most 500 entries. `validate_pack.py` warns about an entry the page would drop. A card format addition, so cards stay format 1.
- The card's own `quote`, `loc` and `citation` stay the **headline quote**: the one the report prints. `cites` never changes what the report shows.
- **`srcsOfCard(card)`** gives every source a card cites, de-duplicated, as `{key, loc, quote, role, from}` (`quote` is `''` when there is none). It reads, in order: every `[citekey, loc]` group in `citation` (a list in one group, separated by `;`, counts too: `[a-2024, p. 3; b-2025, §2]`), the headline `quote` and `loc` (joined to their citation entry), `cquote` and `cloc` as `contradicts` (against the citekey in `cquoteFooter`, else the headline's), `cite` (read like `citation`), `cites`, and last, only when nothing else names a source, the `source` field when it is a citekey. `from` says which field it came from. The same use named twice (same citekey, location, role and quote, or one of the two without a quote) counts once.
- **`SRC_CITED_BY`**: citekey to every use `[{id, loc, role, quote?}]`, built once each time the page's data applies (`applyData`: at load, when a runtime builder's cards change, and when a card edit applies in a built pack), never once per source. A card no longer in the library (`gone`) is left out. `srcCitedBy(key)` gives the distinct card ids; `srcUses(key)` every use. A citekey not in the register is indexed too.
- The Sources view shows, for each source, "Cited by N cards, M quotes" (M counts the uses that carry a quote). Delete asks first and names every card that cites the source through any of these fields; cards are never changed.
- `srcOfCard(card)` is kept for older callers: the citekey of the first entry `srcsOfCard` gives, or `''`.

### The engine API (for #45 and #46)

| Call | Gives |
|---|---|
| `srcList()` | Every source, sorted by citekey: the record fields above, plus `from` (`report`, `store` or `both`) and `held` (`true`, `false`, or `null` while not yet known). |
| `srcGet(key)` | One source, or `null`. |
| `srcText(key)` | A promise of the whole text, or `null` when there is none. Cached; the cache for a source is dropped when its record changes. |
| `srcsOfCard(card)` | Every source the card cites, de-duplicated: `[{key, loc, quote, role, from}]` (above). |
| `srcCitedBy(key)` | The ids of the cards that cite the source, each once, through any field. |
| `srcUses(key)` | Every use of the source: `[{id, loc, role, quote?}]` (from `SRC_CITED_BY`). |
| `srcOfCard(card)` | The citekey of the card's first source, or `''` (kept for older callers). |
| `srcSave(meta, text)`, `srcDelete(key)` | Write and delete (`text` undefined: leave the text as it is). They throw when the viewer can't write. |
| `srcChunks(text)` | The pieces `srcSave` stores, for a writer outside the page that wants the same split. |

### The quote check

Nothing is stored: the page works the results out from the cards and the source texts, again whenever either changes, and the check never changes or removes a card, a quote or a source.

- **One matcher**, `lib/quote-match.js` (`RB_QUOTES`): `build.py` inlines it into every page (`/*__QUOTE_MATCH__*/`), the MCP server requires it (`check_quote`, `add_cards`, the paragraph checks of `suggest_edit` and `apply_edit`), and `plugin-src/check_quotes.py` is its Python copy. Both are held to the shared vectors in `tests/quote-vectors.json` (`tests/quote-match.js` under Node, `tests/test_plugin.py` for the Python).
- **The rule** (the Research tool's squash): NFKC, Markdown link targets and HTML tags removed, soft hyphens removed, lower case, then only `a-z` and `0-9` kept, and Japanese kana, CJK ideographs and Hangul too when the quote holds any. An ellipsis (`...` or `…`) splits the quote into parts that must appear in order. A location is `p. N`, `pp. N-M` or `§N` (several joined by `,` or `;`); the quote must start under that location's marker and may run on into the next one.
- **What is checked:** every entry `srcsOfCard(card)` gives (the headline quote, `cquote`, every `cites` entry and the citation's own locations), against `srcText(key)`. Statuses, worst first: `not-found`, `elsewhere` (with `foundAt`, the locations where it is), `no-marker` (an entry with no quote whose location has no marker), `no-text` (no text held, or a citekey not in the register), `verified`, `located` (an entry with no quote whose marker is there). A text with no markers at all can only say whether the quote is in it: found is `verified`.
- **A card's status** is its worst entry's. The library card shows it as a badge (none when the card cites no source or only located locations); the details panel lists every entry; the Sources view gives each source's tally. **Check quotes** (in the library, both views) reads every text again and lists each entry that is not verified or located, with a jump to its card.

## Export model

Never stored: it is built from a draft each time something is exported or Report output is shown, and every format renders from it (`toMarkdown(model)` today; HTML and Word next, #57, #58). The rules for what is in the report (in the report or supporting, `details`, `detailsText`, quote and citation placement, images, notes), the appendices and the Markdown renderer live in one shared module, `lib/export.js` (`RB_EXPORT`), and only there: `build.py` inlines it into every page (`/*__EXPORT__*/`) and the MCP server requires the same file. It is a pure function of plain data, `exportModel(input, {pub})`: the draft, the cards (card edits applied), the pack's title and `quoteCite`, the Sources register, the draft's publication settings and audience, the References order and the style's mark and date format; the top of the file documents the input and the model. The page's `exportModel()` hands it the open draft (`expInput()` in `engine/template.html`). With no builder open, `exportInput(reports, report, draft)` in `mcp/lib/export-input.js` reads the same input from a report's files, cleaning what it reads as the page does.

- `{v: 1, title, draft: {id, name}, sections: [...], appendices: [...]}`. `title` is the pack's title.
- A section is `{id, title, blocks}`. `title` is never empty (`Untitled section`); a draft section with no title and nothing in the report is left out.
- An appendix is `{id, title, blocks}`, rendered after the last section the way a section is (`## <title>` in Markdown, and in Report output). Appendices come from the module's `APPENDICES` (the page's `EXPORT_APPENDICES` is the same list), functions `(model, ctx) => appendix or null` called in order once the sections are built; `ctx` is the input read once (cards and sources as maps). The references list, the indicator appendix and the technique table are added there.
- A block is one of: `{type: "heading", level: 3, text}` (a card's title), `{type: "markdown", md}` (a note, a card's report text, or its details: Markdown source as written, trimmed), `{type: "quote", text, cite}` (a card's quote, word for word; `cite` is the citation set after it under `quoteCite: "card"`, else empty), `{type: "table", md, caption, wide}` (a Table element: its Markdown as written, `wide` puts the wide marker above it) or `{type: "image", alt, caption, asset, src}`. Every block from the draft carries `from: {uid, kind, ref?}`, the element it came from (`ref` is the card id), so an appendix can say where something appears. A new block type needs a case in every renderer.
- **References**: the first appendix, `{id: "references", title: "References", blocks: [one markdown list]}`, one entry per source the report cites, the source alone (no list of locations, by default): `- **citekey**: Publisher, *Title*, date. URL (accessed date)`, from its `sources/<citekey>` record, missing fields left out. A source counts when it is in the Sources register and is cited by a card in the report (every source `srcsOfCard` gives, many to many) or by a `[citekey, p. N]` / `[citekey, §N]` citation (`;` lists too) in a paragraph, a card's text or details, a quote's citation, a table or a caption. A card only supporting a section is not in the report, so its sources are not listed. Order: first citation (default) or A to Z, the `refOrder` setting in `meta/settings`. No source cited, no appendix. Card ids never reach it. Code: `citeScan` (the one citation parser for written text), `refCites`, `refKeys`, `refEntry` in `engine/template.html`; test `tests/references.js`.
- **Pre-export check**: `precheck(model)` lists, in report order, citations whose citekey is not in the register (in text, or in a report card's `citation`/`cites`; only once the report has at least one source, so a report with no register yet is not flooded), citations of a known source with no `p. N` or `§N` location, and card ids cited the old way (`[M-03]`, or any card id in brackets). Export draft shows it first when it finds anything, with **Export anyway**; Report output and Settings, References offer **Check citations** on demand. Each row has **Go to section**. It flags and never removes. `PRECHECK_EXTRA` takes more checks, `(model) => [{sec, kind, label, cite, where}]` (the quote check, #45). **Cite** and **Insert quote** write the card's `citation`, else `[citekey, loc]` from its first source (`srcsOfCard`); a card with neither writes nothing and says it needs a source.
- **For publication** (Export draft offers Plain and For publication; Plain is the export as before): `exportModel({pub: true})` adds `model.pub` = `{title, lines, credit}` from the draft's `meta/draftopts` `pub` (title with its suffix; Status, Handling, Audience, Information current as of), rendered first in Markdown, and two appendices: **Sources** (only when there is no References appendix and `sources` is on: one entry per card source, in order of first use, "Sources as accessed on or before" the `asOf` date) and **Evidence** (when `evidence` is on: every card the report uses, in order of first use, through a card in the report, a paragraph's `uses` or a `[F-01]`-style cite: `- **ID**: Title. source, location.` or "Analyst note." for a card with no source). The pre-export check lists live (not defanged) IP addresses, domains, URLs and email addresses with their defanged form (`lib/defang.js`).
- **Indicators** (an IP address, a domain checked against a short list of top-level domains, a URL, an email address, an MD5, SHA-1 or SHA-256 hash, written live or already defanged): one recogniser, `lib/defang.js` (`RB_DEFANG.find`), inlined in every page and required by the server, held to the shared vectors in `tests/indicator-vectors.json` by `tests/indicators.js` (Node, with a time limit on 1 MB of hostile input) and `tests/indicators-page.js` (the page). Two per-draft settings in `meta/draftopts` `pub`, each `true` (every export), `false` (never) or left out (on for the For publication export only, so the plain export is as before):
  - `defang` (**Defang indicators**): `exportModel` writes every live indicator in its defanged form (`hxxps://evil.example[.]com`, `198.51.100[.]7`, `name[@]example[.]com`) in section titles, every block, the publication header and each card's title in the Evidence appendix (References and Sources name sources and are left as they are). It is done on the model, so every renderer gets the same text; the stored draft and cards are never changed. It is done last: the appendices are built from the sections as written. A citation is never rewritten: nothing inside a citation group (`[cisa-aa22, §4.2.1.3]`, the groups `citeScan` reads: `RB_EXPORT.citeSpans`), a quote's citation, or a card's source and location in the Evidence appendix is defanged or listed as an indicator, so the References list and the pre-export check read the same citations whether the export is defanged or not.
  - `indicators` (**Indicator appendix**): `{id: "indicators", title: "Indicators", blocks: [one wide table]}`, before References: each indicator in the report's sections once (a value written live and defanged is one indicator), always in its defanged form, with its type, the sections it appears in (their titles defanged too, so the appendix holds nothing live even when Defang indicators is off) and the cards it came from (`from.ref`). `RB_EXPORT.indicators(model, input)` gives the rows.
  - A URL that resolves to a Source is not an indicator: the `url` of a record in the Sources register, or one of a card's `links` (`RB_EXPORT.isSourceUrl`, the one rule). It stays live wherever it is written, is not in the appendix and not in the pre-export check (`RB_EXPORT.liveScan`), and the References list is never defanged.
  - In the page, an indicator in draft text, a paragraph or a card's text is plain monospaced text (`<span class="ioc">`), never a link. The Markdown converter asks `mdLinkLive(url)` (`RB_EXPORT.linkLive`) before it makes a link: an explicit `[text](url)` becomes a link only when the URL resolves to a Source; any other is shown as `text (url)`, and with Defang indicators on the export writes `text (hxxps://evil.example[.]com/x)`; the same goes for a link with a title, an image loaded from an address (`alt (url)`), an address in angle brackets (it loses them) and a link definition (`[ref]: url` has its bracket escaped), so the defanged Markdown holds no link syntax round an indicator. The rule is in the shared converter (`RB_EXPORT.markdown(hooks)`: the `linkLive` and `ioc` hooks), so the Rendered views and the HTML export follow it alike; indicators are wrapped in runs of text only, never inside a tag or an attribute.
  - What the recogniser takes for a domain is cautious on purpose (the rules are at the top of `lib/defang.js`): a real country-code list, not any two letters; a name ending like a file (`lib.so`, `main.cc`, `setup.py`, `notes.ai`), a class or a package (`System.IO`, `java.net`), a section, table, figure or version number (`§4.2.1.3`, `Table 3.1.2.1`) and two sentences run together (`the PLC.It then`) are left alone. A host under such an ending is still recognised inside a URL or an email address, when it is already defanged, and (for some) with `www.`, a second-level label or a path. A URL may have any scheme (`ldap://`, `smb://`, written `ldap[://]evil.example[.]com` when defanged).
- **Word (.docx)**: `RB_EXPORT.toDocx(model, {images, lang, input})` (`lib/docx.js`) renders the same model, plain or For publication, as a Word file, as bytes, with no library: a Markdown parser to a neutral tree, a WordprocessingML writer and a stored (uncompressed) zip with CRC-32. A section or an appendix is a Heading 1, a card's title a Heading 2, a heading written inside a paragraph one level under where Markdown puts it; a card's quote and a block quote take the Quote style; lists are List Bullet and List Number, nested by level; a table takes Table Grid, its caption Caption; For publication puts the title (Title), the header block and the credit line first. A hyperlink is made only to a URL that resolves to a Source, by the rule `toHtml` follows (`input`, what the model was built from, or a `linkLive(url)` function; with neither the file holds no hyperlink), and only for an `http` or `https` address with no user name or password in it: a link the rule refuses is written as its text and its address, `text (url)`, anything else stays as its text, and an indicator is a plain monospaced run (the model is defanged before the renderer runs); all text is XML-escaped and characters XML does not allow are taken out. An image is embedded when its bytes are given (`images`: stored image id to bytes; PNG, JPEG or GIF), else it is named in the text. An image is named by its stored id or by `/_blob/<id>` and by nothing else. The page reads stored images where it is served as an artifact (40 images, 15 MB each and 50 MB in all at most, by `Content-Length` first), and the dialog says how many images are not in the file; a host frame and `export_draft` (`format: "docx"`, which needs `save`) do not supply them. Markdown is read as the page's converter reads it where the two overlap (a table of cases holds them together in `mcp/test/docx.test.js`): a line of dashes under a paragraph is a rule, and emphasis may hold strong written with the same character. Saving: the page hands the bytes to `downloads.save` (in a host frame as base64 with `encoding: "base64"`), or starts a browser download where there is no runtime. `tests/docx_check.py` checks a file (zip and CRC-32, well-formed parts, every relationship, style and list used exists) and opens it in LibreOffice where that is installed.
- **HTML and print**: `toHtml(model, {images, input})` in `lib/export.js` renders the same model as one self-contained HTML file (inline styles, no script, a content policy of its own, a print stylesheet). `images` maps an asset id to a `data:` URL; an image with none is left out with a note, because `/_blob/<id>` means nothing outside the builder. Markdown blocks go through the module's `markdown()` converter (everything escaped first; only http(s) links and stored images). A link is made only to a URL that resolves to a Source (`input`, what the model was built from, or a `linkLive(url)` function; with neither the file holds no link), and an indicator is plain monospaced text (`.rb-ioc`). Export draft's Download .html saves it, Print lays it out in a hidden frame and prints the frame, and the browser's own Print gets it in `#rbPrint` (`htmlParts` gives the pieces). Nothing is stored.
- The Markdown export of the Artex example drafts is held byte for byte in `tests/export-golden/` and checked by the runtime test (`RB_EXPORT_UPDATE=1 python -I tests/run_runtime.py` rewrites the files, for a change you meant).

## Grading

A card may carry the analyst's grading: how confident they are in what it says, and how far its source and its information can be trusted.

```json
{"id": "F-01", "type": "finding", "title": "…", "confidence": "moderate", "reliability": {"source": "B", "info": "2"}}
```

- **`confidence`** (optional): `high`, `moderate` or `low`. The three levels are fixed: they are the same whichever uncertainty scale the report's style names (`meta/style`, `uncertaintyScale`), and the scale changes only whether confidence is offered (see "Scales switched off").
- **`reliability`** (optional): `{source, info}`, either part alone. `source` is `"A"` to `"F"` (source reliability) and `info` is `"1"` to `"6"` as text (information credibility): the Admiralty code, the default `reliabilityScale`. Its own wording is A Completely reliable, B Usually reliable, C Fairly reliable, D Not usually reliable, E Unreliable, F Reliability cannot be judged; 1 Confirmed by other sources, 2 Probably true, 3 Possibly true, 4 Doubtful, 5 Improbable, 6 Truth cannot be judged. A report rewords any grade with the style's `reliabilityLabels`; the stored grade stays the letter and the digit.
- **Read** by `gradeRead` (the card reader `rtCard`, and the draft reader for an element's `grading`), by `validate_pack.py` and by the schema in the same way. A value off the scales is left out and reported with the reason code `grading`; the rest of the card is kept. In `validate_pack.py` that is a warning, so the pack still builds. `confidence` and `reliability` are reserved card field names: a filter's `field` cannot be either.
- **Where it is set.** Details has a Grading row. In a runtime builder it writes the card's own document (`cards/<id>`). Where the evidence is read-only (a built pack), the grading is kept in the draft instead: `grading` on every element of that card in the open draft (the card must be on the draft first), laid over the card's own grading part by part, in that draft only. Details says so. An element of the card added to the draft later gets the same grading at the next save. Details shows no Grading row for a card that is not on the open draft and carries no grading of its own.
- **Library.** A filter for each part (confidence, source reliability, information credibility) appears once some card is graded, and lists the grades in use.
- **Export.** With **Show grading** ticked in Export draft (saved per draft, `meta/draftopts` `grading`), a card in the report gets its grading after its citation, for example `> "…" [cisa2024, p. 3] (Confidence: Moderate; reliability: B2, Usually reliable, Probably true)`; a card with no quote gets it on a line of its own. Report output shows the same. Off by default.
- **Scales switched off.** With `uncertaintyScale` or `reliabilityScale` set to `none`, that part is not offered, shown, filtered or exported. The same goes for confidence under an uncertainty scale that has no confidence levels (`phia`). Stored grades are kept.
- **Wording.** `reliabilityLabels` in the report's style is laid over the builder's default style grade by grade: a report that words only grade A keeps the default's wording of B, and the Admiralty code's own wording for the rest.
- **Elsewhere.** The CSV import has a Confidence and a Source reliability column (`High`, `B2`, `b-2`, `C`). In the MCP App, `add_cards` takes both fields and `find_evidence` returns them.

## Card ids

Cards are fixed in the page (built by the pack's `extract.py`). A `ref` must be one of them, exactly. The full list for a pack is in its folder's `card-ids.md` (generated by `build.py` on each build, and not tracked in git: it changes with whichever corpus the build read). An id that is in a register but not a card can't be put on a draft; use `note` elements for it.

## Writing a draft with a JSON tool

1. Read `meta/drafts`. If it doesn't exist, start from `{"drafts":[{"id":"main","name":"Draft 1"}]}`.
2. Write `drafts/<new id>` with `name`, `sections`, `updatedAt`. Write the draft first so the tab never points at nothing.
3. Write `meta/drafts` with the new entry appended (keep the others), and a fresh `updatedAt`.
4. Open pages pick the new tab up live. A page never switches away from the draft its viewer is on.

To change an existing draft, `set` the whole `drafts/<id>` document. If a viewer has unsaved typing on that draft, their next save replaces yours (last writer wins). Don't write to `drafts/<id>` while someone is editing it unless you mean to.

To remove a draft: write `meta/drafts` without it, then delete `drafts/<id>`. Keep at least one entry.

## Focus (per viewer)

Where this viewer is in the builder, so a chat skill (coach this section, writing craft, title ideas) knows what "this section" means. The left panel's Claude tab is gone: those jobs run in the chat and come back as `suggestions/*`.

Path: `data/users/<user id>/focus` when the `user` capability gives an id (`user.id()`), else `focus/local`.

```json
{"v": 1, "draft": "<draft id>", "section": "<section id>" | null, "sectionTitle": "", "elements": ["<element uid>"], "at": "<ISO time>"}
```

- Written 1 s after the last change, and only when it changed: when the viewer clicks or types into a section or an element, or selects items on the canvas.
- `elements`: the canvas selection when the canvas is open and has one, else the element last clicked or typed into (up to 50). `sectionTitle` is cut to 200 characters.
- A viewer who cannot write still works; the page never reads this document back. Treat it like any other database text: untrusted.

## Folder backup in the installed app

In the Claude desktop app a Builder artifact can be installed as its own app (Settings, Install as app). In the installed window, with full access granted and a folder chosen in Settings (an absolute path, remembered in this browser as `<prefix>-backup-folder-v1`), every successful `set` or `update` of a report document is also written to `<folder>/builder/store/<path>.json`, the layout `lib/store.js` uses (one JSON file per document, `JSON.stringify(data, null, 1)`). Copied: `drafts/*`, `meta/*`, `canvases/*`, `claudeEdits/*`, `snapshots/*`, `snapshotIndex/*`, `cards/*`, `tables/*`, `sources/*`, `sourcetext/*`, `blueprints/*` and `pack/manifest`; never the focus document. Settings, Back up now writes every one of those the database holds, including documents written from elsewhere. A copy that fails is shown in Settings and never stops the save. Deletes are not mirrored (a deleted draft's file stays in the folder). Note: `snapshots/<draftId>~<n>` holds a `~`, which `lib/store.js` does not accept as a path segment yet; the backup writes it anyway.

## Per-viewer state (not in the store)

Browser `localStorage`, per viewer, with the pack's `storage` prefix (for example `mfg-report-builder`): `<prefix>-active-v1` (active draft id), `<prefix>-v1` (local copy of `main`), `<prefix>-v1:<id>` (local copy of every other draft), `<prefix>-index-v1` (local copy of the list) and `<prefix>-fw-v1` (framework panel open or minimised) and `<prefix>-lib-v1` (library panel `open` or `min`; open when absent) and `<prefix>-canvas-v1:<draftId>` (the Canvas view's pan and zoom for that draft, `{x, y, z}`; Go to draft when absent) and `<prefix>-cvdata-v1:<draftId>` (local copy of `canvases/<draftId>`) and `<prefix>-fwdoc-v1` (local copy of `meta/framework`) and `<prefix>-firstrun-hidden-v1` (`1` once the first-run screen is hidden) and `<prefix>-backup-folder-v1` (the installed app's backup folder). They are a fallback when the store is unavailable, and a cache otherwise.

## Saving: what the page guarantees

Code: `flush`, `flushCv`, `flushFw`, `writeFailed`, `subscribeDraft`, `applyMeta` in `engine/template.html`; tests: `tests/saves.js`.

- **Size.** Every write is measured first (`DOC_MAX`, 250,000 bytes of JSON, under the store's 256 KiB). A draft, canvas or framework over that is not sent: the status reads "Too large to save", a note under the board head says what to do, and the document stays pending until it fits. The store answers an oversize write with `invalid_argument`, the same code as "this viewer may not write", so before this check an oversize draft turned the page view-only.
- **A write that fails for good** (quota, a refused write after an earlier one succeeded) leaves that document pending. No snapshot replaces the local copy while it is pending, and it is tried again with the author's next edit, never in a loop. `invalid_argument` makes the page view-only only when no write has succeeded in this visit and the platform has not said the viewer may write.
- **Unsaved edits across a reload.** While a document has edits this browser has not seen written, it keeps a marker in browser storage: `<storage>-dirty-v1:<draft|canvas|fw>:<id>` = `{base, at}`, where `base` is the saved copy's `updatedAt` when the edits began. On the next load:
  - saved copy still at `base` (or missing): the local copy is written, finishing the save;
  - saved copy has moved on, **draft**: the saved draft is shown and the local edits are kept under `<storage>-recover-v1:<id>` and offered under the board head ("Open them as a new draft" / "Discard them"). Nothing is overwritten either way;
  - saved copy has moved on, **canvas or framework**: the saved copy wins (as before).
  This relies on `updatedAt` changing with every write. A tool that writes a draft should set a new `updatedAt`.
- **The draft list is never written from a guess.** `meta/drafts` is written whole, so New draft, Rename, Archive and Delete wait until the list has been read from the store. If the list is slow, the page opens on this browser's copy of it and those buttons do nothing until it arrives.
- **Draft to canvas.** A point over 4,000 characters, or a card whose report text is over 20,000, cannot become a loose item (it would be cut): the move is refused with a message. A move between draft and canvas writes the gaining document first; if that write fails the other document is held back, including on later edits, so an element is never in neither.

## Runtime pack (a builder made from the base template)

A page built from `packs/base` (`"runtime": true`) bakes in no evidence. It reads these on load, before any draft, and follows later changes live. Code: `rtManifest`, `rtCard`, `rtTable`, `rtBuild`, `bootRuntime` in `engine/template.html`. The same text, written for a Claude session, is embedded in the page (`engine/base-guide.md`).

| Path | Holds |
|------|-------|
| `pack/manifest` | The `pack.json` keys a database may set: `title`, `pageTitle`, `subtitle`, `built`, `jira`, `types`, `filters`, `tabs`, `idPattern`, `frameworkExpand`, `quoteCite`, `exportSlug`, `unknownRefHint`, `citedByTitle`, and `imports` (the saved spreadsheet mapping, below). Every key is optional; a missing or malformed one falls back to the page's built-in default. `id` and `storage` are never read from here. |
| `cards/<card id>` | One card: the PACK-SPEC card plus `ord` (a number: library order, then id). The document id is the card id, 1 to 64 of letters, digits, `.`, `_`, `:`, `-`, starting with a letter or digit. |
| `tables/<name>` | One PACK-SPEC table. Shown when a manifest `tabs` entry names it. |

- **The published contract.** `pack/manifest`, `cards/*`, `tables/*` and `drafts/*` are described by the JSON Schema files in [`schema/`](schema/) (`manifest`, `card`, `table`, `draft`), with every limit the page keeps. (`blueprints/*` has its schema there too, [`blueprint.schema.json`](schema/blueprint.schema.json); its reader is `bpSanitize`, see "Blueprints".) The page's readers (`rtManifest`, `rtCard`, `rtTable`, `sanitize`) and `validate_pack.py` give the same reason codes ([`schema/reasons.json`](schema/reasons.json), put into the page by `build.py`), held together by `tests/test_schema.py` and `tests/schema.js` on `tests/fixtures/schema/`. A reason marked `skip` leaves the whole card or table out; any other drops or shortens the part named and the document still shows. Evidence lists what can't be shown grouped by reason; after an import it lists every skipped card (and every imported card with a part left out) by reason, with **Download report** (`downloads.save`, a `.txt` file). To change a limit: change the reader, `validate_pack.py`, the schema file and the fixtures together.
- Everything here is shared data that any editor of the artifact can write, so the page treats it as untrusted: type keys and colours are pattern-checked before they reach CSS, links must be `http(s)`, strings are length-capped, and a card with a bad id, an unknown `type` or no `title` is not shown (Evidence lists which and why). Nothing is deleted from the database by the page except a card the author deletes.
- **Unknown refs are kept.** In a built pack an element whose `ref` is not a card is dropped on load. In a runtime pack it is kept as a "no longer in the library" element (type `gone`), left out of Report output and the export, and becomes whole again if the card returns. So deleting or retyping cards never damages a draft.
- The page reads at most 5,000 cards and 50 tables from the database. A card document is capped at 256 KiB by the store.
- **Bundled evidence.** A Builder artifact may ship `pack-data.json` beside its page (exactly what `build.py` writes to `<pack folder>/dist/pack-data.json`: `{built, pack, cards, tables}`, and `sources` when the pack has a register ("Sources" above); up to 20,000 cards). The page fetches it on load (404 or bad JSON: ignored) and shows it as the read-only base library, through the same cleaners. Database `cards/<id>` with a bundled id replaces that card; other database cards are added. Tables likewise by name. `pack/manifest` keys in the database win over the file's `pack`, key by key. Bundled cards keep the file's order (`ord` = position) unless they set `ord`. Card ids, here and in the database, may contain single spaces (OT's `ackermannddnp3poster F1`); an id typed for a new card in the page may not. The library draws the first 50 cards of a type and a table its first 200 rows, with Show all / Show more; search and filters cover everything. Written by `make_artifact.py`.
- **Seed (`seed-store.json`, `meta/seeded`).** `{"v": 1, "docs": {"<doc path>": {...}}}` beside the page. When it exists, the database has no `meta/seeded` and the viewer can write, the page writes each seed document that does not already exist (only under `meta`, `drafts`, `canvases`, `pack`, `cards`, `tables`, `suggestions`, `snapshots`, `snapshotIndex`, `claudeEdits`, `sources`, `sourcetext`), before it reads the drafts, then `meta/seeded` `{"v": 1, "at": "<ISO>"}`. A failed write leaves `meta/seeded` unwritten, so the next load finishes the job without overwriting anything.
- The page keeps a copy of the evidence in this browser (`<storage>-pack-v1`) for when the database can't be reached.
- The framework has no built-in copy in a runtime pack: it is `meta/framework` only.
- **CSV import.** Evidence → **Import a spreadsheet (CSV)** turns each row of a CSV or TSV file (picked, or pasted) into a card, with no Python. The page's own reader (`csvParse`) follows RFC 4180: quoted fields with commas, tabs and line breaks inside, `""` for a quote, a UTF-8 BOM, CRLF or LF; the delimiter is the one of tab, comma or semicolon the heading line uses most; blank lines are not rows; a row with too few cells is padded, one with too many is cut, and both are noted by row number. Each card field (`id`, `type`, `title`, `body`, `quote`, `source`, `loc`, `citation`, `cites`, `confidence`, `reliability`, a link, a date, tags, and each filter field) takes a column, a fixed text, or a pattern such as `{citekey}-{finding_id}` or `[{citekey}, {location}]` (`{Heading}` is that column's value). The type is a column (a type key or label) or one type for all rows. `cites` takes `[citekey, loc]` groups or `citekey, loc` pairs separated by `;`, so one row can name several sources (the many-to-many list above). A date and tags become the card's `Date` and `Tags` facts, and tags its `search` text. A first mapping is guessed from headings that name a field. A row without an id gets one made from its title plus a short hash of its title, quote and location (the same row always makes the same id). Every row goes through `rtCard`, so the preview (counts for every row, the first five as cards) and the import report give the schema's reason codes; import-only notes have their own codes (`csv-ragged`, `csv-unclosed`, `csv-dup-id`, `csv-kept`, `csv-src-unknown` for a citekey not in the Sources register, `csv-too-many`), not in `schema/reasons.json` because they are not card rules. At most 5,000 rows and 8 MB. **Existing cards:** a row whose id is already a card replaces the fields the mapping names (an empty mapped cell clears that field; the card's other fields, its `ord` and its own facts are kept). The preview names every card it would replace and the Import button counts them; with **Replace existing cards** off such rows are left out. A row that would change nothing is not written. A later row with an id an earlier row used is left out. **Saved mapping:** `pack/manifest` `imports.csv` = `{v, at, headers, fields, replace}`, `fields` mapping a field key (`f:<filter field>` for a filter) to `{col}`, `{text}` or, for `type`, `{type}`. Written before the cards; read through `csvMapRead`, which keeps only known fields and caps every string. The next import fills it in: the same headings say so, and a saved column the new file lacks is named. Importing a pack (JSON) keeps it.
- **Editing a card.** "Edit this element" (on each Elements box, in Details and in the Flow Inspector) changes every PACK-SPEC card field except the id, and writes `cards/<id>`; keys the form does not know (`meta`, `ord`, anything a pack added) are carried over. An over-long value is refused with a message, never cut. Since 2026-12-07.



## Vulnerability cards

A card whose type has role `vulnerability` has the CVE ID as its id and title, `refs` and a "Named in" `chips` row listing the cards that name it, `facts` (CVE, CVSS score with the card it came from, CVSS version, CVSS vector, Score from the vector, Severity, Check) and a `links` entry to the NVD record; `quote`, `loc`, `citation` and `source` are copied word for word from a card that quotes the CVE. Folder packs get these from the build (`engine/vulns.py`); a runtime builder's database holds them as ordinary `cards/<CVE id>` documents (`engine/base-guide.md`). Every pack's own types include `vuln` (Vulnerability, #8C9EFF). See `ELEMENTS.md`.

## Writing model fields

- A section may carry `claim`: one line (up to 300 characters), the thing the section argues. Shown under the guide; not in the report.
- A `note` element is a **paragraph** of the report. It may carry `uses`: up to 40 card ids it draws on (cards that are on the same section). Links show under the paragraph and are never exported.
- Cards that are on a section but not in the report (supporting) and Visual elements are shown in the section's **evidence tray**, beside the Write area; nothing about them is stored differently.
- Stacked paragraphs are no longer merged when a draft loads.

## Suggestions (MCP App tools)

Claude's `suggest_edit` tool (`mcp/lib/draft-tools.js`) never writes into a draft. It writes one document per suggestion, and the open builder shows the active draft's suggestions under the board head with **Accept** and **Dismiss** (the coach's "Add" pattern). Accept applies the change through the page's own edit path (`addCard`, or a paragraph saved like any edit); Accept and Dismiss both delete the document. Code: `sgClean`, `sgHTML`, `sgAccept` in `engine/template.html`.

```json
{"v": 1, "draft": "main", "section": "s-intro", "change": "add_paragraph",
 "text": "Production \"stopped for three weeks\" [acme2025, p. 4].", "uses": ["M-01"],
 "checks": [{"quote": "stopped for three weeks", "verbatim": true, "card": "M-01"}],
 "reason": "The section has no paragraph that uses its evidence.", "by": "Claude", "createdAt": "2026-12-04T00:00:00.000Z"}
```

- `id`: `sg-` and ten hex digits. `draft`: a draft id; `section`: a section id in it. At most 40 pending per report (the tool refuses more).
- `change`: `add_card` (with `card`: put the card on the section as a supporting card), `add_paragraph` (with `text`, up to 4,000 characters, and optional `uses`, card ids: the cards join the section's tray and the paragraph uses them) or `replace_paragraph` (also `paragraph`, the note's uid, and `before`, its text when suggested: the page applies it only while the paragraph still reads `before`).
- `checks`: each quoted passage of four words or more in `text`, checked word for word against the cards in `uses` when it was suggested. A failed check is shown to the analyst; nothing is dropped.
- The tool refuses a section, card or paragraph that does not exist. The page treats the document as untrusted: it is cleaned on read, every string is escaped, and a suggestion that no longer applies (section gone, card already there or not in the library, paragraph changed) offers only Dismiss.
- The page reads `suggestions` live (the store's change events) and again when the window regains focus or becomes visible.
- **Plan suggestions.** A document with `"target": "plan"` suggests a change to `meta/plan` instead of a draft. It has no `draft` or `section`; `change` is `plan_hypothesis` (`text`), `plan_question` (`text`, optional `sec`: a section plan id), `plan_section` (`heading`, `purpose`, `judgements`: up to 6 strings) or `plan_kj` (`text`, optional `conf`: High, Moderate or Low). They show on every Framework step, not under the board head. Accept goes through the plan's own edit path; accepting a hypothesis keeps the replaced wording at the front of the hypothesis history with the note "Before Claude's suggested hypothesis". One the plan already has is shown without Accept. Their edit record entries have `draft: ""` and a `plan:why` or `plan:sections` section, and the Claude edits tab lists them as "Report plan". Written by the plugin's `framework` skill (`plugin-src/contracts.md`).

## Claude edits

Claude in the chat changes a draft only under the report's **Claude edit setting**. Every change Claude makes or suggests is logged in the edit record with why, and shown in the **Claude edits** tab (beside Build and Framework, only where the page has a database). Code: `ckClean`, `ckOutside`, `snapTake`, `ckRestore`, `renderEdits` in `engine/template.html`; test `tests/claude-edits.js`.

### `meta/settings`

```json
{"v": 1, "claudeEdits": "suggest", "refOrder": "first"}
```

- `claudeEdits`: `"suggest"` (Suggest only, the default: Claude writes `suggestions/*` and never a draft) or `"direct"` (Edit directly when asked: Claude may write a draft after taking a Snapshot). Absent, or anything else, means `"suggest"`.
- Set in the Claude edits tab's header. The page keeps any other keys in the document when it writes it.
- `refOrder`: the order of the export's references list, `"first"` (by first citation, the default) or `"alpha"` (A to Z by citekey). Absent, or anything else, means `"first"`. Set in Settings, References. A builder with no database keeps it in this browser (`<prefix>-reforder-v1`).

## Style

Every Claude prompt the page sends (Draft review, Framework review, plan card suggestions) is built by `claudePrompt()`, which adds the lines from `styleLines()`; every date the page shows goes through `fmtDate()`; the header mark is the style's `mark`. The plugin's chat skills read the same document (`plugin-src/reading-the-report.md`, "The report's style"). Code: `STYLE_*`, `styleClean`, `styleNow`, `openStyle` in `engine/template.html`; tests `tests/style.js` and `tests/test_style_literals.py` (no fixed language variant or author in a prompt).

### `meta/style`

```json
{"v": 1, "author": "Example Org", "voice": "name", "language": "en-GB", "dateFormat": "en-GB", "uncertaintyScale": "first-cti-sig", "reliabilityLabels": {"source": {"B": "Trusted partner"}}, "mark": "EXO", "updatedAt": "2026-12-08T00:00:00.000Z"}
```

- Every field is optional. One left out uses the builder's default: `style` in `pack.json` (a built pack) or in `pack/manifest` (a runtime builder), field by field over the built-in default `{author: "", voice: "we", language: "en-US", dateFormat: "en-US", uncertaintyScale: "first-cti-sig", reliabilityScale: "admiralty", mark: ""}`. With no mark in the style, the header shows the pack's `mark` (pack.json), else none.
- `author`: the organisation (or person) the report is by; `""` for none. `voice`: `"name"` (the author's name in assessment sentences, then the name or "we"), `"we"`, or `"none"` (impersonal). `language`: `en-AU`, `en-GB` or `en-US` (spelling of generated prose; the interface stays in English). `dateFormat`: a locale (the page offers `en-AU`, `en-GB`, `en-US`). `uncertaintyScale`: `first-cti-sig`, `icd-203`, `phia` or `none`. `reliabilityScale`: `admiralty` or `none`. `reliabilityLabels`: the report's own wording for the reliability grades, `{source: {"A" to "F": text}, info: {"1" to "6": text}}`, any subset, each at most 60 characters; a grade left out keeps the scale's wording, and a report's labels replace the builder default's as a whole ("Grading"). `mark`: up to 24 characters, `""` for no mark.
- Untrusted: values that don't fit are dropped (the default applies); `author` and `mark` keep only letters, digits, spaces and `& . , ' ( ) / -`.
- Set in Settings, Style: each field is the report's own or "Use the default". A builder with no database keeps it in browser storage (`<storage>-style-v1`).

### `claudeEdits/<id>`

```json
{"v": 1, "draft": "main", "kind": "direct", "state": "applied", "at": "2026-12-07T01:00:00.000Z", "by": "Claude",
 "why": {"reason": "Lead with the evidence.", "request": "tighten the opening", "relies": ["F-01"]},
 "snapshot": "main~4", "suggestion": null,
 "sections": [{"id": "s1", "title": "Edge", "before": {"paras": ["Old text."], "cards": []}, "after": {"paras": ["New text."], "cards": ["F-01"]}}]}
```

- `id`: `ce-` and ten lowercase hex digits (the page reads any id of letters, digits, `_` and `-`, up to 64).
- `kind`: `suggestion` (a `suggestions/*` document; `suggestion` names it), `direct` (Claude wrote the draft; `snapshot` names the Snapshot taken first) or `outside` (written by the page: the draft changed from outside the page and no entry for it arrived within 10 s; `why` empty, `by` empty, `snapshot` the page's own).
- `state`: `suggested`, `accepted`, `dismissed`, `applied` (a direct or outside change in the draft) or `restored` (the draft was put back to the entry's Snapshot). Missing or unknown reads as `suggested` for a suggestion, `applied` otherwise.
- `sections`: one per changed section. `paras` are the section's paragraph (`note`) texts in order, `cards` its card ids in order. `before` null: the section was added; `after` null: it was removed. A side may also hold `tables: [{uid, rows, caption}]`, each table's rows under the header as written; the AI edits tab shows table rows added, removed and changed. Entries from the MCP server's `apply_edit` also carry `table_rows` (`{table, added, removed, changed}`) for the assistant.
- **When the page writes an entry.** Accept or Dismiss of a suggestion (under the board head or in the tab) updates the entry whose `suggestion` matches to `accepted` or `dismissed` (or makes one from the suggestion document when Claude wrote none), and only then deletes the suggestion document, so the history outlives it. Restore sets `restored`. An outside change writes a `kind:"outside"` entry.
- At most 200 entries per report: past that the page deletes the oldest (where the viewer can write) and says so in the tab. Untrusted like every document: cleaned on read (strings clipped, ids checked, at most 60 sections of 80 paragraphs), every string escaped when shown.

### Snapshots: `snapshots/<draftId>~<n>` and `snapshotIndex/<draftId>`

```json
{"v": 1, "name": "Changed outside this page", "at": "2026-12-07T01:00:00.000Z", "auto": true, "draft": {"name": "Draft 1", "sections": []}, "canvas": null}
{"v": 1, "list": [{"n": 1, "name": "Before Claude's edit", "at": "2026-12-07T00:59:58.000Z", "auto": true}]}
```

- `n` is a whole number, one more than the highest in the draft's index. `draft` is the whole draft document as it was (`canvas` null when the canvas is not part of it). A Snapshot's id, as an entry's `snapshot` holds it, is `<draftId>~<n>`.
- Automatic Snapshots (`auto: true`) are kept to the newest **20 per draft**: whoever adds one deletes the oldest automatic ones past 20 and takes them off the index. Named ones (`auto: false`) are never dropped by the cap.
- Who takes one: a Claude skill before every direct edit ("Before Claude's edit"), or the server's `apply_edit` tool (MCP App and ChatGPT plugin, "Before Claude's edit" or "Before ChatGPT's edit", #144); the page when the open draft changes and the change did not come from its own save ("Changed outside this page", holding the copy the page had; changes less than 10 s apart share one Snapshot and one entry); the page before a Restore ("Before restore").
- The page notices outside changes only on the open draft, while it is open. A draft changed while the page was closed is not snapshotted by the page; the skill's own "Before Claude's edit" Snapshot covers that case.

