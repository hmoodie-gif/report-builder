// The Sources register from the chat, over real stdio: list_sources, add_source, update_source, delete_source, and add_cards
// with `register`. They write sources/<citekey> and sourcetext/<citekey>(~<n>) as the page's Sources view does (DATA-MODEL.md,
// "Sources"): the page's chunking, later chunks first and the record last, a citekey reused only on request, cards never changed.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeFixture} from './fixture.js';
import {startServer} from './host.js';
import {srcChunks, cardKeys, SRC_CHUNK} from '../lib/source-tools.js';

let fx, client;
before(async () => { fx = makeFixture(); client = await startServer(fx); });
after(async () => { if (client) await client.close(); if (fx) fx.cleanup(); });

const call = (name, args) => client.callTool({name, arguments: args});
const storeFile = (id, p) => path.join(fx.reports, id, 'builder', 'store', p + '.json');
const readDoc = (id, p) => JSON.parse(fs.readFileSync(storeFile(id, p), 'utf8'));
const has = (id, p) => fs.existsSync(storeFile(id, p));
async function fresh(id){ await call('open_report', {report: id, create: true}); return id; }
const ok = r => { assert.ok(!r.isError, r.content && r.content[0] && r.content[0].text); return r; };
const err = (r, code) => { assert.ok(r.isError, 'expected an error'); assert.match(r.content[0].text, new RegExp(code)); return r; };

const TEXT = '<!-- page: 1 -->\nThe actor used valid accounts to log in.\n\n<!-- page: 2 -->\nThey staged data in a temporary folder before exfiltration.\n';
const SRC = {key: 'acme-advisory-2026', title: 'Advisory on the intrusion', publisher: 'ACME CERT', date: '2026-12-01', url: 'https://example.org/advisory', accessed: '2026-12-15', licence: 'CC BY 4.0', kind: 'pdf'};

test('the four source tools are model tools with the right hints', async () => {
  const {tools} = await client.listTools(), by = Object.fromEntries(tools.map(t => [t.name, t]));
  for (const n of ['list_sources', 'add_source', 'update_source', 'delete_source']){ assert.ok(by[n], n); assert.equal(by[n]._meta?.ui?.visibility, undefined, n + ' is a plain model tool'); }
  assert.equal(by.list_sources.annotations.readOnlyHint, true);
  assert.equal(by.add_source.annotations.destructiveHint, false);
  assert.equal(by.delete_source.annotations.destructiveHint, true);
});

test('add_source writes the record and its text in the page\'s shape; list_sources reads it back with the cards that cite it', async () => {
  const id = await fresh('src-add');
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'Valid accounts', citation: '[acme-advisory-2026, p. 1]'}, {id: 'F-02', type: 'finding', title: 'Other', cites: [{key: 'other-2026', loc: 'p. 3'}]}]}));
  const r = ok(await call('add_source', {report: id, source: SRC, text: TEXT}));
  assert.equal(r.structuredContent.replaced, false);
  assert.deepEqual(r.structuredContent.cited_by, ['F-01']);
  const rec = readDoc(id, 'sources/acme-advisory-2026');
  assert.equal(rec.v, 1); assert.equal(rec.key, 'acme-advisory-2026'); assert.equal(rec.kind, 'pdf'); assert.equal(rec.publisher, 'ACME CERT');
  assert.deepEqual(rec.text, {chunks: 1, chars: TEXT.length});
  assert.match(rec.updatedAt, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual(readDoc(id, 'sourcetext/acme-advisory-2026'), {v: 1, text: TEXT, chunk: 1, of: 1});
  const l = ok(await call('list_sources', {report: id}));
  assert.equal(l.structuredContent.sources.length, 1);
  assert.deepEqual(l.structuredContent.sources[0].cited_by, ['F-01']);
  assert.deepEqual(l.structuredContent.cited_but_not_registered, ['other-2026']);
});

test('the quote check reads a registered source: check_quote finds the quote under its page', async () => {
  const id = await fresh('src-check');
  ok(await call('add_source', {report: id, source: SRC, text: TEXT}));
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'Staging', quote: 'staged data in a temporary folder', loc: 'p. 2', citation: '[acme-advisory-2026, p. 2]'}]}));
  const before = ok(await call('check_quote', {report: id, card: 'F-01', quote: 'staged data in a temporary folder', location: '[acme-advisory-2026, p. 2]'}));
  assert.match(before.content[0].text, /"status": "verified"/);
  assert.match(before.content[0].text, /word for word at p\. 2/);
  const wrong = ok(await call('check_quote', {report: id, card: 'F-01', quote: 'staged data in a temporary folder', location: '[acme-advisory-2026, p. 1]'}));
  assert.match(wrong.content[0].text, /"status": "elsewhere"/, 'checked under the page marker the register text holds');
  ok(await call('update_source', {report: id, key: 'acme-advisory-2026', text: ''}));
  const none = ok(await call('check_quote', {report: id, card: 'F-01', quote: 'staged data in a temporary folder', location: '[acme-advisory-2026, p. 2]'}));
  assert.match(none.content[0].text, /"status": "no-text"/, 'without the register text it cannot be checked');
});

