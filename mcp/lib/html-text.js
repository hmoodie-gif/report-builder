// A web page reduced to a source's text: readable words in reading order, as Markdown, with a location marker where each
// section starts (<!-- section: N | heading -->, cited as §N), and the page's own title, publisher and date. No dependency:
// one pass over the tags, written to take time in proportion to the size of the page whatever it holds. The regular
// expressions here either start at a fixed character or are anchored at the start of their string; none looks for a run of
// white space up to the end of a string (that takes the square of the run's length: trimEnd and endsWith do it instead).
// What comes back is evidence text from a stranger's page: data to show and check quotes against, never markup or instructions.
//
// Kept: headings, paragraphs, lists ("- "), tables (cells joined by " | "), block quotes, preformatted text, link text (not
// the link). Left out: scripts, styles, navigation, forms' controls, frames, drawings and anything in <head>. The words inside
// <main> are used when the page has one (else its one <article>, else the whole body).

const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes']); // content is not markup: skipped to the end tag
const SKIP = new Set(['head', 'nav', 'svg', 'math', 'template', 'noscript', 'iframe', 'object', 'canvas', 'select', 'button', 'audio', 'video', 'dialog', 'datalist']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'ul', 'ol', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'caption',
  'blockquote', 'figure', 'figcaption', 'hr', 'address', 'details', 'summary', 'form', 'fieldset', 'body', 'html']);
const HEADING = /^h[1-6]$/;

const NAMED = Object.fromEntries(('amp:38 lt:60 gt:62 quot:34 apos:39 nbsp:160 iexcl:161 cent:162 pound:163 curren:164 yen:165 brvbar:166 sect:167 uml:168 copy:169 ordf:170 '
  + 'laquo:171 not:172 shy:173 reg:174 macr:175 deg:176 plusmn:177 sup2:178 sup3:179 acute:180 micro:181 para:182 middot:183 cedil:184 sup1:185 ordm:186 raquo:187 '
  + 'frac14:188 frac12:189 frac34:190 iquest:191 Agrave:192 Aacute:193 Acirc:194 Atilde:195 Auml:196 Aring:197 AElig:198 Ccedil:199 Egrave:200 Eacute:201 Ecirc:202 '
  + 'Euml:203 Igrave:204 Iacute:205 Icirc:206 Iuml:207 ETH:208 Ntilde:209 Ograve:210 Oacute:211 Ocirc:212 Otilde:213 Ouml:214 times:215 Oslash:216 Ugrave:217 '
  + 'Uacute:218 Ucirc:219 Uuml:220 Yacute:221 THORN:222 szlig:223 agrave:224 aacute:225 acirc:226 atilde:227 auml:228 aring:229 aelig:230 ccedil:231 egrave:232 '
  + 'eacute:233 ecirc:234 euml:235 igrave:236 iacute:237 icirc:238 iuml:239 eth:240 ntilde:241 ograve:242 oacute:243 ocirc:244 otilde:245 ouml:246 divide:247 '
  + 'oslash:248 ugrave:249 uacute:250 ucirc:251 uuml:252 yacute:253 thorn:254 yuml:255 OElig:338 oelig:339 Scaron:352 scaron:353 Yuml:376 fnof:402 circ:710 tilde:732 '
  + 'ensp:8194 emsp:8195 thinsp:8201 zwnj:8204 zwj:8205 lrm:8206 rlm:8207 ndash:8211 mdash:8212 lsquo:8216 rsquo:8217 sbquo:8218 ldquo:8220 rdquo:8221 bdquo:8222 '
  + 'dagger:8224 Dagger:8225 bull:8226 hellip:8230 permil:8240 prime:8242 Prime:8243 lsaquo:8249 rsaquo:8250 euro:8364 trade:8482 larr:8592 uarr:8593 rarr:8594 '
  + 'darr:8595 harr:8596 minus:8722 le:8804 ge:8805 ne:8800 asymp:8776 infin:8734').split(' ').map(p => { const [k, n] = p.split(':'); return [k, String.fromCodePoint(+n)]; }));

