# The report builder as an MCP App

A local MCP server (stdio, Node 20+; reading a PDF as a source needs Node 22.13+) that opens a report's builder inside Claude, beside the chat, as an
MCP App (the MCP Apps extension, stable spec 2026-01-26; SDK `@modelcontextprotocol/ext-apps` 2.1.0). It is the builder's second host, beside the
claude.ai artifact runtime.

A report's drafts are the same files in every host: `<report folder>/builder/store/`, through the shared store code
(`../lib/store.js`).

## Install and run

```bash
cd mcp
npm install          # also builds dist/bridge.js (npm run build does it again)
npm test             # server over stdio + the page under a stand-in host in Chromium (skipped without Playwright)
npm run test:bundle  # build the .mcpb, unpack it into a scratch folder and run the server from there
```

Run it by hand (it speaks MCP on stdin/stdout, logs to stderr):

```bash
node server.js --research "C:\Users\me\Documents\Research"      # every builder workspace in workspaces.json
node server.js --reports "C:\Users\me\Documents\Report Builder"  # standalone reports on the base template
node server.js --research "…" --reports "…"                      # both
```

| Argument | Environment | What |
|---|---|---|
| `--research <dir>` | `RB_RESEARCH` | The Research folder. Its `builder-packs/workspaces.json` lists the workspaces (the older `tools/report-builder/workspaces.json` is read when that is missing); each opens as its built page (`<pack folder>/dist/stable.html`, else `report-builder.html`; packs are found as `packpaths.py` finds them). Default: the Research folder this server sits in (`<Research>/tools/report-builder/mcp`). |
| `--reports <dir>` | `RB_REPORTS` | A folder of standalone reports, one subfolder each (`<id>/builder/store/`). They open on the base template page. Created if missing. |
| `--reports-default <dir>` | `RB_REPORTS_DEFAULT` | The reports folder when none is set; created only when the first report is. The bundle sets it to Documents/Report Builder. |
| `--builder <dir>` | `RB_BUILDER` | Where the base page is built (`packs/base/dist/`). Default: the report-builder folder of the Research folder, else this repo. |

Pages are not built by the server: run `python build.py <pack> ""` (or `check_all.py`) first. A report whose page is
missing shows "Not built yet".

## Try it under the SDK's test host

The SDK's `basic-host` connects to servers over HTTP, and this server is stdio only (remote hosting is out of scope).
`npm test` runs our own stand-in host (`test/host.js`), which drives the real page the way a host does: the
handshake, tool input, saves, changes made behind the page's back, links, display and context, a host without some
capabilities, teardown with a pending save, and recovery after a crash (`test/host.test.js`, `test/browser.test.js`).
`check_all.py` runs `npm test` here after the packs; without `mcp/node_modules` it skips it with a note. To
time a large page: `RB_TEST_PAGE=../packs/artex/dist/stable.html npm test`.

## Use it in Claude Desktop

Claude Desktop runs local servers as **desktop extensions** (`.mcpb` bundles, Settings > Extensions). `npm run pack`
builds one, `dist/tia-report-builder-<version>.mcpb` (`pack.js`; self-contained, with the base template page), and
**`INSTALL.md`** covers installing it on Windows, the `claude mcp add` line for Claude Code, a test checklist,
updating, removing and troubleshooting. Do not hand-edit `claude_desktop_config.json`: the app rewrites it.

In the bundle the server runs as `node <bundle>/mcp/server.js --builder <bundle>` with `RB_RESEARCH` and `RB_REPORTS`
from the extension's two settings, and `RB_REPORTS_DEFAULT` (`--reports-default`, Documents/Report Builder: used when
no reports folder is set, created only when the first report is). A setting left empty reaches the server as an
unsubstituted `${user_config.…}`, which `lib/config.js` treats as unset.

## Routing in Claude

A whole report opens as its Claude artifact, the master copy. Small in-chat tasks (one card, one section, a fix, a few new sources) use the small card view. For a report kept in an artifact, Claude reads the card or section from the artifact's database and hands it to `show_card` / `show_section`. Edits go to the artifact's database, never to a folder copy. `open_report` gives the artifact's link when one is linked (`link_artifact`). The full builder opens in the chat only with `in_chat`.

## Known limit: Claude projects

