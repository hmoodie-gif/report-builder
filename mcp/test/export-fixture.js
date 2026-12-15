// A standalone report's store for the export tests: cards (one the page would not load, one with odd fields), a Sources
// register, a draft with every kind of element, the draft's publication settings, a style and the References order; and a
// third draft that shows grading (graded cards, a grading of its own, the report's own wording of one grade).
// Written through lib/store.js, the same files every host reads.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const {Store} = createRequire(import.meta.url)('../../lib/store.js');

export function seedExportReport(reportsDir, id = 'parity'){
  const s = new Store(path.join(reportsDir, id, 'builder', 'store'));
  s.set('pack/manifest', {formatVersion: 1, title: 'Parity report', quoteCite: 'card'});
  s.set('cards/F-01', {v: 1, id: 'F-01', type: 'finding', title: 'Edge devices first', body: 'The intruders started at the edge.  \n\nA second paragraph.',
    detailFacts: [['Sector', 'Energy'], ['Seen', '  March   2026 '], ['Empty', '']], quote: 'They came in through the edge.\nThen they waited.', source: 'Vendor A advisory', loc: 'p. 2',
    citation: '[vendora-adv-2026, p. 2]', links: [{url: 'https://vendor-a.test/adv', label: 'Advisory'}], confidence: 'high', reliability: {source: 'B', info: '2'}});
  s.set('cards/F-02', {v: 1, id: 'F-02', type: 'finding', title: 'Only a source', source: 'Vendor B blog', body: 42});
  s.set('cards/A-01', {v: 1, id: 'A-01', type: 'analysis', title: 'Our view', body: 'We assess this is likely.', cites: [{key: 'vendorb-blog-2025', loc: '§3', role: 'context'}, {key: 'x', loc: 'nowhere'}], confidence: 'certain', reliability: {source: 'C', info: 9}}); // a grading off the scales: only the source grade is read
  s.set('cards/F-03', {v: 1, id: 'F-03', type: 'finding', title: '   ', body: 'No title: the page does not load this card.'});
  s.set('cards/Z-01', {v: 1, id: 'Z-01', type: 'no-such-type', title: 'A type the report does not have'});
  s.set('sources/vendora-adv-2026', {v: 1, key: 'vendora-adv-2026', title: 'Edge  intrusions *2026*', publisher: 'Vendor A', date: '2026-03-01', url: 'https://vendor-a.test/adv', accessed: '2026-04-02', kind: 'web'});
  s.set('sources/vendorb-blog-2025', {v: 1, key: 'vendorb-blog-2025', title: 'Waiting games', publisher: ' Vendor B ', date: '2025', url: 'javascript:alert(1)', kind: 'web'});
  s.set('sources/Alpha-first-2024', {v: 1, key: 'Alpha-first-2024', title: 'Sorted first, cited last', kind: 'manual'});
  s.set('meta/drafts', {v: 1, drafts: [{id: 'main', name: 'Main draft'}, {id: 'second', name: 'Second'}, {id: 'graded', name: 'Graded'}, {id: 'third', name: 'Third: to check'}, {id: 'iocs', name: 'Indicators'}, {id: 'iocs-set', name: 'Indicators, set'}]});
  s.set('drafts/graded', {v: 1, name: 'Graded', sections: [{id: 'g1', title: 'Graded', elements: [
    {uid: 'q1', kind: 'card', ref: 'F-01', text: '', details: true},
    {uid: 'q2', kind: 'card', ref: 'A-01', text: 'Our own grading of it.', details: false, grading: {confidence: 'low', reliability: {info: '7'}}},
    {uid: 'q3', kind: 'card', ref: 'F-02', text: 'Not graded.', details: false}]}]});
  s.set('drafts/main', {v: 1, name: 'Main draft', sections: [
    {id: 's1', title: 'What happened', elements: [
      {uid: 'n1', kind: 'note', text: 'The first point [vendorb-blog-2025, §3], and a card cited the old way [A-01].  ', uses: ['F-02', 'GONE-9']},
      {uid: 'c1', kind: 'card', ref: 'F-01', text: 'Why it matters here.', details: true},
      {uid: 'c2', kind: 'card', ref: 'F-02', text: '', details: false},
      {uid: 'c3', kind: 'card', ref: 'A-01', text: '', details: true, detailsText: 'An edited detail [Alpha-first-2024, p. 9].'},
      {uid: 'c4', kind: 'card', ref: 'GONE-9', text: 'A card that left the library.', details: true},
      {uid: 'c5', kind: 'card', ref: 'F-03', text: 'Text on a card the page does not load.', details: true},
      {uid: 'v1', kind: 'visual', title: 'A chart to build', goal: 'Never in the report', instructions: ''}]},
    {id: 's2', title: '', elements: []},
    {id: 's3', title: '  ', elements: [
      {uid: 't1', kind: 'table', md: '| A | B |\n|---|---|\n| 1 | 2 |', caption: 'A *wide*\ntable', wide: true},
      {uid: 'i1', kind: 'image', asset: '0123456789abcdef0123456789abcdef', alt: 'A [diagram]', caption: 'Figure *one*'}]},
    {id: 's4', title: 'Outlook', elements: [{uid: 'n2', kind: 'note', text: ''}]}]});
  s.set('drafts/second', {v: 1, name: 'Second', sections: [{id: 'x1', title: 'Only this', elements: [{uid: 'n9', kind: 'note', text: 'Nothing cited.'}]}]});
  // a draft the pre-export check has something to say about: a citation with no location, a citekey the register does not hold, a card id
  // cited as a source, two indicators written live, and a code fence
  s.set('drafts/third', {v: 1, name: 'Third: to check', sections: [{id: 'w1', title: 'Findings', elements: [
    {uid: 'n1', kind: 'note', text: 'Seen at 198.51.100.7 and evil-example.com [vendora-adv-2026], see [nokey-2020, p. 4] and [A-01].\n\n```\nwhoami `now`\n```'},
    {uid: 'c1', kind: 'card', ref: 'F-01', text: '', details: true}]}]});
  // indicators: a draft that leaves the two settings alone (on for publication only) and one that sets them (defang in every export, no appendix)
  s.set('drafts/iocs', {v: 1, name: 'Indicators', sections: [
    {id: 'i1', title: 'Beacons to 203.0.113.9', elements: [{uid: 'in1', kind: 'note', text: 'The panel at https://evil.example.com/gate.php and its operator ops@evil.example.com; the advisory is at https://vendor-a.test/adv [vendora-adv-2026, p. 2].'}]},
    {id: 'i2', title: 'Later', elements: [{uid: 'in2', kind: 'note', text: 'Seen again at 203[.]0[.]113[.]9, in report.pdf.'}]}]});
  s.set('drafts/iocs-set', {v: 1, name: 'Indicators, set', sections: [{id: 'j1', title: 'Set', elements: [{uid: 'jn1', kind: 'note', text: 'Seen at 203.0.113.9.'}]}]});
  s.set('meta/draftopts', {v: 1, drafts: {main: {audience: 'The  SOC', pub: {status: 'Final', marking: 'TLP:GREEN', asOf: '2026-12-14', credit: 'Written by the team', suffix: 'Summary'}}, second: {pub: {evidence: false, status: 'Leaked'}}, graded: {grading: true},
    'iocs-set': {pub: {defang: true, indicators: false}}}});
  s.set('meta/plan', {v: 1, why: {audience: 'Plan audience'}, sections: []});
  s.set('meta/style', {v: 1, dateFormat: 'en-GB', mark: 'TLP:CLEAR', reliabilityLabels: {source: {B: 'Trusted <b>partner</b>'}}});
  s.set('meta/settings', {v: 1, refOrder: 'alpha'});
  return s;
}

