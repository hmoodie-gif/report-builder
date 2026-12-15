// The question check: which of a blueprint's questions a draft answers, from the sections linked to each question.
// One rule (lib/export.js, questionCheck), asked by the page's This draft panel and by read_plan.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const BUILDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXPORT = require('../../lib/export.js');

const BP = {id: 'u-brief', name: 'Brief', pirs: ['What changed?', 'What now?', 'Who is behind it?'], pirSections: [['Summary', 'Detail'], ['Actions'], []],
  sections: [{heading: 'Summary', guide: ''}, {heading: 'Detail', guide: ''}, {heading: 'Actions', guide: '', table: '| Action | Owner |\n| --- | --- |\n| | |'}]};
const sec = (id, n, elements = [], title) => ({id, title: title || BP.sections[n - 1].heading, fw: `bp.u-brief.${n}`, elements});
const note = text => ({uid: 'n' + Math.random(), kind: 'note', text});
const check = (sections, more = {}) => EXPORT.questionCheck({blueprint: BP, sections, ...more});
const brief = list => list.map(q => [q.state, q.sections.map(s => `${s.heading}:${s.state}`).join(',')]);

test('a question is open until every linked section has something in the report', () => {
  const empty = [sec('a', 1), sec('b', 2), sec('c', 3)];
  assert.deepEqual(brief(check(empty)), [['open', 'Summary:empty,Detail:empty'], ['open', 'Actions:empty'], ['not_linked', '']]);
  const q = check(empty)[0];
  assert.deepEqual({n: q.n, question: q.question, ticked: q.ticked, answered: q.answered, own: q.own}, {n: 1, question: 'What changed?', ticked: false, answered: false, own: false});
  const half = [sec('a', 1, [note('The edge devices are the way in.')]), sec('b', 2), sec('c', 3)];
  assert.deepEqual(brief(check(half))[0], ['open', 'Summary:written,Detail:empty'], 'one linked section written is not enough');
  const both = [sec('a', 1, [note('The edge devices are the way in.')]), sec('b', 2, [note('Eleven incidents.')]), sec('c', 3)];
  assert.deepEqual(brief(check(both))[0], ['answered', 'Summary:written,Detail:written']);
  assert.equal(check(both)[0].answered, true);
});

test('what counts as something in the report is what the export writes', () => {
  const s = els => EXPORT.sectionWritten({id: 'x', title: 'A title alone is not content', elements: els});
  assert.equal(s([]), false);
  assert.equal(s([note('   ')]), false, 'an empty point');
  assert.equal(s([note('Words.')]), true);
  assert.equal(s([{uid: 'c', kind: 'card', ref: 'F-01'}]), false, 'a card that only supports the section is not in the report');
  assert.equal(s([{uid: 'c', kind: 'card', ref: 'F-01', details: true}]), true, 'a card added to the report');
  assert.equal(s([{uid: 'c', kind: 'card', ref: 'F-01', text: 'Our reading of it.'}]), true, 'a card with report text');
  assert.equal(s([{uid: 'v', kind: 'visual'}]), false, 'a visual is a note to self');
  assert.equal(s([{uid: 'i', kind: 'image', asset: 'a1'}]), true);
  assert.equal(s([{uid: 't', kind: 'table', md: '| A | B |\n| --- | --- |'}]), false, 'a table with only its heading row');
  assert.equal(s([{uid: 't', kind: 'table', md: '| A | B |\n| --- | --- |\n|  |  |'}]), false, 'a table whose rows are empty');
  assert.equal(s([{uid: 't', kind: 'table', md: '| A | B |\n| --- | --- |\n| x |  |'}]), true);
  assert.equal(s([{uid: 'what', kind: 'no-such-kind', text: 'x'}]), false);
  assert.equal(EXPORT.sectionWritten(null), false);
  // a card the report no longer has adds nothing to the export, so it is not content
  assert.equal(EXPORT.sectionWritten({elements: [{uid: 'c', kind: 'card', ref: 'F-09', details: true}]}, {hasCard: id => id !== 'F-09'}), false);
  // the table a blueprint section starts with is the blueprint's, not the writer's: unchanged, it is not content, even when it has rows
  const seed = '| Term | Chance |\n| --- | --- |\n| Likely | 55-80% |';
  assert.equal(EXPORT.sectionWritten({elements: [{uid: 't', kind: 'table', md: seed + '\n'}]}, {seedTable: seed}), false);
  assert.equal(EXPORT.sectionWritten({elements: [{uid: 't', kind: 'table', md: seed + '\n| Unlikely | 20-45% |'}]}, {seedTable: seed}), true);
});

