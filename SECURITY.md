# Security

## Reporting a problem

Report a vulnerability privately through GitHub: open the Security tab of this repository and choose "Report a vulnerability". Please do not open a public issue for it. This project is maintained occasionally, so there is no guaranteed response time.

## What the tool sends where

- The MCP App and the ChatGPT plugin run on your computer. Drafts, canvases and evidence are read from and saved to local files (the report's `builder/store/` folder).
- The pages fetch nothing from the network when they open: the IBM Plex fonts are inlined into each page (`engine/fonts/`). The MCP App's UI declares no outside domains in its CSP.
- Text is sent to a Claude model only when you use a Claude feature (coach, ask, framework help), and only the text for that request: the draft or evidence you selected, fenced as data. Coach output is not saved. Which account and terms apply is set by your Claude app or API sign-in, not by this tool.
- There is no telemetry, analytics or account in this tool.
- Evidence, drafts and corpus text are treated as untrusted data and are escaped before they reach HTML, CSS or a link.
