# Report Builder

> **This is a work in progress.** The visual design, the UI elements and the overall flow of the tool are still being actively worked on, and any feedback or suggestions would be greatly appreciated. If you try it, please answer the ten questions in [REQUESTED-FEEDBACK.md](REQUESTED-FEEDBACK.md).

Report Builder is a free, open-source workspace for writing threat intelligence reports you can stand behind. You start with a working hypothesis. You bring in your sources, and each one becomes an evidence card with the exact quote and where it came from. The tool then helps you plan sections around the questions your evidence needs to answer. As you write, every claim links back to its card, so readers and reviewers can check it. Claude or ChatGPT works alongside you as a second reader. It suggests edits, checks quotes against the source, and shows every change it makes with the reasons behind it, so you stay in control. It runs inside Claude or the ChatGPT desktop app, saves to your own folder, and comes with a full example report to explore.

![The whole loop: start from a hunch, turn sources into checked evidence cards, let the plan narrow, write each section from its cards, export a cited report](docs/media/howto/what.gif)

## Install

In claude.ai or the Claude desktop app: **Customize > Plugins > Add > Add marketplace**, paste `https://github.com/hmoodie-gif/report-builder`, then add **Report Builder**.

In Claude Code:

```
/plugin install report-builder --marketplace hmoodie-gif/report-builder
```

That brings the skills and commands, the three report-writing skills and the example report. Using ChatGPT instead? See [Use it in ChatGPT](#use-it-in-chatgpt).

![One GitHub link adds the plugin to Claude, which brings the skills and commands](docs/media/howto/install.gif)

## First run: open the example report

In a new chat, run this first:

```
/report-builder:example
```

(or just say **"open the example report"**). Claude publishes a finished report as your own private builder: the **AI Attack Framework report** ("Rise of AI attack frameworks": ARTEX, Cairn, CyberStrikeAI and five others), with 341 evidence cards from 40 public sources, its plan and its full draft. The full text of those sources comes with the plugin, so you can ask "what does the FBI flash say about ARTEX's infrastructure?" or "check this quote" and get an answer quoted from the source.

Every builder opens on its **How to use** tab the first time, a step-by-step guide built on this example. The animations below come from it.

## How to use

**1. Make a builder for your own report.** Say "make me a report builder for Water Sector Threats" (or `/new Water Sector Threats`). Each report gets its own private builder that holds its cards, plan, drafts and history, and nothing from any other report.

![Saying make me a report builder publishes a new private builder that opens on its first-run screen](docs/media/howto/make.gif)

**2. Bring in your evidence.** Say "load these sources into my builder" with PDFs, notes or web links (or `/load-evidence`). You can also do it by hand: in the Library's **Sources** view, **Read** a source, select a passage and **Make a quote card** (and, in the MCP App and the ChatGPT plugin, **Add from a URL** fetches a web page as a source and **Add from a PDF** reads a PDF's text page by page). Each point becomes a card with the exact quote and its page or section. Claude checks every quote word for word against the source; a quote that does not match is flagged for you, never dropped or quietly fixed. Evidence already in a spreadsheet? In the builder, **Evidence > Import a spreadsheet (CSV)**. A card's Details has a **Grading** row for your confidence in the point and the reliability of its source, and the Library filters by each.

![A source becomes checked evidence cards](docs/media/howto/evidence.gif)

**3. Plan before you write.** In the **Framework** tab, write why you are writing, for whom and your working hypothesis, then plan the sections and the evidence each one needs. Say "help me plan this report" or "suggest section plans for this report". As cards land on a section, its plan moves from **Missing** to **Partly** to **Met**. Not sure what shape the report should take? **New draft → From a blueprint** starts a draft from a report shape with guidance on every section: the starter set **By audience** has one for each kind of reader (**Strategic brief** for executives and boards, **Operational assessment** for CTI leads and campaign defenders, **Tactical advisory** for SOC, detection and hunt teams, **Technical note** for analysts and engineers), beside the four **CTI Blueprints** and, **By subject**, **Vulnerability exploitation** for a vulnerability under exploitation. You can copy any of them and edit the copy (**New blueprint**), save your own plan as a blueprint, and export or import one as a file to share. A blueprint's questions can name the sections meant to answer them, and the **This draft** panel shows which are answered and which are still open.