test('a linked section that is not in the draft is "missing", and the question is open', () => {
  const list = check([sec('a', 1, [note('Words.')]), sec('c', 3, [note('Do this.')])]);
  assert.deepEqual(brief(list), [['open', 'Summary:written,Detail:missing'], ['answered', 'Actions:written'], ['not_linked', '']]);
  assert.equal(list[0].sections[1].id, undefined, 'a missing section has no id');
  assert.equal(list[0].sections[0].id, 'a');
});

test('the draft section is found by the blueprint section it follows, and named by its own title', () => {
  const list = check([sec('a', 1, [note('Words.')], 'BLUF'), {id: 'z', title: 'Detail', elements: [note('Same title, but it does not follow the blueprint.')]}, sec('b', 2)]);
  assert.deepEqual(brief(list)[0], ['open', 'BLUF:written,Detail:empty']);
});

test('the manual tick wins: a ticked question is answered whatever the check says, and the check is still given', () => {
  const list = check([sec('a', 1), sec('b', 2), sec('c', 3)], {ticks: [0, 2, 7, 'x']});
  assert.deepEqual(list.map(q => [q.ticked, q.answered, q.state]), [[true, true, 'open'], [false, false, 'open'], [true, true, 'not_linked']]);
});

test('the draft\'s own links replace the blueprint\'s for that question, by section id', () => {
  const secs = [sec('a', 1), sec('b', 2), sec('c', 3), {id: 'mine', title: 'Our own section', elements: [note('Words.')]}];
  const list = check(secs, {links: {0: ['mine'], 1: [], 2: ['mine', 'gone-1']}});
  assert.deepEqual(brief(list), [['answered', 'Our own section:written'], ['not_linked', ''], ['open', 'Our own section:written,:missing']]);
  assert.deepEqual(list.map(q => q.own), [true, true, true]);
  assert.deepEqual(check(secs, {links: {0: ['mine']}}).map(q => q.own), [true, false, false]);
});

test('a draft\'s own link to a section that holds only the blueprint\'s starter table is not answered', () => {
  const seed = BP.sections[2].table, filled = seed.replace('| | |', '| Patch | IT |');
  const starter = sec('c', 3, [{uid: 't', kind: 'table', md: seed}]);
  assert.deepEqual(brief(check([starter]))[1], ['open', 'Actions:empty'], 'by the blueprint\'s link');
  assert.deepEqual(brief(check([starter], {links: {1: ['c']}}))[1], ['open', 'Actions:empty'], 'and by the draft\'s own link to the same section');
  assert.deepEqual(brief(check([sec('c', 3, [{uid: 't', kind: 'table', md: filled}])], {links: {1: ['c']}}))[1], ['answered', 'Actions:written']);
  // the starter table of another section, or in a section that follows no blueprint section, is the writer's own
  const full = '| Term | Chance |\n| --- | --- |\n| Likely | 55-80% |', bp = {...BP, sections: [BP.sections[0], BP.sections[1], {heading: 'Actions', table: full}]};
  const own = links => EXPORT.questionCheck({blueprint: bp, sections: [{id: 'c', title: 'Actions', fw: 'bp.u-brief.3', elements: [{uid: 't', kind: 'table', md: full}]}, {id: 'd', title: 'Ours', elements: [{uid: 't', kind: 'table', md: full}]},
    {id: 'e', title: 'Other blueprint', fw: 'bp.u-other.3', elements: [{uid: 't', kind: 'table', md: full}]}], links})[1];
  assert.equal(own({1: ['c']}).state, 'open', 'a starter table with rows of its own, unchanged');
  assert.equal(own({1: ['d']}).state, 'answered');
  assert.equal(own({1: ['e']}).state, 'answered');
});

test('a linked section parked on the canvas is "canvas": there, but not in the report', () => {
  const draft = [sec('a', 1, [note('Words.')]), sec('c', 3, [note('Do this.')])], canvas = [sec('b', 2, [note('Parked words.')], 'Parked detail'), {id: 'mine', title: 'Our own', elements: [note('x')]}];
  const list = check(draft, {canvas, links: {1: ['mine', 'gone-1']}});
  assert.deepEqual(brief(list), [['open', 'Summary:written,Parked detail:canvas'], ['open', 'Our own:canvas,:missing'], ['not_linked', '']]);
  assert.deepEqual([list[0].sections[1].id, list[1].sections[0].id], ['b', 'mine'], 'it has its id, so the picker can still untick it');
  assert.deepEqual(brief(check([...draft, sec('b2', 2)], {canvas}))[0], ['open', 'Summary:written,Detail:empty'], 'a section in the draft is the one checked');
  assert.deepEqual(brief(check(draft, {canvas: 'x'}))[0], ['open', 'Summary:written,Detail:missing']);
});

