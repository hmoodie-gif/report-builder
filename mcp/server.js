#!/usr/bin/env node
// TIA report builder as an MCP App: a local stdio MCP server (spec #31, ticket #32).
//   node server.js --research "C:\Users\me\Documents\Research"     every builder workspace in workspaces.json
//   node server.js --reports "C:\Users\me\Documents\TIA reports"    standalone reports on the base template
// One model-facing tool (open_report, lib/tools.js) shows the builder; the page reaches its store through app-only
// tools (lib/ops.js) via the bridge (bridge/bridge.js, bundled into dist/bridge.js by build.js). lib/app.js puts them together.
import {StdioServerTransport} from '@modelcontextprotocol/server/stdio';
import {resolveConfig} from './lib/config.js';
import {createServer} from './lib/app.js';

async function main(){
  const cfg = resolveConfig();
  for (const p of cfg.problems) process.stderr.write(`tia-report-builder: ${p}\n`);
  if (!cfg.research && !cfg.reports) process.stderr.write('tia-report-builder: no Research folder or reports folder; open_report will list nothing (see mcp/README.md)\n');
  const {server, reports} = createServer(cfg);
  await server.connect(new StdioServerTransport());
  const bye = () => { reports.close(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
  process.stdin.on('close', bye);
}

main().catch(e => { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