// &amp; &#8217; &#x2019; -> the character; anything else is left as written
export function decodeEntities(s){
  return String(s).replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,10});/g, (m, e) => {
    if (e[0] !== '#') return Object.hasOwn(NAMED, e) ? NAMED[e] : m;
    const n = /^#[xX]/.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) && !(n < 32 && n !== 9 && n !== 10 && n !== 13) ? String.fromCodePoint(n) : m;
  });
}

// name="value" pairs of one tag, names in lower case
function attrsOf(s){
  const out = {}, re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m; while ((m = re.exec(s))) { const k = m[1].toLowerCase(); if (!(k in out)) out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''); }
  return out;
}

// The page as tokens: {text} | {tag, close, attrs (the raw attribute text)} | {raw, tag, text} for script, style, title and the like
function* tokens(html){
  const n = html.length, name = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)/y;
  let i = 0;
  while (i < n){
    const lt = html.indexOf('<', i);
    if (lt < 0){ yield {text: html.slice(i)}; return; }
    if (lt > i) yield {text: html.slice(i, lt)};
    if (html.startsWith('<!--', lt)){ const e = html.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
    if (html[lt + 1] === '!' || html[lt + 1] === '?'){ const e = html.indexOf('>', lt); i = e < 0 ? n : e + 1; continue; }
    name.lastIndex = lt;
    const m = name.exec(html);
    if (!m){ yield {text: '<'}; i = lt + 1; continue; }
    let j = lt + m[0].length, q = '';
    for (; j < n; j++){ const ch = html[j]; if (q){ if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break; }
    const tag = m[2].toLowerCase(), close = !!m[1], attrs = html.slice(lt + m[0].length, j);
    i = j + 1;
    if (!close && RAW.has(tag)){
      const end = new RegExp('</' + tag + '\\b', 'gi'); end.lastIndex = i;
      const e = end.exec(html), stop = e ? e.index : n;
      yield {raw: true, tag, attrs, text: html.slice(i, stop)};
      const gt = e ? html.indexOf('>', stop) : -1; i = e ? (gt < 0 ? n : gt + 1) : n;
      continue;
    }
    yield {tag, close, attrs};
  }
}

export const oneLine = s => String(s).replace(/\s+/g, ' ').trim();
// a date as the page gives it -> YYYY-MM-DD (or YYYY, YYYY-MM) where it can be read, else ''
export function isoDate(v){
  const s = oneLine(v || '');
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return m[0];
  m = /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.exec(s); if (m) return m[0];
  if (!s || s.length > 60) return '';
  const t = Date.parse(s); if (Number.isNaN(t)) return '';
  const y = new Date(t).getUTCFullYear(); return y >= 1900 && y <= 2200 ? new Date(t).toISOString().slice(0, 10) : '';
}

// What the page says about itself, from <head>: title, publisher (the site's name) and publication date. All may be ''.
function pageMeta(html){
  const meta = {}, ld = []; let title = '', time = '';
  for (const t of tokens(html)){
    if (t.raw && t.tag === 'title' && !title) title = oneLine(decodeEntities(t.text));
    else if (t.raw && t.tag === 'script' && /ld\+json/i.test(t.attrs) && ld.length < 8) ld.push(t.text.slice(0, 200000));
    else if (t.tag === 'meta' && !t.close){
      const a = attrsOf(t.attrs), k = (a.property || a.name || a.itemprop || '').toLowerCase();
      if (k && a.content && !(k in meta)) meta[k] = oneLine(a.content);
    } else if (t.tag === 'time' && !t.close && !time){ const a = attrsOf(t.attrs); if (a.datetime) time = a.datetime; }
  }
  const ldField = k => { for (const s of ld){ const m = new RegExp('"' + k + '"\\s*:\\s*"([^"\\\\]{1,80})"').exec(s); if (m) return m[1]; } return ''; };
  const first = (...keys) => { for (const k of keys) if (meta[k]) return meta[k]; return ''; };
  let date = ''; for (const c of [first('article:published_time', 'og:article:published_time', 'datepublished', 'date', 'dc.date', 'dc.date.issued', 'dcterms.date', 'dcterms.issued', 'citation_publication_date', 'pubdate', 'publish-date', 'parsely-pub-date'), ldField('datePublished'), time]){ date = isoDate(c); if (date) break; }
  return {title: (first('og:title', 'twitter:title', 'citation_title', 'dc.title') || title).slice(0, 400), publisher: first('og:site_name', 'application-name', 'citation_publisher', 'dc.publisher', 'publisher').slice(0, 200), date};
}

// the part of the page to read: <main>, else its only <article>, else everything
function mainPart(html){ // found on the page as written (lower-casing a page can change its length)
  const open = (tag, from = 0) => { const re = new RegExp('<' + tag + '[\\s>]', 'gi'); re.lastIndex = from; const m = re.exec(html); return m ? m.index : -1; };
  const span = tag => { const a = open(tag); let b = -1; for (const m of html.matchAll(new RegExp('</' + tag + '\\b', 'gi'))) b = m.index; return a >= 0 && b > a ? html.slice(a, b) : null; };
  const m = span('main'); if (m) return m;
  const first = open('article');
  if (first >= 0 && open('article', first + 8) < 0){ const a = span('article'); if (a) return a; }
  return html;
}

// a heading as a marker's label: one line, and nothing that could end the marker or start another field
const label = s => oneLine(s).replace(/[<>|]/g, ' ').replace(/-{2,}/g, '-').replace(/\s+/g, ' ').trim().slice(0, 200);
// words from the page must never read as a location marker
export const noMarker = s => s.replace(/<!--/g, '<​!--');

// preformatted text without the blank lines before it and the white space after it
const preText = s => { let i = 0; while (s[i] === '\n') i++; return s.slice(i).trimEnd(); };
// a table row without the cell separator its last cell left at the end
const rowEnd = s => { const t = s.trimEnd(); return t.endsWith('|') ? t.slice(0, -1).trimEnd() : s; };
const WS = /\s/;
// "## Heading ##" -> "Heading"; null when the line is not a Markdown heading. Read by hand, one pass over the line.
function mdHeading(line){
  let i = 0; while (i < 6 && line[i] === '#') i++;
  if (!i || i >= line.length || !WS.test(line[i])) return null;
  const rest = line.slice(i + 1); // one white space character belongs to the mark; the heading needs a character after it
  if (!rest) return null;
  const words = rest.trim(); let e = words.length; while (e > 0 && words[e - 1] === '#') e--;
  return e ? words.slice(0, e).trimEnd() : words.slice(0, 1);
}

function reduce(html, lead){
  const blocks = [], sections = [];
  let buf = '', skip = 0, pre = 0, heading = 0, item = false, started = false;
  const start = (title) => { sections.push({n: sections.length + 1, heading: title}); blocks.push(`<!-- section: ${sections.length} | ${title} -->`); };
  const flush = () => {
    let t = pre ? preText(buf.replace(/\u0001/g, '\n')) : buf.split('\u0001').map(oneLine).join('\n').trim();
    buf = '';
    if (!t){ return; }
    t = noMarker(t);
    if (heading){ const l = label(t) || 'Untitled section'; start(l); blocks.push('#'.repeat(Math.min(heading + 1, 6)) + ' ' + oneLine(t)); started = true; return; }
    if (!started){ start(lead); started = true; }
    blocks.push(item ? '- ' + t.replace(/\n/g, '\n  ') : t); item = false;
  };
  for (const t of tokens(html)){
    if (t.raw) continue;
    if (t.text !== undefined){ if (!skip) buf += pre ? decodeEntities(t.text) : decodeEntities(t.text).replace(/\u0001/g, ' '); continue; }
    const tag = t.tag;
    if (tag === 'body' && !t.close) skip = 0; // an unclosed <head> ends where the body starts
    if (SKIP.has(tag)){ if (t.close) skip = Math.max(0, skip - 1); else if (!t.attrs.trimEnd().endsWith('/')){ if (!skip) flush(); skip++; } continue; }
    if (skip) continue;
    if (tag === 'br'){ buf += '\u0001'; continue; }
    if (HEADING.test(tag)){ flush(); heading = t.close ? 0 : +tag[1]; continue; }
    if (tag === 'pre'){ flush(); pre = t.close ? Math.max(0, pre - 1) : pre + 1; continue; }
    if (tag === 'li'){ flush(); item = !t.close; continue; }
    if (tag === 'td' || tag === 'th'){ if (t.close) buf += ' | '; continue; }
    if (tag === 'img' && !t.close){ const alt = oneLine(attrsOf(t.attrs).alt || ''); if (alt) buf += ` [image: ${alt}] `; continue; }
    if (BLOCK.has(tag)){ if (tag === 'tr' && t.close) buf = rowEnd(buf); flush(); }
  }
  flush();
  return {text: blocks.join('\n\n') + (blocks.length ? '\n' : ''), sections};
}

// html (a string) -> {meta: {title, publisher, date}, text, sections: [{n, heading}]}
export function htmlToSource(html){
  html = String(html || '');
  const meta = pageMeta(html), lead = label(meta.title) || 'Start of the page';
  let r = reduce(mainPart(html), lead);
  if (r.text.replace(/<!--[^>]*-->|\s/g, '').length < 200){ const whole = reduce(html, lead); if (whole.text.length > r.text.length) r = whole; } // a <main> with next to nothing in it
  if (!meta.title && r.sections.length) meta.title = r.sections[0].heading;
  return {meta, text: r.text, sections: r.sections};
}

// plain text or Markdown -> the same shape: a marker before each Markdown heading, or one marker over the lot
export function plainToSource(text, name = ''){
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), out = [], sections = [];
  const first = oneLine((lines.find(l => l.trim()) || '').replace(/^#{1,6}\s+/, '')).slice(0, 400);
  let fence = false, started = false;
  const start = h => { sections.push({n: sections.length + 1, heading: h}); out.push(`<!-- section: ${sections.length} | ${h} -->`, ''); started = true; };
  for (const raw of lines){
    const line = noMarker(raw);
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : mdHeading(line);
    if (h !== null) start(label(h) || 'Untitled section');
    else if (!started && line.trim()) start(label(name || first) || 'Text');
    out.push(line);
  }
  return {meta: {title: first, publisher: '', date: ''}, text: sections.length ? out.join('\n').trimEnd() + '\n' : '', sections};
}

/* ---------- a proposed citekey: publisher (or the site's name), a keyword or two from the title, the year where known ---------- */
const STOP = new Set(('the a an and or of in on for to from with by at as is are was were be been its their this that these those into over under about after before new how why what '
  + 'when who our your can not report blog post analysis update advisory').split(' '));
const slugWords = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
// www.cisa.gov -> cisa; blog.example.co.uk -> example
export function siteName(host){
  const parts = String(host || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  const two = parts.length > 2 && parts[parts.length - 1].length === 2 && ['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'].includes(parts[parts.length - 2]);
  return parts[parts.length - (two ? 3 : 2)];
}
export function proposeKey({publisher, host, title, date} = {}){
  const stem = (slugWords(publisher)[0] || slugWords(siteName(host)).join('') || 'source').slice(0, 24);
  const words = slugWords(title).filter(w => w.length > 2 && !STOP.has(w) && w !== stem && !/^\d+$/.test(w)).slice(0, 2).map(w => w.slice(0, 16));
  const year = (/^(\d{4})/.exec(String(date || '')) || [])[1];
  let key = [stem, ...words, ...(year ? [year] : [])].join('-');
  if (!/^[a-z]/.test(key)) key = 'src-' + key;
  key = key.slice(0, 64).replace(/-+$/, '');
  return key.length < 3 ? key + '-source' : key;
}
// the key, or key-2, key-3 … when taken(key) says it is in use
export function freeKey(key, taken){
  if (!taken(key)) return key;
  for (let n = 2; n < 1000; n++){ const k = key.slice(0, 64 - String(n).length - 1) + '-' + n; if (!taken(k)) return k; }
  return key;
}