test('the id a section is linked by is one rule, shared', () => {
  assert.ok(EXPORT.SECTION_ID.test('s-1_a') && !EXPORT.SECTION_ID.test('<img>') && !EXPORT.SECTION_ID.test('x'.repeat(65)));
  assert.equal((fs.readFileSync(path.join(BUILDER, 'engine', 'template.html'), 'utf8').match(/\[\\w-\]\{1,64\}/g) || []).length, 0, 'the page asks RB_EXPORT.SECTION_ID');
});

test('links are untrusted: only known sections, once each, bounded', () => {
  const heads = ['Summary', 'Detail', 'Actions'];
  assert.deepEqual(EXPORT.questionLinks([['Summary', 'No such section', 'Summary', 7, null, ' Detail '], 'Actions', [['Actions']]], heads, 4), [['Summary', 'Detail'], [], [], []]);
  assert.deepEqual(EXPORT.questionLinks(undefined, heads, 2), [[], []]);
  assert.deepEqual(EXPORT.questionLinks({0: ['Summary']}, heads, 1), [[]], 'not a list: no links');
  const many = Array.from({length: 40}, (_, i) => 'S' + i);
  assert.equal(EXPORT.questionLinks([many], many, 1)[0].length, EXPORT.QUESTION_LINKS_MAX);
  // a draft's own links
  assert.deepEqual(EXPORT.draftLinks({0: ['a', 'a', 'b', '<img>', 5], 1: [], 60: ['a'], '-1': ['a'], x: ['a'], 2: 'a', '01': ['a']}), {0: ['a', 'b'], 1: []});
  assert.equal(EXPORT.draftLinks({}), null); assert.equal(EXPORT.draftLinks([['a']]), null); assert.equal(EXPORT.draftLinks('x'), null);
  assert.equal(EXPORT.draftLinks({0: Array.from({length: 40}, (_, i) => 's' + i)})[0].length, EXPORT.QUESTION_LINKS_MAX);
  // a blueprint read as it is stored, not yet cleaned: questions that are not text are left out, links stay with their question
  const raw = {id: 'u-raw', pirs: ['', 'Kept?', 9, '<b>Bold?</b>'], pirSections: [['A'], ['A', 'Nope'], ['A'], ['B']], sections: [{heading: 'A'}, {guide: 'no heading'}, {heading: 'B'}]};
  const list = EXPORT.questionCheck({blueprint: raw, sections: [{id: 's1', fw: 'bp.u-raw.1', title: 'A', elements: [note('x')]}]});
  assert.deepEqual(list.map(q => [q.n, q.question, q.state, q.sections.map(s => s.heading + ':' + s.state).join()]), [[1, 'Kept?', 'answered', 'A:written'], [2, '<b>Bold?</b>', 'open', 'B:missing']]);
  assert.deepEqual(EXPORT.questionCheck({blueprint: null, sections: []}), []);
  assert.deepEqual(EXPORT.questionCheck({blueprint: {id: 'u-x', pirs: ['Q?']}, sections: 'x'}).map(q => q.state), ['not_linked']);
});

test('a blueprint with plain questions and no links works as before: every question not linked, ticks kept', () => {
  const old = {id: 'u-old', name: 'Old', pirs: ['One?', 'Two?'], sections: [{heading: 'A'}]};
  assert.deepEqual(EXPORT.questionCheck({blueprint: old, sections: [], ticks: [1]}).map(q => [q.state, q.ticked, q.answered]), [['not_linked', false, false], ['not_linked', true, true]]);
});

test('the page and the server ask the one rule: neither holds a copy', () => {
  const page = fs.readFileSync(path.join(BUILDER, 'engine', 'template.html'), 'utf8'), server = fs.readFileSync(path.join(BUILDER, 'mcp', 'lib', 'plan-tools.js'), 'utf8');
  assert.match(page, /RB_EXPORT\.questionCheck\(/); assert.match(server, /EXPORT\.questionCheck\(/);
  for (const src of [page, server]) for (const rule of ["? 'not_linked'", "'answered' : 'open'", "? 'written'", 'function sectionWritten', 'function questionCheck', 'function tableFilled'])
    assert.ok(!src.includes(rule), `a second copy of the question check: ${rule}`);
});
