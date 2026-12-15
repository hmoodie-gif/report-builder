# Report Builder

An evidence-first report builder for cyber threat intelligence (CTI) analysts and researchers who write with sources a reader can check. It runs as a Claude artifact. You collect evidence as cards, plan the report, write it section by section, and work with Claude in the chat beside it. Every quote Claude puts on a card is checked word for word against its source first, and Claude changes your draft only the way you allow.

## Install

- **claude.ai and the Claude desktop app (chat and Cowork):** Customize > Plugins > Add > Add marketplace, paste `https://github.com/hmoodie-gif/report-builder`, then add **Report Builder**. Or find it under Discover once it is listed, or use Add > Upload plugin with a zip of this folder.
- **Claude Code:** `/plugin install report-builder --marketplace hmoodie-gif/report-builder`, or for one session, `claude --plugin-dir ./plugin`.
- **Reports saved to a folder on your computer:** in the Claude desktop app, say "install the report builder" (command: `/report-builder:install`). Claude walks you through the desktop extension: one file from the [latest release](https://github.com/hmoodie-gif/report-builder/releases/latest), opened in Claude Desktop. You pick the folder during the install, and there is nothing else to set up. Its builder shows in a plain chat, not inside a Claude project.

## Use it

1. **"Make me a report builder for <your report>."** Claude publishes a new builder as your own private artifact, named after the report, and gives you the link. Open it beside the chat. (Command: `/report-builder:new <name>`.)
2. **Plan it** in the builder's Framework tab: start from a working hypothesis, who it is for and what they should do, and the sections. As evidence comes in, say "sharpen the plan": Claude suggests a narrower hypothesis, questions to answer, section plans and, once the evidence supports one, a key judgement, each waiting on the Framework tab for Accept or Dismiss. (Command: `/report-builder:framework`.) **New draft → From a blueprint** starts a draft from a ready-made report shape: four CTI Blueprints and a starter for each audience (strategic, operational, tactical, technical). In the Framework tab's **This draft** panel you can copy one and edit it, save your own plan as a blueprint, export or import one, and see which of its questions the draft has answered.
3. **"Load these sources into my builder."** Attach PDFs, paste notes or give web links. Claude turns them into cards: one point each, with the exact quote, its source and page. A quote that does not match the source word for word is saved with a flag for you to check, never dropped or quietly fixed. The cards appear in the open builder as they are written. (Command: `/report-builder:load-evidence`.) By hand: in the Library's **Sources** view, **Read** a source, select a passage and **Make a quote card**. A card's Details has a **Grading** row (confidence, and the reliability of its source), and the Library filters by each.
4. **Write in the Build tab**, and ask in the chat: "coach this section" (questions and gaps, never prose), "writing craft on this paragraph", "title ideas", or "review my draft against the plan". Claude knows which section you have open.
5. **Edits** (command: `/report-builder:edit`): Claude's changes arrive as suggestions you Accept or Dismiss in the page.
6. **Export:** **Export draft** gives the report as Markdown, one HTML file or a Word document, or prints it (choose Save as PDF in the print dialog), after listing what to look at first, such as a citekey with no source. **For publication** adds a header block and the Sources and Evidence appendices, defangs indicators (IP addresses, domains, URLs, email addresses, file hashes) and lists them in an indicator appendix; the draft itself is never changed.
7. **Finish the report:** "turn my builder draft into a finished report" runs the report-writing process (key judgements first, then the draft, then a review); "review this draft" runs the review on its own. The rules (key judgement blocks, the FIRST CTI SIG uncertainty scale, the AI-tell word lists) are in the `report-writing` skill: set your organisation's name, spelling standard and contact line the first time.

## See a finished example first

Say **"open the Artex example"** (command: `/report-builder:example`). Claude publishes a worked example as your own private builder: "Rise of AI attack frameworks", with 341 evidence cards (250 findings, each with its word-for-word quote and location), the plan and the full draft. The full text of its 40 public sources comes with the plugin, so you can ask "what does the FBI flash say about ARTEX's infrastructure?" or "check this quote" and get answers quoted word for word from the source.

## The Claude edit setting

Each builder has a setting for how Claude may change your draft, in its Claude edits tab:

- **Suggest only** (the default): Claude writes suggestions; nothing in your draft changes until you accept.
- **Edit directly**: when you ask, Claude writes, rewrites or deletes parts of the draft. It first saves a Snapshot of the draft as it was, and the Claude edits tab shows exactly what changed, why, and a Restore button. The builder also takes a Snapshot by itself whenever a draft changes from outside the page.

Every change Claude makes or suggests is kept in the Claude edits tab with the reason, what you asked for and the evidence it relies on.

## More with a clone of the repository

The plugin is the whole tool inside Claude. A clone of https://github.com/hmoodie-gif/report-builder adds the Python pack tools (turn a folder of research into a builder; Claude Code's `report-builder-pack` skill drives them). See the repository's `README.md`, "Build from a clone (Python tools)".

## Privacy and data

Full policy: [PRIVACY.md](https://github.com/hmoodie-gif/report-builder/blob/main/PRIVACY.md).

- Your builder is an artifact in your own Claude account, private to you until you share it. Its evidence, plan, drafts and canvases are stored in that artifact's own database.
- The plugin itself sends nothing anywhere and runs no server. The builder page loads nothing from the network when it opens (its fonts are bundled) and has no telemetry. Claude reads and writes your builder's database through Claude's artifact tools, in your own account.
- Coach and review buttons inside the builder ask Claude through the artifact (sample calls); they count toward your Claude plan's usage, as chat messages do.
- Sources you give Claude are read in your conversation as usual; their text goes into your builder only as the quotes and notes on your cards.

## What is in this plugin

- Skills: `make-builder`, `open-example`, `load-evidence`, `coach-section`, `writing-craft`, `title-ideas`, `edit-draft`, `framework`, `install-desktop-app`, `open-report`, and the report-writing set: `report-writing` (rules), `report-writing-orchestrator` (the process), `report-writing-review` (the review). Each folder has an `evals.md` of test prompts and the database writes they should make.
- Commands: `new`, `example`, `load-evidence`, `edit`, `framework`, `install`.
- `skills/open-example/assets/artex-example/`: the example builder's three files (the same page, its evidence, its plan and draft), and `skills/open-example/references/artex-sources/`: the full text of its sources, all built from the repository by `plugin_build.py`.
- `skills/make-builder/assets/report-builder.html`: the builder page, built from the open-source engine at https://github.com/hmoodie-gif/report-builder and checked before each release.
- Small Python scripts (standard library only) that the skills run in Claude's code sandbox: setting the page title, and the word-for-word quote check.

## Licence

Apache License 2.0 (`LICENSE`). Copyright 2026 Threat Informed Advisory. The example's source text belongs to its publishers and is not under the Apache licence: see `NOTICE`.
