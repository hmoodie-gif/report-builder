# The report builder as an MCP App

A local MCP server (stdio, Node 20+) that opens a report's builder inside Claude, beside the chat, as an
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

The server runs only on the user's computer. It reads and writes only `<report>/builder/store/` and `<report>/builder/recover/` and sends nothing anywhere. Text reaches Claude only as tool results in the user's own conversation. Full policy: [../PRIVACY.md](../PRIVACY.md), linked from the bundle's manifest (`privacy_policies`).

## The contract (for the tickets that build on this)

**Tools.** Model-facing tools are registered in one place, `lib/tools.js`. App-only host ops are registered in one
place, `lib/ops.js`: each op becomes a tool named `rb_<op, dots as underscores>` with `_meta.ui.visibility: ["app"]`,
so the host never shows it to the model.

| Tool | Seen by | Arguments | Result (`structuredContent`) |
|---|---|---|---|
| `open_report` | model and app | `{report?, create?, in_chat?}` | `{report: {id, title, kind, built} \| null, reports: [...], artifact?: {url}, error?}`. With a linked artifact and no `in_chat`, the view shows a button to the artifact, not the builder |
| `link_artifact` | model | `{report, url}` | Records the report's Claude artifact (`meta/artifact`), its master copy; empty `url` removes it |
| `list_drafts` | model | `{report?}` | Reports, their drafts and pending suggestions (read-only) |
| `read_draft` | model | `{report, draft}` | Sections, claims, paragraphs, cards and cited cards (read-only) |
| `find_evidence` | model | `{report, query?, ids?, type?, limit?}` | Cards matching words, or cards in full by id (read-only) |
| `check_quote` | model | `{report, card, quote, location?}` | Does the card exist; is the quote in it word for word (read-only) |
| `suggest_edit` | model | `{report, draft, section, change, card?, text?, paragraph?, uses?, reason}` | Writes a pending `suggestions/<id>`, never the draft |
| `show_card` | model | `{report, card}`, or `{card_data, types?, report_title?, artifact?}` from the artifact | One card inline in the chat (the card view); text fenced as data, the view's data in `_meta` (read-only) |
| `show_section` | model | `{report, draft?, section}`, or `{section_data, cards_data?, types?, report_title?, artifact?}` from the artifact | One draft section inline in the chat, with the cards it cites (read-only) |
| `rb_page_read` | app | `{report, offset, tag?}` | `{value: {chunk, next, total, done, tag, report, ops}}` |
| `rb_db_get` / `_set` / `_update` / `_delete` | app | `{report, path, data?}` | `{value: <what lib/store.js returns>}` |
| `rb_db_list` | app | `{report, collection, limit?}` | `{value: [{id, data}]}` |
| `rb_db_changes` | app (the bridge only) | `{report, view?, since?}` | `{value: {cursor, changes: [path], gap?}}` |
| `rb_recover_get` / `_set` / `_clear` | app | `{report, key, data?}` | `{value: <the copy> \| null \| {ok}}` |
| `rb_view_item` | app (the card view only) | `{report, card?, draft?, section?}` | `{value: <what show_card or show_section put in _meta>}` |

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
| `downloads.save {filename, data}` | server | Writes into the report's `exports/` folder (`<item>/exports/`, or `<reports>/<id>/exports/`); a plain `.md`, `.json`, `.txt` or `.csv` name only, never overwrites. Returns `{saved, path}`; the page shows "Saved to <path>". |
| `assets.read {id, offset}` | server | A stored image (`builder/assets/<id>.<ext>`, png/jpg/gif/webp/svg, 15 MB at most) as base64 in chunks. The bridge uses it to show `/_blob/<id>` images as `data:` URLs. |
| `sample.available/run/abort` | host | The coach: sampling through the host if it declares `sampling`, else through the client (server ops `sampling.available`, `sampling.create`), else not available. |
| `chat.send {text, context}` | host | `ui/message`: the question, with the draft fenced as data. The Claude tab offers it when there is no coach. |

**Claude's tools on a draft** (`lib/draft-tools.js`, ticket #35). Their results are text only: a one-line note that the
content is untrusted, then the data in one fenced JSON block (no `structuredContent`, so nothing reaches the model unfenced).
A workspace's cards are read from its built page (the `BAKED` JSON that `build.py` writes), a standalone report's from its
store's `cards/*`. `suggest_edit` writes `suggestions/<id>` (`../DATA-MODEL.md`, "Suggestions"); the page shows it with
Accept and Dismiss. The page also tells the host what is open (`context.update`, F68): report, draft, section in focus and
card open, titles only, fenced, about a second after the view settles and only when it changed.

**One card or section inline in the chat** (F70, ticket #37, `lib/card-view.js`). `show_card` and `show_section` are linked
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
| `lib/evidence.js` | Reading a report's cards and drafts; the word-for-word quote check |
| `lib/live.js` | Live changes (`db.changes`) and recovery copies (`recover.*`) |
| `lib/ops-export.js` | Exports, images and sampling ops |
| `lib/card-view.js` | `show_card`, `show_section`, the card view resource and `view.item` |
| `bridge/bridge.js` | The page's `window.__rbHost` inside an MCP Apps host |
| `bridge/host-extras.js` | The coach, the chat and stored images in the frame |
| `view/card.html`, `view/card.js` | The inline card and section view |
| `build.js` | Bundles the bridge into `dist/bridge.js` and the card view into `dist/card-view.html` (git-ignored; built by `npm install`) |
| `pack.js` | `npm run pack`: the Claude Desktop bundle, `dist/tia-report-builder-<version>.mcpb` (git-ignored) |
| `INSTALL.md` | Install in Claude Desktop, Claude Code and ChatGPT |
| `test/` | `npm test`: `server.test.js` (stdio), `host.js` (the stand-in host), `host.test.js` and `browser.test.js` (the page under it), `card-view.test.js` (the inline card view) |
