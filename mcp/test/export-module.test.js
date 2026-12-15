// The shared export module (lib/export.js) with no browser: the export of a store is built by the module alone and is
// the page's export of the same store, plain and For publication.
//   - The Artex example: tests/export-golden/ holds what the page exports for it (tests/example.js checks the page
//     against the same files in a browser), so equal to the golden file is equal to the page.
//   - exportInput (lib/export-input.js) reads a report's files into the module's input: the example as the server lists
//     it, and a standalone report with untidy data. browser-export.test.js compares that report with the page itself.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {Reports} from '../lib/reports.js';
import {exportInput, sourceRecord, EXPORT} from '../lib/export-input.js';
import {seedExportReport, seedEditedExample} from './export-fixture.js';

const require = createRequire(import.meta.url);
const BUILDER = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const EX = path.join(BUILDER, 'plugin', 'skills', 'open-example', 'assets', 'artex-example');
const GOLD = path.join(BUILDER, 'tests', 'export-golden');
const read = f => fs.readFileSync(f, 'utf8');
const md = (input, pub) => EXPORT.toMarkdown(EXPORT.exportModel(input, {pub}));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-export-test '));
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

test('the module is the file the page inlines, and loads in Node with nothing else', () => {
  assert.equal(require('../../lib/export.js'), EXPORT);
  assert.match(read(path.join(BUILDER, 'build.py')), /\/\*__EXPORT__\*\/.*export\.js/);
  assert.equal(read(path.join(BUILDER, 'engine', 'template.html')).split('/*__EXPORT__*/').length, 2, 'one placeholder in the engine');
  const src = read(path.join(BUILDER, 'lib', 'export.js'));
  assert.deepEqual(src.match(/\b(?:require|import)\s*\([^)]*\)/g), ["require('./defang.js')", "require('./docx.js')"], 'two imports, both beside it: the shared indicator recogniser and the Word renderer (lib/docx.js)');
  assert.ok(!/\bdocument\.|\bwindow\.|\blocalStorage\b/.test(src), 'no DOM');
  const page = read(path.join(BUILDER, 'engine', 'template.html'));
  assert.ok(page.indexOf('/*__DEFANG__*/') > 0 && page.indexOf('/*__DEFANG__*/') < page.indexOf('/*__EXPORT__*/'), 'the page inlines the recogniser before the module that uses it');
});

test('the page keeps no second copy of an export rule', () => {
  const page = read(path.join(BUILDER, 'engine', 'template.html'));
  for (const rule of ['function blockMarkdown', 'function pubMarkdown', 'function pubFront', 'function refEntry', 'function elementBlocks', 'EXPORT_APPENDICES.push(',
    "type: 'heading'", "type: 'quote'", 'Sources as accessed on or before', "title: 'References'", "title: 'Evidence'", "'<!-- table: wide -->'", 'const SRC_KEY = /', 'const SRC_LOC = /', 'const CITE_PART', 'Not in the Sources register', 'Card id, not a citation', 'indicator, defanged wrongly'])
    assert.ok(!page.includes(rule), `engine/template.html still holds: ${rule}`);
  // Show grading: the wording, the grades' own labels and which scale hides a part are the module's; the page's Details and filters ask it
  for (const rule of ['function gradeText', 'function gradeExport', 'reliability: ${', 'confidence: ${', "'Usually reliable'", "'Probably true'", "moderate: 'Moderate'", "['none', 'phia']"])
    assert.ok(!page.includes(rule), `engine/template.html still holds: ${rule}`);
  for (const f of ['gradeRead', 'gradeLabels', 'gradeOf', 'gradeDrafts'])
    assert.ok(new RegExp(`function ${f}\\(.*\\)\\{ return RB_EXPORT\\.`).test(page), `${f} in the page only calls the module`);
  for (const f of ['gradeScales', 'gradeLabel'])
    assert.ok(new RegExp(`const ${f} = \\(.*\\) => RB_EXPORT\\.${f}\\(`).test(page), `${f} in the page only calls the module`);
  assert.match(page, /const expInput = [^;]*grading: doFor\(\)\.grading === true/, 'the page hands the draft\'s Show grading setting to the module');
  for (const k of EXPORT.UNCERTAINTY_SCALES) assert.ok(new RegExp(`\\n  (?:'${k}'|${k}): \\{label: `).test(page), `the page offers the uncertainty scale ${k}`);
  for (const f of ['exportModel', 'toMarkdown', 'partMarkdown', 'citeScan', 'refCites', 'refKeys', 'srcsOfCard', 'srcCiteGroups', 'cardDetails', 'rtCites']){
    const m = new RegExp(`function ${f}\\(.*\\)\\{ return RB_EXPORT\\.`).exec(page);
    assert.ok(m, `${f} in the page only calls the module`);
  }
});

test('the Artex example, by the module alone, is the page\'s export: plain and For publication', {skip: !fs.existsSync(path.join(EX, 'pack-data.json')) && 'run plugin_build.py first'}, () => {
  const data = JSON.parse(read(path.join(EX, 'pack-data.json'))), docs = JSON.parse(read(path.join(EX, 'seed-store.json'))).docs;
  for (const d of docs['meta/drafts'].drafts){
    const input = {pack: data.pack, draft: {id: d.id, name: d.name, sections: docs['drafts/' + d.id].sections}, cards: data.cards, sources: data.sources.map(s => sourceRecord(s)), // the register as the page holds it: each field cut to its limit
      audience: docs['meta/plan'].why.audience, style: data.pack.style};
    assert.equal(md(input, false), read(path.join(GOLD, `artex-${d.id}.md`)), `plain export of ${d.id}`);
    assert.equal(md(input, true), read(path.join(GOLD, `artex-${d.id}.pub.md`)), `For publication export of ${d.id}`);
    assert.equal(JSON.stringify(input), JSON.stringify(JSON.parse(JSON.stringify(input))), 'the input is plain data');
  }
});

test('exportInput reads the example as the server lists it, and the export is the same', {skip: !fs.existsSync(path.join(EX, 'pack-data.json')) && 'run plugin_build.py first'}, () => {
  const builder = path.join(tmp, 'builder'), dir = path.join(builder, 'examples', 'artex'), reportsDir = path.join(tmp, 'reports-a');
  fs.mkdirSync(path.join(dir, 'seed-store'), {recursive: true}); fs.mkdirSync(reportsDir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'example.json'), JSON.stringify({title: 'Artex example', blurb: ''}));
  fs.writeFileSync(path.join(dir, 'report-builder.html'), '<!doctype html><title>example</title>'); // no baked data: pack-data.json beside it is read
  fs.copyFileSync(path.join(EX, 'pack-data.json'), path.join(dir, 'pack-data.json'));
  for (const [p, doc] of Object.entries(JSON.parse(read(path.join(EX, 'seed-store.json'))).docs)){
    const f = path.join(dir, 'seed-store', ...p.split('/')) + '.json';
    fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, JSON.stringify(doc));
  }
  const reports = new Reports({research: null, reports: reportsDir, builder});
  try {
    const r = reports.get('artex');
    assert.equal(r.kind, 'example');
    const input = exportInput(reports, r); // no draft named: the first one
    assert.equal(input.draft.id, 'main'); assert.deepEqual(input.newer, []);
    assert.equal(md(input, false), read(path.join(GOLD, 'artex-main.md')));
    assert.equal(md(input, true), read(path.join(GOLD, 'artex-main.pub.md')));
    assert.throws(() => exportInput(reports, r, 'nope'), e => e.code === 'unknown_draft');
  } finally { reports.close(); }
});