The builder's screen opens in a plain chat in Claude Desktop, but not inside a Claude project. There the tools still work, but no screen is drawn. This is how Claude treats extension screens in projects today, so there is nothing to change on our side. It stays as it is for the first release.

## Privacy Policy

The server runs only on the user's computer. It reads and writes only `<report>/builder/store/` and `<report>/builder/recover/`, writes exports to `<report>/exports/`, and sends nothing anywhere. It fetches a web page or reads a PDF only when the user adds one as a source. Text reaches Claude only as tool results in the user's own conversation. Full policy: [../PRIVACY.md](../PRIVACY.md), linked from the bundle's manifest (`privacy_policies`).

## The contract (for the tickets that build on this)

**Tools.** Model-facing tools are registered by the tool modules listed under Files (`lib/tools.js` opens reports;
drafts, the plan, cards, sources, edits and the export each have their own). App-only host ops are registered in one
place, `lib/ops.js`: each op becomes a tool named `rb_<op, dots as underscores>` with `_meta.ui.visibility: ["app"]`,
so the host never shows it to the model. The table lists every tool the model sees (24 in Claude; ChatGPT adds
`report_settings_read`), then the app-only ones; the tools are the same in both hosts, with the wording of a few
descriptions changed for ChatGPT.

| Tool | Seen by | Arguments | Result (`structuredContent`) |
|---|---|---|---|
| `open_report` | model and app | `{report?, create?, in_chat?}` | `{report: {id, title, kind, built} \| null, reports: [...], artifact?: {url}, error?}`. With a linked artifact and no `in_chat`, the view shows a button to the artifact, not the builder |
| `link_artifact` | model | `{report, url}` | Records the report's Claude artifact (`meta/artifact`), its master copy; empty `url` removes it |
| `report_library` | model and app | none | The list of reports to pick from; the one chosen opens in the same view (read-only). In ChatGPT it is also the sidebar's entry point |
| `list_drafts` | model | `{report?}` | Reports, their drafts and pending suggestions (read-only) |
| `read_draft` | model | `{report, draft}` | Sections, claims, paragraphs, cards (with `draft_grading` where the analyst graded a card in the draft) and cited cards (read-only) |
| `find_evidence` | model | `{report, query?, ids?, type?, limit?, next_id?}` | Cards matching words, or cards in full by id, each with its grading (`confidence`, `reliability`) when it has one; with `next_id`, the next free card id for each type (read-only) |
| `check_quote` | model | `{report, card, quote, location?}` | Does the card exist; is the quote in it word for word (read-only) |
| `suggest_edit` | model | `{report, draft, section, change, card?, text?, paragraph?, uses?, reason}` | Writes a pending `suggestions/<id>`, never the draft |
| `read_plan` | model | `{report}` | The Framework tab's plan (hypothesis, key judgement, audience, questions, section plans), else the framework Markdown it starts from; `draft_blueprints` names the blueprint each draft follows, with its guidance, authoring rules and the question check (`questions`: each question's sections, state and tick) (read-only) |
| `suggest_plan` | model | `{report, change, text?, sec?, heading?, purpose?, judgements?, conf?, reason}` | Writes a pending plan suggestion (`plan_hypothesis`, `plan_question`, `plan_section` or `plan_kj`), shown on the Framework tab with Accept and Dismiss; never the plan |
| `get_edit_setting` | model | `{report}` | Suggest only (the default) or Edit directly (read-only). Only the analyst changes it |
| `apply_edit` | model | `{report, draft, change, reason, request, ...}` (the fields the `change` needs: `section`, `text`, `paragraph`, `uses`, `add_uses`, `table`, `md`, `rows`, `row`, `match`, `cells` and so on) | One change written to the draft, only under Edit directly, after a Snapshot of the whole draft: cards, paragraphs, sections and table elements. Returns the diff; refused under Suggest only |
| `add_cards` | model | `{report, cards, source_text?, register?, replace?}` | Up to 50 cards written to a standalone report's library, each quote checked word for word against `source_text`; a failed quote is written with a flag. Assigns the next free id where a card has none, registers the source (`register`) when its citekey is new, and warns on live indicators |
| `delete_card` | model | `{report, cards, reason, confirm?}` | Takes up to 20 cards out of a standalone report, each with a deletion record; refuses a card a draft or canvas uses unless `confirm` |
| `restore_card` | model | `{report, card?}` | Puts a deleted card back from its record; without `card`, lists the records |
| `list_sources` | model | `{report}` | A standalone report's Sources register: each source, whether its text is held, the cards that cite it, and citekeys cited but not registered (read-only) |
| `add_source` | model | `{report, source, text?, replace?}` | Registers one source with its text (page or section markers), split as the page splits it; a registered citekey only with `replace` |
| `add_source_from_url` | model | `{report, url, key?, title?, publisher?, date?, licence?, replace?}` | Fetches one public web page and registers it with its readable text under `<!-- section: N \| heading -->` markers; the answer lists the sections, not the text. The limits are those of `sources.fetchUrl` below |
| `update_source` | model | `{report, key, title?, publisher?, date?, url?, accessed?, licence?, kind?, text?}` | Changes the fields given; `text` replaces the source's text and an empty string removes it. The citekey cannot change |
| `delete_source` | model | `{report, key, confirm?}` | Takes a source and its text out of the register; names the cards that cite it and waits for `confirm` |
| `export_draft` | model | `{report, draft?, format?, publication?, save?}` | The draft's export, the text the builder's Export draft gives, plain or For publication, with the pre-export findings as `warnings`; fenced as data. `format`: `md` (the default), `html` (the HTML export, one file with its own styles; images are left out, each with a note) or `docx` (the Word export: a file, never returned as text, so it needs `save`). `save` also writes it into the report's exports folder (`saved_to`). An export of more than 400,000 characters is not returned as text: the result says to call again with `save` |
| `add_source_from_pdf` | model | `{report, path, key?, title?, publisher?, date?, url?, licence?, replace?}` | Reads a PDF on the disk and registers it in a standalone report's Sources register with its text under `<!-- page: N -->` markers: `{report, source, replaced, proposed_key, pages, no_text_pages, unreadable_pages, cited_by}`. The file is not copied and its path is not stored |
| `show_card` | model | `{report, card}`, or `{card_data, types?, report_title?, artifact?}` from the artifact | One card inline in the chat (the card view); text fenced as data, the view's data in `_meta` (read-only) |
| `show_section` | model | `{report, draft?, section}`, or `{section_data, cards_data?, types?, report_title?, artifact?}` from the artifact | One draft section inline in the chat, with the cards it cites (read-only) |
| `report_settings_read` | model (ChatGPT only) | none | The ChatGPT plugin's settings page: each report's edit setting (read-only). Registered only with `RB_HOST=openai`, with the app-only `report_settings_update` `{set}` the page calls when the analyst changes one |
| `rb_page_read` | app | `{report, offset, tag?}` | `{value: {chunk, next, total, done, tag, report, ops}}` |
| `rb_db_get` / `_set` / `_update` / `_delete` | app | `{report, path, data?}` | `{value: <what lib/store.js returns>}` |
| `rb_db_list` | app | `{report, collection, limit?}` | `{value: [{id, data}]}` |
| `rb_db_changes` | app (the bridge only) | `{report, view?, since?}` | `{value: {cursor, changes: [path], gap?}}` |
| `rb_recover_get` / `_set` / `_clear` | app | `{report, key, data?}` | `{value: <the copy> \| null \| {ok}}` |
| `rb_view_item` | app (the card view only) | `{report, card?, draft?, section?}` | `{value: <what show_card or show_section put in _meta>}` |
| `rb_downloads_save`, `rb_assets_read`, `rb_sampling_available`, `rb_sampling_create`, `rb_sources_fetchUrl`, `rb_sources_fetchText`, `rb_sources_pdfBegin` / `_pdfPart` / `_pdfRead` / `_pdfCancel` | app | see "Exports, images and the coach" below | Exports, stored images, the coach, and the Sources view's Add from a URL and Add from a PDF |

