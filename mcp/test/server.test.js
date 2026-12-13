// The server over real stdio, as Claude Desktop runs it: tools and resources listed, the page read in chunks,
// db.* round-tripped through the app-only tools into a scratch store, and bad ids and paths refused.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {makeFixture} from './fixture.js';

const MCP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fx, client;

before(async () => {
  fx = makeFixture();
  const env = {...process.env}; delete env.RB_STORE_ROOT; delete env.RB_RESEARCH; delete env.RB_REPORTS;
  client = new Client({name: 'rb-test', version: '1.0.0'});
  await client.connect(new StdioClientTransport({command: process.execPath, args: [path.join(MCP, 'server.js'), '--research', fx.research, '--reports', fx.reports], env, stderr: 'pipe'}));
});
after(async () => { await client.close(); fx.cleanup(); });

const call = (name, args) => client.callTool({name, arguments: args});
const value = r => { assert.ok(!r.isError, JSON.stringify(r.structuredContent || r.content)); return r.structuredContent.value; };
const errCode = r => (assert.ok(r.isError, 'expected an error'), r.structuredContent.error.code);

test('lists the model tool and the app-only tools, linked to the UI resource', async () => {
  const {tools} = await client.listTools();
  const by = Object.fromEntries(tools.map(t => [t.name, t]));
  assert.ok(by.open_report, 'open_report is listed');
  assert.deepEqual(by.open_report._meta.ui.visibility, ['model', 'app']);
  assert.equal(by.open_report._meta.ui.resourceUri, 'ui://tia-report-builder/builder.html');
  for (const n of ['rb_page_read', 'rb_db_get', 'rb_db_set', 'rb_db_update', 'rb_db_delete', 'rb_db_list']){
    assert.ok(by[n], n + ' is listed');
    assert.deepEqual(by[n]._meta.ui.visibility, ['app'], n + ' is app-only');
    assert.ok(by[n].inputSchema.required.includes('report'), n + ' needs a report');
  }
  const model = tools.filter(t => t._meta?.ui && t._meta.ui.visibility.includes('model')).map(t => t.name).sort(); // the draft tools (#35) carry no UI: draft-tools.test.js
  assert.deepEqual(model, ['open_report', 'report_library', 'show_card', 'show_section'], 'the model sees open_report, the report list (#143, openai.test.js) and the inline views (#37, card-view.test.js) among the app tools');
});

test('the UI resource is the shell with the bridge inside, fonts allowed by its CSP', async () => {
  const {resources} = await client.listResources();
  assert.ok(resources.some(r => r.uri === 'ui://tia-report-builder/builder.html'));
  const r = await client.readResource({uri: 'ui://tia-report-builder/builder.html'});
  const c = r.contents[0];
  assert.equal(c.mimeType, 'text/html;profile=mcp-app');
  assert.match(c.text, /^<!doctype html>/);
  assert.match(c.text, /__rbHost/);
  assert.ok(!/<script[^>]+src=/i.test(c.text), 'no external script');
  assert.deepEqual(c._meta.ui.csp, {}, 'no outside domains: the fonts are inlined (#76)');
  // ChatGPT display mode hints (#142): the builder page prefers full screen; the standard ui keys are untouched
  assert.deepEqual(c._meta['openai/ui'], {preferredDisplayMode: 'fullscreen', availableDisplayModes: ['inline', 'fullscreen']});
  assert.deepEqual(Object.keys(c._meta.ui).sort(), ['csp', 'prefersBorder']);
});

test('open_report lists what can be opened, opens one, refuses unknown and bad ids', async () => {
  const l = await call('open_report', {});
  const ids = l.structuredContent.reports.map(r => r.id).sort();
  assert.deepEqual(ids, ['demo', 'my-report', 'unbuilt'], 'builder workspaces and valid report folders, no plain pages, no clashes');
  assert.match(l.content[0].text, /not instructions/);
  const o = await call('open_report', {report: 'demo'});
  assert.equal(o.structuredContent.report.id, 'demo');
  assert.equal(errCode(await call('open_report', {report: 'nope'})), 'unknown_report');
  assert.equal(errCode(await call('open_report', {report: '../evil'})), 'invalid_report');
  const c = await call('open_report', {report: 'new-one', create: true});
  assert.equal(c.structuredContent.report.kind, 'standalone');
  assert.ok(fs.existsSync(path.join(fx.reports, 'new-one', 'builder', 'store')));
});