test('a registered citekey is refused unless replace is set; replace without text keeps the text', async () => {
  const id = await fresh('src-replace');
  ok(await call('add_source', {report: id, source: SRC, text: TEXT}));
  err(await call('add_source', {report: id, source: SRC, text: TEXT}), 'exists');
  const r = ok(await call('add_source', {report: id, source: {...SRC, title: 'New title'}, replace: true}));
  assert.equal(r.structuredContent.replaced, true);
  assert.equal(readDoc(id, 'sources/acme-advisory-2026').title, 'New title');
  assert.deepEqual(readDoc(id, 'sources/acme-advisory-2026').text, {chunks: 1, chars: TEXT.length}, 'text kept');
  assert.equal(readDoc(id, 'sourcetext/acme-advisory-2026').text, TEXT);
});

test('bad citekeys, links and built reports are refused; nothing is written', async () => {
  const id = await fresh('src-bad');
  err(await call('add_source', {report: id, source: {...SRC, key: '1-starts-with-digit'}}), 'invalid_key');
  err(await call('add_source', {report: id, source: {...SRC, key: 'ab'}}), 'invalid_key');
  err(await call('add_source', {report: id, source: {...SRC, url: 'javascript:alert(1)'}}), 'invalid_url');
  assert.equal(has(id, 'sources/acme-advisory-2026'), false);
  err(await call('add_source', {report: 'demo', source: SRC}), 'built_report');
  err(await call('update_source', {report: id, key: 'not-there', title: 'x'}), 'unknown_source');
});

test('a long text is split before a page marker, later chunks first; a shorter text later deletes the extra chunks', async () => {
  const id = await fresh('src-chunks');
  const page = n => `<!-- page: ${n} -->\n` + `Line of evidence on page ${n}. `.repeat(3000) + '\n';
  const long = [1, 2, 3, 4, 5].map(page).join('');
  const parts = srcChunks(long);
  assert.ok(parts.length >= 2, 'needs more than one chunk');
  assert.equal(parts.join(''), long, 'nothing added or lost');
  for (const p of parts){ assert.ok(Buffer.byteLength(JSON.stringify(p)) - 2 <= SRC_CHUNK); assert.match(p, /^<!-- page: \d+ -->/, 'each chunk starts at a marker'); }
  const r = ok(await call('add_source', {report: id, source: SRC, text: long}));
  assert.equal(r.structuredContent.source.text, `held (${long.length} characters)`);
  const of = readDoc(id, 'sourcetext/acme-advisory-2026').of;
  assert.equal(of, parts.length);
  let joined = ''; for (let i = 1; i <= of; i++){ const d = readDoc(id, i === 1 ? 'sourcetext/acme-advisory-2026' : `sourcetext/acme-advisory-2026~${i}`); assert.equal(d.chunk, i); assert.equal(d.of, of); joined += d.text; }
  assert.equal(joined, long);
  // chunk 1 (which names the count) is written after the later chunks
  const t1 = fs.statSync(storeFile(id, 'sourcetext/acme-advisory-2026')).mtimeMs, t2 = fs.statSync(storeFile(id, 'sourcetext/acme-advisory-2026~2')).mtimeMs;
  assert.ok(t1 >= t2, 'chunk 1 last');
  ok(await call('update_source', {report: id, key: 'acme-advisory-2026', text: TEXT}));
  assert.equal(readDoc(id, 'sourcetext/acme-advisory-2026').of, 1);
  assert.equal(has(id, 'sourcetext/acme-advisory-2026~2'), false, 'chunks past the new count deleted');
});

test('update_source changes only the fields given; an empty text removes the text', async () => {
  const id = await fresh('src-update');
  ok(await call('add_source', {report: id, source: SRC, text: TEXT}));
  const r = ok(await call('update_source', {report: id, key: 'acme-advisory-2026', accessed: '2026-12-16'}));
  assert.deepEqual(r.structuredContent.changed, ['accessed']);
  const rec = readDoc(id, 'sources/acme-advisory-2026');
  assert.equal(rec.accessed, '2026-12-16'); assert.equal(rec.title, SRC.title); assert.equal(rec.url, SRC.url);
  err(await call('update_source', {report: id, key: 'acme-advisory-2026'}), 'nothing_to_change');
  ok(await call('update_source', {report: id, key: 'acme-advisory-2026', text: ''}));
  assert.equal(has(id, 'sourcetext/acme-advisory-2026'), false);
  assert.equal(readDoc(id, 'sources/acme-advisory-2026').text, undefined);
});