Every app-only call may also carry `view`, the calling view's id (the bridge makes one per frame); the server tags the
changes that call makes with it.

An app-only tool that fails returns `isError: true` with `structuredContent.error = {code, message}`; the bridge
rejects `invoke` with an Error carrying that `code` (`invalid_path`, `unknown_report`, `invalid_report`, `not_built`,
`too_large`, …).

**Scoping.** Every app-only call names its report (`report`, the id). The server looks the id up in its own list
(workspaces.json and the reports folder) on every call and opens only that report's store; ids are
`[a-z0-9-]{1,40}`, document paths pass `lib/store.js` `checkPath`. The model cannot call these tools.

**How the bridge learns the open report.** The UI resource (`ui://tia-report-builder/builder.html`) is one small
shell for every report, holding the bridge (`bridge/bridge.js`, bundled to `dist/bridge.js`). The bridge takes the id
from the tool input (`arguments.report`), or from the `open_report` result (`structuredContent.report.id`) when the
input has none or asked to create one. With no report it lists the reports to pick from. It then reads the page
through `rb_page_read` and writes it into its own frame, after which `window.__rbHost.invoke` resolves at once.
Where the frame has browser storage, the page's `localStorage` is scoped to the report (keys `rb-mcp:<id>:…`), so
standalone reports, which share the base page and its storage prefix, never meet.