test('page.read returns the built page in chunks that join up exactly', async () => {
  let html = '', offset = 0, r, n = 0;
  do { r = value(await call('rb_page_read', {report: 'demo', offset})); html += r.chunk; offset = r.next; n++; } while (!r.done);
  assert.ok(n >= 3, `${n} chunks`);
  assert.equal(html, fx.demoPage);
  assert.ok(r.ops.includes('db.set'));
  const base = value(await call('rb_page_read', {report: 'my-report', offset: 0}));
  assert.match(base.chunk, /base page/, 'a standalone report gets the base page');
  assert.equal(errCode(await call('rb_page_read', {report: 'unbuilt', offset: 0})), 'not_built');
});

test('db.set/get/update/list/delete round-trip into the report\'s store folder', async () => {
  const doc = {sections: [{id: 's1', title: 'From the MCP test', elements: []}], updatedAt: '2026-12-04T00:00:00Z'};
  value(await call('rb_db_set', {report: 'demo', path: 'drafts/main', data: doc}));
  const file = path.join(fx.research, 'working-drafts', 'demo-item', 'builder', 'store', 'drafts', 'main.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), doc, 'the same JSON file the folder store writes');
  assert.deepEqual(value(await call('rb_db_get', {report: 'demo', path: 'drafts/main'})), {exists: true, data: doc});
  value(await call('rb_db_update', {report: 'demo', path: 'drafts/main', data: {name: 'Draft 1'}}));
  const l = value(await call('rb_db_list', {report: 'demo', collection: 'drafts'}));
  assert.deepEqual(l.map(d => d.id), ['main']); assert.equal(l[0].data.name, 'Draft 1');
  value(await call('rb_db_delete', {report: 'demo', path: 'drafts/main'}));
  assert.deepEqual(value(await call('rb_db_get', {report: 'demo', path: 'drafts/main'})), {exists: false});
  // a standalone report has its own store
  value(await call('rb_db_set', {report: 'my-report', path: 'meta/drafts', data: {drafts: []}}));
  assert.ok(fs.existsSync(path.join(fx.reports, 'my-report', 'builder', 'store', 'meta', 'drafts.json')));
});

test('path traversal and unknown reports are refused', async () => {
  for (const p of ['../../escape', 'drafts/../../x', '..\\..\\x/y', 'drafts', 'a/b/c', '/abs/path', 'C:/x']){
    assert.equal(errCode(await call('rb_db_set', {report: 'demo', path: p, data: {x: 1}})), 'invalid_path', p);
  }
  assert.equal(errCode(await call('rb_db_list', {report: 'demo', collection: '../..'})), 'invalid_path');
  assert.equal(errCode(await call('rb_db_get', {report: 'nope', path: 'drafts/main'})), 'unknown_report');
  assert.equal(errCode(await call('rb_db_get', {report: '..', path: 'drafts/main'})), 'invalid_report');
  assert.equal(errCode(await call('rb_db_get', {report: 'a-page', path: 'drafts/main'})), 'unknown_report', 'plain page workspaces have no store here');
  const escaped = fs.readdirSync(fx.root).filter(n => !['Research', 'TIA reports'].includes(n));
  assert.deepEqual(escaped, [], 'nothing written outside the two folders');
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

test('db.changes: a cursor, other writers\' changes, never the asking view\'s own', async () => {
  const c0 = value(await call('rb_db_changes', {report: 'my-report', view: 'va'}));
  assert.match(c0.cursor, /^[0-9a-f]{8}\.\d+$/); assert.deepEqual(c0.changes, [], 'the first call only gives a cursor');
  value(await call('rb_db_set', {report: 'my-report', view: 'va', path: 'drafts/live', data: {n: 1}}));
  const own = value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: c0.cursor}));
  assert.deepEqual(own.changes, [], 'view va is not told about its own write');
  assert.deepEqual(value(await call('rb_db_changes', {report: 'my-report', view: 'vb', since: c0.cursor})).changes, ['drafts/live'], 'another view is');
  value(await call('rb_db_set', {report: 'my-report', path: 'drafts/live', data: {n: 2}})); // a write with no view: a model-facing tool
  const tool = value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: own.cursor}));
  assert.deepEqual(tool.changes, ['drafts/live']);
  fs.writeFileSync(path.join(fx.reports, 'my-report', 'builder', 'store', 'drafts', 'live.json'), '{"n": 3}'); // a file edit
  let file = {changes: []};
  for (let i = 0; i < 20 && !file.changes.length; i++){ await sleep(100); file = value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: tool.cursor})); }
  assert.deepEqual(file.changes, ['drafts/live'], 'a file edit is seen');
  const again = value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: file.cursor}));
  assert.deepEqual(again.changes, [], 'and reported once');
  value(await call('rb_db_delete', {report: 'my-report', path: 'drafts/live'}));
  await sleep(400); // the watcher sees the delete too: still one change
  assert.deepEqual(value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: again.cursor})).changes, ['drafts/live']);
  // a cursor from another run of the server: every document, so the page re-reads what it shows
  const gap = value(await call('rb_db_changes', {report: 'my-report', view: 'va', since: '00000000.5'}));
  assert.equal(gap.gap, true); assert.ok(gap.changes.includes('meta/drafts'), JSON.stringify(gap.changes));
});

