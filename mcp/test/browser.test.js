// The served page under the stand-in MCP Apps host (test/host.js), in Chromium: the shell loads the real base template
// page through the bridge, the page boots with browser storage blocked (an opaque-origin sandbox), and a draft edit
// reaches the report's store folder through the app-only tools. Skipped when Playwright is not installed.
// Live changes, teardown, recovery and missing capabilities: test/host.test.js (ticket #34).
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeFixture} from './fixture.js';
import {chromium, basePageHtml, startServer, openView as open} from './host.js';

let fx, client, browser;
before(async () => {
  if (!chromium) return;
  fx = makeFixture({basePage: basePageHtml()});
  client = await startServer(fx);
  browser = await chromium.launch(process.env.RB_CHROME ? {executablePath: process.env.RB_CHROME} : {});
});
after(async () => { if (browser) await browser.close(); if (client) await client.close(); if (fx) fx.cleanup(); });
const openView = (args, opts) => open({client, browser}, args, opts);

test('the base page boots in the host frame and a draft edit reaches the store', {skip: !chromium && 'Playwright is not installed'}, async () => {
  const {page, frame, until, errors} = await openView({report: 'my-report'});
  assert.equal(await until(`typeof addSection === 'function' && !!document.getElementById('main')`), true, 'the builder page booted');
  assert.equal(await frame().evaluate(`window.__rbMemStorage === true`), true, 'the frame has no browser storage: the page keeps its copies in memory');
  assert.equal(await until(`!!(window.__rbHost && window.__rbHost.report && window.__rbHost.report.id === 'my-report')`), true, 'the bridge knows the open report');
  assert.equal(await until(`!!store.db`), true, 'the page has its store through the bridge');
  await frame().evaluate(`addSection('Saved through the MCP App')`);
  const file = path.join(fx.reports, 'my-report', 'builder', 'store', 'drafts', 'main.json');
  let saved = false; for (let i = 0; i < 80 && !saved; i++){ await new Promise(r => setTimeout(r, 150)); try { saved = /Saved through the MCP App/.test(fs.readFileSync(file, 'utf8')); } catch (e) {} }
  assert.ok(saved, 'the draft is a JSON file in the report\'s store folder');
  assert.equal(await until(`store.mode === 'saved' ? 'saved' : ''`), 'saved', 'the page says saved');
  // ops the server does not offer reject cleanly, and the page hid what needs them
  assert.equal(await frame().evaluate(`window.__rbHost.invoke('dictation.start', {}).then(() => 'resolved', e => e.code)`), 'unsupported_op');
  assert.equal(await frame().evaluate(`window.__rbHost.invoke('sample.available', {})`), false, 'neither this host nor this client can sample');
  assert.equal(await frame().evaluate(`window.__rbHost.invoke('mcp.listTools', {server: 'host:attack'}).then(() => 'resolved', e => e.code)`), 'unsupported_op', 'no ATT&CK ops');
  assert.equal(await frame().evaluate(`!store.sample && !document.querySelector('[data-act="atk"]')`), true, 'no coach without its op, and no ATT&CK button');
  assert.deepEqual(await frame().evaluate(`window.__rbHost.invoke('display.get', {})`), {mode: 'inline', available: ['inline', 'fullscreen'], theme: 'dark'});
  assert.deepEqual(errors, [], 'no page errors');
  await page.close();
});

test('without a report the view lists the reports, and a click opens one', {skip: !chromium && 'Playwright is not installed'}, async () => {
  const {page, frame, until} = await openView({});
  assert.equal(await until(`document.querySelectorAll('#rb-shell button[data-id]').length`), 3, 'three reports listed');
  await frame().click('#rb-shell button[data-id="my-report"]');
  assert.equal(await until(`typeof addSection === 'function' && !!store.db`), true, 'the chosen report opened');
  await page.close();
});

// RB_TEST_PAGE=<a built page, e.g. packs/ot-modules/dist/stable.html> opens that page as a workspace, to time a large one
test('a large built page loads through page.read (RB_TEST_PAGE)', {skip: (!chromium || !process.env.RB_TEST_PAGE) && 'set RB_TEST_PAGE to a built page'}, async () => {
  const demo = path.join(fx.demoDir, 'dist', 'stable.html');
  fs.copyFileSync(path.resolve(process.env.RB_TEST_PAGE), demo);
  const t = Date.now();
  const {page, until, errors} = await openView({report: 'demo'});
  assert.equal(await until(`typeof addSection === 'function' && !!store.db`, 60000), true, 'the page booted with its store');
  console.log(`# ${path.basename(path.dirname(path.dirname(process.env.RB_TEST_PAGE)))}: ${fs.statSync(demo).size} bytes, booted with its store in ${Date.now() - t} ms`);
  assert.deepEqual(errors, [], 'no page errors');
  await page.close();
});

test('two standalone reports on one origin keep their drafts apart', {skip: !chromium && 'Playwright is not installed'}, async () => {
  const context = await browser.newContext(); // shared localStorage for http://host.test, as one host origin would have
  const a = await openView({report: 'my-report'}, {context, sameOrigin: true});
  assert.equal(await a.until(`!!store.db`), true);
  assert.equal(await a.until(`store.remoteAt != null`), true, 'my-report\'s saved draft has loaded'); // an edit made before the saved draft arrives is offered back, not saved (a slow runner showed it)
  assert.equal(await a.frame().evaluate(`(() => { try { localStorage.setItem('rb-x', '1'); return 'works'; } catch (e) { return 'blocked'; } })()`), 'works', 'this frame has storage');
  await a.frame().evaluate(`addSection('Only in my-report')`);
  const fileA = path.join(fx.reports, 'my-report', 'builder', 'store', 'drafts', 'main.json');
  let saved = false; for (let i = 0; i < 80 && !saved; i++){ await new Promise(r => setTimeout(r, 150)); try { saved = /Only in my-report/.test(fs.readFileSync(fileA, 'utf8')); } catch (e) {} }
  if (!saved){ // say why, so a failure on one runner can be traced (#79)
    let file = '(no file)'; try { file = fs.readFileSync(fileA, 'utf8').slice(0, 300); } catch (e) {}
    const state = await a.frame().evaluate(`JSON.stringify({sections: state.sections.map(s => s.title), db: !!store.db, msg: (document.querySelector('#saveState, .save-state') || {}).textContent || ''})`).catch(e => e.message);
    assert.fail(`the draft did not reach ${fileA}: page ${state}; page errors ${JSON.stringify(a.errors)}; host log ${JSON.stringify(await a.log().catch(e => e.message)).slice(-1500)}; file ${file}`);
  }
  await a.page.close();
  await client.callTool({name: 'open_report', arguments: {report: 'other', create: true}});
  const b = await openView({report: 'other'}, {context, sameOrigin: true});
  assert.equal(await b.until(`!!store.db`), true);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await b.frame().evaluate(`JSON.stringify(state.sections).includes('Only in my-report')`), false, 'the other report does not show it');
  const fileB = path.join(fx.reports, 'other', 'builder', 'store', 'drafts', 'main.json');
  assert.ok(!fs.existsSync(fileB) || !/Only in my-report/.test(fs.readFileSync(fileB, 'utf8')), 'nor is it written into the other report\'s store');
  await b.page.close(); await context.close();
});