![A section plan's evidence steps tick as cards land on its section, and its badge moves from Missing to Met](docs/media/howto/sections.gif)

**4. Write section by section from your cards.** In **Build**, drag a card onto a section, then insert its quote or cite it. Ask Claude to "coach this section", "tighten this paragraph" or suggest "title ideas". Claude's changes arrive as suggestions you accept or dismiss, unless you let it edit directly, and then it takes a Snapshot first.

![A card dragged onto a section lands in its evidence tray; Insert quote and Cite put it to work in a paragraph](docs/media/howto/write.gif)

**5. Finish and export.** Say "review my draft" to check it against the plan, read it as the finished report, export it with its citations (Markdown, one HTML file, a Word document, or print it and save as PDF), and say "turn my builder draft into a finished report" for a final pass. For a report kept in a folder (below), the assistant can also give or save the same export without the builder open, with the pre-export findings listed (`export_draft`), so an agent or a scheduled job can publish a draft. **For publication** adds a title and header block and the Sources and Evidence appendices; with it, indicators (IP addresses, domains, URLs, email addresses, file hashes) are defanged in the export (`hxxps://evil.example[.]com`) and listed in an indicator appendix, while your draft and your links to sources stay as they are.

![The draft is reviewed against its plan, read as the report, exported as Markdown and given a final voice pass](docs/media/howto/finish.gif)

More on each part: [plugin/README.md](plugin/README.md).

## What it does

- **Evidence as cards.** Each card holds one point, the exact quote that supports it and where the quote is (page or section), checked word for word before it is added.
- **A plan before prose.** A working hypothesis, the reader and what they should do, then the sections. Claude can suggest a sharper plan as evidence comes in.
- **Claude as a second reader.** Coaching, quote checks, title ideas and a review against the plan, with every change shown and reversible.
- **Your data stays yours.** The builder is your own private Claude artifact, or a folder on your computer. Report Builder has no server and collects nothing ([PRIVACY.md](PRIVACY.md)).

## Optional: reports in a folder on your computer

- **Claude Desktop (MCP App).** A desktop extension that opens the builder inside Claude Desktop and saves each report in a folder you pick. In Claude Desktop say "install the report builder", or download `report-builder.mcpb` from the [latest release](https://github.com/hmoodie-gif/report-builder/releases/latest) and open it. Steps: [mcp/INSTALL.md](mcp/INSTALL.md).
- **ChatGPT desktop app.** The same builder and tools as a ChatGPT plugin (`openai-plugin/`): see "Use it in ChatGPT" below.

Both need Node.js 20 or later (22.13 or later to read a PDF as a source) and run only on your computer.

### Use it in ChatGPT

In the ChatGPT desktop app for Windows (local threads; not ChatGPT on the web or phone), with Node.js 20 or later installed:

1. `codex plugin marketplace add hmoodie-gif/report-builder` in PowerShell, restart the app, then **Plugins > Report Builder > Install**.
2. Click the **Report Builder** icon in the sidebar: it lists your reports and opens one full screen; **New report** starts one. The AI Attack Framework report comes with it as a worked example.
3. In a new local thread, ask ChatGPT to load sources, sharpen the plan, coach a section or edit the draft. It only suggests changes until you switch a report to **Edit directly** (in the builder or on the plugin's settings page), and keeps a Snapshot before every direct edit.

Your reports are folders in `Documents\Report Builder`; that folder is the only copy. Full steps and limits: [mcp/INSTALL.md](mcp/INSTALL.md), section 11.

## Build from a clone (Python tools)

With a clone, Python 3.11 or later (standard library only) and Claude Code, you can turn a folder of research (registers, notes, extracted sources) into a builder of its own. Open Claude Code in the clone and say "make a builder for <folder>" (the `report-builder-pack` skill), or by hand:

```
python -I scan_folder.py <folder>                         # what is there
python -I new_pack.py <name> --title "..." --into <your packs folder>
python -I build.py <name>                                 # -> <pack>/dist/report-builder.html
```

The example from a clone, without the plugin:

```
python -I build.py artex
python -I make_artifact.py artex --out <folder> --store packs/artex/example/store --title "Artex Example Report Builder"
```

Open `packs/artex/dist/report-builder.html` in a browser, or publish the three files in `<folder>` as one private Claude artifact. On Windows set `PYTHONUTF8=1` first.

Packs, the engine, tests and the release process: [docs/developing.md](docs/developing.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## Licence

Apache License 2.0 ([LICENSE](LICENSE)). Copyright 2026 Threat Informed Advisory. Third-party material, including the example's source text, which stays its publishers' and is not under the Apache licence: [NOTICE](NOTICE) and [docs/release/licences.md](docs/release/licences.md).
