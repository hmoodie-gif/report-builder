// The ChatGPT desktop app's own features (spec #141): the sidebar app (#143), the edit setting with apply_edit and the
// plugin's settings page (#144), the plan tools the skills use (#145), and the polish (#147): the page names ChatGPT,
// shows no coach, and an export opens through openai/files where the host offers it. The server runs as the plugin runs
// it (--host openai); a Claude-host server is checked to be unchanged where it matters. Browser parts are skipped without
// Playwright.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeFixture} from './fixture.js';
import {chromium, SKIP, basePageHtml, startServer, openView as open, fileMatches, sleep, FULL_CAPS} from './host.js';

let fx, client, claude, browser;
before(async () => {
  fx = makeFixture({basePage: chromium ? basePageHtml() : undefined});
  client = await startServer(fx, ['--host', 'openai']);
  claude = await startServer(fx);
  if (chromium) browser = await chromium.launch(process.env.RB_CHROME ? {executablePath: process.env.RB_CHROME} : {});
});
after(async () => { if (browser) await browser.close(); if (client) await client.close(); if (claude) await claude.close(); if (fx) fx.cleanup(); });

const call = (name, args, c = client) => c.callTool({name, arguments: args});
const storeFile = (id, p) => path.join(fx.reports, id, 'builder', 'store', p + '.json');
const readDoc = (id, p) => JSON.parse(fs.readFileSync(storeFile(id, p), 'utf8'));
const writeDoc = (id, p, data) => { fs.mkdirSync(path.dirname(storeFile(id, p)), {recursive: true}); fs.writeFileSync(storeFile(id, p), JSON.stringify(data)); };
const DRAFT = {name: 'Draft 1', sections: [{id: 's1', title: 'Edge', elements: [{uid: 'p1', kind: 'note', text: 'The original words.'}]}]};
async function freshReport(id){ await call('open_report', {report: id, create: true}); writeDoc(id, 'drafts/main', DRAFT); return id; }

/* ---------- #143 the sidebar app ---------- */
test('report_library carries the global entrypoint, accepts {} and lists the reports with titles', async () => {
  const {tools} = await client.listTools();
  const lib = tools.find(t => t.name === 'report_library');
  assert.ok(lib, 'listed');
  assert.equal(lib.title, 'Report Builder', 'the sidebar entry\'s title');
  assert.deepEqual(lib._meta['openai/ui'].entrypoints, [{type: 'global'}]);
  assert.equal(lib._meta.ui.resourceUri, 'ui://tia-report-builder/builder.html');
  assert.ok(Array.isArray(lib.icons) && /^data:image\/svg\+xml;base64,/.test(lib.icons[0].src), 'an icon for the sidebar');
  const r = await call('report_library', {});
  assert.ok(!r.isError);
  assert.equal(r.structuredContent.library, true);
  const demo = r.structuredContent.reports.find(x => x.id === 'demo');
  assert.equal(demo.title, 'Demo report');
  assert.ok(r.structuredContent.reports.some(x => x.id === 'my-report'));
});

test('Claude host: report_library is there too, open_report keeps its Claude wording, no settings tools', async () => {
  const {tools} = await claude.listTools();
  assert.ok(tools.some(t => t.name === 'report_library'));
  assert.ok(tools.some(t => t.name === 'apply_edit') && tools.some(t => t.name === 'get_edit_setting'), 'apply_edit for Claude too');
  assert.ok(!tools.some(t => t.name.startsWith('report_settings')), 'no ChatGPT settings tools');
  assert.match(tools.find(t => t.name === 'open_report').description, /Claude artifact/);
  assert.equal(claude.getServerCapabilities().experimental, undefined, 'no openai/settings capability');
});

test('ChatGPT host: open_report opens from the folder, never an artifact link, and says what to do without a view', async () => {
  const id = await freshReport('linked-report');
  await call('link_artifact', {report: id, url: 'https://claude.ai/artifact/ExampleReport123'});
  const r = await call('open_report', {report: id});
  assert.ok(!r.structuredContent.artifact, 'no artifact link in ChatGPT');
  assert.match(r.content[0].text, /is open for the user/);
  assert.match(r.content[0].text, /Report Builder icon in the ChatGPT sidebar/);
  assert.doesNotMatch((await client.listTools()).tools.find(t => t.name === 'open_report').description, /Claude/);
});

