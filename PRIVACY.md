# Privacy policy

Report Builder: the desktop extension (`.mcpb`), the Claude plugin, the ChatGPT desktop app plugin and the builder page. Last updated 8 December 2026.

**In short: Report Builder collects nothing. It has no server of its own, no accounts, no analytics and no tracking.** Your reports stay in a folder you choose on your computer, or in your own Claude account if you use the builder as a Claude artifact. Text reaches Claude (or ChatGPT) only when the assistant reads it to help you. That happens in your own conversation, under your agreement with Anthropic (or OpenAI).

## What it collects

Nothing. Report Builder does not collect, sell or share personal data. It sends no data to its authors or to anyone else.

## Where your data is kept

| You use | Your reports are kept |
|---|---|
| The desktop extension (Claude Desktop) | In the reports folder you pick when you install it (by default `Documents\Report Builder`). There is one subfolder per report, and every draft, card and canvas is a JSON file in `<report>\builder\store\`. Unsaved work is kept for recovery in `<report>\builder\recover\`, and exports go to the report's `exports\` folder. The extension writes nowhere else. |
| The ChatGPT desktop app plugin | In `Documents\Report Builder` on your PC, one subfolder per report, laid out as for the desktop extension. Exports go to the report's `exports\` folder. The plugin's server runs on your PC and writes nowhere else; ChatGPT keeps no copy of your reports. |
| The builder as a Claude artifact (the plugin) | In that artifact's own database in your Claude account. It is private to you until you share it. If you install it as an app and turn on folder backup, each save is also copied to the folder you pick. |

You can delete your data at any time by deleting the report folder, or the artifact. Removing the extension or the plugin leaves your reports where they are.

## What leaves your computer, and when

**Nothing is sent when a builder opens.** The page carries everything it needs, fonts included (IBM Plex, bundled in the page), and loads nothing from any other website. There is no telemetry: no usage statistics, crash reports or identifiers.

Text leaves your computer only when you ask for something that needs it:

- **To Claude, when you use a Claude feature.** If you ask Claude to read a draft, find evidence, check a quote or suggest an edit, the text it reads (the section and the evidence it quotes) goes into your Claude conversation. Buttons in the builder that ask Claude (for example Draft review) send the parts of the draft they need. Both go to Anthropic through the Claude app you are using, count toward your Claude plan's usage, and are handled under Anthropic's own terms and [privacy policy](https://www.anthropic.com/legal/privacy). The same holds for the ChatGPT plugin and OpenAI.
- **To ChatGPT, when ChatGPT uses the tools.** In the ChatGPT desktop app, what the model sees is what the plugin's tools return in your conversation: the drafts, plan, cards or quote checks it asks for, and the source text you give it to load. OpenAI handles it under its own terms and [privacy policy](https://openai.com/policies/privacy-policy/). The edit setting you choose on the plugin's settings page is kept in the report's own folder.
- **Web pages, when you add a source from a URL.** In the desktop extension and the ChatGPT plugin, **Add from a URL** (or the assistant's tool for it) has the server on your computer fetch the one page you name, straight from its website, with no cookies and no sign-in; that website sees the request as it would a visit from your browser. The page's text is kept in your report as a source. In a builder artifact there is no server: Claude fetches the page in your conversation. Nothing is fetched unless you ask.
- **PDFs, when you add a source from a PDF.** The server on your computer reads the file you choose, with no network access, and keeps its text in your report. The file is not copied or sent anywhere.
- **Tools you connect yourself.** If you give Claude other connectors or MCP servers, they act under your own set-up and their own terms, not through Report Builder.
- **Links you click.** A source link opens in your browser only after you confirm.
- **A builder published as an artifact** reads its own bundled files (the example's evidence and plan) from the same artifact, in your Claude account.

Nothing else leaves your computer.

## Third parties

Report Builder shares no data with third parties. The only outside service involved is the AI app you already use (Claude, from Anthropic, or ChatGPT, from OpenAI), and only when you ask it for something.

## Retention

Report Builder keeps your reports for as long as you keep their folder or artifact. It holds no other copies. The builder keeps the last 20 Snapshots of each draft, inside the report itself, so you can restore an earlier version.

## Children

Report Builder is a tool for professional analysts and is not directed at children.

## Changes

Any change to this policy is made in this file, in the public repository, and its history shows what changed.

## Contact

Threat Informed Advisory (TIA). Questions or concerns: open an issue at https://github.com/hmoodie-gif/report-builder/issues. For anything you would rather not post in public, such as a security problem, use GitHub's private reporting instead: the repository's Security tab, "Report a vulnerability" (see [SECURITY.md](SECURITY.md)).
