// F73 (ticket #34): the real base page under the stand-in MCP Apps host (test/host.js), end to end through the real
// server over stdio. The handshake and tool input, a save, a change made behind the page's back (by the server for
// someone else, and by a file edit), the poll stopping while hidden, links, display and context through the host, a
// missing host capability, teardown with a pending save landing on disk, and recovery after a simulated crash.
// check_all.py runs it (npm test). Skipped when Playwright is not installed.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeFixture} from './fixture.js';
import {chromium, SKIP, basePageHtml, startServer, openView as open, fileMatches, sleep} from './host.js';

let fx, client, browser;
before(async () => {
  if (!chromium) return;
  fx = makeFixture({basePage: basePageHtml()});
  client = await startServer(fx);
  browser = await chromium.launch(process.env.RB_CHROME ? {executablePath: process.env.RB_CHROME} : {});
});
after(async () => { if (browser) await browser.close(); if (client) await client.close(); if (fx) fx.cleanup(); });
const openView = (args, opts) => open({client, browser}, args, opts);
const draftFile = id => path.join(fx.reports, id, 'builder', 'store', 'drafts', 'main.json');
const report = async id => { await client.callTool({name: 'open_report', arguments: {report: id, create: true}}); return id; };
const booted = `typeof addSection === 'function' && !!store.db && store.mode === 'saved'`;
const pollCount = async v => (await v.log()).filter(m => m.method === 'tools/call' && m.name === 'rb_db_changes').length;
// the page's db.change events, as the page hears them
const listen = `(() => { window.__seen = []; window.__rbHost.on('db.change', e => window.__seen.push(e.path)); return true; })()`;

