# Report builder

A tool that guides an analyst from the purpose of a CTI report to a finished, evidenced draft.

## Learning the tool

**How to use**:
The leftmost tab of every builder: the analyst's guide to the whole tool, in chapters, with animated diagrams, annotated screenshots of the AI Attack Framework report and a **Show me** button per chapter. It opens by itself the first time a builder is opened, then Build is the default.
_Avoid_: tutorial, onboarding, user flow (the map artifact's tab, which it replaces inside the tool)

## Planning a report

**Framework**:
The plan for one report, shared by all its **Drafts**, worked through in four steps: **Why / Hypothesis**, **Section plans**, **Flow** and **Framework review**. It starts from a **Working hypothesis**, not a finished assessment.
_Avoid_: brief, outline

**Why / Hypothesis**:
The first step of the **Framework**: the **Working hypothesis**, the **Key judgement** once the evidence supports one, the **Intention**, the audience, the **Reader actions**, why now, the format and optional **Questions to answer**. Every other step answers to it. "Why" alone still names it in short.
_Avoid_: goals page, scope

**Key judgement**:
What the whole report assesses, in one sentence with its confidence. It sits in **Why** and at the top of the **Flow**.
_Avoid_: bottom line (as a separate thing), thesis, main claim

**Working hypothesis**:
What the analyst thinks is going on and wants to write about, before the evidence is in. It opens **Why / Hypothesis** and is narrowed as evidence grows; earlier wordings are kept in the **Hypothesis history**. It may differ from the **Key judgement**, which says what the evidence supports.
_Avoid_: thesis, assumption, premise

**Hypothesis history**:
The earlier wordings of the **Working hypothesis**, each with its date and an optional note on what changed it, so the analyst can see how the report narrowed.
_Avoid_: versions, revisions (a **Snapshot** is a copy of a Draft)

**Intention**:
What the report is for: to warn, explain, correct a belief or support a decision. It sits in **Why / Hypothesis**.
_Avoid_: purpose (a no-judgement **Section plan** has a purpose), goal

**Reader action**:
Something the report wants its readers to be able to do after reading. **Why / Hypothesis** holds a list of them, one marked as the priority action.
_Avoid_: recommendation, call to action

**Question to answer**:
Something the analyst needs to find out to test the **Working hypothesis**. Optional, listed in **Why / Hypothesis**, and can be pinned to a **Section plan** as a prompt. A question never replaces a **Section plan**.
_Avoid_: research question, intelligence requirement

**Where to look**:
A **Section plan**'s note on where its evidence might come from (sources, feeds, people). The page fetches nothing; collecting happens in the chat with Claude.
_Avoid_: collection plan, sources (a **Source** is a register entry)

**Judgement**:
One assessment inside a **Section plan**, with its confidence. A **Section plan** holds one or more, stacked; they can link to each other within a section and across sections.
_Avoid_: claim, finding (a finding is an **Element** type)

**Section plan**:
The **Framework**'s plan for one part of the report: its message heading, its **Judgements** and the evidence it wants. It guides at most one **Section**.
_Avoid_: entry, framework entry, framework section

**Blueprint**:
A report shape a **Draft** can follow: its audience and format, the questions it must answer, its sections with guidance on each, and its authoring rules. Every builder has built-in ones; a report can hold its own, saved from its **Framework** or imported from a file. Guidance only: nothing of a Blueprint is exported.
_Avoid_: template (the base template is a builder), outline, report type

**Flow**:
The **Framework**'s planning canvas, one per report, where **Section plans**, **Elements** and stickies are laid out and joined by **Links**.
_Avoid_: canvas (that is Build's), coverage canvas

**Link**:
An arrow in the **Flow** from a **Judgement**, **Section plan**, **Element** or sticky to a **Judgement**, **Section plan** or the report's **Key judgement**. It is one of three kinds: **Supports**, **Qualifies** or **Counters**.
_Avoid_: connection, edge

**Counters**:
The **Link** kind for material that cuts against what it points at, so the analyst has to answer it, rewrite, or narrow the judgement.
_Avoid_: contradicts, refutes

**Framework review**:
The last step of the **Framework**: the whole plan read as one document. It reviews the plan only, never the **Draft**.
_Avoid_: review (unqualified)

## Writing a report

**Draft**:
One version of the report being written, in **Sections**.

**Section**:
A part of a **Draft**, where the report's words are written. It may follow one **Section plan**.
_Avoid_: draft section (when unambiguous)

**Canvas**:
Build's free-form board around the **Draft**, used to try out and group material before it goes into the **Draft**.
_Avoid_: board, whiteboard

**Draft review**:
A review of the **Draft**'s text, run from Build. Separate from the **Framework review**.

**Element**:
A piece of evidence or material from the library (a card) that can be placed on a **Section**.
_Avoid_: card (in conversation with analysts)

**Table element**:
A Markdown table placed on a **Section** as its own piece of the report, with an optional caption. Build shows it formatted; **Wide** lets it run wider than the text in Report output.
_Avoid_: grid, data table (the evidence tabs' tables are not part of the report)

**Wide**:
A **Table element**'s switch that lets the table run wider than the text column in Report output, centred on the text and never wider than the view. The Markdown export carries it as a `<!-- table: wide -->` line above the table.
_Avoid_: full width, landscape

## Evidence

**Role**:
What kind of thing an **Element** is (quote, incident, finding, entity, defence, analysis, limit, source, vulnerability). Each pack's card types extend one role; the role gives the type its glyph.
_Avoid_: category, kind

**Vulnerability**:
The **Role** for a publicly catalogued weakness that the report's evidence names by CVE ID, with the CVSS score and vector where the evidence states them. One per CVE per report, made by the **Vulnerability check**.
_Avoid_: CVE card, vuln, exploit

**Vulnerability check**:
The engine's pass over a report's evidence at build that finds CVE IDs and stated CVSS scores and vectors, and makes or completes one **Vulnerability** **Element** per CVE, linked to the **Elements** that name it. It suggests and flags; it never removes or changes another **Element**.
_Avoid_: CVE scan, enrichment

**Card edit**:
A change an analyst makes to an **Element**'s fields with "Edit this element". In a builder whose evidence lives in its own database it changes the card itself; in a builder built from a report's files it is kept beside the card in the builder's store and laid over it, and the report's files are never changed.
_Avoid_: override, patch, correction (unqualified)

**Bundled evidence**:
A report's built cards and tables shipped as a file (`pack-data.json`) beside a Builder artifact's page, for evidence too large for its database. The page shows it as the read-only base library; a card saved in the database with the same id replaces its bundled copy. Its companion, the seed file (`seed-store.json`), copies the report's drafts into the database once.
_Avoid_: snapshot (that is a saved copy of a **Draft**), import (that writes cards into the database)

**Source**:
A document a report's evidence comes from, kept once per report in its register under a citekey (publisher plus keyword, with the date where known), with its title, publisher, date, URL and accessed date.
_Avoid_: reference (that is an entry in the **References list**), citation (that is the bracketed pointer in the text)

**Source text**:
The words of a **Source** as the report holds them, marked by page (`<!-- page: N -->`) or section (`<!-- section: N | heading -->`), so that quotes can be checked and passages picked.
_Avoid_: full text, extract

**Quote check**:
The engine's word-for-word check of an **Element**'s quote against its **Source text** at the cited location, with one result: verified, found at another location, not found, or no source text. It suggests; it never removes or changes an **Element**.
_Avoid_: validation (unqualified), verification

**Grading**:
An analyst's rating of an **Element**: their confidence in what it says (high, moderate or low) and its reliability (the source, A to F, and the information, 1 to 6, on the Admiralty code). The scales and their wording come from the report's **Style**. Where the evidence is read-only, a grading belongs to one **Draft**.
_Avoid_: score, rating, quality

**References list**:
The appendix of an export that lists every **Source** the exported text cites, one entry per source.
_Avoid_: bibliography, sources section

## Output

**Export model**:
The neutral form of a **Draft** that every export format (Markdown, HTML, Word, print) is rendered from, including its appendices.
_Avoid_: report output (that is the view in Build)

**Indicator**:
An IP address, domain, URL, email address or file hash in a report's text that points at adversary infrastructure or files. In the builder an indicator is plain monospaced text, never a link. The For publication export defangs indicators and lists them in an indicator appendix unless the draft's settings say otherwise; stored text is never changed. A URL that resolves to a Source is not an indicator.
_Avoid_: IOC (fine in the appendix's title, not as the term), observable

**Snapshot**:
A named copy of a **Draft** (and its **Canvas**) at one moment, which can be compared with the current **Draft** or restored.
_Avoid_: version (formats have versions), backup (that is a **Report bundle**)

## Settings

**Style**:
A report's writing settings: author, voice, spelling, date format, uncertainty scale, reliability scale and header mark. Every Claude prompt and every date the page shows follows it.
_Avoid_: house rules, voice (that is one field of it)

**Report bundle**:
One file holding a whole report (its store, images and view state, with their format versions) for backing up, moving or sharing.
_Avoid_: export (that is a **Draft** rendered for readers), archive (that is an archived **Draft**)

**Trusted folder**:
A report folder the analyst has allowed to run what it brings (an `extract.py`, an MCP server, Claude for its page), remembered with a hash of those files.
_Avoid_: safe folder, allowed folder

## Running in Claude and ChatGPT

**Builder artifact**:
A report builder running as a Claude artifact made from the base template, owned by the analyst who uses it. Its own database holds the report's evidence, **Framework**, **Drafts** and **Canvases**.
_Avoid_: artifact (unqualified), app (that is the installed builder artifact)

**Claude edit setting**:
A report's choice of how the assistant in the chat may change a **Draft**: Suggest only (the default), or Edit directly when asked, always after a **Snapshot**. In ChatGPT the same setting is shown on the plugin's settings page; the name stays.
_Avoid_: edit mode, permissions

**Sidebar app**:
The builder opened from the report builder's icon in the ChatGPT desktop app's sidebar (an OpenAI global entrypoint): it lists the reports on the analyst's PC and opens one full screen. ChatGPT's stand-in for opening the **Builder artifact**.
_Avoid_: ChatGPT artifact, canvas (a **Canvas** is the builder's own board)