// A built report (an example: baked cards in pack-data.json beside its page) whose store holds card edits, some of them
// ones the page does not apply. -> the builder folder to give Reports.
export function seedEditedExample(builder, id = 'edited'){
  const dir = path.join(builder, 'examples', id), put = (p, doc) => { const f = path.join(dir, 'seed-store', ...p.split('/')) + '.json'; fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, JSON.stringify(doc)); };
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'example.json'), JSON.stringify({title: 'Edited example', blurb: ''}));
  fs.writeFileSync(path.join(dir, 'report-builder.html'), '<!doctype html><title>example</title>'); // no baked data: pack-data.json beside it is read
  const card = (cid, title) => ({id: cid, type: 'finding', title, body: `${title}: the body as built.`, detailFacts: [['Sector', 'Energy']], links: [{url: 'https://built.test/' + cid, label: 'Built'}], source: 'Built source'});
  fs.writeFileSync(path.join(dir, 'pack-data.json'), JSON.stringify({pack: {title: 'Edited example', quoteCite: 'none', types: [{k: 'finding', label: 'Finding', colour: '#112233'}]},
    cards: [card('E-01', 'A good edit'), card('E-02', 'Facts that are not facts'), card('E-03', 'A type the report does not have'), card('E-04', 'A link that is not one'), card('E-05', 'A title edited away'), card('constructor', 'An id like a built-in name')], sources: []}));
  put('meta/cardedits', {v: 1, edits: {
    'E-01': {fields: {body: 'The body as edited.', detailFacts: [['Sector', 'Water']], links: [{url: 'https://edited.test/a', label: 'Edited'}]}},
    'E-02': {fields: {body: 42, detailFacts: [null, 'x', ['Seen', 'March']]}},       // a field of the wrong type is taken off, as the page does; a fact that is not a pair is left out
    'E-03': {fields: {type: 'no-such-type', body: 'Not applied.'}},                  // the page drops the whole edit
    'E-04': {fields: {links: [{url: 'javascript:alert(1)', label: 'Bad'}]}},         // no link left
    'E-05': {fields: {title: '   ', body: 'Not applied either.'}}}});                // no title: the whole edit is dropped
  put('meta/drafts', {v: 1, drafts: [{id: 'main', name: 'Main'}]});
  put('drafts/main', {v: 1, name: 'Main', sections: [{id: 's1', title: 'Cards', elements: ['E-01', 'E-02', 'E-03', 'E-04', 'E-05', 'constructor'].map((ref, i) => ({uid: 'c' + i, kind: 'card', ref, text: '', details: true}))}]});
  put('meta/draftopts', {v: 1, drafts: {main: {pub: {status: 'Final'}}}});
  return builder;
}
