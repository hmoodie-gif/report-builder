// The Word renderer (lib/docx.js, RB_EXPORT.toDocx) with no browser: the module alone writes a sound .docx file.
//   - the Artex example, plain and For publication, through tests/docx_check.py (zip and CRC-32, every XML part
//     well-formed, every relationship, style and list that is used exists) and through LibreOffice where it is installed
//   - the Markdown parser, the text rules (XML escaping, characters XML does not allow, http(s) links only) and images
//   - 1 MB of hostile text in bounded time: nothing in the parser backtracks
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {sourceRecord, EXPORT} from '../lib/export-input.js';

const require = createRequire(import.meta.url);
const BUILDER = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const DOCX = require('../../lib/docx.js');
const EX = path.join(BUILDER, 'plugin', 'skills', 'open-example', 'assets', 'artex-example');
const read = f => fs.readFileSync(f, 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-docx-test '));
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

const PY = process.platform === 'win32' ? 'python' : 'python3';
const hasPython = spawnSync(PY, ['--version']).status === 0;
// tests/docx_check.py on a file: {ok, out}
function checkFile(file, ...args){
  const r = spawnSync(PY, ['-I', path.join(BUILDER, 'tests', 'docx_check.py'), file, ...args], {encoding: 'utf8', timeout: 300000});
  return {ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '')};
}
// the parts of a stored zip, read by hand (no library): name -> text; every CRC-32 checked against Node's own
function unzip(bytes){
  const b = Buffer.from(bytes), out = new Map();
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end > 0, 'an end-of-directory record');
  const n = b.readUInt16LE(end + 10); let at = b.readUInt32LE(end + 16);
  for (let i = 0; i < n; i++){
    assert.equal(b.readUInt32LE(at), 0x02014b50, 'a directory entry');
    const method = b.readUInt16LE(at + 10), crc = b.readUInt32LE(at + 16), size = b.readUInt32LE(at + 24), nameLen = b.readUInt16LE(at + 28), off = b.readUInt32LE(at + 42);
    const name = b.toString('utf8', at + 46, at + 46 + nameLen);
    assert.equal(method, 0, name + ' is stored');
    assert.equal(b.readUInt32LE(off), 0x04034b50, name + ': a local header');
    const start = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), data = b.subarray(start, start + size);
    assert.equal(zlib.crc32(data), crc, name + ': CRC-32');
    out.set(name, data);
    at += 46 + nameLen + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
const docOf = bytes => unzip(bytes).get('word/document.xml').toString('utf8');
const model = (md, more = []) => ({v: 1, title: 'T', draft: {id: 'main', name: 'Draft'}, sections: [{id: 's1', title: 'One', blocks: [{type: 'markdown', md}, ...more]}], appendices: [], pub: null});