test('exportInput on a standalone report: settings, style, register and card rules as the page reads them', () => {
  const reportsDir = path.join(tmp, 'reports-b'), builder = path.join(tmp, 'no-builder');
  fs.mkdirSync(reportsDir, {recursive: true});
  seedExportReport(reportsDir).close();
  const reports = new Reports({research: null, reports: reportsDir, builder});
  try {
    const r = reports.get('parity'), input = exportInput(reports, r, 'main');
    assert.deepEqual([...input.cards.keys()], ['A-01', 'F-01', 'F-02', 'Z-01'], 'the card with no title is left out (no page to read the types from, so they are not checked)');
    assert.equal(input.cards.get('F-02').body, undefined, 'a field of the wrong type is not read');
    assert.deepEqual(input.cards.get('A-01').cites, [{key: 'vendorb-blog-2025', loc: '§3', role: 'context'}]);
    assert.equal(input.sources.get('vendorb-blog-2025').url, '', 'a url that is not http(s) is not kept');
    assert.deepEqual(input.settings, {status: 'Final', marking: 'TLP:GREEN', asOf: '2026-12-14', credit: 'Written by the team', suffix: 'Summary', sources: true, evidence: true, defang: null, indicators: null});
    assert.equal(input.audience, 'The SOC'); assert.equal(input.refOrder, 'alpha'); assert.deepEqual(input.style, {mark: 'TLP CLEAR', dateFormat: 'en-GB', uncertaintyScale: 'first-cti-sig', reliabilityScale: 'admiralty', reliabilityLabels: {source: {B: 'Trusted b partner /b'}}}, 'the mark and the report\'s own wording as the style keeps them; the scales are the defaults');
    assert.equal(input.grading, false, 'Show grading is off unless the draft turns it on');

    const plain = md(input, false);
    assert.equal(plain, [
      '## What happened', '', 'The first point [vendorb-blog-2025, §3], and a card cited the old way [A-01].', '',
      '### Edge devices first', '', 'The intruders started at the edge.  \n\nA second paragraph.\n\n- **Sector:** Energy\n- **Seen:** March 2026', '', 'Why it matters here.', '',
      '> "They came in through the edge.\n> Then they waited." [vendora-adv-2026, p. 2]', '',
      '### Our view', '', 'An edited detail [Alpha-first-2024, p. 9].', '',
      '## Untitled section', '', '<!-- table: wide -->\n| A | B |\n|---|---|\n| 1 | 2 |\n\n*A  wide  table*', '', '![A  diagram](/_blob/0123456789abcdef0123456789abcdef)\n*Figure  one*', '',
      '## Outlook', '',
      '## References', '', '- **Alpha-first-2024**: *Sorted first, cited last*.\n- **vendora-adv-2026**: Vendor A, *Edge intrusions 2026*, 2026-03-01. https://vendor-a.test/adv (accessed 2026-04-02)\n- **vendorb-blog-2025**: Vendor B, *Waiting games*, 2025.', ''
    ].join('\n'));
    const pub = md(input, true);
    assert.ok(pub.startsWith('# Parity report: Summary\n\n**Status:** Final\n\n**Handling:** TLP:GREEN\n\n**Audience:** The SOC\n\n**Information current as of:** 14 December 2026\n\n*Written by the team*\n\n\n## What happened\n'), pub.slice(0, 300));
    assert.match(pub, /## Sources\n\n- \*\*Vendor B blog\*\*\.\n- \*\*vendorb-blog-2025\*\*\.\n- \*\*vendora-adv-2026\*\*: Vendor A advisory\. https:\/\/vendor-a\.test\/adv\n\nSources as accessed on or before 14 December 2026\.\n/);
    assert.match(pub, /## Evidence\n\n- \*\*F-02\*\*: Only a source\. Vendor B blog\.\n- \*\*A-01\*\*: Our view\. Analyst note\.\n- \*\*F-01\*\*: Edge devices first\. Vendor A advisory, p\. 2\.\n/);
    assert.ok(pub.endsWith(plain.slice(plain.indexOf('## References'))), 'the References list closes both');

    // the second draft: its own settings (Evidence off, a status that is not one falls back), the plan's audience, and nothing cited
    const second = exportInput(reports, r, 'second');
    assert.equal(second.settings.evidence, false); assert.equal(second.settings.status, 'Draft'); assert.equal(second.audience, 'Plan audience');
    // the third draft shows grading: the card's own after its citation, the draft's own laid over the card's, nothing for a card with none
    const graded = exportInput(reports, r, 'graded');
    assert.equal(graded.grading, true); assert.deepEqual(graded.draft.sections[0].elements[1].grading, {confidence: 'low'}, 'a draft grading off the scales is not read');
    assert.deepEqual([input.cards.get('A-01').confidence, input.cards.get('A-01').reliability], [undefined, {source: 'C'}]);
    assert.equal(md(graded, false).split('## References')[0], ['## Graded', '', '### Edge devices first', '', 'The intruders started at the edge.  \n\nA second paragraph.\n\n- **Sector:** Energy\n- **Seen:** March 2026', '',
      '> "They came in through the edge.\n> Then they waited." [vendora-adv-2026, p. 2] (Confidence: High; reliability: B2, Trusted b partner /b, Probably true)', '',
      '### Our view', '', 'Our own grading of it.', '', '(Confidence: Low; reliability: C, Fairly reliable)', '', '### Only a source', '', 'Not graded.', '', ''].join('\n'));
    assert.equal(md(second, true), '# Parity report\n\n**Status:** Draft\n\n**Handling:** TLP CLEAR\n\n**Audience:** Plan audience\n\n\n## Only this\n\nNothing cited.\n');

    // indicators: a draft that has not set them (on for publication only), and one that has (defang in every export, no appendix)
    const iocs = exportInput(reports, r, 'iocs'), set = exportInput(reports, r, 'iocs-set');
    assert.equal(iocs.settings.defang, null); assert.equal(iocs.settings.indicators, null);
    assert.equal(set.settings.defang, true); assert.equal(set.settings.indicators, false, 'the settings the page saved reach the module');
    assert.match(md(iocs, false), /^## Beacons to 203\.0\.113\.9\n\nThe panel at https:\/\/evil\.example\.com\/gate\.php/, 'the plain export is as written');
    assert.ok(!/## Indicators/.test(md(iocs, false)));
    const iocPub = md(iocs, true);
    assert.match(iocPub, /## Beacons to 203\.0\.113\[\.\]9\n\nThe panel at hxxps:\/\/evil\.example\[\.\]com\/gate\.php and its operator ops\[@\]evil\.example\[\.\]com; the advisory is at https:\/\/vendor-a\.test\/adv \[vendora-adv-2026, p\. 2\]\.\n/);
    assert.match(iocPub, /## Indicators\n\n<!-- table: wide -->\n\| Indicator \| Type \| Sections \| Cards \|\n\| --- \| --- \| --- \| --- \|\n\| `203\.0\.113\[\.\]9` \| IPv4 address \| Beacons to 203\.0\.113\[\.\]9; Later \|  \|\n\| `hxxps:\/\/evil\.example\[\.\]com\/gate\.php` \| URL \| Beacons to 203\.0\.113\[\.\]9 \|  \|\n\| `ops\[@\]evil\.example\[\.\]com` \| Email address \| Beacons to 203\.0\.113\[\.\]9 \|  \|\n\n## References\n\n- \*\*vendora-adv-2026\*\*: Vendor A, \*Edge intrusions 2026\*, 2026-03-01\. https:\/\/vendor-a\.test\/adv /);
    assert.match(md(set, false), /^## Set\n\nSeen at 203\.0\.113\[\.\]9\.\n$/, 'defang set on reaches the plain export; the appendix set off is in neither');
    assert.ok(!/## Indicators/.test(md(set, true)));
  } finally { reports.close(); }
});

test('card edits on a built report are cleaned as the page cleans them, and an edit the page drops is not applied', () => {
  const builder = seedEditedExample(path.join(tmp, 'builder-edits')), reportsDir = path.join(tmp, 'reports-c');
  fs.mkdirSync(reportsDir, {recursive: true});
  const reports = new Reports({research: null, reports: reportsDir, builder});
  try {
    const input = exportInput(reports, reports.get('edited'), 'main'), c = id => input.cards.get(id);
    assert.equal(c('E-01').body, 'The body as edited.'); assert.deepEqual(c('E-01').detailFacts, [['Sector', 'Water']]); assert.deepEqual(c('E-01').links, [{url: 'https://edited.test/a', label: 'Edited'}]);
    assert.equal(c('E-02').body, undefined, 'an edited value of the wrong type takes the field off'); assert.deepEqual(c('E-02').detailFacts, [['Seen', 'March']]);
    assert.equal(c('E-03').type, 'finding'); assert.equal(c('E-03').body, 'A type the report does not have: the body as built.', 'the whole edit is dropped');
    assert.equal(c('E-04').links, undefined, 'a link that is not http(s) is not kept');
    assert.equal(c('E-05').title, 'A title edited away'); assert.equal(c('E-05').body, 'A title edited away: the body as built.');
    assert.equal(c('constructor').body, 'An id like a built-in name: the body as built.');
    const pub = md(input, true);
    assert.match(pub, /### A good edit\n\nThe body as edited\.\n\n- \*\*Sector:\*\* Water\n/);
    assert.match(pub, /### Facts that are not facts\n\n- \*\*Seen:\*\* March\n/);
    assert.match(pub, /- \*\*Built source\*\*\. https:\/\/edited\.test\/a\n/, 'the Sources appendix reads the edited link');
    assert.ok(!pub.includes('javascript:') && !pub.includes('Not applied'));
  } finally { reports.close(); }
});

test('the page\'s draft limits and manifest rules are applied with no page', () => {
  const reportsDir = path.join(tmp, 'reports-d'); fs.mkdirSync(reportsDir, {recursive: true});
  const s = seedExportReport(reportsDir, 'limits');
  s.set('pack/manifest', {formatVersion: 1, title: 'Limits', types: [{k: 'finding', label: 'Finding', colour: '#112233'}, {k: 'analysis', label: 'Analysis'}, {k: 'note', label: 'Note', colour: '#112233'}, {k: 'bad key', label: 'Bad', colour: '#112233'}]});
  s.set('cards/-bad', {v: 1, type: 'finding', title: 'An id the page does not take'});
  s.set('drafts/main', {v: 1, name: 'Main draft', sections: [{id: 's1', title: 'Long', elements: [
    {uid: 'c1', kind: 'card', ref: 'F-01', text: '', details: true, detailsText: 'd'.repeat(20050)},
    {uid: 't1', kind: 'table', md: '| A |\n|---|\n' + '| 1 |\n'.repeat(4000), caption: 'c'.repeat(400)},
    {uid: 'i1', kind: 'image', asset: '0123456789abcdef0123456789abcdef', alt: 'a'.repeat(400), caption: 'b'.repeat(400)}]}]});
  s.set('meta/draftopts', {v: 1, drafts: {}});
  s.close();
  const reports = new Reports({research: null, reports: reportsDir, builder: path.join(tmp, 'no-builder')});
  try {
    const r = reports.get('limits'), input = exportInput(reports, r, 'main');
    assert.deepEqual([...input.cards.keys()], ['F-01', 'F-02'], 'only the types the manifest names well (a type needs a key, a label and a colour), and only ids the page takes');
    const [c, t, i] = input.draft.sections[0].elements;
    assert.equal(c.detailsText.length, 20000); assert.equal(t.md.length, 20000); assert.equal(t.caption.length, 300); assert.equal(i.alt.length, 300); assert.equal(i.caption.length, 300);
  } finally { reports.close(); }
  // a draft whose id is a built-in name reads no settings from the prototype
  const dir2 = path.join(tmp, 'reports-e'); fs.mkdirSync(dir2, {recursive: true});
  const s2 = seedExportReport(dir2, 'proto');
  s2.set('meta/drafts', {v: 1, drafts: [{id: 'constructor', name: 'Odd'}]}); s2.set('drafts/constructor', {v: 1, sections: []});
  s2.close();
  const reports2 = new Reports({research: null, reports: dir2, builder: path.join(tmp, 'no-builder')});
  try { const input = exportInput(reports2, reports2.get('proto'), 'constructor'); assert.deepEqual(input.settings, EXPORT.settings()); assert.equal(input.audience, 'Plan audience'); } finally { reports2.close(); }
});

test('the module reads a card field of the wrong type as empty', () => {
  const cards = [{id: 'W-01', title: 'Odd fields', body: 42, quote: {}, citation: ['x'], detailFacts: [null, 'x', ['Seen', 'March'], [7]], links: [null], source: {a: 1}, loc: 9}, {id: 'W-02', body: 'No title.'}, null, 'text'];
  const input = {pack: {title: 'T', quoteCite: 'card'}, draft: {id: 'main', name: 'D', sections: [{id: 's', title: 'One', elements: [{uid: 'a', kind: 'card', ref: 'W-01', text: '', details: true}, {uid: 'b', kind: 'card', ref: 'W-02', text: '', details: true}]}]},
    cards, sources: [{key: 'src-one-2026', title: 7, url: {}, accessed: 3}, null], settings: {status: 'Final'}};
  assert.equal(EXPORT.cardDetails({body: 42, detailFacts: [null]}), ''); assert.equal(EXPORT.cardDetails(null), '');
  assert.equal(md(input, true), '# T\n\n**Status:** Final\n\n\n## One\n\n### Odd fields\n\n- **Seen:** March\n\n### \n\nNo title.\n\n## Evidence\n\n- **W-01**: Odd fields. 9.\n- **W-02**: . Analyst note.\n');
  assert.equal(md({...input, cards: new Map([['W-01', null], ['W-02', 'x']])}, true), '# T\n\n**Status:** Final\n\n\n## One\n');
});

test('the module reads its input once and changes nothing in it', () => {
  const card = Object.freeze({id: 'F-01', title: 'A card', body: 'Its details.', quote: 'Word for word.', citation: '[src-one-2026, p. 1]'});
  const input = {pack: {title: 'T', quoteCite: 'card'}, draft: {id: 'main', name: 'D', sections: [{id: 's', title: 'One', elements: [{uid: 'a', kind: 'card', ref: 'F-01', text: '', details: true}, {kind: 'nonsense'}, null]}]},
    cards: {'F-01': card}, sources: [{key: 'src-one-2026', title: 'One'}]};
  const before = JSON.stringify(input), ctx = EXPORT.context(input);
  assert.equal(EXPORT.context(ctx), ctx, 'a context passes through');
  const model = EXPORT.exportModel(ctx);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(model.sections[0].blocks.map(b => b.type), ['heading', 'markdown', 'quote']);
  assert.deepEqual(model.appendices.map(a => a.id), ['references']);
  assert.equal(EXPORT.toMarkdown(model), '## One\n\n### A card\n\nIts details.\n\n> "Word for word." [src-one-2026, p. 1]\n\n## References\n\n- **src-one-2026**: *One*.\n');
  assert.equal(EXPORT.toMarkdown(EXPORT.exportModel({})), '\n', 'nothing in, an empty export out');
  // an appendix added by a later feature: called with the model and the context, in order
  const extra = (m, c) => ({id: 'extra', title: 'Extra', blocks: [{type: 'markdown', md: `${m.sections.length} section, ${c.cards.size} card`}]});
  EXPORT.APPENDICES.push(extra);
  try { assert.match(EXPORT.toMarkdown(EXPORT.exportModel(input)), /## Extra\n\n1 section, 1 card\n$/); } finally { EXPORT.APPENDICES.splice(EXPORT.APPENDICES.indexOf(extra), 1); }
});

/* ---------- indicators: defanged in the model, listed once, sources left live ---------- */
const IOC_INPUT = (settings = {}) => ({pack: {title: 'T', quoteCite: 'card'}, settings,
  draft: {id: 'main', name: 'D', sections: [
    {id: 's1', title: 'C2 at 198.51.100.7', elements: [
      {uid: 'n1', kind: 'note', text: 'See [the panel](https://evil.example.com/x?a=1|b), [the advisory](https://vendor.test/adv/) and <https://evil.example.com/y>; mail admin@bad.ru. Hash d41d8cd98f00b204e9800998ecf8427e. Not one: report.pdf, version 1.2.3.4 [vendora-adv-2026, p. 2].'},
      {uid: 'c1', kind: 'card', ref: 'F-1', text: 'It beaconed to evil.example.com.', details: true},
      {uid: 't1', kind: 'table', md: '| Host | Note |\n|---|---|\n| evil.example.com | 198.51.100.7 |', caption: 'Hosts, with fe80::1'},
      {uid: 'i1', kind: 'image', asset: '0123456789abcdef0123456789abcdef', alt: 'Login page of evil.example.com', caption: 'From https://card-link.test/a'}]},
    {id: 's2', title: 'Later', elements: [{uid: 'n2', kind: 'note', text: 'Again evil[.]example[.]com and hxxps://evil[.]example[.]com/y, cited at https://vendor.test/adv.'}]}]},
  cards: [{id: 'F-1', title: 'Card at 203.0.113.9', body: 'Body http://203.0.113.9/a', quote: 'beacon to evil.example.com', citation: '[vendora-adv-2026, p. 3]', links: [{url: 'https://card-link.test/a', label: 'x'}]}],
  sources: [{key: 'vendora-adv-2026', url: 'https://vendor.test/adv', title: 'Adv from vendor.test'}]});

test('indicators: off in the plain export and on for publication unless the draft says otherwise', () => {
  assert.equal(EXPORT.settings().defang, null); assert.equal(EXPORT.settings({defang: 'yes', indicators: 1}).indicators, null, 'only true and false are read');
  assert.equal(EXPORT.settingOn(null, null), false); assert.equal(EXPORT.settingOn(null, {}), true); assert.equal(EXPORT.settingOn(false, {}), false); assert.equal(EXPORT.settingOn(true, null), true);
  const plain = md(IOC_INPUT(), false), pub = md(IOC_INPUT(), true);
  assert.match(plain, /^## C2 at 198\.51\.100\.7\n\nSee \[the panel\]\(https:\/\/evil\.example\.com\/x\?a=1\|b\)/, 'plain: as written');
  assert.ok(!/\[\.\]|hxxp|## Indicators/.test(plain.split('## Later')[0]), 'plain: nothing defanged, no appendix');
  assert.match(pub, /## C2 at 198\.51\.100\[\.\]7\n/); assert.match(pub, /## Indicators\n/);
  for (const [settings, isPub, defanged, listed] of [[{defang: true, indicators: true}, false, true, true], [{defang: false, indicators: false}, true, false, false], [{defang: false}, true, false, true], [{indicators: true}, false, false, true]]){
    const out = md(IOC_INPUT(settings), isPub);
    assert.equal(/C2 at 198\.51\.100\[\.\]7\n/.test(out), defanged, JSON.stringify(settings)); assert.equal(/## Indicators\n/.test(out), listed, JSON.stringify(settings));
    if (!defanged) assert.match(out, /\[the panel\]\(https:\/\/evil\.example\.com\/x\?a=1\|b\)/, 'defang off: the original');
  }
});

test('indicators: every block is defanged in the model, a source stays live, and the stored text is not changed', () => {
  const input = IOC_INPUT(), before = JSON.stringify(input);
  const model = EXPORT.exportModel(input, {pub: true}), out = EXPORT.toMarkdown(model);
  assert.equal(JSON.stringify(input), before, 'the draft, the cards and the sources are as they were');
  const [s1, s2] = model.sections, of = t => s1.blocks.filter(b => b.type === t);
  assert.equal(s1.title, 'C2 at 198.51.100[.]7');
  assert.equal(of('markdown')[0].md, 'See the panel (hxxps://evil.example[.]com/x?a=1|b), [the advisory](https://vendor.test/adv/) and hxxps://evil.example[.]com/y; mail admin[@]bad[.]ru. Hash d41d8cd98f00b204e9800998ecf8427e. Not one: report.pdf, version 1.2.3.4 [vendora-adv-2026, p. 2].',
    'a link to an indicator is unwrapped and defanged, an address in angle brackets loses them; a link to a source is left as written');
  assert.equal(of('heading')[0].text, 'Card at 203.0.113[.]9'); assert.equal(of('markdown')[1].md, 'Body hxxp://203.0.113[.]9/a'); assert.equal(of('markdown')[2].md, 'It beaconed to evil.example[.]com.');
  assert.deepEqual([of('quote')[0].text, of('quote')[0].cite], ['beacon to evil.example[.]com', '[vendora-adv-2026, p. 3]']);
  assert.deepEqual([of('table')[0].md, of('table')[0].caption], ['| Host | Note |\n|---|---|\n| evil.example[.]com | 198.51.100[.]7 |', 'Hosts, with fe80[:][:]1']);
  assert.deepEqual([of('image')[0].alt, of('image')[0].caption, of('image')[0].src], ['Login page of evil.example[.]com', 'From https://card-link.test/a', '/_blob/0123456789abcdef0123456789abcdef'], 'a card\'s link is a source; the image address is not text');
  assert.equal(s2.blocks[0].md, 'Again evil[.]example[.]com and hxxps://evil[.]example[.]com/y, cited at https://vendor.test/adv.', 'what was defanged already is left as written');
  assert.deepEqual(s1.blocks.map(b => b.from.uid), ['n1', 'c1', 'c1', 'c1', 'c1', 't1', 'i1'], 'each block still names the element it came from');
  assert.match(out, /## Evidence\n\n- \*\*F-1\*\*: Card at 203\.0\.113\[\.\]9\. /, 'a card\'s title in the Evidence appendix is defanged too');
  assert.match(out, /## References\n\n- \*\*vendora-adv-2026\*\*: \*Adv from vendor\.test\*\. https:\/\/vendor\.test\/adv\n$/, 'the References list is never defanged');
  assert.deepEqual(EXPORT.NOT_DEFANGED, ['references', 'sources', 'evidence', 'indicators']);
  assert.match(EXPORT.toMarkdown(EXPORT.exportModel({...input, cards: [{...input.cards[0], source: 'Vendor blog at vendor.test'}]}, {pub: true})), /## Sources\n\n- \*\*vendora-adv-2026\*\*: Vendor blog at vendor\.test\. https:\/\/card-link\.test\/a\n/, 'nor is the Sources appendix');
  // every renderer gets it: the model itself holds nothing live but the sources
  const live = model.sections.flatMap(s => [s.title, ...s.blocks.map(b => [b.text, b.md, b.cite, b.caption, b.alt].filter(Boolean).join('\n'))]).flatMap(t => EXPORT.liveScan(t, input));
  assert.deepEqual(live, []);
  // the publication header
  const head = EXPORT.exportModel({...IOC_INPUT({suffix: 'evil.example.com', credit: 'Ask admin@bad.ru'}), audience: 'SOC at 198.51.100.7'}, {pub: true}).pub;
  assert.deepEqual([head.title, head.credit, head.lines.find(l => l[0] === 'Audience')[1]], ['T: evil.example[.]com', 'Ask admin[@]bad[.]ru', 'SOC at 198.51.100[.]7']);
});

test('the indicator appendix lists each indicator once, with its type, its sections and its cards', () => {
  const input = IOC_INPUT({indicators: true}), rows = m => EXPORT.indicators(m, input).map(r => [r.value, r.type, r.sections.join('; '), r.cards.join(', ')]);
  const want = t => [
    ['198.51.100[.]7', 'ipv4', t, ''], ['hxxps://evil.example[.]com/x?a=1|b', 'url', t, ''], ['hxxps://evil.example[.]com/y', 'url', t + '; Later', ''], ['admin[@]bad[.]ru', 'email', t, ''],
    ['d41d8cd98f00b204e9800998ecf8427e', 'md5', t, ''], ['203.0.113[.]9', 'ipv4', t, 'F-1'], ['hxxp://203.0.113[.]9/a', 'url', t, 'F-1'], ['evil.example[.]com', 'domain', t + '; Later', 'F-1'], ['fe80[:][:]1', 'ipv6', t, '']];
  assert.deepEqual(rows(EXPORT.exportModel(input, {pub: true})), want('C2 at 198.51.100[.]7'), 'written live or defanged, one row; sources and file names are not indicators');
  assert.deepEqual(rows(EXPORT.exportModel({...input, settings: {defang: false, indicators: true}})), want('C2 at 198.51.100[.]7'), 'with defang off the appendix still writes the defanged form, in its Sections column too');
  assert.ok(!EXPORT.liveScan(EXPORT.exportModel({...input, settings: {defang: false, indicators: true}}).appendices.find(a => a.id === 'indicators').blocks[0].md, input).length, 'with defang off the appendix holds nothing live');
  const model = EXPORT.exportModel(input, {pub: true}), app = model.appendices.find(a => a.id === 'indicators');
  assert.deepEqual(model.appendices.map(a => a.id), ['sources', 'evidence', 'indicators', 'references']);
  assert.deepEqual(app.blocks.map(b => [b.type, b.wide]), [['table', true]]);
  assert.match(app.blocks[0].md, /^\| Indicator \| Type \| Sections \| Cards \|\n\| --- \| --- \| --- \| --- \|\n\| `198\.51\.100\[\.\]7` \| IPv4 address \| C2 at 198\.51\.100\[\.\]7 \|  \|\n\| `hxxps:\/\/evil\.example\[\.\]com\/x\?a=1\\\|b` \| URL \| /);
  assert.match(app.blocks[0].md, /\n\| `evil\.example\[\.\]com` \| Domain \| C2 at 198\.51\.100\[\.\]7; Later \| F-1 \|\n/);
  assert.equal(app.blocks[0].md.split('\n').length, 2 + 9, 'one row for each');
  assert.equal(EXPORT.exportModel({...input, draft: {id: 'main', name: 'D', sections: [{id: 's', title: 'Clean', elements: [{uid: 'n', kind: 'note', text: 'See report.pdf, e.g. version 1.2.3.4, at https://vendor.test/adv.'}]}]}}, {pub: true}).appendices.some(a => a.id === 'indicators'), false, 'no indicators, no appendix');
});

test('one rule for a URL that is a source: the register\'s and a card\'s links, however it is written', () => {
  const input = IOC_INPUT();
  for (const u of ['https://vendor.test/adv', 'https://vendor.test/adv/', 'HTTPS://Vendor.Test/adv#top', 'https://card-link.test/a', 'hxxps://vendor[.]test/adv']) assert.equal(EXPORT.isSourceUrl(u, input), true, u);
  for (const u of ['https://vendor.test/', 'https://vendor.test/adv/2', 'https://vendor.test/Adv', 'https://evil.example.com/x', 'javascript:alert(1)', '', null, 'vendor.test/adv']) assert.equal(EXPORT.isSourceUrl(u, input), false, String(u));
  assert.equal(EXPORT.linkLive('https://vendor.test/adv', input), true); assert.equal(EXPORT.linkLive('https://evil.example.com/x', input), false, 'a link to anything else is not made');
  assert.deepEqual(EXPORT.liveScan('At https://vendor.test/adv and https://evil.example.com/x, 198.51.100.7.', input).map(x => [x.kind, x.defanged]), [['url', 'hxxps://evil.example[.]com/x'], ['ipv4', '198.51.100[.]7']],
    'the pre-export check lists the live indicators, never a source');
  assert.equal(EXPORT.sourceUrls({sources: [{key: 'abc-2026', url: 'javascript:alert(1)'}, {key: 'abd-2026', url: 7}], cards: [{id: 'X', links: 'no'}, {id: 'Y', links: [null, {url: 'ftp://files.test/a'}]}]}).size, 0, 'only http(s) addresses');
});

// A citation is not an indicator and is never rewritten: the reviewer's cases. Each of these exported, with Defang indicators on, as
// "[cisa-aa22, §4.2.1[.]3]", the source fell out of References and 4.2.1[.]3 was listed as an IPv4 address.
const CITE_INPUT = (settings = {}) => ({pack: {title: 'T', quoteCite: 'card'}, settings,
  draft: {id: 'main', name: 'D', sections: [{id: 's1', title: 'Findings', elements: [
    {uid: 'n1', kind: 'note', text: 'Claim [cisa-aa22, §4.2.1.3]. Again [cisa-aa22, p. 2; other-2024, §2 on evil.example.com] and [F-1]. Not a citation: [see evil.example.com], nor 198.51.100.7.'},
    {uid: 'c1', kind: 'card', ref: 'F-1', text: 'Its own words [vendor-b, §10.1.2.3].', details: true},
    {uid: 't1', kind: 'table', md: '| Claim | Source |\n|---|---|\n| x | [vendor-b, §1.2.3.4] |', caption: 'After [cisa-aa22, §4.2.1.3]'}]}]},
  cards: [{id: 'F-1', title: 'Panel at evil.example.com', quote: 'q at 198.51.100.7', source: 'cisa.gov advisory', loc: '§4.2.1.3', citation: '[cisa-aa22, §4.2.1.3] at cisa.gov'}],
  sources: [{key: 'cisa-aa22', url: 'https://cisa.test/aa22', title: 'AA22'}, {key: 'vendor-b', title: 'Vendor B'}]});

test('a citation is never defanged: its location, the References list, the Evidence entry and the pre-export check read it as written', () => {
  const plain = md(CITE_INPUT({defang: false}), true);
  for (const [settings, pub] of [[{}, true], [{defang: true}, false], [{defang: true}, true]]){
    const input = CITE_INPUT(settings), model = EXPORT.exportModel(input, {pub}), out = EXPORT.toMarkdown(model), what = JSON.stringify(settings) + (pub ? ' pub' : ' plain');
    assert.match(out, /Claim \[cisa-aa22, §4\.2\.1\.3\]\. Again \[cisa-aa22, p\. 2; other-2024, §2 on evil\.example\.com\] and \[F-1\]\. Not a citation: \[see evil\.example\[\.\]com\], nor 198\.51\.100\[\.\]7\./, what + ': the citation groups are as written, the rest is defanged');
    assert.match(out, /Its own words \[vendor-b, §10\.1\.2\.3\]\./, what); assert.match(out, /\| x \| \[vendor-b, §1\.2\.3\.4\] \|\n\n\*After \[cisa-aa22, §4\.2\.1\.3\]\*/, what + ': a table and its caption');
    assert.match(out, /> "q at 198\.51\.100\[\.\]7" \[cisa-aa22, §4\.2\.1\.3\] at cisa\.gov\n/, what + ': a quote is defanged, its citation is not');
    assert.match(out, /## References\n\n- \*\*cisa-aa22\*\*: \*AA22\*\. https:\/\/cisa\.test\/aa22\n- \*\*vendor-b\*\*: \*Vendor B\*\.\n/, what + ': both sources are in References');
    assert.equal(out.split('## References')[1], plain.split('## References')[1], what + ': the References list is the one of the export that is not defanged');
    assert.ok(!/\d\[\.\]\d+\]/.test(out) && !/4\.2\.1\[\.\]3|1\.2\.3\[\.\]4|10\.1\.2\[\.\]3/.test(out), what + ': no location is written as an address');
    if (pub) assert.match(out, /## Evidence\n\n- \*\*F-1\*\*: Panel at evil\.example\[\.\]com\. cisa\.gov advisory, §4\.2\.1\.3\.\n/, 'Evidence: the title is defanged, the source and the location are not');
    const rows = EXPORT.indicators(model, input).map(r => r.value);
    assert.deepEqual(rows, ['evil.example[.]com', '198.51.100[.]7'], what + ': a location is not listed as an indicator');
    // the pre-export check and the References rule read the defanged model as they read the one that is not
    const raw = EXPORT.exportModel(CITE_INPUT({defang: false}), {pub}), strip = rows => rows.map(r => [r.sec, r.kind, r.cite, r.where]);
    assert.deepEqual(strip(EXPORT.citeFindings(model, input)), strip(EXPORT.citeFindings(raw, input)), what + ': the same citation findings');
    assert.deepEqual(EXPORT.refCites(model, input).map(x => [x.key, x.loc, x.raw]), EXPORT.refCites(raw, input).map(x => [x.key, x.loc, x.raw]), what + ': the same citations');
    assert.deepEqual(EXPORT.citeFindings(model, input).map(r => [r.kind, r.cite]), [['unknown', '[cisa-aa22, p. 2; other-2024, §2 on evil.example.com]'], ['cardid', '[F-1]']]);
    assert.deepEqual(EXPORT.liveFindings(model, input), [], what + ': nothing live is left');
  }
  const live = EXPORT.liveFindings(EXPORT.exportModel(CITE_INPUT({defang: false})), CITE_INPUT()).map(r => r.cite);
  assert.deepEqual(live, ['evil.example.com', '198.51.100.7'], 'the pre-export check lists what is live outside a citation (once for the section), never a location or a quote\'s citation');
  assert.deepEqual(EXPORT.citeSpans('a [cisa-aa22, §4.2.1.3] b [sic] c [x](http://e.test) [F-1]', CITE_INPUT()), [[2, 23], [53, 58]]);
  assert.deepEqual(EXPORT.liveScan('[cisa-aa22, §4.2.1.3] and 198.51.100.7 [sic 203.0.113.9]', CITE_INPUT()).map(x => x.value), ['198.51.100.7', '203.0.113.9']);
});

test('defanged Markdown leaves no link, image or definition that points at an indicator', () => {
  const HEX = '0123456789abcdef0123456789abcdef', evil = 'https://evil.example.com';
  const text = [`![x](${evil}/p.png)`, `[t](${evil}/a_(b) "ti")`, `[u](<${evil}/u>)`, `[v]( ${evil}/v 'w' )`, `<${evil}/y>`, `[![i](/_blob/${HEX})](http://198.51.100.7/z)`, `[${evil}/same](${evil}/same)`, `[m](mailto:admin@bad.ru)`, `<admin@bad.ru>`,
    `[src](https://vendor.test/adv)`, `[w](https://wiki.test/A_(b))`, `<https://vendor.test/adv>`, `![pic](/_blob/${HEX})`, `[top](#findings)`, `[rel](notes/a.html)`, `[open](${evil}/never closed`].join(' ') + `\n\n[ref]: ${evil}/def "t"\n  [r2]: <${evil}/r2>\n[ok]: https://vendor.test/adv\n`;
  const input = {draft: {id: 'main', name: 'D', sections: [{id: 's', title: 'S', elements: [{uid: 'n', kind: 'note', text}, {uid: 't', kind: 'table', md: `| a |\n|---|\n| [c](${evil}/cell) |`, caption: `[cap](${evil}/cap)`}]}]},
    sources: [{key: 'vendor-adv', url: 'https://vendor.test/adv'}, {key: 'wiki-ab', url: 'https://wiki.test/A_(b)'}], settings: {defang: true, indicators: false}};
  const model = EXPORT.exportModel(input), out = model.sections[0].blocks[0].md, D = 'hxxps://evil.example[.]com';
  assert.equal(out, [`x (${D}/p.png)`, `t (${D}/a_(b) "ti")`, `u (${D}/u)`, `v (${D}/v 'w')`, `${D}/y`, `![i](/_blob/${HEX}) (hxxp://198.51.100[.]7/z)`, `${D}/same`, `m (mailto:admin[@]bad[.]ru)`, `<admin[@]bad[.]ru>`,
    `[src](https://vendor.test/adv)`, `[w](https://wiki.test/A_(b))`, `<https://vendor.test/adv>`, `![pic](/_blob/${HEX})`, `[top](#findings)`, `[rel](notes/a.html)`, `[open](${D}/never closed`].join(' ') + `\n\n\\[ref]: ${D}/def "t"\n  \\[r2]: ${D}/r2\n[ok]: https://vendor.test/adv`);
  assert.equal(model.sections[0].blocks[1].md, `| a |\n|---|\n| c (${D}/cell) |`); assert.equal(model.sections[0].blocks[1].caption, `[cap](${D}/cap)`, 'a caption is plain text: no Markdown is unwrapped in it');
  assert.ok(!/\]\(\s*<?(?:hxxp|fxp|mailto)|<hxxp|^ {0,3}\[[^\]]+\]: *<?hxxp/m.test(out.replace(/\[open\]\(.*/, '')), 'no link syntax round a defanged address (a link that is never closed is not one)');
  assert.equal(EXPORT.isSourceUrl('https://wiki.test/A_(b)', input), true); assert.deepEqual(EXPORT.liveScan('At https://wiki.test/A_(b) and (https://vendor.test/adv).', input), [], 'a Source URL with a bracket in it is still the Source');
  // the HTML export of the same model holds no link but the two to Sources
  const hrefs = [...EXPORT.toHtml(model, {input}).matchAll(/href="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(hrefs, ['https://vendor.test/adv', 'https://vendor.test/adv'].slice(0, hrefs.length)); assert.ok(hrefs.length >= 1, 'only links to a Source');
  const html = EXPORT.toHtml(model, {input});
  assert.match(html, /w \(https:\/\/wiki\.test\/A_\(b\)\)/, 'the converter ends a link\'s address at the first ")": this Source is shown as text, and is not marked as an indicator');
  assert.match(html, /x \(<span class="rb-ioc">hxxps:\/\/evil\.example\[\.\]com\/p\.png<\/span>\)/);
});

test('defanging a large hostile draft stays within a time limit', () => {
  const MB = 1 << 20, rep = (x, n = MB) => x.repeat(Math.ceil(n / x.length)).slice(0, n);
  const shapes = {'links never closed': ('[a](http://' + 'a.'.repeat(200) + ' ').repeat(1200) + '['.repeat(200000) + '](http://'.repeat(40000), 'link openers': rep('[a]('), 'closers and brackets': rep(']('), 'links': rep('[a](http://e.test/a) '),
    'links with titles never closed': rep('[a](http://e.test/a "t '), 'malformed defangs': rep('[1.]'), 'angle addresses': rep('<a://'), 'definitions': rep('[a]: http://e.test/a\n'), 'citations': rep('[abc-2024, §1.2.3.4] '), 'nested openers': rep('[[[[a]')};
  for (const [name, big] of Object.entries(shapes)){
    const t = Date.now();
    const out = md({draft: {id: 'main', sections: [{id: 's', title: 'x', elements: [{uid: 'n', kind: 'note', text: big}, {uid: 't', kind: 'table', md: '| ' + big + ' |', caption: big.slice(0, 300)}]}]}}, true);
    assert.ok(out.length > 0 && Date.now() - t < 8000, `${name}: ${Date.now() - t} ms`);
  }
});

// Show grading, with no page. The store is the one tests/run_runtime.py gives the page for "grading, after a reload" (G_SAVED), and the
// lines expected are the ones tests/grading.js expects of the page.
test('Show grading: a graded card exports headless as it does in the page, on and off, with the report\'s own wording', () => {
  const G1 = '(Confidence: High; reliability: B2, Usually reliable, Probably true)', G2 = '(Confidence: Low; reliability: C3, Fairly reliable, Possibly true)';
  const reportsDir = path.join(tmp, 'reports-g'); fs.mkdirSync(reportsDir, {recursive: true});
  const s = seedExportReport(reportsDir, 'graded');
  for (const d of s.list('cards', 100)) s.delete('cards/' + d.id);
  s.delete('meta/style');
  s.set('pack/manifest', {formatVersion: 1, title: 'Graded report', quoteCite: 'card', types: [{k: 'finding', label: 'Finding', colour: '#FB923C'}, {k: 'incident', label: 'Incident', colour: '#F86F84'}]});
  s.set('cards/F-01', {v: 1, type: 'finding', title: 'A finding', ord: 1, quote: 'Quoted words.', loc: 'p. 1', citation: '[src-2026, p. 1]', confidence: 'high', reliability: {source: 'B', info: '2'}});
  s.set('cards/F-02', {v: 1, type: 'finding', title: 'Graded already', ord: 2, confidence: 'low', reliability: {source: 'C', info: '3'}});
  s.set('cards/F-03', {v: 1, type: 'finding', title: 'No grade', ord: 3});
  s.set('cards/INC-1', {v: 1, type: 'incident', title: 'Graded badly', ord: 4, confidence: 'certain', reliability: {source: 'B', info: '<img src=x onerror=window.__pwn=1>'}});
  const elements = [{uid: 'g1', kind: 'card', ref: 'F-01', text: '', details: true}, {uid: 'g2', kind: 'card', ref: 'F-02', text: 'Our text.', details: false},
    {uid: 'g3', kind: 'card', ref: 'F-03', text: 'Plain text.', details: false}, {uid: 'g4', kind: 'card', ref: 'INC-1', text: 'Badly graded.', details: false}];
  const draft = els => s.set('drafts/main', {v: 1, name: 'Draft 1', sections: [{id: 's1', title: 'One', elements: els}]});
  s.set('meta/drafts', {v: 1, drafts: [{id: 'main', name: 'Draft 1'}]}); draft(elements);
  s.set('meta/draftopts', {v: 1, drafts: {main: {grading: true}}});
  const reports = new Reports({research: null, reports: reportsDir, builder: path.join(tmp, 'no-builder')});
  const out = () => { const input = exportInput(reports, reports.get('graded'), 'main'); assert.equal(JSON.stringify({...input, cards: [...input.cards], sources: [...input.sources]}).includes('onerror'), false, 'a value off the scales never reaches the input'); return md(input, false); };
  try {
    // on: after the quote's citation; on a line of its own when the card has no quote; nothing for a card with no grading
    const on = out();
    assert.equal(on, ['## One', '', '### A finding', '', `> "Quoted words." [src-2026, p. 1] ${G1}`, '', '### Graded already', '', 'Our text.', '', G2, '', '### No grade', '', 'Plain text.', '',
      '### Graded badly', '', 'Badly graded.', '', '(Reliability: B, Usually reliable)', ''].join('\n'));
    // off: the export as it is with no grading at all (also when the setting is not a boolean)
    const plain = ['## One', '', '### A finding', '', '> "Quoted words." [src-2026, p. 1]', '', '### Graded already', '', 'Our text.', '', '### No grade', '', 'Plain text.', '', '### Graded badly', '', 'Badly graded.', ''].join('\n');
    for (const g of [false, undefined, 'yes', 1]){ s.set('meta/draftopts', {v: 1, drafts: {main: {...(g === undefined ? {} : {grading: g})}}}); assert.equal(out(), plain, `grading: ${g}`); }
    s.set('meta/draftopts', {v: 1, drafts: {main: {grading: true}}});
    // the report's own wording of a grade: cleaned as the page cleans it, the other grades as the scale has them
    s.set('meta/style', {v: 1, reliabilityLabels: {source: {B: 'Trusted partner'}, info: {2: 'Corroborated <b>twice</b>'}}});
    assert.ok(out().includes('> "Quoted words." [src-2026, p. 1] (Confidence: High; reliability: B2, Trusted partner, Corroborated b twice /b)\n'), out());
    assert.ok(out().includes(G2), 'a grade the report does not reword keeps the scale\'s wording');
    s.set('meta/style', {v: 1, reliabilityLabels: {source: {B: 7, Z: 'x'}}});
    assert.ok(out().includes(G1), 'labels of the wrong shape are ignored');
    // the builder's default wording (the manifest's style) and the report's own, merged grade by grade
    const man = s.get('pack/manifest').data;
    s.set('pack/manifest', {...man, style: {reliabilityLabels: {source: {B: 'Pack B', C: 'Pack C'}}}}); s.set('meta/style', {v: 1, reliabilityLabels: {source: {B: 'Report B'}}});
    assert.ok(out().includes('reliability: B2, Report B, Probably true)') && out().includes('reliability: C3, Pack C, Possibly true)'), out());
    s.set('pack/manifest', man);
    // a scale with no confidence levels, a scale set to none, both
    s.set('meta/style', {v: 1, uncertaintyScale: 'phia'});
    assert.ok(out().includes('[src-2026, p. 1] (Reliability: B2, Usually reliable, Probably true)\n') && !/Confidence/.test(out()), out());
    s.set('meta/style', {v: 1, reliabilityScale: 'none'});
    assert.ok(out().includes('[src-2026, p. 1] (Confidence: High)\n') && !/reliability/i.test(out()), out());
    s.set('meta/style', {v: 1, uncertaintyScale: 'none', reliabilityScale: 'none'});
    assert.equal(out(), plain, 'both scales off: nothing in the export');
    s.delete('meta/style');
    // the draft's own grading of a card (a builder whose evidence is read-only keeps it there) is laid over the card's, part by part;
    // the first element of the card that carries one counts, and a value off the scales is not read
    draft([{uid: 'g2', kind: 'card', ref: 'F-02', text: 'Our text.', details: false, grading: {confidence: 'moderate', reliability: {source: 'D', info: 'x'}}},
      {uid: 'g5', kind: 'card', ref: 'F-02', text: 'Again.', details: false, grading: {confidence: 'high'}},
      {uid: 'g3', kind: 'card', ref: 'F-03', text: 'Plain text.', details: false, grading: {confidence: 'moderate', reliability: {source: 'D'}}}]);
    assert.equal(out(), ['## One', '', '### Graded already', '', 'Our text.', '', '(Confidence: Moderate; reliability: D3, Not usually reliable, Possibly true)', '',
      '### Graded already', '', 'Again.', '', '(Confidence: Moderate; reliability: D3, Not usually reliable, Possibly true)', '',
      '### No grade', '', 'Plain text.', '', '(Confidence: Moderate; reliability: D, Not usually reliable)', ''].join('\n'));
  } finally { reports.close(); s.close(); }
  // the module alone: plain data in, and a card it is handed uncleaned is read the same way
  const input = {pack: {quoteCite: 'card'}, grading: true, draft: {sections: [{id: 's', title: 'One', elements: [{uid: 'a', kind: 'card', ref: 'F-01', text: '', details: true}]}]},
    cards: [{id: 'F-01', title: 'A finding', quote: 'Quoted words.', citation: '[src-2026, p. 1]', confidence: 'high', reliability: {source: 'B', info: '2'}}]};
  assert.equal(md(input, false), `## One\n\n### A finding\n\n> "Quoted words." [src-2026, p. 1] ${G1}\n`);
  assert.equal(md({...input, pack: {}}, false), `## One\n\n### A finding\n\n> "Quoted words." ${G1}\n`, 'no citation after the quote: the grading alone');
  assert.equal(md({...input, grading: 'true'}, false), '## One\n\n### A finding\n\n> "Quoted words." [src-2026, p. 1]\n');
  assert.equal(md({...input, cards: [{...input.cards[0], confidence: ['high'], reliability: 'B2'}]}, false), '## One\n\n### A finding\n\n> "Quoted words." [src-2026, p. 1]\n');
});

test('orderFindings: each finding once, in report order, a section the model does not hold last', () => {
  const model = {sections: [{id: 'a'}, {id: 'b'}]}, row = (sec, kind, cite, where, label) => ({sec, secTitle: sec.toUpperCase(), kind, label, cite, where});
  const rows = [row('b', 'live', '1.2.3.4', 'paragraph', 'first'), row('zz', 'noloc', '[k]', 'paragraph', 'gone'), row('a', 'unknown', '[k, p. 1]', 'paragraph', 'u'),
    row('b', 'live', '1.2.3.4', 'paragraph', 'again'), row('b', 'live', '1.2.3.4', 'table', 'elsewhere'), row('a', 'noloc', '[k]', 'paragraph', 'n')];
  const before = JSON.stringify(rows), out = EXPORT.orderFindings(model, rows);
  assert.deepEqual(out.map(r => r.label), ['u', 'n', 'first', 'elsewhere', 'gone']);
  assert.equal(out[2], rows[0], 'the rows themselves, the first of those alike'); assert.equal(JSON.stringify(rows), before, 'nothing handed in is changed');
  assert.deepEqual(EXPORT.orderFindings(model, []), []);
});