**Adding an op.** Server op: add an entry to `OPS` in `lib/ops.js`; the bridge offers it as soon as the server lists
it (`page.read` returns `ops`). Host-side op (handled by the MCP Apps host, not the server): add it to `LOCAL_OPS` in
`bridge/bridge.js`. Events: `window.__rbHost._emit(event, payload)` reaches the page's `on(event, cb)`.

Offered now: `db.get/set/update/delete/list`, `recover.get/set/clear` (server); `links.open`, `display.get`,
`display.request`, `context.update` (host; `has()` says no to `links.open` and `context.update` when the host's
capabilities lack `openLinks` or `updateModelContext`, so the page's `use()` gives null); events `display.change`
and `db.change`; teardown stops the poll and awaits `window.__rbFlush` if the page sets it.

**Live changes (F55, `lib/live.js`).** The page sees store changes it did not make: a model-facing tool writing through
this server or a Claude session editing the JSON files. A host gives the view no way to hear from the
server unasked, so while the page is visible the bridge polls `rb_db_changes` every 1.5 s and fires the page's
`db.change {path}` for each path; it stops while the page is hidden (and catches up when it shows) and for good on
teardown. The server keeps a change feed per report: changes through its own store calls, from `fs.watch`, and from a
modified-time scan on each poll (Node's recursive `fs.watch` on Linux misses folders made after it started). The
cursor is `<server run>.<seq>`; a cursor it cannot answer (another run, or older than the 2,000 changes kept) gets every
document path with `gap: true`. A change is logged only when the document's text differs from the last one logged, and
a change a view's own call made is not reported back to that view.

**Recovery copies (F54, `lib/live.js`).** `recover.*` keep one JSON file per key (the page's storage prefix) in
`<item>/builder/recover/<key>.json`: per report, beside its store and never inside it. Up to 4 MiB each. The page
fills a frame with no browser storage from it on the next open and finishes the save (`engine/template.html`, host frame). Anything
else rejects with code `unsupported_op` (`server_not_connected` for `mcp.*`), and `window.__rbHost.has(op)` says
whether an op is offered.

Exports, images and the coach (`lib/ops-export.js` and `bridge/host-extras.js`):

| Op | Where | What |
|---|---|---|
| `downloads.save {filename, data, encoding?}` | server | Writes into the report's `exports/` folder (`<item>/exports/`, or `<reports>/<id>/exports/`); a plain `.md`, `.json`, `.txt`, `.csv`, `.html` or `.docx` name only, never overwrites. Text by default; a Word file (`.docx`) is sent as base64 with `encoding: "base64"` and written as the bytes it decodes to (it must be a zip file; the 20 MB limit is on the decoded bytes, and the page sends at most 6 MB so the base64 fits one message). Returns `{saved, path}`; the page shows "Saved to <path>". |
| `assets.read {id, offset}` | server | A stored image (`builder/assets/<id>.<ext>`, png/jpg/gif/webp/svg, 15 MB at most) as base64 in chunks. The bridge uses it to show `/_blob/<id>` images as `data:` URLs. |
| `sources.fetchUrl {url}`, `sources.fetchText {token, offset}` | server | One public web page fetched as a source's text for the Sources view's **Add from a URL**, only when the analyst presses Fetch: http(s) only, no cookies, 10 MB and 20 seconds at most, private, loopback, link-local and metadata addresses refused (also after a redirect). The server connects to the page's address directly and does not use a proxy (the `HTTP_PROXY` and `HTTPS_PROXY` settings are not read), so on a network that reaches the web only through a proxy the fetch fails and pasting the text stays. Gives `{meta, sections, chars, text, next, done, token?}`; a long text comes in pieces. Writes nothing: the page saves the source. The model's `add_source_from_url` does the same fetch and writes the source. |
| `sources.pdfBegin {name, size}`, `sources.pdfPart {upload, offset, data}`, `sources.pdfRead {upload}`, `sources.pdfCancel {upload}` | server | A PDF the analyst picked in the Sources view's **Add from a PDF**, sent by the page as base64 pieces of at most 192 KiB, in order, then read as a source's text: 50 MB, 2,000 pages and 45 seconds at most, in memory only. One upload is held for a report (a new one replaces it) and two in all (a third is refused as `busy`), each until it is read, cancelled (`sources.pdfCancel`, sent when the form is closed mid-way) or idle for ten minutes. pdf.js runs on a thread of its own with no network access, so a PDF that hangs the parser is stopped and the server keeps answering; one that makes the server's memory grow by about 1 GB is stopped too (`out_of_memory`). `sources.pdfRead` gives what `sources.fetchUrl` gives, with `meta.kind` `pdf`, `pages`, `noText` (page numbers with no text layer; there is no OCR) and `unreadable` (pages the reader could not read). Writes nothing: the page saves, and the file is never written to disk. Needs Node.js 22.13 or later: on an older one these four ops are not offered, so the page draws no **Add from a PDF**, and `add_source_from_pdf` answers `needs_newer_node` |
| `sample.available/run/abort` | host | The coach: sampling through the host if it declares `sampling`, else through the client (server ops `sampling.available`, `sampling.create`), else not available. |
| `chat.send {text, context}` | host | `ui/message`: the question, with the draft fenced as data. The Claude tab offers it when there is no coach. |

**Claude's tools on a draft** (`lib/draft-tools.js`). Their results are text only: a one-line note that the
content is untrusted, then the data in one fenced JSON block (no `structuredContent`, so nothing reaches the model unfenced).
A workspace's cards are read from its built page (the `BAKED` JSON that `build.py` writes), a standalone report's from its
store's `cards/*`. `suggest_edit` writes `suggestions/<id>` (`../DATA-MODEL.md`, "Suggestions"); the page shows it with
Accept and Dismiss. The page also tells the host what is open (`context.update`, F68): report, draft, section in focus and
card open, titles only, fenced, about a second after the view settles and only when it changed.

**The export with no builder open** (`lib/export-tool.js`). `export_draft` reads a report's files into the input of the
shared export module (`lib/export-input.js`, `../lib/export.js`: the file every page inlines), so the text is the page's,
plain or For publication, with the publication settings saved for that draft. With no `draft` it takes, of the drafts
that are not archived, the one saved last (the `updatedAt` of `drafts/<id>`), else the first in the list. `warnings` are
the page's pre-export findings that need no open builder: citations (a citekey that is not in the Sources register, no
location, a card id) and indicators written live; the quote check stays with `check_quote`. A format that is not text (`docx`, a Word file from
`../lib/docx.js`) is never returned in the chat: without `save` the call is an error that says to save, and with it
the bytes are written by `saveExport`, which checks a binary type's size and signature whether it gets bytes (this
tool) or base64 text (the page's `downloads.save`). The result is text only, one
fenced JSON block (`report`, `draft`, `format`, `publication`, `warnings`, `text` for a text format, and `saved_to` after a save); a backtick
is written as its JSON escape, so the text read from the JSON is the export exactly. Nothing is written unless `save` is
true: then the file goes into the report's exports folder by the rules `downloads.save` follows, under the name the page's
Download gives. A format is one entry in `EXPORT_FORMATS` (`render`, `extension`, `binary`, `label`); a binary format is
never returned as text, so it needs `save`.

**One card or section inline in the chat** (`lib/card-view.js`). `show_card` and `show_section` are linked
to a second UI resource, `ui://tia-report-builder/card.html`: a small page of its own (`view/card.html` and `view/card.js`,
put together by `build.js` into `dist/card-view.html` with the Console tokens and glyphs taken from
`../engine/design-console.css`), not the builder. It shows a card's type chip (the type's colour and its role glyph), id,
title, quotes with their citation, facts and source links, or a section's title, claim, paragraphs and cited cards. It
follows the host's light or dark theme and tells the host its height (the SDK's size-changed notification). The model gets
text only, fenced as data; the view's data travels in the result's `_meta["tia-report-builder/view"]`, which the spec keeps
out of the model's context, and a host that drops `_meta` lets the view read the same data through the app-only
`view.item`. Everything shown is escaped, a colour must be `#RRGGBB` and a glyph one of the eleven, and only http(s)
links are offered, opened through the host (`ui/open-link`); without `openLinks` the view shows the address instead.
**Open in the builder** sends `Open report <id> in the TIA report builder (card <id>).` into the chat (`ui/message`), so
Claude calls `open_report`; a host that refuses gets a line saying what to ask Claude. Ids go into that message only when
they are plain ids. The resource is about 420 KB, nearly all of it the MCP Apps SDK, as the builder shell.

