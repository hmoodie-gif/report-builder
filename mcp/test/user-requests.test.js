// The tool changes asked for in public issues #4, #5, #6 and #9 (hmoodie-gif/report-builder, December 2026), over real stdio:
// add_cards assigns the next free id and warns on ids that break the pattern (#4); delete_card and restore_card (#5);
// add_cards warns on live indicators, never edits a quote (#6); apply_edit adds and changes table elements, row by row, with the
// same Snapshot, edit record, diff and quote checks as paragraphs, and replace_paragraph can add to `uses` (#9).
// The defang rule itself has its own table tests at the end (lib/defang.js, shared with the page).
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {makeFixture} from './fixture.js';
import {startServer} from './host.js';
import {idPatterns, idWarning} from '../lib/card-tools.js';
import {rowDiff, tblParse} from '../lib/edits.js';

const DEFANG = createRequire(import.meta.url)('../../lib/defang.js');
let fx, client;
before(async () => { fx = makeFixture(); client = await startServer(fx); });
after(async () => { if (client) await client.close(); if (fx) fx.cleanup(); });

const call = (name, args) => client.callTool({name, arguments: args});
const storeFile = (id, p) => path.join(fx.reports, id, 'builder', 'store', p + '.json');
const readDoc = (id, p) => JSON.parse(fs.readFileSync(storeFile(id, p), 'utf8'));
const has = (id, p) => fs.existsSync(storeFile(id, p));
const writeDoc = (id, p, data) => { fs.mkdirSync(path.dirname(storeFile(id, p)), {recursive: true}); fs.writeFileSync(storeFile(id, p), JSON.stringify(data)); };
async function fresh(id, draft){ await call('open_report', {report: id, create: true}); if (draft) writeDoc(id, 'drafts/main', draft); return id; }
const ok = r => { assert.ok(!r.isError, r.content && r.content[0] && r.content[0].text); return r; };

/* ---------- #4 card ids ---------- */
test('#4 add_cards assigns the next free id in the report\'s pattern and lists the ids written', async () => {
  const id = await fresh('ids-report');
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'One'}, {id: 'F-02', type: 'finding', title: 'Two'}, {id: 'I-07', type: 'incident', title: 'Seven'}]}));
  const r = ok(await call('add_cards', {report: id, cards: [{type: 'finding', title: 'Three'}, {type: 'incident', title: 'Eight'}, {type: 'analysis', title: 'First analysis'}, {type: 'finding', title: 'Four'}]}));
  assert.deepEqual(r.structuredContent.cards.map(c => c.id), ['F-03', 'I-08', 'A-01', 'F-04']);
  assert.ok(r.structuredContent.cards.every(c => c.assigned));
  assert.match(r.content[0].text, /ids written: F-03, I-08, A-01, F-04/);
  assert.equal(r.structuredContent.next_free_ids.finding, 'F-05');
  assert.equal(readDoc(id, 'cards/F-03').title, 'Three');
  assert.equal(readDoc(id, 'cards/F-03').assigned, undefined, 'nothing extra stored on the card');
  const n = ok(await call('find_evidence', {report: id, next_id: true}));
  assert.match(n.content[0].text, /"finding": "F-05"/);
});

test('#4 an id that breaks the pattern, skips numbers or has a suffix is written with a warning and a suggestion', async () => {
  const id = await fresh('ids-warn');
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'One'}, {id: 'F-02', type: 'finding', title: 'Two'}]}));
  const r = ok(await call('add_cards', {report: id, cards: [{id: 'F-66b', type: 'finding', title: 'Suffix'}, {id: 'F-09', type: 'finding', title: 'Gap'}, {id: 'F3', type: 'finding', title: 'No separator'}, {id: 'F-03', type: 'finding', title: 'Fine'}]}));
  const w = Object.fromEntries(r.structuredContent.cards.map(c => [c.id, c.id_warnings]));
  assert.match(w['F-66b'][0], /does not follow/);
  assert.match(w['F-66b'][0], /suggested: F-0\d/);
  assert.match(w['F-09'][0], /leaves a gap: the next free id is F-03/);
  assert.match(w.F3[0], /does not follow the pattern this type uses \(F-0N\)/);
  assert.equal(w['F-03'], undefined, 'the next id in the pattern is fine');
  assert.ok(has(id, 'cards/F-66b'), 'warned, still written');
});

