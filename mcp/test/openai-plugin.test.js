// The ChatGPT desktop app plugin (ticket #142): ../openai-plugin/ is current with the source (pack-openai.js --check),
// its manifests hold what OpenAI's docs ask for, the repo marketplace points at it, and the server starts from a copy
// outside this repo the way the app starts it (mcp.json, ${PLUGIN_ROOT} filled in, no node_modules beside it): tools
// listed, display mode hints on both UI resources, a standalone report made and saved under builder/store.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {makeFixture} from './fixture.js';
import {chromium, SKIP, openView} from './host.js';

const MCP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BUILDER = path.dirname(MCP);
const PLUGIN = path.join(BUILDER, 'openai-plugin');
const VERSION = JSON.parse(fs.readFileSync(path.join(MCP, 'package.json'), 'utf8')).version;
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));

// the plugin's files as git sees them: tracked, plus new files git would add (not ignored), relative to openai-plugin/
const tracked = () => spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', '.'], {cwd: PLUGIN, encoding: 'utf8'}).stdout.split('\n').filter(f => f && fs.existsSync(path.join(PLUGIN, f)));

let root, installed, home;
before(() => {
  // where the desktop app copies an installed plugin: ~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-openai test '));
  home = path.join(root, 'home');
  installed = path.join(home, '.codex', 'plugins', 'cache', 'tia-report-builder', 'tia-report-builder', VERSION);
  fs.mkdirSync(path.join(home, 'Documents'), {recursive: true});
  // copy only what git tracks (what a GitHub install gets), so an ignored or uncommitted file fails here (#142)
  for (const rel of tracked()){
    const to = path.join(installed, rel);
    fs.mkdirSync(path.dirname(to), {recursive: true});
    fs.copyFileSync(path.join(PLUGIN, rel), to);
  }
});
after(() => { if (root) fs.rmSync(root, {recursive: true, force: true}); });

async function start(extraArgs = []){
  const server = readJson(path.join(installed, 'mcp.json')).mcpServers['tia-report-builder'];
  const fill = s => s.replaceAll('${PLUGIN_ROOT}', installed);
  const env = {...process.env, HOME: home, USERPROFILE: home}; for (const k of Object.keys(env)) if (k.startsWith('RB_')) delete env[k];
  const client = new Client({name: 'rb-openai-test', version: '1.0.0'});
  await client.connect(new StdioClientTransport({command: process.execPath, args: [...server.args.map(fill), ...extraArgs], cwd: fill(server.cwd), env, stderr: 'pipe'}));
  return client;
}
const call = (c, name, args) => c.callTool({name, arguments: args});
const value = r => { assert.ok(!r.isError, JSON.stringify(r.structuredContent || r.content)); return r.structuredContent.value; };
async function readPage(c, report){
  let html = '', offset = 0, r;
  do { r = value(await call(c, 'rb_page_read', {report, offset})); html += r.chunk; offset = r.next; } while (!r.done);
  return html;
}

test('openai-plugin/ is what pack-openai.js writes from the current source', () => {
  const r = spawnSync(process.execPath, [path.join(MCP, 'pack-openai.js'), '--check'], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr + '\nRun npm run pack:openai in mcp/ and commit openai-plugin/.');
});

