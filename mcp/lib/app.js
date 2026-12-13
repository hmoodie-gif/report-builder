// The MCP server itself (server.js runs it over stdio): the UI resource, the model-facing tools (tools.js) and the
// app-only host ops (ops.js). Spec #31, ticket #32.
import fs from 'node:fs';
import path from 'node:path';
import {McpServer} from '@modelcontextprotocol/server';
import {registerAppTool, registerAppResource, RESOURCE_MIME_TYPE} from '@modelcontextprotocol/ext-apps/server';
import {z} from 'zod';
import {resolveConfig, MCP_DIR} from './config.js';
import {Reports} from './reports.js';
import {OPS, toolName} from './ops.js';
import {registerModelTools} from './tools.js';
import {asView} from './live.js';
import {OPENAI_UI_FULLSCREEN, ICONS} from './openai.js';
import {SETTINGS_CAPABILITY} from './edits.js';

export const RESOURCE_URI = 'ui://tia-report-builder/builder.html';
const VERSION = JSON.parse(fs.readFileSync(path.join(MCP_DIR, 'package.json'), 'utf8')).version;

// No outside resources: the builder's IBM Plex fonts are inlined into the page (engine/fonts/, #76), so the UI declares no domains.
export const CSP = {};

// The UI resource: a small shell holding the bridge. The bridge learns the open report from the tool call, fetches
// that report's built page through the app-only page.read tool and writes it into this same frame (bridge.js says why).
export function shellHtml(){
  const file = path.join(MCP_DIR, 'dist', 'bridge.js');
  if (!fs.existsSync(file)) throw new Error('dist/bridge.js is missing: run npm install (or npm run build) in the mcp folder');
  const js = fs.readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Report Builder</title>
<style>
:root{color-scheme:dark}
html,body{margin:0;background:#0b0b0e;color:#e8e8ec;font:14px/1.45 "IBM Plex Sans Condensed",system-ui,sans-serif}
#rb-shell{padding:20px 16px;max-width:760px}
#rb-shell h1{font-size:16px;font-weight:600;margin:0 0 10px}
#rb-shell p{margin:6px 0;color:#b6b6c0}
#rb-shell ul{list-style:none;padding:0;margin:12px 0 0}
#rb-shell li{margin:0 0 8px}
#rb-shell button{all:unset;cursor:pointer;display:block;padding:10px 12px;border:1px solid #2c2c35;border-radius:6px;background:#15151a;width:100%;box-sizing:border-box}
#rb-shell button:hover,#rb-shell button:focus-visible{border-color:#6a6aff;outline:none}
#rb-shell .t{font-weight:600;color:#e8e8ec}
#rb-shell .b{display:block;color:#9a9aa6;font-size:12px;margin-top:2px}
#rb-shell .err{color:#ff8a8a}
#rb-shell .new{margin:18px 0 0;display:grid;gap:6px;max-width:420px}
#rb-shell .new label{font-weight:600}
#rb-shell .new input{font:inherit;color:#e8e8ec;background:#15151a;border:1px solid #2c2c35;border-radius:6px;padding:8px 10px}
#rb-shell .new input:focus-visible{border-color:#6a6aff;outline:none}
#rb-shell .new .go{display:inline-block;width:auto;text-align:center;font-weight:600}
</style>
<script>${js}</script>
</head><body><div id="rb-shell" role="status"><p>Opening the report builder…</p></div></body></html>`;
}

const ok = value => ({content: [{type: 'text', text: 'ok'}], structuredContent: {value: value === undefined ? null : value}});
const fail = e => ({isError: true, content: [{type: 'text', text: String(e && e.message || e)}], structuredContent: {error: {code: (e && e.code) || 'error', message: String(e && e.message || e)}}});

export function createServer(cfg = resolveConfig()){
  const reports = new Reports(cfg);
  const server = new McpServer({name: 'tia-report-builder', title: 'Report Builder', version: VERSION, icons: ICONS});
  // ChatGPT's plugin settings page (OpenAI MCP Extensions "Structured settings", #144): only in the ChatGPT plugin
  if (cfg.host === 'openai') server.server.registerCapabilities({experimental: SETTINGS_CAPABILITY});

  registerAppResource(server, 'Report Builder', RESOURCE_URI, {description: 'The report builder page for the report open_report names.'},
    async () => ({contents: [{uri: RESOURCE_URI, mimeType: RESOURCE_MIME_TYPE, text: shellHtml(), _meta: {ui: {csp: CSP, prefersBorder: false}, ...OPENAI_UI_FULLSCREEN}}]}));

  registerModelTools(server, {reports, resourceUri: RESOURCE_URI, host: cfg.host});

  for (const [op, def] of Object.entries(OPS)){
    registerAppTool(server, toolName(op), {
      description: `App-only (${op}): ${def.describe}`,
      inputSchema: z.object({report: z.string().max(40).describe('The open report\'s id.'), view: z.string().max(40).optional().describe('The calling view (its own writes are not reported back to it as changes).'), ...def.input}),
      _meta: {ui: {resourceUri: RESOURCE_URI, visibility: ['app']}}
    }, async args => {
      try {
        const report = reports.get(args.report);
        const {report: _r, view, ...rest} = args;
        return ok(await asView(view, () => def.run({report, reports, view, server, store: () => reports.store(report.id)}, rest)));
      } catch (e) { return fail(e); }
    });
  }
  return {server, reports, cfg};
}