test('#4 idPatterns: per type prefix, separator and padding; deleted ids reserved', () => {
  const p = idPatterns([{id: 'INC_007', type: 'incident'}, {id: 'INC_010', type: 'incident'}, {id: 'F-1', type: 'finding'}], ['incident', 'finding', 'limit'], ['F-4']);
  assert.equal(p.next('incident'), 'INC_011');
  assert.equal(p.next('finding'), 'F-5', 'past the deleted F-4, padding 1 as the report uses');
  assert.equal(p.next('limit'), 'L_001', 'a new type takes the report\'s separator and padding');
  assert.equal(idWarning('INC-011', p.patterns.get('incident'), p.high).length > 0, true);
});

/* ---------- #5 delete_card, restore_card ---------- */
test('#5 delete_card refuses a card a draft uses unless confirmed, records the deletion, and restore_card puts it back', async () => {
  const id = await fresh('del-report', {name: 'Draft 1', sections: [{id: 's1', title: 'Edge', elements: [{uid: 'p1', kind: 'note', text: 'Words.', uses: ['F-02']}]}]});
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'Duplicate'}, {id: 'F-02', type: 'finding', title: 'Used one', body: 'Body text.'}]}));
  // unused: goes at once
  const d1 = ok(await call('delete_card', {report: id, cards: ['F-01'], reason: 'A duplicate of F-02.'}));
  assert.equal(has(id, 'cards/F-01'), false);
  const rec = readDoc(id, 'deletedCards/F-01~1');
  assert.deepEqual({card: rec.card, by: rec.by, reason: rec.reason, title: rec.data.title, v: rec.v}, {card: 'F-01', by: 'Claude', reason: 'A duplicate of F-02.', title: 'Duplicate', v: 1});
  assert.equal(d1.structuredContent.deleted[0].record, 'F-01~1');
  // used: refused, says where, nothing deleted
  const no = await call('delete_card', {report: id, cards: ['F-02'], reason: 'Wrong source.'});
  assert.ok(no.isError);
  assert.match(no.content[0].text, /in_use/);
  assert.match(no.content[0].text, /paragraph uses it/);
  assert.ok(has(id, 'cards/F-02'));
  ok(await call('delete_card', {report: id, cards: ['F-02'], reason: 'Wrong source.', confirm: true}));
  assert.equal(has(id, 'cards/F-02'), false);
  assert.deepEqual(readDoc(id, 'drafts/main').sections[0].elements[0].uses, ['F-02'], 'the draft is not touched');
  // deleted ids are never handed out again
  const a = ok(await call('add_cards', {report: id, cards: [{type: 'finding', title: 'New'}]}));
  assert.equal(a.structuredContent.cards[0].id, 'F-03');
  // restore
  const list = ok(await call('restore_card', {report: id}));
  assert.match(list.content[0].text, /F-02~1/);
  ok(await call('restore_card', {report: id, card: 'F-02'}));
  assert.equal(readDoc(id, 'cards/F-02').body, 'Body text.');
  assert.equal(has(id, 'deletedCards/F-02~1'), false);
  assert.match((await call('restore_card', {report: id, card: 'F-02'})).content[0].text, /unknown_card|exists/);
  assert.match((await call('delete_card', {report: id, cards: ['F-99'], reason: 'x'})).content[0].text, /unknown_card/);
  assert.match((await call('delete_card', {report: 'demo', cards: ['F-01'], reason: 'x'})).content[0].text, /built_report/);
  const {tools} = await client.listTools();
  assert.equal(tools.find(t => t.name === 'delete_card').annotations.destructiveHint, true);
});

