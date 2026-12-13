// The install bundle from a clean directory (ticket #37): unpack dist/tia-report-builder-<version>.mcpb into a scratch
// folder outside this repo, work out the command Claude Desktop runs from its manifest with the mcpb library's own
// getMcpConfigForManifest (settings left empty, then set), start the server from the unpacked copy, list the tools
// and read the page. Skipped when the bundle is not built: npm run test:bundle builds it first.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {makeFixture} from './fixture.js';

const MCP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION = JSON.parse(fs.readFileSync(path.join(MCP, 'package.json'), 'utf8')).version;
const BUNDLE = path.join(MCP, 'dist', `tia-report-builder-${VERSION}.mcpb`);
const skip = fs.existsSync(BUNDLE) ? false : 'no bundle: run npm run pack (or npm run test:bundle)';

let mcpb, root, ext, docs, manifest;

before(async () => {
  if (skip) return;
  mcpb = await import('@anthropic-ai/mcpb');
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-bundle test '));
  ext = path.join(root, 'Claude Extensions', 'tia-report-builder');
  docs = path.join(root, 'Documents');
  fs.mkdirSync(docs, {recursive: true});
  assert.ok(await mcpb.unpackExtension({mcpbPath: BUNDLE, outputDir: ext, silent: true}), 'unpacks');
  manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
});
after(() => { if (root) fs.rmSync(root, {recursive: true, force: true}); });

// start the unpacked server the way Claude Desktop would; `node` is the host's own Node (here, this one)
async function start(userConfig){
  const cfg = await mcpb.getMcpConfigForManifest({manifest, extensionPath: ext, userConfig, pathSeparator: path.sep,
    systemDirs: {HOME: root, DESKTOP: path.join(root, 'Desktop'), DOCUMENTS: docs, DOWNLOADS: path.join(root, 'Downloads')}});
  assert.ok(cfg, 'the manifest gives a server config');
  assert.equal(cfg.command, 'node');
  const env = {...process.env}; for (const k of Object.keys(env)) if (k.startsWith('RB_')) delete env[k];
  const client = new Client({name: 'rb-bundle-test', version: '1.0.0'});
  await client.connect(new StdioClientTransport({command: process.execPath, args: cfg.args, env: {...env, ...cfg.env}, cwd: root, stderr: 'pipe'}));
  return {client, cfg};
}
const call = (c, name, args) => c.callTool({name, arguments: args});
const value = r => { assert.ok(!r.isError, JSON.stringify(r.structuredContent || r.content)); return r.structuredContent.value; };
async function readPage(c, report){
  let html = '', offset = 0, r;
  do { r = value(await call(c, 'rb_page_read', {report, offset})); html += r.chunk; offset = r.next; } while (!r.done);
  return html;
}

test('the bundle validates and holds what the server needs, laid out as in the repo', {skip}, () => {
  assert.ok(mcpb.validateManifest(path.join(ext, 'manifest.json')), 'official manifest validation');
  for (const f of ['mcp/server.js', 'mcp/lib/app.js', 'mcp/dist/bridge.js', 'mcp/dist/card-view.html', 'lib/store.js', 'lib/workspaces.js',
    'packs/base/dist/report-builder.html', 'mcp/node_modules/@modelcontextprotocol/server/package.json', 'mcp/node_modules/zod/package.json', 'LICENSE', 'NOTICE'])
    assert.ok(fs.existsSync(path.join(ext, f)), f);
  for (const f of ['mcp/test', 'mcp/bridge', 'mcp/node_modules/esbuild', 'mcp/node_modules/@anthropic-ai'])
    assert.ok(!fs.existsSync(path.join(ext, f)), f + ' is left out');
  assert.equal(manifest.server.entry_point, 'mcp/server.js');
  assert.equal(manifest.user_config.research_folder.type, 'directory');
  assert.equal(manifest.user_config.reports_folder.type, 'directory');
  assert.ok(!manifest.user_config.research_folder.required && !manifest.user_config.reports_folder.required, 'both settings optional');
  assert.ok(fs.existsSync(path.join(ext, manifest.icon)), 'the book icon is in the bundle');
  assert.match(manifest.privacy_policies[0], /^https:\/\/.*PRIVACY\.md$/, 'a privacy policy is linked');
});

test('settings left empty: standalone reports in Documents/Report Builder on the bundled base page', {skip}, async () => {
  const {client, cfg} = await start({});
  try {
    assert.match(cfg.env.RB_RESEARCH, /^\$\{user_config\./, 'an empty setting reaches the server unsubstituted');
    const {tools} = await client.listTools();
    for (const n of ['open_report', 'rb_page_read', 'rb_db_set', 'show_card', 'show_section']) assert.ok(tools.some(t => t.name === n), n);
    const res = await client.readResource({uri: 'ui://tia-report-builder/builder.html'});
    assert.match(res.contents[0].text, /__rbHost/, 'the shell with the bridge');
    assert.match((await client.readResource({uri: 'ui://tia-report-builder/card.html'})).contents[0].text, /Report Builder card view/, 'the inline card view');
    const l = await call(client, 'open_report', {});
    assert.deepEqual(l.structuredContent.reports, []);
    assert.ok(!fs.existsSync(path.join(docs, 'Report Builder')), 'the default folder waits for the first report');
    const o = await call(client, 'open_report', {report: 'first-report', create: true});
    assert.equal(o.structuredContent.report.kind, 'standalone');
    assert.equal(o.structuredContent.report.built, true);
    const store = path.join(docs, 'Report Builder', 'first-report', 'builder', 'store');
    assert.ok(fs.existsSync(store));
    assert.equal(await readPage(client, 'first-report'), fs.readFileSync(path.join(ext, 'packs', 'base', 'dist', 'report-builder.html'), 'utf8'), 'the bundled page');
    value(await call(client, 'rb_db_set', {report: 'first-report', path: 'drafts/main', data: {sections: []}}));
    assert.ok(fs.readdirSync(store, {recursive: true}).some(f => String(f).endsWith('.json')), 'a draft written under builder/store');
  } finally { await client.close(); }
});

test('Research folder set: workspace pages come from the Research folder on disk', {skip}, async () => {
  const fx = makeFixture();
  const {client} = await start({research_folder: fx.research, reports_folder: fx.reports});
  try {
    const ids = (await call(client, 'open_report', {})).structuredContent.reports.map(r => r.id).sort();
    assert.deepEqual(ids, ['demo', 'my-report', 'unbuilt']);
    assert.equal(await readPage(client, 'demo'), fx.demoPage);
    assert.equal(await readPage(client, 'my-report'), fs.readFileSync(path.join(ext, 'packs', 'base', 'dist', 'report-builder.html'), 'utf8'), 'standalone reports still open on the bundled page');
  } finally { await client.close(); fx.cleanup(); }
});