test('delete_source refuses while cards cite it and names them; with confirm it deletes the record and text, never the cards', async () => {
  const id = await fresh('src-delete');
  ok(await call('add_source', {report: id, source: SRC, text: TEXT}));
  ok(await call('add_cards', {report: id, cards: [{id: 'F-01', type: 'finding', title: 'Cites it', cites: [{key: 'acme-advisory-2026', loc: 'p. 1'}]}]}));
  const r = err(await call('delete_source', {report: id, key: 'acme-advisory-2026'}), 'in_use');
  assert.match(r.content[0].text, /F-01/);
  assert.ok(has(id, 'sources/acme-advisory-2026'));
  ok(await call('delete_source', {report: id, key: 'acme-advisory-2026', confirm: true}));
  assert.equal(has(id, 'sources/acme-advisory-2026'), false);
  assert.equal(has(id, 'sourcetext/acme-advisory-2026'), false);
  assert.ok(has(id, 'cards/F-01'), 'the card stays');
});

test('add_cards with register adds the source with source_text before the cards, and leaves a registered source alone', async () => {
  const id = await fresh('src-register');
  const r = ok(await call('add_cards', {report: id, source_text: TEXT, register: SRC, cards: [{type: 'finding', title: 'Valid accounts', quote: 'used valid accounts to log in', loc: 'p. 1', citation: '[acme-advisory-2026, p. 1]'}]}));
  assert.deepEqual(r.structuredContent.registered, {key: 'acme-advisory-2026', written: true, chunks: 1, chars: TEXT.length});
  assert.equal(r.structuredContent.cards[0].quote_check, 'verbatim');
  assert.equal(readDoc(id, 'sourcetext/acme-advisory-2026').text, TEXT);
  const again = ok(await call('add_cards', {report: id, source_text: 'different text entirely', register: {...SRC, title: 'Changed'}, cards: [{type: 'finding', title: 'Another'}]}));
  assert.deepEqual(again.structuredContent.registered, {key: 'acme-advisory-2026', written: false});
  assert.equal(readDoc(id, 'sources/acme-advisory-2026').title, SRC.title, 'left as it is');
  assert.equal(readDoc(id, 'sourcetext/acme-advisory-2026').text, TEXT);
  err(await call('add_cards', {report: id, register: {...SRC, key: 'new-source-2026'}, cards: [{type: 'finding', title: 'x'}]}), 'no_source_text');
  assert.equal(has(id, 'sources/new-source-2026'), false);
});

test('cardKeys picks the citekeys the page\'s srcsOfCard picks: citation and cite groups, lists with ";", cites, the cquote footer, and the source', () => {
  assert.deepEqual([...cardKeys({citation: '[a-2024, p. 3; b-2025, §2]'})].sort(), ['a-2024', 'b-2025']);
  assert.deepEqual([...cardKeys({cites: [{key: 'c-2026', loc: 'p. 1'}], cquote: 'Other words.', cquoteFooter: '[d-2026, p. 2]'})].sort(), ['c-2026', 'd-2026']);
  assert.deepEqual([...cardKeys({source: 'e-2026'})], ['e-2026']);
  assert.deepEqual([...cardKeys({source: 'e-2026', citation: '[f-2026, p. 1]'})], ['f-2026']);
  assert.deepEqual([...cardKeys({source: 'Not a citekey because of spaces'})], []);
  // as the page's srcsOfCard: a source citekey that carries the headline quote counts beside cites; a cquote footer only with a cquote
  assert.deepEqual([...cardKeys({source: 'g-2026', quote: 'Words.', loc: 'p. 2', cites: [{key: 'h-2026', loc: 'p. 1'}]})].sort(), ['g-2026', 'h-2026']);
  assert.deepEqual([...cardKeys({citation: '[i-2026, p. 1]', cquoteFooter: '[j-2026, p. 2]'})], ['i-2026']);
  assert.deepEqual([...cardKeys({citation: '[i-2026, p. 1]', cquote: 'Other words.', cquoteFooter: '[j-2026, p. 2]'})].sort(), ['i-2026', 'j-2026']);
  assert.deepEqual([...cardKeys({citation: '[k-2026, p. 1]', cquote: 'Other words.'})], ['k-2026']);
  // one rule with the page and the export (srcsOfCard in lib/export.js): a cites entry with no p. N or §N location is not read
  assert.deepEqual([...cardKeys({cites: [{key: 'l-2026', loc: 'p. 4'}, {key: 'm-2026'}, {key: 'n-2026', loc: 'somewhere'}]})], ['l-2026']);
  assert.deepEqual([...cardKeys(null)], []);
});