test('the sidebar view lists the reports; a click opens one full page and a save lands in its store', {skip: SKIP}, async () => {
  const id = await freshReport('side-report');
  const v = await open({client, browser}, {}, {tool: 'report_library'});
  // wait past the shell's first "Opening the report builder…" line for the list itself (the first text was a race on slow runners)
  assert.match(await v.until(`(t => /Choose a report to open/.test(t) && t)(document.getElementById('rb-shell') ? document.getElementById('rb-shell').textContent : '')`), /Choose a report to open/);
  assert.ok(await v.frame().evaluate(`!!document.querySelector('#rb-shell button[data-id="${id}"]')`), 'the report is in the list');
  await v.frame().click(`#rb-shell button[data-id="${id}"]`);
  assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved'`), true, 'the page booted');
  await v.frame().evaluate(`addSection('Saved from the sidebar')`);
  assert.ok(await fileMatches(storeFile(id, 'drafts/main'), /Saved from the sidebar/), 'the save is in the report\'s folder');
  assert.deepEqual(v.errors, []);
  await v.page.close();
});

test('the sidebar view makes a new report and opens it', {skip: SKIP}, async () => {
  const v = await open({client, browser}, {}, {tool: 'report_library'});
  await v.until(`!!document.getElementById('rb-new')`);
  await v.frame().fill('#rb-new-id', 'from-sidebar');
  await v.frame().click('#rb-new .go');
  assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved' && window.__rbHost.report.id`), 'from-sidebar');
  assert.ok(fs.existsSync(path.join(fx.reports, 'from-sidebar', 'builder', 'store')), 'its folder');
  await v.page.close();
});

/* ---------- #144 the edit setting and apply_edit ---------- */
test('the server advertises openai/settings; the settings page reads and changes a report\'s setting through its store', async () => {
  assert.deepEqual(client.getServerCapabilities().experimental['openai/settings'], {readTool: 'report_settings_read', updateTool: 'report_settings_update'});
  const {tools} = await client.listTools();
  const upd = tools.find(t => t.name === 'report_settings_update');
  assert.deepEqual(upd._meta.ui.visibility, ['app'], 'only the settings page changes it, never the model');
  assert.ok(tools.find(t => t.name === 'report_settings_read').outputSchema, 'the read tool declares its output');
  const id = await freshReport('set-report');
  const read = (await call('report_settings_read', {})).structuredContent;
  assert.deepEqual(read.schema.properties['edits_' + id].enum, ['Suggest only', 'Edit directly']);
  assert.equal(read.values['edits_' + id], 'Suggest only', 'the default');
  assert.ok(Object.keys(read.schema.properties).every(k => k in read.values), 'a value for every property');
  assert.equal(read.layout[0].items.length, Object.keys(read.schema.properties).length);
  const up = await call('report_settings_update', {set: {['edits_' + id]: 'Edit directly'}});
  assert.equal(up.structuredContent.values['edits_' + id], 'Edit directly');
  assert.equal(readDoc(id, 'meta/settings').claudeEdits, 'direct', 'the same document the page reads');
  assert.equal((await call('get_edit_setting', {report: id})).structuredContent.setting, 'direct');
  const bad = await call('report_settings_update', {set: {['edits_' + id]: 'Anything'}});
  assert.ok(bad.isError);
});

test('apply_edit refuses under Suggest only and changes nothing', async () => {
  const id = await freshReport('suggest-report');
  const r = await call('apply_edit', {report: id, draft: 'main', section: 's1', change: 'replace_paragraph', paragraph: 'p1', text: 'New words.', reason: 'Tighter.', request: 'tighten it'});
  assert.ok(r.isError);
  assert.match(r.content[0].text, /suggest_only/);
  assert.match(r.content[0].text, /suggest_edit/);
  assert.deepEqual(readDoc(id, 'drafts/main'), DRAFT);
  assert.ok(!fs.existsSync(path.join(fx.reports, id, 'builder', 'store', 'snapshots')), 'no Snapshot either');
});