## Page sizes

Built pages are a few hundred KB (the base template) to a few MB (the Artex example, about 3.6 MB). The UI resource itself is about 420 KB (the bridge with the
SDK). The reference docs set no size limit for a UI resource or a tool result; pages travel in 256 K-character
chunks, so no single message is over about 1 MB. Under the stand-in host in Chromium the Artex page boots with its
store in about 1.2 s.

## Files

| File | What |
|---|---|
| `server.js` | Runs the server over stdio |
| `lib/app.js` | The server: the UI resource, and the tools from `lib/tools.js` and `lib/ops.js` |
| `lib/config.js` | Arguments and environment |
| `lib/reports.js` | What can be opened, and each report's page and store folder |
| `lib/tools.js` | Model-facing tools |
| `lib/ops.js` | App-only host ops |
| `lib/draft-tools.js` | Claude's tools on a draft (list, read, evidence, quote check, suggestions) |
| `lib/plan-tools.js` | The plan from the chat: `read_plan` (with each draft's blueprint and question check) and `suggest_plan` |
| `lib/card-tools.js` | Cards from the chat: `add_cards`, `delete_card`, `restore_card` |
| `lib/edits.js` | The edit setting and direct edits: `get_edit_setting`, `apply_edit`, and the ChatGPT settings page's tools |
| `lib/openai.js` | Display hints for ChatGPT on the UI resources |
| `lib/evidence.js` | Reading a report's cards and drafts; the word-for-word quote check |
| `lib/live.js` | Live changes (`db.changes`) and recovery copies (`recover.*`) |
| `lib/ops-export.js` | Exports, images and sampling ops |
| `lib/source-tools.js` | The Sources register from the chat: `list_sources`, `add_source`, `add_source_from_url`, `add_source_from_pdf`, `update_source`, `delete_source` |
| `lib/pdf-source.js`, `lib/pdf-worker.js` | A PDF's text for the register: the path rules, the limits, and pdf.js (`pdfjs-dist`) on a thread of its own |
| `lib/fetch-source.js` | One web page fetched for the register: the address rules, limits and errors |
| `lib/html-text.js` | A web page reduced to readable text with section markers; the proposed citekey |
| `lib/source-ops.js` | App-only `sources.fetchUrl` and `sources.fetchText`, for the page's Add from a URL, and `sources.pdfBegin`, `sources.pdfPart`, `sources.pdfRead` and `sources.pdfCancel`, for its Add from a PDF |
| `lib/export-input.js` | A report's files as the input of the shared export module (`../lib/export.js`) |
| `lib/export-tool.js` | `export_draft`: the export with no builder open, its formats and its warnings |
| `lib/card-view.js` | `show_card`, `show_section`, the card view resource and `view.item` |
| `bridge/bridge.js` | The page's `window.__rbHost` inside an MCP Apps host |
| `bridge/host-extras.js` | The coach, the chat and stored images in the frame |
| `view/card.html`, `view/card.js` | The inline card and section view |
| `build.js` | Bundles the bridge into `dist/bridge.js` and the card view into `dist/card-view.html` (git-ignored; built by `npm install`) |
| `pack.js` | `npm run pack`: the Claude Desktop bundle, `dist/tia-report-builder-<version>.mcpb` (git-ignored) |
| `INSTALL.md` | Install in Claude Desktop, Claude Code and ChatGPT |
| `test/` | `npm test`: `server.test.js` (stdio), `host.js` (the stand-in host), `host.test.js` and `browser.test.js` (the page under it), `card-view.test.js` (the inline card view) |