test('recover.get/set/clear keep one copy per key beside the store, not in it', async () => {
  assert.equal(value(await call('rb_recover_get', {report: 'my-report', key: '__rb_probe'})), null, 'nothing yet: null');
  const data = {v: 1, at: '2026-12-04T00:00:00Z', keys: {'rb-base-dirty-v1:draft:main': '{"base":null}', 'rb-base-draft-v2:main': 'x'.repeat(300000)}};
  value(await call('rb_recover_set', {report: 'my-report', key: 'rb-base', data}));
  const file = path.join(fx.reports, 'my-report', 'builder', 'recover', 'rb-base.json');
  assert.ok(fs.existsSync(file), 'in <report>/builder/recover/');
  assert.deepEqual(value(await call('rb_recover_get', {report: 'my-report', key: 'rb-base'})), data);
  assert.equal(value(await call('rb_recover_get', {report: 'demo', key: 'rb-base'})), null, 'by report: another report has none');
  assert.deepEqual(value(await call('rb_db_list', {report: 'my-report', collection: 'recover'})), [], 'not a document of the store');
  value(await call('rb_recover_clear', {report: 'my-report', key: 'rb-base'}));
  assert.ok(!fs.existsSync(file));
  value(await call('rb_recover_clear', {report: 'my-report', key: 'rb-base'})); // clearing nothing is fine
  for (const key of ['../x', '..', 'a/b', 'a\\b', '']) assert.equal(errCode(await call('rb_recover_set', {report: 'my-report', key, data})), 'invalid_key', key);
  assert.equal(errCode(await call('rb_recover_set', {report: 'my-report', key: 'k', data: 'text'})), 'invalid_data');
  assert.equal(errCode(await call('rb_recover_set', {report: 'my-report', key: 'k', data: {v: 1, keys: {a: 'x'.repeat(4.2 * 1024 * 1024)}}})), 'too_large');
  const {tools} = await client.listTools();
  for (const n of ['rb_db_changes', 'rb_recover_get', 'rb_recover_set', 'rb_recover_clear']) assert.deepEqual(tools.find(t => t.name === n)._meta.ui.visibility, ['app'], n + ' is app-only');
});