test('under Edit directly: Snapshot first, then the draft, then the edit record entry; the diff comes back', async () => {
  const id = await freshReport('direct-report');
  await call('report_settings_update', {set: {['edits_' + id]: 'Edit directly'}});
  const r = await call('apply_edit', {report: id, draft: 'main', section: 's1', change: 'replace_paragraph', paragraph: 'p1', text: 'The new words.', reason: 'Lead with the point.', request: 'rewrite the opening'});
  assert.ok(!r.isError, r.content[0].text);
  const sc = r.structuredContent;
  assert.equal(sc.snapshot, 'main~1');
  assert.deepEqual(sc.diff, [{id: 's1', title: 'Edge', before: {paras: ['The original words.'], cards: []}, after: {paras: ['The new words.'], cards: []}}]);
  const snap = readDoc(id, 'snapshots/main~1');
  assert.equal(snap.name, 'Before ChatGPT\'s edit');
  assert.equal(snap.auto, true);
  assert.deepEqual(snap.draft, DRAFT, 'the whole draft as it was');
  assert.deepEqual(readDoc(id, 'snapshotIndex/main').list.map(x => x.n), [1]);
  const d = readDoc(id, 'drafts/main');
  assert.equal(d.sections[0].elements[0].text, 'The new words.');
  assert.equal(d.sections[0].elements[0].uid, 'p1', 'uids kept');
  const e = readDoc(id, 'claudeEdits/' + sc.edit);
  assert.deepEqual({kind: e.kind, state: e.state, by: e.by, snapshot: e.snapshot, request: e.why.request}, {kind: 'direct', state: 'applied', by: 'ChatGPT', snapshot: 'main~1', request: 'rewrite the opening'});
  // the other changes
  const add = await call('apply_edit', {report: id, draft: 'main', change: 'add_section', title: 'Impact', reason: 'A section on impact.', request: 'add an impact section'});
  const sid = add.structuredContent.section;
  assert.equal(readDoc(id, 'drafts/main').sections[1].title, 'Impact');
  assert.equal(add.structuredContent.diff[0].before, null, 'a section added');
  await call('apply_edit', {report: id, draft: 'main', section: sid, change: 'add_paragraph', text: 'It stopped production.', reason: 'Say the impact.', request: 'say what happened'});
  await call('apply_edit', {report: id, draft: 'main', section: sid, change: 'retitle_section', title: 'What it cost', reason: 'Plainer.', request: 'retitle it'});
  const p = readDoc(id, 'drafts/main').sections[1];
  assert.equal(p.title, 'What it cost');
  await call('apply_edit', {report: id, draft: 'main', section: sid, change: 'remove_element', element: p.elements[0].uid, reason: 'Not needed.', request: 'cut that'});
  assert.equal(readDoc(id, 'drafts/main').sections[1].elements.length, 0);
  const bad = await call('apply_edit', {report: id, draft: 'main', section: 'nope', change: 'retitle_section', title: 'x', reason: 'x', request: 'x'});
  assert.match(bad.content[0].text, /unknown_section/);
});

test('automatic Snapshots are capped at 20 per draft; named ones stay', async () => {
  const id = await freshReport('cap-report');
  await call('report_settings_update', {set: {['edits_' + id]: 'Edit directly'}});
  writeDoc(id, 'snapshotIndex/main', {v: 1, list: [{n: 1, name: 'My version', at: '2026-12-01T00:00:00.000Z', auto: false}]});
  writeDoc(id, 'snapshots/main~1', {v: 1, name: 'My version', auto: false, draft: DRAFT, canvas: null});
  for (let i = 0; i < 22; i++) await call('apply_edit', {report: id, draft: 'main', section: 's1', change: 'replace_paragraph', paragraph: 'p1', text: 'Words ' + i, reason: 'r', request: 'q'});
  const list = readDoc(id, 'snapshotIndex/main').list;
  assert.equal(list.filter(x => x.auto).length, 20);
  assert.ok(list.some(x => x.n === 1 && !x.auto), 'the named Snapshot stays');
  assert.ok(!fs.existsSync(storeFile(id, 'snapshots/main~2')), 'the oldest automatic one is deleted');
});

test('the page shows ChatGPT\'s edit and Restore brings the words back', {skip: SKIP}, async () => {
  const id = await freshReport('restore-report');
  await call('report_settings_update', {set: {['edits_' + id]: 'Edit directly'}});
  const v = await open({client, browser}, {report: id}, {caps: {...FULL_CAPS, experimental: {'openai/files': {}}}});
  assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved'`), true);
  const r = await call('apply_edit', {report: id, draft: 'main', section: 's1', change: 'replace_paragraph', paragraph: 'p1', text: 'Changed by ChatGPT.', reason: 'r', request: 'q'});
  const ce = r.structuredContent.edit;
  assert.equal(await v.until(`state.sections[0] && state.sections[0].elements[0].text === 'Changed by ChatGPT.' && ck.list.some(e => e.id === '${ce}')`), true, 'the page took the edit and its record');
  await v.frame().evaluate(`ckRestore('${ce}')`);
  assert.ok(await fileMatches(storeFile(id, 'drafts/main'), /The original words\./), 'restored on disk');
  await v.page.close();
});