test('the renderer is its own file, inlined into the page beside the export module, and loads in Node with nothing else', () => {
  assert.equal(EXPORT.toDocx, require('../../lib/export.js').toDocx);
  assert.match(read(path.join(BUILDER, 'build.py')), /\/\*__DOCX__\*\/.*docx\.js/);
  const page = read(path.join(BUILDER, 'engine', 'template.html'));
  assert.equal(page.split('/*__DOCX__*/').length, 2, 'one placeholder in the engine');
  assert.ok(page.indexOf('/*__EXPORT__*/') < page.indexOf('/*__DOCX__*/'), 'after the export module');
  const src = read(path.join(BUILDER, 'lib', 'docx.js'));
  assert.ok(!/\b(?:require|import)\s*\(|\bdocument\.(?:get|query|create|body|add)|\bwindow\.|\blocalStorage\b|\bBuffer\b/.test(src), 'no imports, no DOM, no Node-only types');
  const sample = model('A [link](https://example.test/) & <b>text</b>\n\n<!-- table: wide -->\n| a |\n|---|\n| b |\n\n- one');
  assert.ok(src.includes('<!--'), 'the file reads HTML comments, so it holds the mark the page must not');
  const inPage = new Function(src.replace(/<\//g, '<\\/').replace(/<(?=!--|script)/gi, '\\u003c') + '\nreturn RB_DOCX;')();
  assert.deepEqual(Buffer.from(inPage.toDocx(sample)), Buffer.from(DOCX.toDocx(sample)), 'as the page gets it, it is the same code');
  const bytes = EXPORT.toDocx(model('Hello.'));
  assert.ok(bytes instanceof Uint8Array && !Buffer.isBuffer(bytes));
  assert.deepEqual(Buffer.from(EXPORT.toDocx(model('Hello.'))), Buffer.from(bytes), 'the same input gives the same bytes');
});

test('every file build.py inlines into the page\'s script: nothing in it can end or re-open the script, and it is still the same code', {skip: !hasPython && 'Python is not installed'}, () => {
  // build.py's own helper (in_script) on each file it inlines, so the test reads what the page gets
  const names = ['formats.js', 'quote-match.js', 'defang.js', 'export.js', 'docx.js'];
  const build = read(path.join(BUILDER, 'build.py'));
  for (const n of names) assert.ok(build.includes(`in_script(lib("${n}"))`), `${n} goes through the one helper`);
  assert.equal((build.match(/\.replace\("<\/"/g) || []).length, 2, 'the "</" rule is written once, in the helper (the guide, which is Markdown and not script, has its own)');
  const py = 'import sys, json, importlib.util\nfrom pathlib import Path\nroot = Path(sys.argv[1])\nspec = importlib.util.spec_from_file_location("rb_build", root / "build.py"); b = importlib.util.module_from_spec(spec); spec.loader.exec_module(b)\n'
    + 'sys.stdout.write(json.dumps({n: b.in_script((root / "lib" / n).read_text(encoding="utf-8")) for n in sys.argv[2:]} | {"probe": b.in_script(sys.stdin.read())}))';
  const probe = 'a </script> b <!-- c <SCRIPT d <Script> e <!- f < script g <s';
  const r = spawnSync(PY, ['-I', '-c', py, BUILDER, ...names], {encoding: 'utf8', input: probe, maxBuffer: 1 << 26});
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  assert.equal(got.probe, 'a <\\/script> b \\u003c!-- c \\u003cSCRIPT d \\u003cScript> e <!- f < script g <s', 'only the three sequences change');
  assert.equal(JSON.parse(`"${got.probe}"`), probe, 'and in a string, or in JSON, each is the same text as before');
  const loaded = {};
  for (const n of names){
    const src = read(path.join(BUILDER, 'lib', n)), inPage = got[n];
    assert.ok(!/<\/|<!--|<script/i.test(inPage), `${n}: no "</", "<!--" or "<script" is left`);
    assert.equal(inPage.replace(/\\u003c(?=!--|script)/gi, '<').replace(/<\\\//g, '</'), src.replace(/<\\\//g, '</'), `${n}: nothing else is changed`);
    const name = /^const (RB_[A-Z_]+) = /m.exec(src);
    assert.ok(name, `${n}: one RB_ object`);
    assert.doesNotThrow(() => new Function(inPage), `${n}: it compiles as the page gets it`);
    loaded[name[1]] = null;
  }
  // and run as the page runs them: one script, in the page's order
  Object.assign(loaded, new Function(`${names.map(n => got[n]).join('\n')}\nreturn {${Object.keys(loaded).join(', ')}};`)());
  for (const k of Object.keys(loaded)) assert.equal(typeof loaded[k], 'object', k);
  // and they do what the files do: the two that read "<!--" in the text they are given
  const md = '<!-- table: wide -->\n| a | b |\n|---|---|\n| 1 | 2 |\n\nText <!-- kept as text --> here\n\n<!-- a comment line -->\n\n*done*';
  assert.equal(loaded.RB_EXPORT.markdown({}).full(md), EXPORT.markdown({}).full(md));
  assert.ok(loaded.RB_EXPORT.markdown({}).full(md).includes('tbl-wide'), 'the wide-table mark is still read');
  assert.equal(loaded.RB_EXPORT.TABLE_WIDE_MARK, EXPORT.TABLE_WIDE_MARK);
  assert.deepEqual(loaded.RB_DOCX.parseMarkdown(md), DOCX.parseMarkdown(md));
  assert.deepEqual(loaded.RB_DOCX.parseMarkdown(md).map(b => b.t), ['table', 'p', 'p']);
  const m = model(md);
  assert.deepEqual(Buffer.from(loaded.RB_EXPORT.toDocx(m)), Buffer.from(EXPORT.toDocx(m)), 'the page\'s export module with the page\'s Word renderer gives the same file');
  assert.equal(loaded.RB_EXPORT.toHtml(m), EXPORT.toHtml(m));
});

test('the Artex example, by the module alone, is a sound Word file: plain and For publication', {skip: (!fs.existsSync(path.join(EX, 'pack-data.json')) && 'run plugin_build.py first') || (!hasPython && 'Python is not on the PATH')}, () => {
  const data = JSON.parse(read(path.join(EX, 'pack-data.json'))), docs = JSON.parse(read(path.join(EX, 'seed-store.json'))).docs;
  for (const d of docs['meta/drafts'].drafts) for (const pub of [false, true]){
    const input = {pack: data.pack, draft: {id: d.id, name: d.name, sections: docs['drafts/' + d.id].sections}, cards: data.cards, sources: data.sources.map(s => sourceRecord(s)),
      audience: docs['meta/plan'].why.audience, style: data.pack.style};
    const m = EXPORT.exportModel(input, {pub}), bytes = EXPORT.toDocx(m, {lang: 'en-AU'});
    const file = path.join(tmp, `artex-${d.id}${pub ? '.pub' : ''}.docx`);
    fs.writeFileSync(file, bytes);
    const titles = [...m.sections, ...m.appendices].map(s => s.title);
    const r = checkFile(file, '--office', ...titles.flatMap(t => ['--has', t]), ...(pub ? ['--has', m.pub.title] : []));
    assert.ok(r.ok, `${path.basename(file)}: ${r.out}`);
    const xml = docOf(bytes);
    assert.equal((xml.match(/<w:pStyle w:val="Heading1"\/>/g) || []).length, titles.length, 'one Heading 1 for each section and appendix');
    assert.equal(xml.includes('<w:pStyle w:val="Title"/>'), pub, 'the title page only For publication');
    if (process.env.RB_DOCX_KEEP) fs.copyFileSync(file, path.join(process.env.RB_DOCX_KEEP, path.basename(file))); // to open by hand
  }
});

test('the parts of the file, its styles, and what a block of the model becomes', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const m = model('Text with **bold**, *italic*, `code` and [a link](https://example.test/a?b=1&c=2).\n\n- one\n  - nested\n- two\n\n1. first\n2. second\n\n> A quoted line.\n\n```\nfenced <code>\n```', [
    {type: 'heading', level: 3, text: 'A card'}, {type: 'quote', text: 'Word for word, *not* Markdown.', cite: '[src-2024, p. 2]'},
    {type: 'table', md: '| A | B |\n|---|---|\n| 1 | 2 |', caption: 'A caption', wide: false},
    {type: 'image', asset: 'a'.repeat(32), alt: 'A picture', caption: 'Figure 1', src: '/_blob/' + 'a'.repeat(32)}, {type: 'image', asset: 'missing', alt: 'Not supplied', caption: '', src: '/_blob/missing'}]);
  m.pub = {title: 'The report: final', lines: [['Status', 'Final'], ['Handling', 'TLP:CLEAR']], credit: 'By the team'};
  const parts = unzip(EXPORT.toDocx(m, {images: new Map([['a'.repeat(32), new Uint8Array(png)]]), linkLive: () => true}));
  for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'word/media/image1.png']) assert.ok(parts.has(p), p);
  assert.deepEqual(Buffer.from(parts.get('word/media/image1.png')), png, 'the image bytes as given');
  const styles = parts.get('word/styles.xml').toString('utf8');
  for (const [id, name] of [['Title', 'Title'], ['Heading1', 'heading 1'], ['Heading2', 'heading 2'], ['Heading3', 'heading 3'], ['Normal', 'Normal'], ['Quote', 'Quote'], ['ListBullet', 'List Bullet'],
    ['ListNumber', 'List Number'], ['Hyperlink', 'Hyperlink'], ['TableGrid', 'Table Grid'], ['Caption', 'caption']])
    assert.ok(styles.includes(`w:styleId="${id}"><w:name w:val="${name}"/>`), `style ${name}`);
  const xml = parts.get('word/document.xml').toString('utf8'), rels = parts.get('word/_rels/document.xml.rels').toString('utf8');
  const paras = [...xml.matchAll(/<w:p>(?:<w:pPr>(.*?)<\/w:pPr>)?(.*?)<\/w:p>/g)].map(p => ({ppr: p[1] || '', text: [...p[2].matchAll(/<w:t [^>]*>([^<]*)<\/w:t>/g)].map(t => t[1]).join(''), xml: p[2]}));
  const by = style => paras.filter(p => p.ppr.includes(`<w:pStyle w:val="${style}"/>`)).map(p => p.text);
  assert.deepEqual(by('Title'), ['The report: final']);
  assert.deepEqual(paras.slice(1, 4).map(p => p.text), ['Status: Final', 'Handling: TLP:CLEAR', 'By the team'], 'the header block, then the credit line');
  assert.deepEqual(by('Heading1'), ['One']); assert.deepEqual(by('Heading2'), ['A card']);
  assert.deepEqual(by('Quote'), ['A quoted line.', '&quot;Word for word, *not* Markdown.&quot; [src-2024, p. 2]'], 'a card\'s quote is never read as Markdown');
  assert.deepEqual(by('ListBullet'), ['one', 'nested', 'two']); assert.deepEqual(by('ListNumber'), ['first', 'second']);
  assert.ok(paras.find(p => p.text === 'nested').ppr.includes('<w:ilvl w:val="1"/>'), 'a nested item is one level in');
  assert.deepEqual(by('Caption'), ['A caption', 'Figure 1']);
  assert.deepEqual(by('Code'), ['fenced &lt;code&gt;']);
  const first = paras.find(p => p.text.startsWith('Text with'));
  assert.match(first.xml, /<w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">bold<\/w:t>/);
  assert.match(first.xml, /<w:rPr><w:i\/><w:iCs\/><\/w:rPr><w:t xml:space="preserve">italic<\/w:t>/);
  assert.match(first.xml, /<w:rStyle w:val="CodeChar"\/><\/w:rPr><w:t xml:space="preserve">code<\/w:t>/);
  const link = /<w:hyperlink r:id="(rId\d+)" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve">a link<\/w:t>/.exec(first.xml);
  assert.ok(link, first.xml);
  assert.ok(rels.includes(`<Relationship Id="${link[1]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.test/a?b=1&amp;c=2" TargetMode="External"/>`), rels);
  assert.match(xml, /<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"\/>/);
  assert.equal((xml.match(/<w:tc>/g) || []).length, 4);
  assert.equal((xml.match(/<w:drawing>/g) || []).length, 1, 'the image whose bytes were given');
  assert.ok(paras.some(p => p.text === '[Image: Not supplied]'), 'an image with no bytes is named in the text');
  assert.ok(parts.get('[Content_Types].xml').toString('utf8').includes('<Default Extension="png" ContentType="image/png"/>'));
});

test('text is escaped, characters XML does not allow are taken out, and only http(s) links are written', () => {
  const hostile = 'A <w:t>tag</w:t> & "quotes" \u0000\u0001\u000b\u001f￾￿\ud800 lone and 😀 kept.\n\n'
    + '[js](javascript:alert(1)) [data](data:text/html,x) [file](file:///etc/passwd) [rel](/a/b) [mail](mailto:a@b.c) [ok](HTTPS://Example.test/x) <https://auto.test/y> https://bare.test/z.\n\n'
    + '[quote"break](https://example.test/a"b<c>) ![img](https://example.test/x.png)';
  const m = model(hostile, [{type: 'heading', level: 3, text: 'A <b>title</b> &amp; \u0008'}, {type: 'quote', text: ']]> <!-- x --> \u0002', cite: '<c>'}]);
  m.sections[0].title = 'Section <one> & "two"';
  const parts = unzip(EXPORT.toDocx(m, {linkLive: () => true})), xml = parts.get('word/document.xml').toString('utf8'), rels = parts.get('word/_rels/document.xml.rels').toString('utf8'); // every address allowed: what the writer itself refuses
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(xml) && !/[\ud800-\udfff](?![\udc00-\udfff])/.test(xml.replace(/[\ud800-\udbff][\udc00-\udfff]/g, '')), 'no character XML refuses');
  assert.ok(xml.includes('😀 kept.') && xml.includes('A &lt;w:t&gt;tag&lt;/w:t&gt; &amp; &quot;quotes&quot;') && xml.includes('Section &lt;one&gt; &amp; &quot;two&quot;') && xml.includes(']]&gt; &lt;!-- x --&gt;'));
  const targets = [...rels.matchAll(/Target="([^"]*)" TargetMode="External"/g)].map(x => x[1]);
  assert.deepEqual(targets, ['https://example.test/x', 'https://auto.test/y', 'https://bare.test/z', 'https://example.test/a%22b%3Cc%3E'], 'http(s) only, each as the URL parser writes it');
  for (const t of ['js', 'data', 'file', 'rel', 'mail']) assert.ok(xml.includes(`>${t}</w:t>`) || new RegExp(`>[^<]*\\b${t}\\b[^<]*</w:t>`).test(xml), `the text of the refused link stays: ${t}`);
  assert.equal((xml.match(/<w:hyperlink /g) || []).length, 4);
  assert.ok(!/javascript:|data:text|file:\/\/|mailto:/.test(rels));
  for (const u of ['javascript:alert(1)', 'https://', 'http://exa mple.test', 'ftp://a.test', '//a.test', '/a/b', 'https://a.test/' + 'x'.repeat(2100), '', null]) assert.equal(DOCX.safeUrl(u), '', `refused: ${u}`);
  for (const u of ['https://user:pass@a.test/x', 'https://user@a.test/x', 'http://:pass@a.test/', 'https://a.test%2Fpath@evil.test/']) assert.equal(DOCX.safeUrl(u), '', `an address with a user name or password is refused: ${u}`);
  assert.equal(DOCX.safeUrl(' https://a.test '), 'https://a.test/', 'spaces around an address are dropped');
  assert.equal(DOCX.safeUrl('HTTPS://Example.test/a?b=1&c=@d#e'), 'https://example.test/a?b=1&c=@d#e', 'an "@" after the host is part of the path');
  assert.ok(!unzip(EXPORT.toDocx(model('[in](https://user:pw@a.test/x) text'), {linkLive: () => true})).get('word/_rels/document.xml.rels').toString('utf8').includes('a.test'), 'and no hyperlink is written for it');
  assert.equal(DOCX.cleanText('a\u0000b\tc\nd\ud83d'), 'ab\tc\nd');
  if (hasPython){ const f = path.join(tmp, 'hostile.docx'); fs.writeFileSync(f, EXPORT.toDocx(m)); const r = checkFile(f); assert.ok(r.ok, r.out); }
});

test('a hyperlink is made only to a Source: any other link is its text and its address, an indicator is a plain monospaced run, and with no rule given the file holds no hyperlink', () => {
  const input = {pack: {title: 'Demo'}, draft: {id: 'd', name: 'Draft', sections: [{id: 's1', title: 'Beacons to 203.0.113.9', elements: [{uid: 'n1', kind: 'note',
    text: 'See [the advisory](https://vendor-a.test/adv) and [the panel](https://evil.example.com/gate.php), also https://evil.example.com/two and <https://vendor-a.test/adv>; mail ops@evil.example.com, hash d41d8cd98f00b204e9800998ecf8427e, file report.pdf.'}]}]},
    cards: [], sources: [{key: 'vendora-adv-2026', title: 'Advisory', url: 'https://vendor-a.test/adv'}]};
  const m = EXPORT.exportModel(input, {pub: false});
  const relsOf = parts => [...parts.get('word/_rels/document.xml.rels').toString('utf8').matchAll(/Target="([^"]*)" TargetMode="External"/g)].map(x => x[1]);
  const textOf = xml => [...xml.matchAll(/<w:t [^>]*>([^<]*)<\/w:t>/g)].map(t => t[1]).join('');
  const mono = xml => [...xml.matchAll(/<w:r><w:rPr><w:rStyle w:val="CodeChar"\/><\/w:rPr><w:t [^>]*>([^<]*)<\/w:t><\/w:r>/g)].map(t => t[1]);
  for (const [opts, how] of [[{input}, 'input'], [{linkLive: u => EXPORT.linkLive(u, input)}, 'linkLive']]){
    const parts = unzip(EXPORT.toDocx(m, opts)), xml = parts.get('word/document.xml').toString('utf8');
    assert.deepEqual(relsOf(parts), ['https://vendor-a.test/adv'], `${how}: the one external address in the file is the Source's`);
    assert.equal((xml.match(/<w:hyperlink /g) || []).length, 2, `${how}: the Source's link, written twice, is a hyperlink each time`);
    assert.match(xml, /<w:hyperlink r:id="rId\d+" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve">the advisory<\/w:t>/);
    assert.ok(textOf(xml).includes('See the advisory and the panel (https://evil.example.com/gate.php), also https://evil.example.com/two and https://vendor-a.test/adv; mail ops@evil.example.com'), `${how}: a link that is not to a Source is "text (url)", and a bare address is itself: ${textOf(xml)}`);
    assert.deepEqual(mono(xml), ['203.0.113.9', 'https://evil.example.com/gate.php', 'https://evil.example.com/two', 'ops@evil.example.com', 'd41d8cd98f00b204e9800998ecf8427e'], `${how}: each indicator is a plain monospaced run, in the title too; a file name and a Source's address are not`);
    assert.ok(!/<w:hyperlink [^>]*>(?:(?!<\/w:hyperlink>).)*evil/.test(xml), `${how}: no indicator inside a hyperlink`);
    if (hasPython){ const f = path.join(tmp, `links-${how}.docx`); fs.writeFileSync(f, EXPORT.toDocx(m, opts)); const r = checkFile(f); assert.ok(r.ok, r.out); }
  }
  // the safe default, as toHtml's: with neither option no hyperlink is written, to a Source or to anything else
  for (const bytes of [EXPORT.toDocx(m), EXPORT.toDocx(m, {}), DOCX.toDocx(m), EXPORT.toDocx(m, {linkLive: 'yes'}), EXPORT.toDocx(m, {linkLive: () => { throw new Error('no'); }})].slice(0, 4)){
    const parts = unzip(bytes), xml = parts.get('word/document.xml').toString('utf8');
    assert.deepEqual(relsOf(parts), []); assert.ok(!xml.includes('<w:hyperlink'));
    assert.ok(textOf(xml).includes('See the advisory (https://vendor-a.test/adv) and the panel (https://evil.example.com/gate.php)'), textOf(xml));
  }
  assert.deepEqual(relsOf(unzip(DOCX.toDocx(m, {linkLive: () => { throw new Error('no'); }}))), [], 'a rule that throws allows nothing');
  // defanged by the model before the renderer runs: the Word file holds the defanged text and nothing live
  const d = EXPORT.exportModel({...input, draft: {...input.draft, opts: undefined}}, {pub: true}), dx = docOf(EXPORT.toDocx(d, {input}));
  assert.ok(textOf(dx).includes('the panel (hxxps://evil.example[.]com/gate.php)') && textOf(dx).includes('ops[@]evil.example[.]com') && textOf(dx).includes('Beacons to 203.0.113[.]9'), textOf(dx));
  assert.ok(!/https:\/\/evil\.example\.com|203\.0\.113\.9|ops@evil/.test(dx), 'nothing live but the Source');
  assert.ok(mono(dx).includes('hxxps://evil.example[.]com/gate.php') && mono(dx).includes('203.0.113[.]9'), 'a defanged indicator is monospaced too');
});

test('the Markdown parser: blocks and marks as a neutral tree', () => {
  const t = DOCX.parseMarkdown('# One\n\n### Three ###\n\nA para\non two lines.  \nA hard break.\n\n* a\n* b\n\n3. c\n   more of c\n\n   a second paragraph\n4. d\n\n- [x] done\n- [ ] open\n\n> quoted\n> > deeper\n\n~~~py\nx = 1\n~~~\n\n---\n\n<!-- table: wide -->\n| L | C | R |\n|:--|:-:|--:|\n| a \\| b | **c** |\n\nNot | a table');
  assert.deepEqual(t.map(b => b.t), ['h', 'h', 'p', 'list', 'list', 'list', 'quote', 'code', 'hr', 'table', 'p']);
  assert.deepEqual([t[0].level, t[1].level, DOCX.plainText(t[1].c)], [1, 3, 'Three']);
  assert.deepEqual(t[2].c.map(n => n.t), ['text', 'br', 'text']);
  assert.deepEqual([t[4].ordered, t[4].start, t[4].items.length, t[4].items[0].blocks.map(b => b.t)], [true, 3, 2, ['p', 'p']]);
  assert.deepEqual(t[5].items.map(i => i.task), [true, false]);
  assert.deepEqual([t[6].blocks.map(b => b.t), t[7].lang, t[7].text], [['p', 'quote'], 'py', 'x = 1']);
  assert.deepEqual([t[9].align, t[9].head.length, t[9].rows[0].map(c => DOCX.plainText(c))], [['left', 'center', 'right'], 3, ['a | b', 'c']]);
  const inline = s => JSON.stringify(DOCX.parseInline(s));
  assert.equal(inline('a ***b*** ~~c~~ `` d ` e `` \\*f\\*'), JSON.stringify([{t: 'text', text: 'a '}, {t: 'strong', c: [{t: 'em', c: [{t: 'text', text: 'b'}]}]}, {t: 'text', text: ' '},
    {t: 'del', c: [{t: 'text', text: 'c'}]}, {t: 'text', text: ' '}, {t: 'code', text: 'd ` e'}, {t: 'text', text: ' *f*'}]));
  assert.equal(inline('snake_case_name and 2 * 3 * 4'), JSON.stringify([{t: 'text', text: 'snake_case_name and 2 * 3 * 4'}]), 'marks inside words and loose stars are text');
  assert.equal(inline('[t *x*](https://a.test/(b) "title")'), JSON.stringify([{t: 'link', href: 'https://a.test/(b)', c: [{t: 'text', text: 't '}, {t: 'em', c: [{t: 'text', text: 'x'}]}]}]));
  assert.equal(inline('see https://a.test/b).'), JSON.stringify([{t: 'text', text: 'see '}, {t: 'link', href: 'https://a.test/b', c: [{t: 'text', text: 'https://a.test/b'}]}, {t: 'text', text: ').'}]));
  // deep nesting reads as text past the limit, and a wide table shares its last column
  assert.ok(EXPORT.toDocx(model('>'.repeat(200) + ' deep\n\n' + Array.from({length: 60}, (_, i) => ' '.repeat(i * 2) + '- item').join('\n') + '\n\n|' + ' c |'.repeat(200) + '\n|' + '-|'.repeat(200))).length > 0);
  assert.equal((docOf(EXPORT.toDocx(model('|' + ' c |'.repeat(200) + '\n|' + '-|'.repeat(200) + '\n|' + ' d |'.repeat(200)))).match(/<w:gridCol /g) || []).length, 63);
});

// what a line of Markdown is, mark by mark: [[text, 'b i code link:<address>'], ...], runs with the same marks joined
const joinRuns = runs => runs.reduce((out, [t, m]) => { if (!t) return out; const last = out[out.length - 1]; if (last && last[1] === m) last[0] += t; else out.push([t, m]); return out; }, []);
function wordRuns(nodes, marks = []){
  const tag = extra => [...marks, ...extra].sort().join(' ');
  return nodes.flatMap(n => n.t === 'text' ? [[n.text, tag([])]] : n.t === 'code' ? [[n.text, tag(['code'])]] : n.t === 'strong' ? wordRuns(n.c, [...marks, 'b']) : n.t === 'em' ? wordRuns(n.c, [...marks, 'i'])
    : n.t === 'link' ? wordRuns(n.c, [...marks, 'link:' + DOCX.safeUrl(n.href)]) : [[`<${n.t}>`, tag([])]]);
}
function pageRuns(html){ // the same, read from what the page's converter (RB_EXPORT.markdown) writes
  const un = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), marks = [], out = [];
  for (const part of html.split(/(<[^>]+>)/)){
    if (!part) continue;
    const m = /^<(\/?)(strong|em|code|a)\b(?:[^>]*?\bhref="([^"]*)")?[^>]*>$/.exec(part);
    if (!m){ assert.ok(!part.startsWith('<'), `a tag the test does not know: ${part}`); out.push([un(part), [...marks].sort().join(' ')]); continue; }
    const name = {strong: 'b', em: 'i', code: 'code', a: 'link:'}[m[2]];
    if (m[1]) marks.splice(marks.findLastIndex(x => x.startsWith(name)), 1); else marks.push(m[2] === 'a' ? 'link:' + new URL(un(m[3])).href : name);
  }
  return out;
}

test('emphasis that holds strong written with the same character', () => {
  const tree = s => JSON.stringify(DOCX.parseInline(s)), T = text => ({t: 'text', text}), EM = (...c) => ({t: 'em', c}), ST = (...c) => ({t: 'strong', c});
  assert.equal(tree('*see **Table 1** below*'), JSON.stringify([EM(T('see '), ST(T('Table 1')), T(' below'))]));
  assert.equal(tree('***a** b*'), JSON.stringify([EM(ST(T('a')), T(' b'))]));
  assert.equal(tree('*a **b***'), JSON.stringify([EM(T('a '), ST(T('b')))]), 'a longer run closes a shorter one at the end');
  assert.equal(tree('***a* b**'), JSON.stringify([ST(EM(T('a')), T(' b'))]));
  assert.equal(tree('**a *b***'), JSON.stringify([ST(T('a '), EM(T('b')))]));
  assert.equal(tree('_see __Table 1__ below_'), JSON.stringify([EM(T('see '), ST(T('Table 1')), T(' below'))]));
  assert.equal(tree('*a **b** c **d** e* f'), JSON.stringify([EM(T('a '), ST(T('b')), T(' c '), ST(T('d')), T(' e')), T(' f')]));
  assert.equal(tree('***both***'), JSON.stringify([ST(EM(T('both')))]));
  for (const s of ['*see **Table 1** below*', '***a** b*', '*a **b***', '***a* b**', '_see __Table 1__ below_'])
    assert.ok(!/[*_]/.test(DOCX.plainText(DOCX.parseInline(s))), `no stray mark is left in: ${s}`);
  const xml = docOf(EXPORT.toDocx(model('*see **Table 1** below*')));
  assert.ok(!xml.includes('*') && /<w:rPr><w:b\/><w:bCs\/><w:i\/><w:iCs\/><\/w:rPr><w:t xml:space="preserve">Table 1<\/w:t>/.test(xml), 'in the file: bold and italic, no asterisk');
});

test('one line of Markdown has the same bold, italic, code and link spans in the Word file as on the page', () => {
  const page = EXPORT.markdown({});
  const cases = ['plain text, nothing else', '**bold** and *italic* and `code`', '*see **Table 1** below*', '*a **b***', 'a **bold with *italic* inside** b', 'x **a *b* c** y *d* z',
    '**a** *b* **c**', '*one* and *two*.', '(*in brackets*), then *last*', '2 * 3 * 4 and a * lone star', '**bold** then a * lone star', '`a` **b `c` d**', '*italic with `code` inside*',
    '[a link](https://example.test/a) and [**bold** link](https://example.test/b)', '[*italic link*](https://example.test/c?d=1&e=2)', '**bold with [a link](https://example.test/d) inside**',
    'A <b>tag</b> & "quotes" stay text', '**unclosed and *unclosed', '**Status:** Final *draft*', 'a \\ b and c\\d'];
  for (const s of cases) assert.deepEqual(joinRuns(wordRuns(DOCX.parseInline(s))), joinRuns(pageRuns(page.inl(s))), s);
});

test('a line of dashes under a paragraph is a rule, as on the page; a line of equals signs is text', () => {
  const page = EXPORT.markdown({});
  const shape = t => t.map(b => b.t === 'p' ? 'p:' + DOCX.plainText(b.c) : b.t);
  const pageShape = html => [...html.matchAll(/<p>(.*?)<\/p>|<(hr)>/g)].map(m => m[2] || 'p:' + m[1]);
  for (const [md, want] of [['Intro line\n---\nNext', ['p:Intro line', 'hr', 'p:Next']], ['Intro line\n-----\nNext', ['p:Intro line', 'hr', 'p:Next']], ['Intro line\n\n---\n\nNext', ['p:Intro line', 'hr', 'p:Next']],
    ['Intro line\n===\nNext', ['p:Intro line === Next']], ['Title\n===', ['p:Title ===']], ['---', ['hr']]]){
    assert.deepEqual(shape(DOCX.parseMarkdown(md)), want, JSON.stringify(md));
    assert.deepEqual(pageShape(page.full(md)), want, `the page: ${JSON.stringify(md)}`);
  }
  const xml = docOf(EXPORT.toDocx(model('Intro line\n---\nNext')));
  assert.ok(xml.includes('<w:pBdr><w:bottom ') && !xml.includes('---'), 'in the file: a rule, not three dashes');
});

test('a stored image is named by its bare id or by /_blob/<id>, and by nothing else', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), id = 'c'.repeat(32), images = new Map([[id, new Uint8Array(png)]]);
  const shown = md => (docOf(EXPORT.toDocx(model(md), {images})).match(/<w:drawing>/g) || []).length;
  assert.equal(shown(`![a](/_blob/${id})`), 1);
  for (const src of [`https://evil.test/_blob/${id}`, `https://evil.test/${id}`, `//evil.test/_blob/${id}`, `x/_blob/${id}`, `/other/${id}`, `/_blob/x/${id}`, `/_blob/${id}/`, `/_blob/${id}?x`, `../${id}`])
    assert.equal(shown(`![a](${src})`), 0, `not a stored image: ${src}`);
  const block = asset => (docOf(EXPORT.toDocx({sections: [{id: 's', title: 'S', blocks: [{type: 'image', asset, alt: 'A'}]}], appendices: []}, {images})).match(/<w:drawing>/g) || []).length;
  assert.deepEqual([block(id), block('/_blob/' + id), block('https://evil.test/' + id), block('constructor'), block(undefined)], [1, 1, 0, 0, 0]);
});

test('a model that is not a model still gives a file', () => {
  for (const m of [null, undefined, {}, {sections: [{}], appendices: [{title: 5, blocks: [{type: 'markdown'}, {type: 'nope'}, null, {type: 'image'}, {type: 'table'}, {type: 'quote'}, {type: 'heading'}]}], pub: {lines: 'x'}}, 'text', 7]){
    const parts = unzip(EXPORT.toDocx(m, {images: 'no'}));
    assert.ok(parts.get('word/document.xml').toString('utf8').endsWith('</w:body></w:document>'));
  }
});

test('1 MB of hostile text is written in bounded time', () => {
  const N = 1 << 20, rep = (s, n = N) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const ticks = Array.from({length: 1500}, (_, i) => '`'.repeat(i + 1) + 'x').join('').slice(0, N);
  const cases = {
    'spaces inside a line': 'a' + ' '.repeat(N) + 'b', 'spaces in a heading': '# ' + ' '.repeat(N) + 'x', 'tabs in a heading': '#\t' + '\t '.repeat(N / 2) + 'x #',
    'spaces after a fence': '```' + ' '.repeat(N) + '`', 'spaces before a table rule': '| a |\n' + ' '.repeat(N) + '|x', 'a table rule that is not one': '| a |\n|' + ' -'.repeat(N / 2) + 'x',
    'open brackets': rep('['), 'nested brackets': '['.repeat(N / 2) + ']'.repeat(N / 2), 'links cut short': rep('[a]('), 'angle addresses': rep('[a](<'), 'angle addresses, closed late': rep('[a](<') + '>',
    'titles never closed': rep('[a](b "'), 'titles closed late': rep('[a](b \'') + '\')', 'nested parentheses': rep('[a](('), 'images cut short': rep('!['),
    'stars': rep('*a '), 'stars that close late': rep('*a') + rep(' a*'), 'one star then pairs': rep('*a **b** '), 'one star then pairs never closed': rep('*a **b '), 'pairs that close one star': rep('*a **b*** '),
    'three stars': rep('***a '), 'three stars, one around two': rep('***a** b* '), 'three stars, two around one': rep('***a* b** '), 'three stars closed late': rep('***a ') + rep(' a*'), 'underscores in pairs': rep('_a __b__ '), 'one star and pairs that close late': rep('*a **b') + rep('** c*'), 'pairs inside one star': '*' + rep('**a b ') + '*', 'underscores': rep('_a_ '), 'tildes': rep('~~a~'), 'backticks': rep('`a'), 'backtick runs of every length': ticks, 'a star then backtick runs': '*a ' + ticks,
    'addresses ending in brackets': rep('https://e.test/' + ')'.repeat(2080) + ' '), 'addresses': rep('http://a.b '), 'angle brackets': rep('<'), 'backslashes': rep('\\'), 'short lines': rep('a\n'), 'hard breaks': rep('a  \n'),
    'quote marks': rep('> '), 'deep quotes': rep('>'.repeat(40) + ' a\n'), 'list items': rep('- a\n'), 'deep lists': Array.from({length: 1000}, (_, i) => ' '.repeat(i * 2) + '- a').join('\n'),
    'blank lines under an item': '- a\n' + rep('\n') + 'b', 'rules': rep('- '), 'a rule that is not one': '-' + ' '.repeat(N) + 'x', 'table rows': '|a|\n|-|\n' + rep('|a|\n'), 'one wide row': rep('|a'),
    'a comment never closed': '<!--' + rep('-->x'), 'hashes': rep('#'), 'characters XML refuses': rep('\u0000￾\ud800'), 'characters XML escapes': rep('&<>"'),
    'many links': Array.from({length: 60000}, (_, i) => `[a](https://e.test/${i})`).join(' '), 'fences': rep('```\n'),
    'a mix': rep('*[a](b) `c` **d** _e_ ~~f~~ <br> https://x.y/z. \\* \n> - 1. q\n\n|a|b|\n|-|-|\n'),
  };
  const LIMIT = Number(process.env.RB_DOCX_LIMIT_MS) || 10000; // linear work takes well under a second here; anything that backtracks takes minutes
  for (const [name, md] of Object.entries(cases)){
    assert.ok(md.length >= N / 2, name);
    const t = Date.now();
    const bytes = EXPORT.toDocx({sections: [{id: 's', title: md.slice(0, 2000), blocks: [{type: 'markdown', md}]}], appendices: [], pub: null});
    const ms = Date.now() - t;
    assert.ok(bytes.length > 1000, name);
    assert.ok(ms < LIMIT, `${name}: ${ms} ms`);
  }
  // the other places text is read: a table block with its caption, a quote, an image's alt and caption
  const t = Date.now();
  for (const md of [cases['a mix'], cases['spaces inside a line'], cases['nested brackets']])
    EXPORT.toDocx({sections: [{id: 's', title: 't', blocks: [{type: 'table', md, caption: md}, {type: 'quote', text: md, cite: md}, {type: 'image', asset: md, alt: md, caption: md}, {type: 'heading', level: 3, text: md}]}], appendices: [], pub: {title: md, lines: [[md, md]], credit: md}});
  assert.ok(Date.now() - t < 3 * LIMIT, `the other blocks: ${Date.now() - t} ms`);
});
