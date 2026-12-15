// The HTML renderer of the shared export module (lib/export.js toHtml) with no browser: the HTML export of a draft says
// what its Markdown export says, the file stands alone (no script, nothing loaded), every word of the model is escaped,
// the Markdown converter keeps its safety rules on hostile text and stays quick on a megabyte of it, and the server
// lets a page save an .html export.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sourceRecord, EXPORT} from '../lib/export-input.js';
import {exportName, EXPORT_TYPES} from '../lib/ops-export.js';

const BUILDER = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const EX = path.join(BUILDER, 'plugin', 'skills', 'open-example', 'assets', 'artex-example');
const read = f => fs.readFileSync(f, 'utf8');
const HEX = '0123456789abcdef0123456789abcdef', PNG = 'data:image/png;base64,iVBORw0KGgo=';

// What a reader sees, from either format: the headings (level and text) and the text of everything else, with the
// formatting marks taken off. Two exports that say the same thing give the same list.
const entities = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"}[e]));
const flat = s => s.replace(/\s+/g, ' ').trim();
function htmlText(html){
  const body = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
  const heads = [...body.matchAll(/<h([1-6])>([^]*?)<\/h\1>/g)].map(m => `h${m[1]} ${flat(entities(m[2].replace(/<[^>]+>/g, '')))}`);
  return {heads, text: flat(entities(body.replace(/<[^>]+>/g, ' ')))};
}
function mdText(md){
  const heads = [...md.matchAll(/^(#{1,6}) (.*)$/gm)].map(m => `h${m[1].length} ${flat(m[2].replace(/\*\*|`/g, ''))}`);
  const text = md.split('\n').filter(l => l.trim() !== EXPORT.TABLE_WIDE_MARK && (!/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l) || !l.includes('-'))) // a table's separator row and the wide marker are layout
    .map(l => /^#{1,6} /.test(l) ? l.replace(/^#{1,6} /, '') : l.replace(/^>\s?/, '').replace(/^\s*(?:[-*]|\d+\.) /, '').replace(/(?<!\\)\|/g, ' ').replace(/\\\|/g, '|'))
    .join(' ').replace(/!?\[([^\]]*)\]\((?:https?:[^)\s]+|\/_blob\/[0-9a-f]{32})\)/g, '$1').replace(/\*\*|`/g, '').replace(/(^|[\s(])\*([^\s*][^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1$2');
  return {heads, text: flat(text)};
}
const words = s => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); // the words alone: list bullets, table bars and emphasis marks are layout

const input = (sections, more = {}) => ({pack: {title: 'Fixture report'}, draft: {id: 'main', name: 'Draft 1', sections}, cards: [], sources: [], ...more});
const render = (inp, pub, opts) => EXPORT.toHtml(EXPORT.exportModel(inp, {pub}), opts);

test('the Artex example: the HTML export has the headings and the text of the Markdown export, plain and For publication', {skip: !fs.existsSync(path.join(EX, 'pack-data.json')) && 'run plugin_build.py first'}, () => {
  const data = JSON.parse(read(path.join(EX, 'pack-data.json'))), docs = JSON.parse(read(path.join(EX, 'seed-store.json'))).docs;
  for (const d of docs['meta/drafts'].drafts) for (const pub of [false, true]){
    const model = EXPORT.exportModel({pack: data.pack, draft: {id: d.id, name: d.name, sections: docs['drafts/' + d.id].sections}, cards: data.cards,
      sources: data.sources.map(s => sourceRecord(s)), audience: docs['meta/plan'].why.audience, style: data.pack.style}, {pub});
    const h = htmlText(EXPORT.toHtml(model)), m = mdText(EXPORT.toMarkdown(model));
    assert.ok(m.heads.length > 3, 'the fixture has headings');
    assert.deepEqual(h.heads, m.heads, `${d.id} ${pub ? 'pub' : 'plain'}: the same headings, in order, at the same levels`);
    const hw = words(h.text), mw = words(m.text), at = [...hw].findIndex((c, i) => c !== mw[i]);
    assert.ok(hw === mw, `${d.id} ${pub ? 'pub' : 'plain'}: the same words, in order (first difference: "${hw.slice(Math.max(0, at - 60), at + 60)}" against "${mw.slice(Math.max(0, at - 60), at + 60)}")`);
  }
});

test('a fixture draft with every block type: same headings and paragraph text as its Markdown export', () => {
  const cards = [{id: 'F-01', type: 'finding', title: 'Edge devices first', quote: 'The actor came in through the edge.\nThen it moved.', source: 'Vendor A advisory', loc: 'p. 2', cites: [{key: 'vendora-adv-2026', loc: 'p. 2'}]}];
  const sections = [{id: 's1', title: 'Findings & <context>', elements: [
    {uid: 'n1', kind: 'note', text: 'A paragraph with **bold**, *emphasis*, `code` and a [link](https://example.test/a?b=1&c=2).\n\n- one\n- two\n  1. nested\n\n> a quoted line'},
    {uid: 'c1', kind: 'card', ref: 'F-01', text: 'What the card adds.', details: true},
    {uid: 't1', kind: 'table', md: '| Name | Count |\n|:--|--:|\n| a \\| b | 2 |\n| c | 3 |', caption: 'Counts by name', wide: true},
    {uid: 'i1', kind: 'image', asset: HEX, alt: 'A diagram', caption: 'Figure 1'},
    {uid: 'v1', kind: 'visual', title: 'never exported'}]},
  {id: 's2', title: 'Second part', elements: [{uid: 'n2', kind: 'note', text: 'Closing words.'}]}];
  for (const pub of [false, true]){
    const model = EXPORT.exportModel(input(sections, {cards, sources: [{key: 'vendora-adv-2026', publisher: 'Vendor A', title: 'Advisory', date: '2026', url: 'https://vendor-a.test/adv'}]}), {pub});
    const html = EXPORT.toHtml(model, {images: {[HEX]: PNG}, linkLive: () => true}), h = htmlText(html), m = mdText(EXPORT.toMarkdown(model)); // every link allowed, so the plain export keeps the link it wrote (for publication it is defanged, in both formats)
    assert.deepEqual(h.heads, m.heads);
    assert.equal(words(h.text), words(m.text.replace('A diagram', ''))); // an image's alt text is an attribute in HTML
    assert.match(html, /<blockquote class="rb-quote"><p>&quot;The actor came in through the edge\.<\/p><p>Then it moved\.&quot;<\/p>/, 'the quote, word for word');
    assert.match(html, new RegExp(`<figure class="rb-fig"><img src="${PNG.replace(/[+/]/g, '\\$&')}" alt="A diagram"><figcaption>Figure 1</figcaption></figure>`));
    assert.match(html, /<figure class="rb-table rb-wide"><div class="tbl-wrap md-tbl tbl-wide"><table><thead><tr><th>Name<\/th><th style="text-align:right">Count<\/th>/);
    assert.match(html, /<td>a \| b<\/td>/);
    assert.match(html, /<h2>Findings &amp; &lt;context&gt;<\/h2>/);
    assert.ok(!html.includes('never exported'));
    assert.equal(/<h1>/.test(html), pub, 'the title heads the publication export only');
  }
});

test('the file stands alone: styles inline, no script, nothing loaded, and a print stylesheet', () => {
  const inp = input([{id: 's1', title: 'One', elements: [{uid: 'n1', kind: 'note', text: 'See [the site](https://example.test/x), [another](https://other.test/y) and https://example.test/bare.'}]},
    {id: 's2', title: 'Two', elements: [{uid: 'i1', kind: 'image', asset: HEX, alt: 'Pic', caption: ''}]}], {sources: [{key: 'site-2026', title: 'The site', url: 'https://example.test/x'}], settings: {defang: false}});
  const html = render(inp, true, {input: inp});
  assert.ok(!/href=/.test(render(inp, true)), 'told nothing about the sources, the file holds no link at all');
  assert.ok(html.startsWith('<!DOCTYPE html>\n<html lang="en">'));
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">/);
  assert.ok(!/<script|<link|<iframe|<object|<embed|<form|<base|@import|url\(|\bon[a-z]+\s*=/i.test(html), 'no script, no loaded resource, no event handler');
  const urls = [...html.matchAll(/(?:src|href)="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(urls, ['https://example.test/x'], 'the only address in an attribute is the link the author wrote to a Source');
  assert.match(html, /another \(<span class="rb-ioc">https:\/\/other\.test\/y<\/span>\) and <span class="rb-ioc">https:\/\/example\.test\/bare<\/span>\./, 'any other address is plain monospaced text, never a link');
  assert.match(html, /@media print\{/);
  assert.match(html, /\.rb-part\+\.rb-part\{break-before:page/, 'each part after the first starts a page');
  assert.match(html, /a\[href\]:not\(\.rb-same\)::after\{content:" \(" attr\(href\) "\)"/, 'a link prints its address after its text');
  assert.match(html, /@page\{margin:/);
  assert.ok(!/@page\{[^}]*size:/.test(html), 'no page size is forced: A4 or Letter is the print dialog\'s choice');
  assert.match(html, /<span class="rb-missing">\[Image not included: Pic\]<\/span>/, 'an image the host could not read is left out, with a note');
  assert.ok(!html.includes('/_blob/'), 'no stored-image address in the file');
  const cited = render(input([{id: 's1', title: 'One', elements: [{uid: 'c1', kind: 'card', ref: 'F-01', text: '', details: true}]}], {pack: {title: 'T', quoteCite: 'card'}, cards: [{id: 'F-01', type: 'finding', title: 'A card', quote: 'Said **so**.', citation: '[vendor-adv, p. 2] <b>'}]}));
  assert.match(cited, /<blockquote class="rb-quote"><p>&quot;Said \*\*so\*\*\.&quot;<\/p><footer>\[vendor-adv, p\. 2\] &lt;b&gt;<\/footer><\/blockquote>/, 'a quote is word for word (no Markdown is read in it), with its citation under it');
});

test('images: only a data: URL of an image type goes in; anything else is left out', () => {
  const sections = [{id: 's1', title: 'One', elements: [{uid: 'i1', kind: 'image', asset: HEX, alt: 'x" onerror="alert(1)', caption: 'Cap'}, {uid: 'n1', kind: 'note', text: `Inline ![in "text"](/_blob/${HEX}) here.`}]}];
  const model = EXPORT.exportModel(input(sections));
  assert.deepEqual(EXPORT.htmlAssets(model), [HEX]);
  for (const bad of ['javascript:alert(1)', 'https://example.test/a.png', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/png;base64,AAAA" onerror="x', `/_blob/${HEX}`, 7, null]){
    const html = EXPORT.toHtml(model, {images: new Map([[HEX, bad]])});
    assert.ok(!/<img/.test(html), `no <img> for ${bad}`);
    assert.equal(html.split('rb-missing">[Image not included').length, 3);
  }
  const html = EXPORT.toHtml(model, {images: id => id === HEX ? PNG : ''});
  assert.equal(html.split(`<img src="${PNG}"`).length, 3, 'the block image and the inline one');
  assert.match(html, /alt="x&quot; onerror=&quot;alert\(1\)"/);
  assert.match(html, /alt="in &quot;text&quot;"/);
});

test('hostile text in every field of the model comes out as text', () => {
  const X = '<script>alert(1)</script><img src=x onerror=alert(1)>"\'&</style></title>';
  const cards = [{id: 'F-01', type: 'finding', title: X, quote: X, source: X, loc: X, facts: [[X, X]], detail: X, cites: [{key: 'k' + 'e'.repeat(5), loc: 'p. 1'}]}];
  const sections = [{id: X, title: X, elements: [{uid: X, kind: 'note', text: X + `\n\n[${X}](https://e.test/"onmouseover="alert(1))\n\n[x](javascript:alert(1)) ![y](https://e.test/p.png) ![z](/_blob/../../etc)\n\n# ${X}\n\n- ${X}\n\n> ${X}`},
    {uid: 'c1', kind: 'card', ref: 'F-01', text: X, details: true, detailsText: X},
    {uid: 't1', kind: 'table', md: `| ${X} | b |\n|---|---|\n| ${X} | ${X} |`, caption: X, wide: true},
    {uid: 'i1', kind: 'image', asset: X, alt: X, caption: X}, {uid: 'i2', kind: 'image', asset: HEX, alt: X, caption: X}]}];
  const inp = input(sections, {pack: {title: X, quoteCite: 'card'}, cards, sources: [{key: 'keeeee', publisher: X, title: X, date: X, url: 'javascript:alert(1)', accessed: X}],
    settings: {status: 'Final', marking: X + '\\"}body{display:none}@import "https://e.test/a.css";', asOf: '2026-12-14', credit: X, suffix: X}, audience: X});
  for (const pub of [false, true]){
    const html = EXPORT.toHtml(EXPORT.exportModel(inp, {pub}), {images: {[HEX]: PNG}, lang: 'en"><script>'});
    const body = html.slice(html.indexOf('<body>'));
    const tags = new Set([...body.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map(m => m[1]));
    for (const t of tags) assert.ok(['body', 'main', 'header', 'section', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'strong', 'em', 'code', 'a', 'ul', 'ol', 'li', 'span', 'hr', 'blockquote', 'footer', 'figure', 'figcaption', 'img', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'html'].includes(t), `unexpected tag <${t}>`);
    for (const m of body.matchAll(/<([a-z0-9]+)((?:\s+[a-z-]+="[^"<>]*")*)\s*>/g)) for (const a of m[2].matchAll(/\s([a-z-]+)="([^"]*)"/g)){
      assert.ok(['class', 'href', 'rel', 'src', 'alt', 'style', 'aria-hidden'].includes(a[1]), `unexpected attribute ${a[1]}`);
      if (a[1] === 'href') assert.match(a[2], /^https?:/);
      if (a[1] === 'src') assert.match(a[2], /^data:image\//);
      if (a[1] === 'style') assert.match(a[2], /^text-align:(?:center|right)$/);
    }
    assert.equal(body.replace(/<\/?[a-z0-9]+(?:\s+[a-z-]+="[^"<>]*")*\s*>/g, '').includes('<'), false, 'every "<" left in the body opens one of the tags above, whole');
    assert.equal((html.match(/<style>/g) || []).length, 1); assert.equal((html.match(/<\/style>/g) || []).length, 1); assert.equal((html.match(/<\/title>/g) || []).length, 1);
    assert.ok(html.startsWith('<!DOCTYPE html>\n<html lang="en">'), 'a language that is not a language tag is not used');
    const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    assert.ok(!/@import|display:none\}@|url\(/.test(css.replace(/content:"[^"]*"/g, '')), 'the handling mark cannot leave its CSS string');
    if (pub) assert.match(css, /@top-right\{content:"[A-Za-z0-9 \\]*";/, 'the handling mark in the page head is a CSS string of escapes');
  }
});

test('the Markdown converter: an image is finished before links are read, so no Markdown is read inside its attributes', () => {
  const md = EXPORT.markdown();
  // the old order (images, then links over the result) let a link start inside the alt text and close the attribute
  const out = md.inl(`![x [y](/_blob/${HEX}) z](http://e.test/onerror=location=name//)`);
  assert.equal(out, `<img src="/_blob/${HEX}" alt="x [y" loading="lazy"> z](http://e.test/onerror=location=name//)`);
  assert.equal(md.inl(`[![alt](/_blob/${HEX})](https://e.test/a)`), `<a href="https://e.test/a" target="_blank" rel="noopener"><img src="/_blob/${HEX}" alt="alt" loading="lazy"></a>`, 'a linked image still works');
  assert.equal(md.inl(`![a *b* c](/_blob/${HEX})`), `<img src="/_blob/${HEX}" alt="a *b* c" loading="lazy">`);
  assert.equal(md.inl('<i:0> [a](http://x.test) &lt;i:0&gt;'), '&lt;i:0&gt; <a href="http://x.test" target="_blank" rel="noopener">a</a> &amp;lt;i:0&amp;gt;', 'the stand-in for a held image cannot be typed');
  assert.equal(md.inl('[a](javascript:alert(1)) [b](data:text/html,x) [c](//e.test) ![d](http://e.test/p.png)'), '[a](javascript:alert(1)) [b](data:text/html,x) [c](//e.test) !<a href="http://e.test/p.png" target="_blank" rel="noopener">d</a>', 'only http(s) links and stored images: an image from anywhere else is a link to it, never loaded');
  assert.equal(md.inl('[a [b](https://x.test/y) [](http://x.test) [c]](http://x.test) [d](http://x.test/]e)'), '<a href="https://x.test/y" target="_blank" rel="noopener">a [b</a> [](http://x.test) [c]](http://x.test) <a href="http://x.test/]e" target="_blank" rel="noopener">d</a>');
});

// Reads tags the way a browser's HTML parser does (quoted and unquoted attribute values), so a broken attribute shows as the attributes it becomes.
function tagsOf(html){
  const out = []; let i = 0;
  while ((i = html.indexOf('<', i)) >= 0){
    const m = /^<(\/?)([A-Za-z][^\s/>]*)/.exec(html.slice(i, i + 80));
    if (!m){ out.push({name: '?', raw: html.slice(i, i + 20), attrs: []}); i++; continue; } // a "<" that starts no tag: the converter never writes one
    let j = i + m[0].length; const attrs = [];
    for (;;){
      while (/[\s/]/.test(html[j] || '')) j++;
      if (j >= html.length || html[j] === '>') break;
      let n = ''; while (j < html.length && !/[\s/>=]/.test(html[j])) n += html[j++];
      if (!n && html[j] === '='){ n = '='; j++; } // "=" where a name should be starts one, as the parser has it
      while (/\s/.test(html[j] || '')) j++;
      let v = null;
      if (html[j] === '='){
        j++; while (/\s/.test(html[j] || '')) j++;
        const q = html[j];
        if (q === '"' || q === "'"){ const e = html.indexOf(q, j + 1), end = e < 0 ? html.length : e; v = html.slice(j + 1, end); j = end + 1; }
        else { v = ''; while (j < html.length && !/[\s>]/.test(html[j])) v += html[j++]; }
      }
      attrs.push([n.toLowerCase(), v]);
    }
    out.push({name: m[2].toLowerCase(), close: !!m[1], attrs}); i = j + 1;
  }
  return out;
}
const PAD1 = 'data:image/png;base64,iVBORw0KGgoA='; // one "=" of padding: it ends the src attribute's value, where a broken quote would start the next one
const hooksUsed = { // the three ways the converter is used: the defaults, the export's hooks, and the page's text hook (a card id becomes a button)
  plain: undefined,
  file: {level: n => n, img: (src, alt) => `<img src="${PAD1}" alt="${alt}">`, link: (href, text) => `<a href="${href}" rel="noopener noreferrer"${text === href ? ' class="rb-same"' : ''}>${text}</a>`},
  page: {text: seg => seg.replace(/\b[A-Z]-\d\d\b/g, id => `<button class="cref" type="button" data-id="${id}">${id}</button>`)},
  // with the indicator hooks on, as the page has them (a link only to a Source, an indicator wrapped) and as the HTML file has them
  pageIoc: {linkLive: u => /e\.test\/a\)?$/.test(u), ioc: v => `<span class="ioc">${v}</span>`, text: seg => seg.replace(/\b[A-Z]-\d\d\b/g, id => `<button class="cref" type="button" data-id="${id}">${id}</button>`)},
  fileIoc: {level: n => n, linkLive: () => false, ioc: v => `<span class="rb-ioc">${v}</span>`, img: (src, alt) => `<img src="${PAD1}" alt="${alt}">`, link: (href, text) => `<a href="${href}" rel="noopener noreferrer">${text}</a>`}};
const ATTRS = {a: ['href', 'rel', 'class', 'target'], img: ['src', 'alt', 'loading'], button: ['class', 'type', 'data-id'], span: ['class'], strong: [], em: [], code: []};
function sound(html, what, more){ // more: the block tags, where whole blocks are read // every tag is one the converter writes, with only its own attributes, and no attribute value holds a tag or a stand-in
  assert.ok(!/<i:\d+>/.test(html), `${what}: a stand-in is left in ${html}`);
  for (const t of tagsOf(html)){
    if (more && more.includes(t.name) && t.attrs.every(([n, v]) => n === 'class' && /^[a-z -]+$/.test(v))) continue;
    assert.ok(Object.hasOwn(ATTRS, t.name), `${what}: <${t.name}> ${t.raw || ''} in ${html}`);
    for (const [n, v] of t.attrs){
      assert.ok(!t.close && ATTRS[t.name].includes(n), `${what}: attribute ${n} on <${t.name}> in ${html}`);
      assert.ok(v !== null && !/[<>]/.test(v), `${what}: markup inside ${n}="${v}" in ${html}`);
    }
  }
}

test('the Markdown converter: nothing is generated inside an attribute (an image in a link target, emphasis and a card id in one)', () => {
  const file = EXPORT.markdown(hooksUsed.file), page = EXPORT.markdown(hooksUsed.page), plain = EXPORT.markdown();
  // a held image inside a link target: put back, its quotes ended href and its alt text became attributes of the <a>
  const hit = `[t](http://e.test/a![x style=content-visibility:auto oncontentvisibilityautostatechange=window.__pwn=2 y](/_blob/${HEX}))`;
  for (const [name, md] of Object.entries({file, page, plain})){
    const out = md.inl(hit); sound(out, name);
    assert.deepEqual(tagsOf(out).filter(t => t.name === 'a'), [], `${name}: no link is made of a target that holds an image`);
    assert.equal(tagsOf(out).filter(t => t.name === 'img').length, 1);
  }
  assert.equal(file.inl(hit), `[t](http://e.test/a<img src="${PAD1}" alt="x style=content-visibility:auto oncontentvisibilityautostatechange=window.__pwn=2 y">)`);
  // emphasis read inside a target, and the page's card button after it
  const em = '[t C-01](http://e.test/(*x*) and (*y* C-02)';
  assert.equal(plain.inl(em), '<a href="http://e.test/(*x*" target="_blank" rel="noopener">t C-01</a> and (<em>y</em> C-02)');
  assert.equal(page.inl(em), '<a href="http://e.test/(*x*" target="_blank" rel="noopener">t <button class="cref" type="button" data-id="C-01">C-01</button></a> and (<em>y</em> <button class="cref" type="button" data-id="C-02">C-02</button>)');
  assert.equal(page.inl('[t](http://e.test/C-01?a=*b*)'), '<a href="http://e.test/C-01?a=*b*" target="_blank" rel="noopener">t</a>', 'a card id in a target stays an address');
  // bold and code are read first: a target or an alt text that holds one is not an attribute's value
  assert.equal(plain.inl('[t](http://e.test/**a**) [u](http://e.test/`b`)'), '[t](http://e.test/<strong>a</strong>) [u](http://e.test/<code>b</code>)');
  assert.equal(plain.inl(`![a **b** \`c\`](/_blob/${HEX})`), `<img src="/_blob/${HEX}" alt="a b c" loading="lazy">`);
  // what a link's text may hold is unchanged: bold, code, emphasis, an image, a card button
  assert.equal(page.inl(`[**b** see *e* C-03 ![i](/_blob/${HEX})](https://e.test/p) *after*`), `<a href="https://e.test/p" target="_blank" rel="noopener"><strong>b</strong> see <em>e</em> <button class="cref" type="button" data-id="C-03">C-03</button> <img src="/_blob/${HEX}" alt="i" loading="lazy"></a> <em>after</em>`);
  assert.equal(plain.inl('*see [a](http://e.test/x) now*'), '<em>see <a href="http://e.test/x" target="_blank" rel="noopener">a</a> now</em>');
  for (const md of [file, page, plain]) for (const src of [hit, em]) sound(md.full(`# ${src}\n\n- ${src}\n\n| ${src} |\n|---|\n| ${src} |\n\n> ${src}`), 'blocks', ['h1', 'h2', 'ul', 'li', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'p']);
});

test('the Markdown converter with the indicator hooks: a link only where linkLive allows, indicators wrapped in text runs only', () => {
  const span = v => `<span class="ioc">${v}</span>`, btn = id => `<button class="cref" type="button" data-id="${id}">${id}</button>`, asked = [];
  const md = EXPORT.markdown({linkLive: u => (asked.push(u), u === 'https://vendor.test/adv?a=1&b=2'), ioc: span, text: hooksUsed.page.text});
  assert.equal(md.inl('[the advisory](https://vendor.test/adv?a=1&b=2) and [the gate](https://evil.example.com/gate.php?id=1&x=2)'),
    `<a href="https://vendor.test/adv?a=1&amp;b=2" target="_blank" rel="noopener">the advisory</a> and the gate (${span('https://evil.example.com/gate.php?id=1&amp;x=2')})`);
  assert.deepEqual(asked.slice(0, 2), ['https://vendor.test/adv?a=1&b=2', 'https://evil.example.com/gate.php?id=1&x=2'], 'linkLive is asked with the address as the author wrote it');
  assert.equal(md.inl('[https://evil.example.com/x](https://evil.example.com/x)'), span('https://evil.example.com/x'), 'a link whose text is its address is shown once');
  assert.equal(md.inl('At 198.51.100.7, evil.example.com, admin@bad.ru and C-01.'), `At ${span('198.51.100.7')}, ${span('evil.example.com')}, ${span('admin@bad.ru')} and ${btn('C-01')}.`);
  assert.equal(md.inl('See https://vendor.test/adv?a=1&b=2 here'), 'See https://vendor.test/adv?a=1&amp;b=2 here', 'a Source\'s address written bare is text, not an indicator');
  assert.equal(md.inl('ldap://evil.example.com/C-01 and **198.51.100.7** in `evil.example.com`'), `${span('ldap://evil.example.com/C-01')} and <strong>${span('198.51.100.7')}</strong> in <code>${span('evil.example.com')}</code>`, 'no card button inside an address');
  // an escaped character ends an address where it ends in the text, and no half entity is left in or after the span
  assert.equal(md.inl('"https://evil.example.com/a?x=1&" then <https://evil.example.com/b> & http://evil.example.com/c&.'),
    `&quot;${span('https://evil.example.com/a?x=1&amp;')}&quot; then &lt;${span('https://evil.example.com/b')}&gt; &amp; ${span('http://evil.example.com/c&amp;')}.`);
  assert.equal(EXPORT.iocMark('a &amp; evil.example.com&#39;s &lt;b&gt;', span), `a &amp; ${span('evil.example.com')}&#39;s &lt;b&gt;`);
  assert.equal(EXPORT.iocMark('no indicator &amp; none', span, t => `(${t})`), '(no indicator &amp; none)');
  // never inside a tag, an attribute or a stand-in: an image's address and alt text, a link's address
  assert.equal(md.inl(`![evil.example.com at 198.51.100.7](/_blob/${HEX})`), `<img src="/_blob/${HEX}" alt="evil.example.com at 198.51.100.7" loading="lazy">`, 'a stored image: its id is no hash, its alt text is an attribute');
  assert.equal(md.inl('[evil.example.com](https://vendor.test/adv?a=1&b=2)'), `<a href="https://vendor.test/adv?a=1&amp;b=2" target="_blank" rel="noopener">${span('evil.example.com')}</a>`, 'the text of a link to a Source is still read');
  const full = md.full(`# Host evil.example.com\n\n- 198.51.100.7\n\n| a |\n|---|\n| [x](https://evil.example.com/t) |\n\n> mail admin@bad.ru`);
  sound(full, 'blocks', ['h2', 'ul', 'li', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'p']);
  assert.ok(!/<a /.test(full) && full.split('<span class="ioc">').length === 5, full);
  // the HTML file: the same rule, as plain monospaced text
  const inp = input([{id: 's1', title: 'C2 at 198.51.100.7', elements: [{uid: 'n1', kind: 'note', text: 'See [the gate](https://evil.example.com/g) and [the advisory](https://vendor.test/adv).'},
    {uid: 'c1', kind: 'card', ref: 'F-01', text: '', details: true}, {uid: 't1', kind: 'table', md: '| Host |\n|---|\n| evil.example.com |', caption: 'From 203.0.113.9'}]}],
    {cards: [{id: 'F-01', type: 'finding', title: 'Panel at evil.example.com', quote: 'beacon to evil.example.com'}], sources: [{key: 'vendor-adv', title: 'Adv', url: 'https://vendor.test/adv'}], settings: {defang: false, indicators: false}});
  const html = render(inp, false, {input: inp}), R = v => `<span class="rb-ioc">${v}</span>`;
  assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]), ['https://vendor.test/adv']);
  for (const piece of [`<h2>C2 at ${R('198.51.100.7')}</h2>`, `the gate (${R('https://evil.example.com/g')})`, `<h3>Panel at ${R('evil.example.com')}</h3>`, `<p>&quot;beacon to ${R('evil.example.com')}&quot;</p>`, `<td>${R('evil.example.com')}</td>`, `<figcaption>From ${R('203.0.113.9')}</figcaption>`])
    assert.ok(html.includes(piece), piece);
  assert.match(html, /\.rb-doc \.rb-ioc\{font:[^}]*Mono/, 'monospaced');
  assert.deepEqual([...render(inp, false, {linkLive: () => true}).matchAll(/href="([^"]*)"/g)].map(m => m[1]), ['https://evil.example.com/g', 'https://vendor.test/adv'], 'a caller\'s own rule is used when it gives one');
});

test('the Markdown converter, fuzzed: no tag or stand-in ever lands inside an attribute value', () => {
  let seed = 0x51f15e; const rnd = n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; // mulberry32: the same texts every run
  const bits = ['[', ']', '(', ')', '![', '](', `](/_blob/${HEX})`, `/_blob/${HEX}`, '](http://e.test/', '](https://e.test/a)', 'http://e.test/', '*', '**', '`', ' ', ' ', '=', '"', "'", '<', '>', '&', 'a', 'x=y',
    ' onerror=alert(1) ', ' style=x ', 'C-01', 'A-22', '<i:0>', '<i:1>', '&lt;', '<em>', '<a href="', '|', '!', '\\', '.', ';', 'javascript:', 'data:',
    '198.51.100.7', 'evil.example.com', 'https://evil.example.com/a', 'a@bad.ru', '2001:db8::1', HEX, 'hxxp://e[.]test/', '[.]', ':', '@', '://', '_', '&amp;', '&quot;', 'ldap://e.test/C-01']; // indicators, whole and in pieces
  const mds = Object.entries(hooksUsed).map(([name, h]) => [name, EXPORT.markdown(h)]), t0 = Date.now(); let n = 0;
  for (; n < 30000 && Date.now() - t0 < 5000; n++){
    let src = ''; for (let k = 2 + rnd(14); k > 0; k--) src += bits[rnd(bits.length)];
    for (const [name, md] of mds){
      const out = md.inl(src); sound(out, `${name}, text ${JSON.stringify(src)}`);
      if (!name.endsWith('Ioc')) continue;
      // an indicator is wrapped as text only: its span holds no tag, and none sits inside a link the Source rule refused
      for (const m of out.matchAll(/<span class="(?:rb-)?ioc">([^]*?)<\/span>/g)) assert.ok(!/[<>]/.test(m[1]), `${name}: markup inside an indicator in ${out} from ${JSON.stringify(src)}`);
      for (const t of tagsOf(out)) if (t.name === 'a' && !t.close) assert.ok(name === 'pageIoc' && /e\.test\/a\)?$/.test(entities(t.attrs.find(a => a[0] === 'href')[1])), `${name}: a link the rule did not allow in ${out}`);
    }
  }
  assert.ok(n >= 2000, `${n} texts read`);
});

test('a megabyte of hostile text is read in linear time', () => {
  const MB = 1 << 20, rep = (s, n = MB) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const cases = {
    'open brackets': rep('['), 'image openers': rep('!['), 'links never closed': rep('[x](http://e.test/a'), 'closers': rep(']'), 'links closed late': rep('[') + rep('](http:x', 1000) + ')',
    'stars': rep('*'), 'star words': rep(' *a'), 'bold never closed': rep('**a '), 'backticks': rep('`a'), 'spaces': rep(' ') + 'x', 'pipes': rep('|'), 'pipes and spaces': rep('| '),
    'a separator of spaces': '| a |\n|' + rep(' ') + 'x', 'a separator of dashes': '| a |\n| ---' + rep(' ') + 'x |\n| b |', 'dashes': rep('-') + 'x', 'hashes': rep('#'), 'quotes': rep('> '),
    'nested lists': Array.from({length: 20000}, (v, i) => ' '.repeat(i % 50) + '- a').join('\n'), 'escaped pipes': '| a |\n|---|\n|' + rep('\\|'), 'entities': rep('<&"\'>'),
    'short lines': rep('[a](http://e.test) ![b](/_blob/' + HEX + ') **c** *d* `e`\n'), 'newlines': rep('\n'), 'wide marks': rep('<!-- table: wide -->\n'), 'angle text': rep('<i:0>'),
    'addresses': rep('198.51.100.7 evil.example.com https://evil.example.com/a '), 'links to addresses': rep('[a](http://evil.example.com/a) '), 'dots and entities': rep('a.&b:"c@'), 'malformed defangs': rep('[1.]')};
  const md = EXPORT.markdown(), exp = EXPORT.markdown({level: n => n, text: s => s}), ioc = EXPORT.markdown({linkLive: () => false, ioc: v => `<span>${v}</span>`, text: s => s});
  for (const [name, text] of Object.entries(cases)){
    const t0 = process.hrtime.bigint();
    md.full(text); exp.inl(text); ioc.full(text);
    const model = EXPORT.exportModel(input([{id: 's1', title: text.slice(0, 500), elements: [{uid: 'n1', kind: 'note', text}, {uid: 't1', kind: 'table', md: text, caption: text.slice(0, 300), wide: true}]}]));
    EXPORT.htmlAssets(model); const html = EXPORT.toHtml(model);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(ms < 20000, `${name}: ${Math.round(ms)} ms for 1 MB (a quadratic rule takes minutes; the slowest linear case, a million table cells, takes a second or two)`);
    assert.ok(html.length < 40 * MB, `${name}: the output stays in proportion`);
  }
  assert.equal(EXPORT.TBL_SEP_RE.test('|' + rep(' ') + 'x'), false);
});

test('the separator-row rule reads what it always read', () => {
  for (const [row, want] of [['|---|---|', true], ['---|---', true], [' | :-- | --: | :-: | ', true], ['-', true], ['|-|', true], ['| - | - ', true], ['||', false], ['| a |', false], ['', false], ['|---||---|', false], ['--- ---', false], ['|:|', false], ['---|', true], ['|---', true], ['| --- | | --- |', false]])
    assert.equal(EXPORT.TBL_SEP_RE.test(row), want, JSON.stringify(row));
});

test('the server lets a page save an .html export, and still nothing else new', () => {
  assert.ok(EXPORT_TYPES.has('.html'));
  assert.equal(exportName('report-draft-2026-12-15.html'), 'report-draft-2026-12-15.html');
  for (const bad of ['a.htm', 'a.js', 'a.html.exe', '../a.html', 'a/b.html', 'a.svg']) assert.throws(() => exportName(bad), e => e.code === 'invalid_filename', bad);
});