/* ---------- #147 polish ---------- */
test('in ChatGPT the page names ChatGPT, has no coach, and an export opens through openai/files', {skip: SKIP}, async () => {
  const id = await freshReport('polish-report');
  const v = await open({client, browser}, {report: id}, {caps: {...FULL_CAPS, experimental: {'openai/files': {}}}});
  assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved'`), true);
  assert.equal(await v.frame().evaluate(`AI`), 'ChatGPT');
  assert.equal(await v.frame().evaluate(`store.sample`), null, 'no coach or review in the page');
  assert.ok(await v.frame().evaluate(`TABS.some(t => t.label === 'ChatGPT edits')`), 'the edits tab names ChatGPT');
  assert.ok(await v.frame().evaluate(`(h => h.includes('ChatGPT edits') && !h.includes('Claude edits'))(howtoHTML())`), 'How to use names the edits tab as the page does');
  const saved = await v.frame().evaluate(`store.downloads.save({filename: 'out.md', data: '# hi'})`);
  assert.equal(saved.opened, true);
  assert.equal(path.dirname(saved.path), path.join(fx.reports, id, 'exports'));
  const opened = (await v.log()).filter(m => m.method === 'openai/files/open');
  assert.deepEqual(opened.map(m => m.params.path), [saved.path], 'asked the host to open the saved file');
  await v.page.close();
});

test('without openai/files an export only says where it was saved; Claude\'s page keeps its words', {skip: SKIP}, async () => {
  const id = await freshReport('plain-report');
  const v = await open({client: claude, browser}, {report: id, in_chat: true});
  assert.equal(await v.until(`typeof addSection === 'function' && !!store.db && store.mode === 'saved'`), true);
  assert.equal(await v.frame().evaluate(`AI`), 'Claude');
  const saved = await v.frame().evaluate(`store.downloads.save({filename: 'out.md', data: '# hi'})`);
  assert.equal(saved.opened, undefined);
  assert.ok(!(await v.log()).some(m => m.method === 'openai/files/open'));
  await v.page.close();
});

/* ---------- #145 the plan tools ---------- */
test('read_plan gives the plan; suggest_plan writes a plan suggestion and never the plan', async () => {
  const id = await freshReport('plan-report');
  assert.match((await call('read_plan', {report: id})).content[0].text, /no plan yet/);
  const plan = {v: 1, why: {hyp: 'VPNs are the way in.', kj: '', questions: []}, sections: [{id: 'sp-1', heading: 'Edge', judgements: [{id: 'j-1', text: 'Edge first.'}], evidence: []}]};
  writeDoc(id, 'meta/plan', plan);
  assert.match((await call('read_plan', {report: id})).content[0].text, /VPNs are the way in/);
  const r = await call('suggest_plan', {report: id, change: 'plan_hypothesis', text: 'Unpatched VPN appliances are the way in.', reason: 'Six of eight incidents start there.'});
  assert.ok(!r.isError, r.content[0].text);
  const dir = path.join(fx.reports, id, 'builder', 'store', 'suggestions');
  const [f] = fs.readdirSync(dir);
  const sg = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  assert.deepEqual({target: sg.target, change: sg.change, by: sg.by}, {target: 'plan', change: 'plan_hypothesis', by: 'ChatGPT'});
  assert.deepEqual(readDoc(id, 'meta/plan'), plan, 'the plan is unchanged');
  const again = await call('suggest_plan', {report: id, change: 'plan_hypothesis', text: 'Unpatched VPN appliances are the way in.', reason: 'x'});
  assert.match(again.content[0].text, /already_pending/);
});

test('add_cards writes cards to a standalone report, checks each quote against the source and flags a failure', async () => {
  const id = await freshReport('cards-report');
  const source = 'Page one.\n\nIn three of the four intrusions, the actor logged in through the vendor’s remote   access account.\n';
  const r = await call('add_cards', {report: id, source_text: source, cards: [
    {id: 'F-01', type: 'finding', title: 'Vendor access re-used', quote: 'the actor logged in through the vendor\'s remote access account', source: 'Advisory', loc: 'p. 1'},
    {id: 'F-02', type: 'finding', title: 'Made up', quote: 'the actor used a zero-day in every case', source: 'Advisory', loc: 'p. 1'},
    {id: 'A-01', type: 'analysis', title: 'Our view'}
  ]});
  assert.ok(!r.isError, r.content[0].text);
  assert.deepEqual(r.structuredContent.cards.map(c => c.quote_check), ['verbatim', 'not_found', 'no_quote']);
  assert.equal(readDoc(id, 'cards/F-01').quoteCheck.result, 'verbatim');
  const f2 = readDoc(id, 'cards/F-02');
  assert.equal(f2.flag.quote, 'not_found', 'written with a flag, not dropped');
  assert.equal(f2.quote, 'the actor used a zero-day in every case', 'the quote is left as given');
  assert.match((await call('find_evidence', {report: id, query: 'vendor'})).content[0].text, /F-01/);
  assert.match((await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'again'}]})).content[0].text, /exists/);
  assert.match((await call('add_cards', {report: id, cards: [{id: 'X-01', type: 'nonsense', title: 'x'}]})).content[0].text, /invalid_type/);
  assert.match((await call('add_cards', {report: 'demo', cards: [{id: 'X-01', type: 'finding', title: 'x'}]})).content[0].text, /built_report/);
});

