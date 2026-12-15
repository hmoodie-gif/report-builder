# Install the report builder in Claude and ChatGPT

The report builder as an MCP App: Claude (or ChatGPT) opens a report's builder beside the chat, and every change is
saved in the report's own folder. This guide installs it in Claude Desktop as a desktop extension (an `.mcpb`
bundle), in Claude Code for the command line, and in the ChatGPT desktop app (section 11). How it works: `README.md`.

## 1. What you need

| For | Need |
|---|---|
| Installing the released bundle | Claude Desktop (Windows or macOS), recent. It runs extensions on its own built-in Node.js, so Node.js need not be installed. |
| Building the bundle yourself | Node.js 20 or later with npm (22.13 or later, so the bundle test also reads a PDF), Python 3.11 or later, and a clone of this repo. |
| Claude Code | Node.js 20 or later on the PATH (Claude Code runs `node` itself); 22.13 or later to add a PDF as a source. |
| Research workspaces (optional) | A research folder holding `builder-packs/workspaces.json`, with each listed pack built (`python -I build.py <pack>`). |

## 2. Get the bundle

Download `report-builder.mcpb` from the [latest release](https://github.com/hmoodie-gif/report-builder/releases/latest)
(under Assets). Or build it yourself from a clone (PowerShell shown; in bash use `python3` and `&&`):

```powershell
cd report-builder\mcp
$env:PYTHONUTF8 = "1"
npm ci
npm run pack
```

`npm run pack` builds the bridge, rebuilds the base template page (`python -I build.py base ""`), gathers the server,
its production packages and the shared store code (`../lib/`) into `dist/bundle/`, validates `manifest.json` and packs
it with the official `mcpb` tool. The last lines name the file and its size. No Python? `node pack.js --no-base-build`
uses the base page already in `packs/base/dist/`. `npm run test:bundle` packs again, unpacks into a scratch folder,
starts the server from there, lists the tools and reads the pages.

## 3. Install in Claude Desktop

Do not edit `claude_desktop_config.json`: the app rewrites it. Install through the app:

1. Double-click the `.mcpb` file, or drag it into Claude Desktop's window, or go to **Settings > Extensions >
   Advanced settings > Install Extension…** and pick the file.
2. The install screen shows two settings. Both are optional:
   - **Reports folder**: where your reports go, one subfolder each. Left empty, it is `Documents/Report Builder`,
     created when you make the first one.
   - **Research folder**: only if you keep research workspaces listed in `builder-packs/workspaces.json`. Leave it
     empty otherwise.
3. Click **Install**, and make sure the extension is switched on.

If you change a setting later (Settings > Extensions), Claude Desktop restarts the server.

## 4. Claude Code

Claude Code adds the server from a clone, with no bundle. Run `npm ci` in `mcp/` once first (it builds
`dist/bridge.js`), then (one line; `--scope user` makes it available in every project):

```bash
claude mcp add --env RB_REPORTS="<reports folder>" --transport stdio --scope user report-builder -- node "<clone>/mcp/server.js"
```

Add `--env RB_RESEARCH="<research folder>"` for research workspaces. `claude mcp list` shows it, `claude mcp remove
report-builder` takes it away. Claude Code in a terminal shows the tools' text answers, not the builder page itself:
use Claude Desktop to work in the builder.

## 5. Open a report

Ask Claude in a new chat, for example:

- "What reports can you open in the report builder?" (Claude lists them)
- "Start a new report called q1-brief in the report builder."
- "Show me card F-01" or "show the Impact section": a small view of one card or section in the chat.

Claude calls `open_report`, and the builder appears in the chat. With no report named, the builder shows the list to
pick from.

## 6. Check it works

- A new report opens on the base template, and `<reports folder>/<id>/builder/store/` appears.
- Edit a line in the draft, wait a second: `builder/store/drafts/main.json` changes.
- Close the chat while an edit is fresh, reopen the report: nothing is lost.
- Switch Claude between light and dark: the builder follows.
- In the Library's **Sources** view, **Add from a URL** fetches a public web page as a source, and **Add from a PDF**
  reads a PDF's text page by page (the button shows only where Node.js is 22.13 or later).
- **Export draft**, then **Download .html** or **Download Word (.docx)**: the file appears in the report's `exports`
  folder. Or ask Claude to "export my draft for publication and save it" (`export_draft`), with no builder open.

## 7. Update

Get or build the new `.mcpb`, then install it the same way: it replaces the installed copy and keeps your settings.
If Claude Desktop says that version is already installed, raise `version` in `mcp/package.json` before `npm run pack`,
or remove the extension first (your report files are not touched).

## 8. Remove

Settings > Extensions > Report Builder > Uninstall (or switch it off). Your reports stay where they are: removing the
extension deletes none of the `builder/store` folders.

## 9. Where files are written

| What | Where |
|---|---|
| A report | `<reports folder>/<id>/builder/store/` (one JSON file per document; default `Documents/Report Builder/<id>/...`) |
| An export (Markdown, HTML, Word) | `<reports folder>/<id>/exports/` (a workspace: `<research folder>/<workspace folder>/exports/`); never overwrites |
| A research workspace's drafts | `<research folder>/<workspace folder>/builder/store/` |
| The extension itself | Claude Desktop's own extensions folder (`%APPDATA%\Claude` on Windows) |
| Server log | `%APPDATA%\Claude\logs\mcp*.log` on Windows, `~/Library/Logs/Claude/mcp*.log` on macOS |

The server writes nothing else, bar the crash-recovery copies beside the store (`builder/recover/`): no packs, no research files outside those folders, no settings files. A PDF or web page added as a source is kept as text in the store; the file is not copied.

## 10. Troubleshooting

| Symptom | What to do |
|---|---|
| "Not built yet" for a workspace | Build its page: `python -I build.py <pack> ""` in your clone, then open the report again. |
| The extension does not start, or the log says `node` was not found | Settings > Extensions > Advanced settings: switch on **Use built-in Node.js for MCP**. With it off, Node.js 20 or later must be on the PATH. |
| Adding a PDF as a source says it needs a newer Node.js | Reading a PDF needs Node.js 22.13 or later. Update Node.js (or Claude Desktop, when its built-in Node.js is in use), or paste the PDF's text into **Add a source** instead. Everything else works on Node.js 20. |
| `npm run pack` says no Python was found | Install Python, or run `node pack.js --no-base-build` (uses the base page already built). |
| Windows or Claude blocks the bundle | A file from the internet may carry a block: right-click > Properties > Unblock. A work account's policy can block extensions that are not on its allowlist (the bundle is not signed); ask the account's owner. |
| Claude answers in text but no builder appears | This Claude build may not show MCP Apps, or the chat is inside a Claude project (the screen is not drawn there). Use a plain chat and check Claude Desktop is up to date. |
| The builder shows an error while loading | Note the message and look in the server log. To see the page's own console: put `{"allowDevTools": true}` in `developer_settings.json` in Claude's settings folder, restart Claude, press Ctrl+Alt+I. |

## 11. ChatGPT desktop app (Windows)

The same server, installed as an OpenAI plugin from this repo. It runs only in the ChatGPT desktop app's
**local threads** (Codex merged into the desktop app in July 2026), not ChatGPT on the web or phone. Windows only for
now.

You need: the ChatGPT desktop app for Windows signed in (Plus is enough), and Node.js 20 or later on the PATH
(`node --version` in PowerShell; `winget install OpenJS.NodeJS.LTS` if missing). The plugin runs the server with
`node`; unlike Claude Desktop, ChatGPT brings no Node of its own.

### Install the plugin from GitHub

1. Add this repo as a plugin marketplace. In PowerShell, with the Codex CLI (`npm i -g @openai/codex` if missing):
   `codex plugin marketplace add hmoodie-gif/report-builder` (to try a branch before it is merged, add `@<branch>`).
   The desktop app and the CLI share this setting.
2. Restart the ChatGPT desktop app. Open **Plugins**, find **Report Builder** (marked Desktop only) and click
   **Install**. The app may offer to run its **setup**: it lists your reports and explains where they are kept.
3. A **Report Builder** icon appears in the sidebar. Click it: it lists your reports, and opens one full screen when
   you click it. **New report** at the foot of the list makes an empty report and opens it.
4. Or start a **new local** thread (a chat that was already open before the install does not get the plugin's tools)
   and ask: "Open the AI Attack Framework report." It comes with the plugin: the whole builder with all 341 evidence
   cards, its plan and its full draft. The first open copies the plan and draft into
   `Documents\Report Builder\ai-attack-frameworks\builder\store\`; your changes stay there and are never overwritten.

### Where your work is kept

Every report is a folder in `Documents\Report Builder` (one per report). Its drafts, plan, edit record and Snapshots
are JSON files in its `builder\store\` folder, and exports go to its `exports\` folder, which ChatGPT opens for you
after an export. That folder is the master copy: ChatGPT keeps no copy of its own.

### How ChatGPT edits your drafts

Each report has an edit setting. **Suggest only** (the default): ChatGPT offers changes, and each one waits in the
builder with Accept and Dismiss. **Edit directly**: when you ask for a change, ChatGPT makes it, after keeping a
Snapshot of the whole draft; the builder's **ChatGPT edits** tab lists every change with why, and **Restore** puts the
draft back. Change the setting in that tab, or on the plugin's page in ChatGPT (**Plugins > Report Builder**, settings),
one line per report. ChatGPT never changes the setting itself.

### What ChatGPT can do in a local thread

Open a report (or list them), read a draft or the plan, search evidence cards, check a quote word for word, load
sources as new cards (every quote checked against the source text; a failed one is flagged, never dropped), register
a source from a link or from a PDF on your disk (a PDF needs Node.js 22.13 or later), sharpen
the plan, coach a section, give writing-craft and title ideas, review a draft against its plan, and suggest or make
edits under the setting above. It can also export a draft as Markdown, HTML or a Word document with no builder open,
plain or For publication, and save it in the report's `exports` folder. "Show me card F-01" or "show the Impact section" shows a small view in the chat.

### Limits

- Desktop app only, local threads only, Windows only. Not ChatGPT on the web or phone.
- The page's own coach and Draft review buttons need a feature only Claude offers, so they are hidden in ChatGPT: ask
  in the chat instead ("coach this section", "review my draft").
- A report built from a Research folder (below) keeps its evidence in that folder's registers: ChatGPT can read its
  cards but adds cards only to reports made in the builder.
- No ATT&CK ID checks. To check ATT&CK IDs, add an ATT&CK MCP server to ChatGPT yourself, for example
  [CTI Butler](https://github.com/muchdogesec/ctibutler) or a similar one.

### Update and remove

To take a newer build: `codex plugin marketplace upgrade tia-report-builder`, then update or reinstall the plugin and
start a new thread. Each build raises the version in `mcp/package.json`, since the app keeps installed plugins by
version. To remove it, uninstall it under **Plugins**; your reports stay in `Documents\Report Builder`.

The repo's `.agents/plugins/marketplace.json` lists the plugin folder `openai-plugin/`, which `npm run pack:openai`
writes from the server source (the server bundled into one file, the bridge, the base page, the store code, the
example and the skills: `plugin-src/openai-skills/README.md`). Run it after any server, bridge, engine or skill change
and commit the folder; `npm test` fails while it is stale. The Claude marketplace (`.claude-plugin/marketplace.json`)
is unchanged; the ChatGPT app may list its Claude plugin too. Ignore that one in ChatGPT.

### Your Research workspaces (optional)

The plugin has no folder setting (a plugin's server takes no install-time settings). To open Research workspaces,
add the server from your own checkout instead: ChatGPT desktop app, **Settings > MCP servers > Add server**, type
**STDIO**, command `node`, arguments `<clone>\mcp\server.js`,
`--research`, `<research folder>`, `--host`, `openai` (run `npm ci` in that `mcp` folder first).
Use either this or the plugin, not both at once, or each tool shows up twice.

### If something does not work

- **No Report Builder icon, or no tools in a chat:** start a new local thread; check `node --version` is 20 or later.
- **The builder does not show when you ask for a report:** open it from the sidebar icon instead, or update the
  ChatGPT app (showing a local server's view has changed between app versions). The tool's reply says the same.
- **An export did not open:** it is still saved; the message in the builder gives its path.

## Sources for the bundle format

- MCPB manifest spec, `MANIFEST.md` in [modelcontextprotocol/mcpb](https://github.com/modelcontextprotocol/mcpb): manifest
  0.3 (stated current), `user_config` type `directory`, `${__dirname}`, `${user_config.KEY}`, `${DOCUMENTS}`.
- `@anthropic-ai/mcpb` 2.1.2 (npm, the CLI used by `npm run pack`): `getMcpConfigForManifest` leaves
  `${user_config.KEY}` unsubstituted when an optional setting is empty, which `lib/config.js` treats as unset.
- [Desktop extensions](https://www.anthropic.com/engineering/desktop-extensions) (Anthropic): double-click or drag to
  install.
- [Getting started with local MCP servers on Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop):
  Install Extension under Advanced settings; Claude Desktop includes a built-in Node.js.
- [MCP debugging guide](https://modelcontextprotocol.io/docs/tools/debugging): Windows logs in `%APPDATA%\Claude\logs`,
  `developer_settings.json` for DevTools.
- [Claude Code MCP docs](https://code.claude.com/docs/en/mcp): `claude mcp add` syntax and the `--` separator.