/* ---------- #6 live indicators ---------- */
test('#6 add_cards reports live indicators per card with the defanged form, and never edits a quote', async () => {
  const id = await fresh('ioc-report');
  const source = 'The implant beaconed to 38.33.137.165 over port 443.';
  const r = ok(await call('add_cards', {report: id, source_text: source, cards: [
    {id: 'F-01', type: 'finding', title: 'C2 at 198.51.100.7', body: 'See https://example.com/x and evil.nip.io.', quote: 'The implant beaconed to 38.33.137.165 over port 443.', loc: ''},
    {id: 'F-02', type: 'finding', title: 'Defanged 198.51.100[.]7', body: 'ASP.NET 4.8.1 on hxxps://example[.]com'}
  ]}));
  const [a, b] = r.structuredContent.cards;
  const by = {}; for (const f of a.live_indicators) (by[f.field] ||= []).push(f); // Node 20 has no Object.groupBy
  assert.deepEqual(by.title.map(f => f.defanged), ['198.51.100[.]7']);
  assert.deepEqual(by.body.map(f => [f.kind, f.defanged]), [['url', 'hxxps://example[.]com/x'], ['domain', 'evil.nip[.]io']]);
  assert.equal(by.quote[0].quote, true);
  assert.equal(readDoc(id, 'cards/F-01').quote, source, 'the quote is left as it is');
  assert.equal(readDoc(id, 'cards/F-01').title, 'C2 at 198.51.100.7', 'nothing is changed, only reported');
  assert.equal(b.live_indicators, undefined, 'defanged forms and product names are not flagged');
  assert.match(r.content[0].text, /live indicators/);
});

/* ---------- #9 tables in apply_edit ---------- */
const TABLE = '| Date | Source | Claim |\n| --- | --- | --- |\n| 2026-12-01 | Vendor A | First report |\n| 2026-12-03 | Vendor B | Second report |';
test('#9 apply_edit adds a table, changes rows and the table, records each with a Snapshot and a row diff', async () => {
  const id = await fresh('tbl-report', {name: 'Draft 1', sections: [{id: 's1', title: 'Timeline', elements: [{uid: 'p1', kind: 'note', text: 'Intro.', uses: ['F-01']}]}]});
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'One'}, {id: 'F-02', type: 'finding', title: 'Two'}]}));
  writeDoc(id, 'meta/settings', {v: 1, claudeEdits: 'direct'});
  const base = {report: id, draft: 'main', section: 's1', reason: 'Asked for.', request: 'add the timeline'};
  // a bad table is refused, nothing written
  const bad = await call('apply_edit', {...base, change: 'add_table', md: 'Date, Source\n2026, A'});
  assert.match(bad.content[0].text, /invalid_table/);
  const add = ok(await call('apply_edit', {...base, change: 'add_table', md: TABLE, caption: 'Who reported what', wide: true, after: 'p1'}));
  const t = add.structuredContent.element;
  let el = readDoc(id, 'drafts/main').sections[0].elements[1];
  assert.deepEqual({uid: el.uid, kind: el.kind, caption: el.caption, wide: el.wide}, {uid: t, kind: 'table', caption: 'Who reported what', wide: true});
  assert.equal(add.structuredContent.diff[0].table_rows[0].added.length, 2);
  // read_draft lists the rows by index
  const rd = ok(await call('read_draft', {report: id, draft: 'main'}));
  assert.match(rd.content[0].text, /"row": 1,\s*"cells": \[\s*"2026-12-03"/);
  // rows: add, replace by first cell, remove by index; a wrong column count is refused
  assert.match((await call('apply_edit', {...base, change: 'add_table_rows', table: t, rows: [['2026-12-04', 'Vendor C']]})).content[0].text, /wrong_columns/);
  ok(await call('apply_edit', {...base, change: 'add_table_rows', table: t, rows: [['2026-12-04', 'Vendor C', 'Third | with a pipe']]}));
  ok(await call('apply_edit', {...base, change: 'add_table_rows', table: t, rows: [['2026-11-30', 'Vendor Z', 'Earliest']], after_row: -1}));
  const rep = ok(await call('apply_edit', {...base, change: 'replace_table_row', table: t, match: '2026-12-03', cells: ['2026-12-03', 'Vendor B', 'Second report, revised']}));
  assert.deepEqual(rep.structuredContent.diff[0].table_rows[0].changed.map(c => c.row), [2]);
  ok(await call('apply_edit', {...base, change: 'remove_table_row', table: t, row: 1}));
  el = readDoc(id, 'drafts/main').sections[0].elements[1];
  const tb = tblParse(el.md);
  assert.deepEqual(tb.rows.map(r => r[0]), ['2026-11-30', '2026-12-03', '2026-12-04']);
  assert.equal(tb.rows[2][2], 'Third | with a pipe', 'a pipe in a cell is escaped and read back');
  assert.match((await call('apply_edit', {...base, change: 'remove_table_row', table: t, match: 'nope'})).content[0].text, /unknown_row/);
  // replace_table: caption and wide only
  ok(await call('apply_edit', {...base, change: 'replace_table', table: t, caption: 'Timeline of reporting', wide: false}));
  el = readDoc(id, 'drafts/main').sections[0].elements[1];
  assert.equal(el.caption, 'Timeline of reporting'); assert.equal(el.wide, undefined);
  // every change kept a Snapshot and an edit record with the reason
  const recs = fs.readdirSync(path.join(fx.reports, id, 'builder', 'store', 'claudeEdits'));
  assert.equal(recs.length, 6);
  assert.equal(readDoc(id, 'snapshotIndex/main').list.length, 6);
  // replace_paragraph: uses replaces, unless add_uses
  ok(await call('apply_edit', {...base, change: 'replace_paragraph', paragraph: 'p1', text: 'Intro, revised.', uses: ['F-02'], add_uses: true}));
  assert.deepEqual(readDoc(id, 'drafts/main').sections[0].elements[0].uses, ['F-01', 'F-02']);
});

