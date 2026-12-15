# Licence check for the release

Checked 8 December 2026 against the versions locked in `mcp/package-lock.json`; the pdf.js rows (pdfjs-dist and its character maps) were added and checked on 15 December 2026. Report Builder itself is Apache-2.0 (`LICENSE`); `NOTICE` names the third-party material. Rerun the check before each release: `npm ls --omit=dev --all` in `mcp/` lists the runtime packages, and `npm run pack:openai` lists what esbuild bundles in `openai-plugin/THIRD-PARTY-LICENSES.txt`.

## What ships, and where

| Install | What it carries |
|---|---|
| Claude plugin (`plugin/`) | The project's own skills and scripts, the base page, the Artex example (built page, evidence, plan, draft) and the example's source text. No third-party code. |
| Claude Desktop extension (`.mcpb`, built by `npm run pack` on a release tag) | The MCP server, the production `node_modules` below with their own licence files, and `dist/bridge.js` and `dist/card-view.html`, which bundle some of them. |
| ChatGPT desktop app plugin (`openai-plugin/`) | One esbuild file for the server (`mcp/lib/server.mjs`), one for the PDF reader's thread (`mcp/lib/pdf-worker.mjs`, with pdf.js) and pdf.js's character maps, the same bridge and card view, no `node_modules`. `THIRD-PARTY-LICENSES.txt` carries the licence text of each bundled package. |
| A clone | All of the above plus the Python tools (standard library only), the dev tools and the `report-builder-pack` skill. |

## Third-party items

| Item | Version | Licence | Ships in | Apache-2.0 redistribution |
|---|---|---|---|---|
| @modelcontextprotocol/server | 2.4.0 | Apache-2.0, with MIT for contributions not yet relicensed (both texts in its LICENSE) | .mcpb (node_modules); ChatGPT plugin (bundled) | Compatible |
| @modelcontextprotocol/core | 2.4.0 | As above | .mcpb (node_modules, bundled in the bridge); ChatGPT plugin (bundled) | Compatible |
| @modelcontextprotocol/client | 2.4.0 | As above | .mcpb (node_modules, bundled in the bridge); ChatGPT plugin (bundled in the bridge) | Compatible |
| @modelcontextprotocol/ext-apps | 2.1.0 | package.json says MIT; its LICENSE file is the same Apache-2.0 plus MIT transition text as the SDKs | .mcpb (node_modules, bundled in the bridge); ChatGPT plugin (bundled) | Compatible either way |
| zod | 4.6.7 | MIT | .mcpb (node_modules, bundled in the bridge); ChatGPT plugin (bundled) | Compatible |
| jose | 6.2.19 | MIT | .mcpb (node_modules); bundled in the bridge and card view | Compatible |
| eventsource | 3.0.7 | MIT | .mcpb (node_modules); bundled in the bridge and card view | Compatible |
| eventsource-parser | 3.1.1 | MIT | .mcpb (node_modules); bundled in the bridge and card view | Compatible |
| pkce-challenge | 5.0.2 | MIT | .mcpb (node_modules); bundled in the bridge and card view | Compatible |
| cross-spawn | 7.1.2 | MIT | .mcpb (node_modules) | Compatible |
| path-key | 3.1.1 | MIT | .mcpb (node_modules) | Compatible |
| shebang-command | 2.0.0 | MIT | .mcpb (node_modules) | Compatible |
| shebang-regex | 3.0.0 | MIT | .mcpb (node_modules) | Compatible |
| @standard-schema/spec | 1.1.0 | MIT | .mcpb (node_modules) | Compatible |
| which | 2.0.2 | ISC | .mcpb (node_modules) | Compatible |
| isexe | 2.0.0 | ISC | .mcpb (node_modules) | Compatible |
| pdfjs-dist (pdf.js) | 6.5.438 | Apache-2.0 | .mcpb (node_modules: `legacy/build/pdf.min.mjs`, `pdf.worker.min.mjs` and `cmaps/` only); ChatGPT plugin (bundled in `mcp/lib/pdf-worker.mjs`) | Compatible |
| pdf.js character maps (`pdfjs-dist/cmaps/`) | with pdfjs-dist 6.5.438 | BSD 3-clause, Adobe Systems (`cmaps/LICENSE`) | .mcpb (node_modules); ChatGPT plugin (`mcp/pdfjs/cmaps/`, with the LICENSE file) | Compatible |
| IBM Plex Sans Condensed, IBM Plex Mono | Latin1 woff2 subsets in `engine/fonts/` | SIL OFL 1.1 (`engine/fonts/OFL.txt`) | Inlined into every built page | Compatible |
| Source text of the Artex example (`packs/artex/evidence/sources/`, copied to `plugin/skills/open-example/references/artex-sources/`) | 39 files, clipped 2026-11 | Each publisher's own copyright; no open licence | Claude plugin; a clone | **Not covered by Apache-2.0** (`NOTICE`) |
| Censys search results (`packs/artex/evidence/data/censys-2026-11-16/`) | 16 November 2026 run | Censys terms of service | A clone only (the built cards carry counts and query text, not the raw capture) | Censys terms of service apply |

pdf.js lists `@napi-rs/canvas` (MIT, a native binary for drawing pages) as an optional dependency. npm may install it, but the reader takes text only and never draws, so it is left out of every install: `pack.js` skips it and the ChatGPT plugin's bundle does not hold it.

Development only, not in any install: esbuild 0.28.2 (MIT), @anthropic-ai/mcpb 2.1.2 (MIT), Playwright 1.65.2 (Apache-2.0, npm and pip). The Python tools use the standard library only. The icon (`assets/icon/`) is drawn for this project.