test('every file of openai-plugin/ reaches git: none ignored', () => {
  const onDisk = fs.readdirSync(PLUGIN, {recursive: true, withFileTypes: true}).filter(e => e.isFile()).map(e => path.relative(PLUGIN, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join('/')).sort();
  assert.deepEqual(tracked().sort(), onDisk, 'a file git ignores would be missing from a GitHub install');
});

test('plugin.json and mcp.json follow the portable plugin layout with a local stdio server', () => {
  const p = readJson(path.join(PLUGIN, 'plugin.json'));
  assert.equal(p.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.match(p.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, 'kebab-case name');
  assert.equal(p.version, VERSION, 'the plugin version is the server version');
  assert.ok(p.description);
  const ui = p.extensions['com.openai'].interface;
  for (const k of ['displayName', 'shortDescription', 'developerName', 'category', 'privacyPolicyURL']) assert.ok(ui[k], k);
  for (const k of ['composerIcon', 'logo']){
    assert.match(ui[k], /^\.\//, k + ' is relative to the plugin root');
    assert.ok(fs.existsSync(path.join(PLUGIN, ui[k])), k + ' exists');
  }
  const m = readJson(path.join(PLUGIN, 'mcp.json'));
  assert.equal(m.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  const s = m.mcpServers['tia-report-builder'];
  assert.equal(s.type, 'stdio');
  assert.equal(s.command, 'node');
  assert.equal(s.args[0], '${PLUGIN_ROOT}/mcp/lib/server.mjs');
  assert.equal(s.cwd, '${PLUGIN_ROOT}');
  for (const f of ['mcp/lib/server.mjs', 'mcp/dist/bridge.js', 'mcp/dist/card-view.html', 'lib/store.js', 'lib/workspaces.js', 'lib/export.js', 'lib/docx.js', 'packs/base/dist/report-builder.html', 'LICENSE', 'NOTICE'])
    assert.ok(fs.existsSync(path.join(PLUGIN, f)), f);
  // the shared export module: the copy the server requires is the repo's
  for (const f of ['export.js', 'docx.js']) assert.equal(fs.readFileSync(path.join(PLUGIN, 'lib', f), 'utf8'), fs.readFileSync(path.join(BUILDER, 'lib', f), 'utf8'), f);
  // the licence text of each bundled npm package travels with the bundle (esbuild drops the packages' own files)
  const third = fs.readFileSync(path.join(PLUGIN, 'THIRD-PARTY-LICENSES.txt'), 'utf8');
  for (const name of ['@modelcontextprotocol/server', '@modelcontextprotocol/core', '@modelcontextprotocol/ext-apps', 'zod'])
    assert.match(third, new RegExp('^' + name.replace(/[/@.]/g, '\\$&') + ' \\d', 'm'), name);
  assert.ok(!fs.existsSync(path.join(PLUGIN, 'mcp', 'node_modules')), 'no node_modules: the server is one bundled file');
  assert.ok(!fs.readFileSync(path.join(PLUGIN, 'mcp/lib/server.mjs'), 'utf8').includes(BUILDER), 'no path from the build machine');
});

test('the repo marketplace lists openai-plugin/; the Claude marketplace is untouched', () => {
  const mk = readJson(path.join(BUILDER, '.agents', 'plugins', 'marketplace.json'));
  assert.ok(mk.name && mk.interface.displayName);
  const e = mk.plugins.find(p => p.name === 'tia-report-builder');
  assert.ok(e, 'the plugin is listed');
  // a local source, resolved from the repo root at the ref the marketplace was added at, so a branch can be tried
  // with `codex plugin marketplace add hmoodie-gif/report-builder@<branch>`
  assert.equal(e.source.source, 'local');
  assert.equal(e.source.path, './openai-plugin');
  assert.ok(fs.existsSync(path.join(BUILDER, e.source.path, 'plugin.json')), 'the path holds the plugin');
  assert.equal(e.policy.installation, 'AVAILABLE');
  assert.ok(e.category);
  const claude = readJson(path.join(BUILDER, '.claude-plugin', 'marketplace.json'));
  assert.deepEqual(claude.plugins.map(p => p.source), ['./plugin'], 'the Claude plugin source is unchanged');
});

test('started as the app starts it: tools, hints, a standalone report saved in Documents/Report Builder', async () => {
  const client = await start();
  try {
    const {tools} = await client.listTools();
    for (const n of ['open_report', 'report_library', 'list_drafts', 'read_draft', 'read_plan', 'find_evidence', 'check_quote', 'suggest_edit', 'suggest_plan', 'apply_edit', 'add_cards', 'export_draft', 'show_card', 'show_section', 'rb_page_read', 'rb_db_set'])
      assert.ok(tools.some(t => t.name === n), n);
    const page = (await client.readResource({uri: 'ui://tia-report-builder/builder.html'})).contents[0];
    assert.match(page.text, /__rbHost/);
    assert.equal(page._meta['openai/ui'].preferredDisplayMode, 'fullscreen');
    const card = (await client.readResource({uri: 'ui://tia-report-builder/card.html'})).contents[0];
    assert.equal(card._meta['openai/ui'].preferredDisplayMode, 'inline');
    assert.deepEqual((await call(client, 'open_report', {})).structuredContent.reports.map(r => r.id), ['ai-attack-frameworks'], 'only the bundled example at first');
    const o = await call(client, 'open_report', {report: 'first-report', create: true});
    assert.equal(o.structuredContent.report.kind, 'standalone');
    assert.equal(await readPage(client, 'first-report'), fs.readFileSync(path.join(installed, 'packs/base/dist/report-builder.html'), 'utf8'), 'the bundled base page');
    value(await call(client, 'rb_db_set', {report: 'first-report', path: 'drafts/main', data: {sections: []}}));
    const store = path.join(home, 'Documents', 'Report Builder', 'first-report', 'builder', 'store');
    assert.ok(fs.readdirSync(store, {recursive: true}).some(f => String(f).endsWith('.json')), 'a draft written under builder/store');
  } finally { await client.close(); }
});

test('the installed copy reads a PDF: the reader\'s thread and pdf.js are in the plugin, with no node_modules', async t => {
  const {makePdf} = await import('./pdf-fixture.js');
  for (const f of ['mcp/lib/pdf-worker.mjs', 'mcp/pdfjs/cmaps/UniJIS-UTF16-H.bcmap', 'mcp/pdfjs/cmaps/LICENSE']) assert.ok(fs.existsSync(path.join(installed, f)), f);
  assert.ok(!fs.existsSync(path.join(installed, 'mcp', 'node_modules')));
  assert.match(fs.readFileSync(path.join(installed, 'THIRD-PARTY-LICENSES.txt'), 'utf8'), /^pdfjs-dist \d+\.\d+\.\d+ \(Apache-2\.0\)$/m);
  const worker = fs.readFileSync(path.join(installed, 'mcp/lib/pdf-worker.mjs'), 'utf8');
  assert.ok(!worker.includes('@napi-rs/canvas'), 'the reader never asks for the native drawing package, wherever the plugin is installed');
  assert.ok(worker.length < 2500000, `the reader is minified (${worker.length} characters)`);
  if (!(await import('../lib/pdf-source.js')).canReadPdf()) return t.skip('the files are there; reading a PDF needs Node.js 22.13 or later');
  const pdf = path.join(root, 'A report.pdf');
  fs.writeFileSync(pdf, makePdf([['Cover'], null, ['The loader reached 40 hosts.']], {title: 'Installed copy', author: 'ACME'}));
  const client = await start();
  try {
    await call(client, 'open_report', {report: 'pdf-report', create: true});
    const r = await call(client, 'add_source_from_pdf', {report: 'pdf-report', path: pdf, key: 'acme-installed-2026'});
    assert.ok(!r.isError, r.content[0].text);
    assert.equal(r.structuredContent.pages, 3); assert.deepEqual(r.structuredContent.no_text_pages, [2]);
    const text = readJson(path.join(home, 'Documents', 'Report Builder', 'pdf-report', 'builder', 'store', 'sourcetext', 'acme-installed-2026.json')).text;
    assert.equal(text, '<!-- page: 1 -->\n\nCover\n\n<!-- page: 2 | no text -->\n\n<!-- page: 3 -->\n\nThe loader reached 40 hosts.\n');
  } finally { await client.close(); }
});

test('with --research added, the Research folder\'s workspaces open from the installed copy', async () => {
  const fx = makeFixture();
  const client = await start(['--research', fx.research]);
  try {
    const ids = (await call(client, 'open_report', {})).structuredContent.reports.map(r => r.id).sort();
    assert.ok(ids.includes('demo'), ids.join(', '));
    assert.equal(await readPage(client, 'demo'), fx.demoPage);
  } finally { await client.close(); fx.cleanup(); }
});

// the bundled AI Attack Framework report: listed by its title, its whole evidence library, its plan and draft
const fenced = r => { assert.ok(!r.isError, r.content && r.content[0].text); const m = r.content[0].text.match(/\n```json\n([\s\S]*?)\n```(\n|$)/); assert.ok(m, 'one fenced json block'); return JSON.parse(m[1].replace(/\u200b/g, '')); };

test('the AI Attack Framework report opens with all its cards, plan and draft, seeded once into the reports folder', async () => {
  const client = await start();
  const store = path.join(home, 'Documents', 'Report Builder', 'ai-attack-frameworks', 'builder', 'store');
  try {
    const listed = (await call(client, 'open_report', {})).structuredContent.reports.find(r => r.id === 'ai-attack-frameworks');
    assert.equal(listed.title, 'AI Attack Framework report');
    assert.equal(listed.built, true);
    const o = await call(client, 'open_report', {report: 'ai-attack-frameworks'});
    assert.ok(!o.isError, o.content[0].text);
    const page = await readPage(client, 'ai-attack-frameworks');
    assert.match(page, /<title>AI Attack Framework report<\/title>/);
    const drafts = fenced(await call(client, 'list_drafts', {report: 'ai-attack-frameworks'}));
    assert.ok(JSON.stringify(drafts).includes('AI attack frameworks: more reach, no new ways in'), 'the full draft is there');
    for (const f of ['drafts/main.json', 'meta/plan.json', 'meta/drafts.json']) assert.ok(fs.existsSync(path.join(store, f)), f + ' seeded');
    const ev = fenced(await call(client, 'find_evidence', {report: 'ai-attack-frameworks', query: 'ARTEX'}));
    assert.ok(JSON.stringify(ev).length > 500, 'evidence cards found');
    // an edit survives: the seed never runs over a store that holds anything
    const main = path.join(store, 'drafts', 'main.json');
    const d = JSON.parse(fs.readFileSync(main, 'utf8')); d.name = 'Changed by the analyst'; fs.writeFileSync(main, JSON.stringify(d));
  } finally { await client.close(); }
  const again = await start();
  try {
    await call(again, 'open_report', {report: 'ai-attack-frameworks'});
    assert.equal(JSON.parse(fs.readFileSync(path.join(store, 'drafts', 'main.json'), 'utf8')).name, 'Changed by the analyst', 'not re-seeded');
  } finally { await again.close(); }
});

test('the AI Attack Framework page boots in the stand-in host with its 341 cards and its draft', {skip: SKIP}, async () => {
  const client = await start();
  const browser = await chromium.launch(process.env.RB_CHROME ? {executablePath: process.env.RB_CHROME} : {});
  try {
    const v = await openView({client, browser}, {report: 'ai-attack-frameworks'});
    assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved'`), true, 'the page booted on its store');
    assert.equal(await v.frame().evaluate(`BAKED.cards.length`), 341, 'every evidence card');
    assert.equal(await v.until(`state.sections.length === 14 && state.sections[0].title === 'Bottom line'`), true, 'the seeded draft is the one open');
  } finally { await browser.close(); await client.close(); }
});

// #145: the skills, one copy of each, found where the manifest says, with nothing Claude-only in them
const CLAUDE_ONLY = /\bClaude\b|\bAnthropic\b|artifact|CLAUDE_SKILL_DIR|claude\.ai|Cowork|\bTIA\b|Threat Informed|Heath/;
test('the skills: in skills/, each with its name and description, the onboarding skill set, no Claude-only words', () => {
  const p = readJson(path.join(PLUGIN, 'plugin.json'));
  assert.equal(p.skills, './skills/');
  assert.equal(p.extensions['com.openai'].onboardingSkill, './skills/setup/SKILL.md');
  assert.ok(fs.existsSync(path.join(PLUGIN, p.extensions['com.openai'].onboardingSkill)));
  const names = fs.readdirSync(path.join(PLUGIN, 'skills')).sort();
  for (const n of ['setup', 'open-report', 'new-report', 'open-example', 'load-evidence', 'edit-draft', 'coach-section', 'writing-craft', 'title-ideas', 'framework', 'report-writing', 'report-writing-orchestrator', 'report-writing-review'])
    assert.ok(names.includes(n), n);
  for (const n of names){
    const md = fs.readFileSync(path.join(PLUGIN, 'skills', n, 'SKILL.md'), 'utf8');
    const fm = md.match(/^---\n([\s\S]*?)\n---\n/);
    assert.ok(fm, n + ' has front matter');
    assert.match(fm[1], new RegExp(`^name: ${n}$`, 'm'), n + ': name matches its folder');
    assert.match(fm[1], /^description: .{20,1024}$/m, n + ': a description');
  }
  for (const f of fs.readdirSync(path.join(PLUGIN, 'skills'), {recursive: true}).map(String).filter(f => f.endsWith('.md'))){
    const m = fs.readFileSync(path.join(PLUGIN, 'skills', f), 'utf8').match(CLAUDE_ONLY);
    assert.equal(m, null, `${f} says "${m && m[0]}"`);
  }
  // the shared writing skills are byte for byte the Claude plugin's
  for (const n of ['report-writing', 'report-writing-orchestrator', 'report-writing-review'])
    assert.equal(fs.readFileSync(path.join(PLUGIN, 'skills', n, 'SKILL.md'), 'utf8'), fs.readFileSync(path.join(BUILDER, 'plugin', 'skills', n, 'SKILL.md'), 'utf8'), n);
  // every tool a skill names is one the server has
  const CHANGES = new Set(['add_uses', 'add_card', 'add_paragraph', 'replace_paragraph', 'remove_element', 'retitle_section', 'add_section', 'add_table', 'replace_table', 'add_table_rows', 'replace_table_row', 'remove_table_row']); // suggest_edit and apply_edit changes
  const known = new Set(['list_drafts', 'read_draft', 'read_plan', 'find_evidence', 'check_quote', 'suggest_edit', 'suggest_plan', 'apply_edit', 'get_edit_setting', 'add_cards', 'delete_card', 'restore_card', 'list_sources', 'add_source', 'add_source_from_url', 'add_source_from_pdf', 'update_source', 'delete_source', 'open_report', 'report_library', 'show_card', 'show_section', 'export_draft']);
  for (const n of names) for (const m of fs.readFileSync(path.join(PLUGIN, 'skills', n, 'SKILL.md'), 'utf8').matchAll(/`([a-z]+_[a-z_]+)`/g))
    if (/^(list|read|find|check|suggest|apply|get|add|open|report|show|export)_/.test(m[1]) && !CHANGES.has(m[1])) assert.ok(known.has(m[1]), `${n} names ${m[1]}`);
});

test('the installed server runs as the ChatGPT host: sidebar entrypoint and settings page', async () => {
  const client = await start();
  try {
    assert.deepEqual(client.getServerCapabilities().experimental['openai/settings'], {readTool: 'report_settings_read', updateTool: 'report_settings_update'});
    const {tools} = await client.listTools();
    assert.deepEqual(tools.find(t => t.name === 'report_library')._meta['openai/ui'].entrypoints, [{type: 'global'}]);
    const s = (await call(client, 'report_settings_read', {})).structuredContent;
    assert.equal(s.values.edits_ai_attack_frameworks ?? s.values['edits_ai-attack-frameworks'], 'Suggest only');
  } finally { await client.close(); }
});