test('#9 quotes in new table text are checked like a paragraph\'s', async () => {
  const id = await fresh('tbl-quote', {name: 'Draft 1', sections: [{id: 's1', title: 'T', elements: []}]});
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'One', quote: 'the actor logged in through the vendor account'}]}));
  writeDoc(id, 'meta/settings', {v: 1, claudeEdits: 'direct'});
  const r = ok(await call('apply_edit', {report: id, draft: 'main', section: 's1', change: 'add_table', reason: 'x', request: 'y',
    md: '| Claim | Note |\n| --- | --- |\n| "the actor logged in through the vendor account" | ok |\n| "the actor used a zero day everywhere" | made up |'}));
  assert.deepEqual(r.structuredContent.quote_checks.map(c => c.verbatim), [true, false]);
});

test('#9 rowDiff pairs a changed row and lists added and removed ones', () => {
  assert.deepEqual(rowDiff(['a', 'b', 'c'], ['a', 'B', 'c', 'd']), {added: [{row: 3, text: 'd'}], removed: [], changed: [{row: 1, before: 'b', after: 'B'}]});
  assert.deepEqual(rowDiff(['a', 'b'], ['b']).removed, [{row: 0, text: 'a'}]);
});

/* ---------- the defang rule (shared with the page) ---------- */
const VECTORS = [
  ['C2 at 198.51.100.7.', [['ipv4', '198.51.100[.]7']]],
  ['C2 at 198.51.100[.]7', []],
  ['https://example.com/a?x=1', [['url', 'hxxps://example[.]com/a?x=1']]],
  ['hxxps://example[.]com/a', []],
  ['38[.]33[.1]37[.]165', [['malformed', '38[.]33[.]137[.]165']]],
  ['179.43.175.22.nip[.]io', [['ipv4', '179.43.175[.]22']]],
  ['evil.nip.io and update.microsoft.com', [['domain', 'evil.nip[.]io'], ['domain', 'update.microsoft[.]com']]],
  ['ASP.NET, VB.NET, Microsoft.NET, Node.js and socket.io', []],
  ['version 4.8.1, v1.2.3.4, Fig. 3.2, e.g. the U.S.', []],
  ['2001:db8::1 at 12:30:45', [['ipv6', '2001[:]db8[:][:]1']]],
  ['readme.md and setup.py', []],
  ['mail admin@bad.ru', [['email', 'admin[@]bad[.]ru']]]
];
test('defang: live, defanged, half-defanged and malformed forms', () => {
  for (const [text, want] of VECTORS) assert.deepEqual(DEFANG.scan(text).map(f => [f.kind, f.defanged]), want, text);
});