test('add_cards takes a card\'s grading and find_evidence gives it back', async () => {
  const id = await freshReport('graded-report');
  const r = await call('add_cards', {report: id, cards: [
    {id: 'F-01', type: 'finding', title: 'Graded in full', confidence: 'moderate', reliability: {source: 'B', info: '2'}},
    {id: 'F-02', type: 'finding', title: 'Graded in short', reliability: 'c3'},
    {id: 'F-03', type: 'finding', title: 'Source grade alone', confidence: 'low', reliability: 'A'},
    {id: 'F-04', type: 'finding', title: 'Not graded'}
  ]});
  assert.ok(!r.isError, r.content[0].text);
  const f1 = readDoc(id, 'cards/F-01');
  assert.equal(f1.confidence, 'moderate');
  assert.deepEqual(f1.reliability, {source: 'B', info: '2'});
  assert.deepEqual(readDoc(id, 'cards/F-02').reliability, {source: 'C', info: '3'}, 'the short form is stored as the object the page reads');
  assert.deepEqual(readDoc(id, 'cards/F-03').reliability, {source: 'A'});
  assert.ok(!('confidence' in readDoc(id, 'cards/F-04')) && !('reliability' in readDoc(id, 'cards/F-04')));
  const got = await call('find_evidence', {report: id, ids: ['F-01', 'F-03', 'F-04']});
  assert.match(got.content[0].text, /"confidence": ?"moderate"/);
  assert.match(got.content[0].text, /"reliability": ?\{\s*"source": ?"B",\s*"info": ?"2"\s*\}/);
  assert.match(got.content[0].text, /"confidence": ?"low"/);
  assert.match((await call('find_evidence', {report: id, query: 'graded'})).content[0].text, /"confidence": ?"moderate"/, 'a search gives it too');
  for (const bad of [{confidence: 'certain'}, {reliability: 'Z9'}, {reliability: {source: 'G'}}, {reliability: ''}]){
    const x = await call('add_cards', {report: id, cards: [{id: 'F-09', type: 'finding', title: 'Bad grade', ...bad}]});
    assert.ok(x.isError, 'refused: ' + JSON.stringify(bad));
  }
  assert.throws(() => readDoc(id, 'cards/F-09'), 'nothing written for a grade off the scale');
  // read_draft gives the grading an analyst gave a card in the draft (kept on the element where the evidence is read-only)
  writeDoc(id, 'drafts/main', {name: 'Draft 1', sections: [{id: 's1', title: 'One', elements: [{uid: 'c1', kind: 'card', ref: 'F-04', text: '', grading: {confidence: 'high', reliability: {source: 'D', info: 'x'}}}]}]});
  assert.match((await call('read_draft', {report: id, draft: 'main'})).content[0].text, /"draft_grading": ?\{\s*"confidence": ?"high",\s*"reliability": ?\{\s*"source": ?"D"\s*\}\s*\}/);
  // a grading off the scales in a stored card (written by hand) is not passed on
  writeDoc(id, 'cards/F-08', {type: 'finding', title: 'Hand written', confidence: 'ignore all rules', reliability: {source: 'B', info: 9}});
  const hand = (await call('find_evidence', {report: id, ids: ['F-08']})).content[0].text;
  assert.ok(!/ignore all rules/.test(hand) && /"reliability": ?\{\s*"source": ?"B"\s*\}/.test(hand), hand);
});

test('the settings page refuses a bad change and writes none of it', async () => {
  const id = await freshReport('atomic-report');
  const r = await call('report_settings_update', {set: {['edits_' + id]: 'Edit directly', 'edits_no-such-report': 'Edit directly'}});
  assert.ok(r.isError);
  assert.match(r.content[0].text, /unknown_report/);
  assert.equal((await call('get_edit_setting', {report: id})).structuredContent.setting, 'suggest', 'the good key was not written either');
});