test('handshake: the view initializes, takes the report from the tool input and boots on it', {skip: SKIP}, async () => {
  const id = await report('hs-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true, 'the page booted with its store');
  const log = await v.log(), methods = log.map(m => m.method);
  assert.equal(methods[0], 'ui/initialize', 'the view starts with ui/initialize');
  assert.ok(methods.indexOf('ui/notifications/initialized') > 0, 'then says it is initialized');
  const firstCall = log.find(m => m.method === 'tools/call');
  assert.equal(firstCall.name, 'rb_page_read', 'its first server call reads the page');
  assert.equal(await v.frame().evaluate(`window.__rbHost.report.id`), id, 'the report named in the tool input');
  assert.equal(await v.frame().evaluate(`window.__rbHost.has('db.changes') || window.__rbHost.has('page.read')`), false, 'the bridge\'s own ops are not offered to the page');
  assert.equal(await v.frame().evaluate(`window.__rbHost.invoke('db.changes', {}).then(() => 'resolved', e => e.code)`), 'unsupported_op');
  assert.deepEqual(v.errors, []);
  await v.page.close();
});

test('#136 a report linked to its Claude artifact shows a button to it, not a second builder; in_chat opens the builder', {skip: SKIP}, async () => {
  const id = await report('art-report'), url = 'https://claude.ai/artifact/ExampleReport123';
  await client.callTool({name: 'link_artifact', arguments: {report: id, url}});
  const v = await openView({report: id});
  await sleep(600);
  const txt = await v.frame().evaluate(`(document.getElementById('rb-shell') || document.body).textContent`);
  assert.match(txt, /opens as its Claude artifact/); assert.match(txt, /ExampleReport123/);
  assert.ok(!(await v.log()).some(m => m.method === 'tools/call' && m.name === 'rb_page_read'), 'the page is not loaded');
  await v.frame().click('#rb-art'); await sleep(200);
  assert.ok((await v.log()).some(m => m.method === 'ui/open-link' && m.params && m.params.url === url), 'the button asks the host to open the artifact');
  await v.page.close();
  const w = await openView({report: id, in_chat: true});
  assert.equal(await w.until(booted), true, 'in_chat: the builder opens in the chat');
  await w.page.close();
  await client.callTool({name: 'link_artifact', arguments: {report: id, url: ''}});
});

test('a save lands on disk and does not come back to the page as a change', {skip: SKIP}, async () => {
  const id = await report('save-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  await v.frame().evaluate(listen);
  await v.frame().evaluate(`addSection('Saved by the page')`);
  assert.ok(await fileMatches(draftFile(id), /Saved by the page/), 'the draft is on disk');
  const n = await pollCount(v);
  await v.until(`false`, 3500); // two polls or more
  assert.ok(await pollCount(v) >= n + 2, 'the bridge kept polling');
  assert.deepEqual(await v.frame().evaluate(`window.__seen`), [], 'its own write is not reported back to it');
  await v.page.close();
});

test('a change made behind the page\'s back reaches the open page', {skip: SKIP}, async () => {
  const id = await report('live-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  await v.frame().evaluate(`addSection('First title')`);
  assert.ok(await fileMatches(draftFile(id), /First title/));
  await v.frame().evaluate(listen);
  await sleep(300);
  // 1. through the server, as a model-facing tool writes (no view): the store's own write path
  const doc = JSON.parse(fs.readFileSync(draftFile(id), 'utf8'));
  doc.sections[0].title = 'Changed by a tool'; doc.updatedAt = new Date().toISOString();
  const r = await client.callTool({name: 'rb_db_set', arguments: {report: id, path: 'drafts/main', data: doc}});
  assert.ok(!r.isError);
  assert.equal(await v.until(`JSON.stringify(state.sections).includes('Changed by a tool')`, 8000), true, 'the page shows the tool\'s change');
  // 2. a file edit, as a Claude session writes
  doc.sections[0].title = 'Changed in the file'; doc.updatedAt = new Date().toISOString();
  fs.writeFileSync(draftFile(id), JSON.stringify(doc, null, 1));
  assert.equal(await v.until(`JSON.stringify(state.sections).includes('Changed in the file')`, 8000), true, 'the page shows the file edit');
  const seen = await v.frame().evaluate(`window.__seen`);
  assert.ok(seen.includes('drafts/main'), 'through db.change');
  assert.deepEqual(v.errors, []);
  await v.page.close();
});

test('the poll stops while the page is hidden and catches up when it shows', {skip: SKIP}, async () => {
  const id = await report('hidden-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  await v.frame().evaluate(`addSection('Before hiding')`);
  assert.ok(await fileMatches(draftFile(id), /Before hiding/));
  const vis = s => v.frame().evaluate(`(() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => '${s}'}); document.dispatchEvent(new Event('visibilitychange')); return true; })()`);
  await vis('hidden');
  await sleep(300);
  const n = await pollCount(v);
  const doc = JSON.parse(fs.readFileSync(draftFile(id), 'utf8'));
  doc.sections[0].title = 'Changed while hidden'; doc.updatedAt = new Date().toISOString();
  fs.writeFileSync(draftFile(id), JSON.stringify(doc, null, 1));
  await sleep(3500);
  assert.ok(await pollCount(v) <= n + 1, 'no polls while hidden (one may have been in flight)');
  await vis('visible');
  assert.equal(await v.until(`JSON.stringify(state.sections).includes('Changed while hidden')`, 8000), true, 'caught up once visible');
  await v.page.close();
});

test('links, display and context go through the host', {skip: SKIP}, async () => {
  const id = await report('host-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  const f = v.frame();
  assert.equal(await v.until(`!!host.links && !!host.context && !!host.display`), true, 'the page took the three capabilities');
  assert.deepEqual(await f.evaluate(`window.__rbHost.invoke('links.open', {url: 'https://example.org/x'})`), {ok: true});
  assert.equal(await f.evaluate(`window.__rbHost.invoke('links.open', {url: 'javascript:alert(1)'}).then(() => 'resolved', e => e.code)`), 'invalid_url');
  assert.deepEqual(await f.evaluate(`window.__rbHost.invoke('context.update', {text: 'Report open: host-report'})`), {ok: true});
  assert.deepEqual(await f.evaluate(`window.__rbHost.invoke('display.request', {mode: 'fullscreen'})`), {mode: 'fullscreen'});
  const log = await v.log();
  assert.ok(log.some(m => m.method === 'ui/open-link' && m.params.url === 'https://example.org/x'), 'ui/open-link reached the host');
  assert.ok(log.some(m => m.method === 'ui/update-model-context' && JSON.stringify(m.params).includes('Report open: host-report')), 'ui/update-model-context reached the host');
  assert.ok(log.some(m => m.method === 'ui/request-display-mode'), 'ui/request-display-mode reached the host');
  // a host context change: display.change reaches the page, which follows the host's theme
  await v.page.evaluate(`window.setContext({theme: 'light', displayMode: 'fullscreen'})`);
  assert.equal(await v.until(`document.documentElement.dataset.rbTheme === 'light'`), true, 'the page follows the host theme');
  assert.deepEqual(await f.evaluate(`window.__rbHost.invoke('display.get', {})`), {mode: 'fullscreen', available: ['inline', 'fullscreen'], theme: 'light'});
  assert.deepEqual(v.errors, []);
  await v.page.close();
});

test('a host without links or context updates: the page does without them', {skip: SKIP}, async () => {
  const id = await report('bare-report');
  const v = await openView({report: id}, {caps: {serverTools: {}}, hostContext: {theme: 'dark', displayMode: 'inline'}});
  assert.equal(await v.until(booted), true, 'the page still boots and saves');
  const f = v.frame();
  assert.deepEqual(await f.evaluate(`[window.__rbHost.has('links.open'), window.__rbHost.has('context.update'), window.__rbHost.has('db.set')]`), [false, false, true]);
  assert.deepEqual(await f.evaluate(`Promise.all([window.claude.use('links'), window.claude.use('context')])`), [null, null], 'use() gives null');
  assert.equal(await f.evaluate(`window.__rbHost.invoke('links.open', {url: 'https://example.org/'}).then(() => 'resolved', e => e.code)`), 'unsupported_op');
  await sleep(500);
  assert.equal(await f.evaluate(`host.links === null && host.context === null`), true, 'the page holds neither');
  assert.equal(await f.evaluate(`document.body.classList.contains('rb-compact')`), false, 'no full-screen mode offered: the full builder shows');
  assert.ok(!(await v.log()).some(m => m.method === 'ui/open-link' || m.method === 'ui/update-model-context'), 'nothing sent the host could not take');
  assert.deepEqual(v.errors, []);
  await v.page.close();
});

test('teardown: a pending save is on disk before the view answers, and the poll stops', {skip: SKIP}, async () => {
  const id = await report('teardown-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  await v.frame().evaluate(`addSection('Written at teardown')`);
  assert.equal(await v.frame().evaluate(`!!store.timer || store.pending`), true, 'the save is still pending (700 ms debounce)');
  assert.ok(!fs.existsSync(draftFile(id)) || !/Written at teardown/.test(fs.readFileSync(draftFile(id), 'utf8')), 'not on disk yet');
  await v.page.evaluate(`window.teardown()`);
  assert.match(fs.readFileSync(draftFile(id), 'utf8'), /Written at teardown/, 'on disk when the view answered the teardown');
  const n = await pollCount(v);
  await sleep(3500);
  assert.equal(await pollCount(v), n, 'no polls after teardown');
  await v.page.close();
});

test('recovery after a crash: unsaved edits kept by the host come back and are saved', {skip: SKIP}, async () => {
  const id = await report('crash-report');
  const v = await openView({report: id});
  assert.equal(await v.until(booted), true);
  // the connection to the server drops for writes: the edit cannot be saved, but the recovery copy is kept
  await v.page.evaluate(`['rb_db_set', 'rb_db_update', 'rb_db_delete'].forEach(n => window.blockTools.add(n))`);
  const recFile = path.join(fx.reports, id, 'builder', 'recover', 'rb-base.json');
  await v.frame().evaluate(`addSection('Unsaved before the crash')`);
  assert.ok(await fileMatches(recFile, /Unsaved before the crash/), 'the recovery copy is beside the store (builder/recover/)');
  assert.ok(!fs.existsSync(draftFile(id)) || !/Unsaved before the crash/.test(fs.readFileSync(draftFile(id), 'utf8')), 'the draft itself was not saved');
  assert.ok(!fs.readdirSync(path.join(fx.reports, id, 'builder', 'store'), {recursive: true}).some(n => /recover/.test(n)), 'nothing of it inside the store');
  const rec = JSON.parse(fs.readFileSync(recFile, 'utf8'));
  assert.equal(rec.v, 1); assert.equal(typeof rec.at, 'string'); assert.equal(typeof rec.keys, 'object');
  await v.page.close(); // the crash: no teardown, no flush
  // the next open: the page fills its (in-memory) browser storage from the host's copy and finishes the save
  const w = await openView({report: id});
  assert.ok(await fileMatches(draftFile(id), /Unsaved before the crash/, 15000), 'the recovered edit is saved to the draft');
  assert.equal(await w.until(`JSON.stringify(state.sections).includes('Unsaved before the crash')`), true, 'and shown');
  assert.equal(await w.until(`store.mode === 'saved' ? 'saved' : ''`), 'saved');
  // once saved, nothing is unsaved: the copy is cleared
  let cleared = false; for (let i = 0; i < 40 && !cleared; i++){ await sleep(150); cleared = !fs.existsSync(recFile) || !/Unsaved before the crash/.test(fs.readFileSync(recFile, 'utf8')) || !/dirty-v1/.test(fs.readFileSync(recFile, 'utf8')); }
  assert.ok(cleared, 'the recovery copy no longer holds unsaved edits');
  assert.deepEqual(w.errors, []);
  await w.page.close();
});
