// The Word renderer of the export model, with what it rests on: a Markdown parser and a zip writer. Shared like export.js:
// build.py inlines this file into engine/template.html (the /*__DOCX__*/ placeholder) and lib/export.js requires it in
// Node (RB_EXPORT.toDocx). Plain JavaScript, no library, no DOM, no I/O, no state: every function is a pure function of
// what it is given, and the same input gives the same bytes.
//
// INTERFACE
//
//   toDocx(model, opts)   -> Uint8Array   a renderer of the export model (lib/export.js): a .docx file
//        opts.images  Map(asset id -> bytes) or {id: bytes}: the stored images of the report, as Uint8Array (PNG, JPEG or
//                     GIF; read by their first bytes). An image with no bytes is named in the text instead.
//        opts.lang    the language of the text for Word's proofing ('en-AU'); left to Word when not given
//   parseMarkdown(md)     -> [Block]      Markdown source as a tree, for any renderer that is not Markdown
//   parseInline(text)     -> [Inline]     one line of Markdown
//   zip(files)            -> Uint8Array   [{name, data: Uint8Array}] as a zip file, stored (not compressed), CRC-32 each
//   crc32(bytes)          -> number
//   safeUrl(href)         -> string       an http(s) URL as a browser reads it, with no user name or password in it, or ''
//                                         (the only links a renderer writes)
//   cleanText(text)       -> string       text with every character XML 1.0 does not allow taken out
//
// The Markdown tree (what the builder's own page reads, and a little more):
//   Block   {t: 'p', c: [Inline]} | {t: 'h', level: 1..6, c} | {t: 'code', text, lang} | {t: 'hr'}
//           {t: 'quote', blocks: [Block]} | {t: 'list', ordered, start, items: [{task: null | true | false, blocks: [Block]}]}
//           {t: 'table', head: [[Inline]], rows: [[[Inline]]], align: ['' | 'left' | 'center' | 'right']}
//   Inline  {t: 'text', text} | {t: 'strong', c} | {t: 'em', c} | {t: 'del', c} | {t: 'code', text} | {t: 'br'}
//           {t: 'link', href, c} | {t: 'image', alt, src}
//   An HTML comment on a line of its own (the export's wide-table marker) is left out. Any other HTML is text.
//
// The Word file: [Content_Types].xml, _rels/.rels, docProps/core.xml, word/document.xml, word/styles.xml,
// word/numbering.xml, word/settings.xml, word/_rels/document.xml.rels and word/media/* for the images given.
// Styles: Title, Heading 1 to 3, Normal, Quote, List Bullet, List Number, Hyperlink, Table Grid, Caption, and Code for
// code. A section or an appendix is a Heading 1, a card's title a Heading 2, a heading written inside a paragraph one
// level under where Markdown puts it ("###" is a Heading 2). Links are http(s) only, and only where
// opts.linkLive(url) allows the address (RB_EXPORT.toDocx gives the shared rule: a link only to a Source); with no linkLive the file holds no
// hyperlink. A refused link is its text and its address, "text (url)". opts.iocs(text) -> [{index, value}]: the indicators in a run of text,
// written as plain monospaced runs. Anything that is not http(s) is left as its text.
'use strict';
const RB_DOCX = (() => {
  const URL_MAX = 2100, TITLE_MAX = 1000, PARENS_MAX = 32; // how far a link's address and its title are read
  const DEPTH_MAX = 12;      // lists in lists, quotes in quotes: deeper than this reads as text
  const COLS_MAX = 63;       // Word's limit on the columns of a table
  const TEXT_W = 9026;       // the width of the text on an A4 page with 2.54 cm margins, in twentieths of a point
  const EMU_PX = 9525, IMG_W_MAX = TEXT_W * 635, IMG_H_MAX = 8000000; // images: 96 px to the inch, no wider than the text

  /* ---------- text that is safe to write ---------- */
  // XML 1.0 allows tab, line feed, carriage return and U+0020 up, less the surrogates and U+FFFE/U+FFFF. Word refuses a file holding anything else.
  const cleanText = s => String(s == null ? '' : s).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
  // "[<]", not a bare "<" before the pattern's closing slash: build.py writes every "<" + "/" in this file as "<\/" to keep it inside the page's script
  const esc = s => cleanText(s).replace(/&/g, '&amp;').replace(/[<]/g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // The only links written: http and https, as the URL parser reads them (so the address is a valid URI, which Word insists on)
  function safeUrl(href){
    const h = cleanText(href).trim();
    if (!/^https?:\/\//i.test(h) || h.length > 2000) return '';
    try { const u = new URL(h); return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.href.length <= 2000 ? u.href : ''; } catch (e) { return ''; } // no user name or password: "https://bank.test@evil.test/" reads as the wrong site
  }

  /* ---------- Markdown: one line ---------- */
  const PUNCT = /[!-\/:-@\[-`{-~]/;
  function parseInline(src, depth = 0){
    const s = String(src == null ? '' : src), out = [], dead = new Set(); // dead: delimiters already looked for and not found from an earlier place
    let buf = '', i = 0;
    const text = () => { if (buf){ out.push({t: 'text', text: buf}); buf = ''; } };
    const sub = t => depth >= DEPTH_MAX ? [{t: 'text', text: t}] : parseInline(t, depth + 1);
    const alnum = c => !!c && /[\p{L}\p{N}]/u.test(c);
    // Where the n marks that close a run of n `ch` start, looking from `from`; -1 when there are none. A run of exactly n closes it. So do the
    // last n of a longer run, which closes what opened inside first ("*a **b***", "**a *b***"). Looking for one mark, a run of two that opens
    // strong is passed over with all it holds, through to the two that close it ("*see **Table 1** below*"): those two never close the one.
    let found = -1; // where the run that the last closer was found in starts
    function closer(ch, n, from){
      const key = ch + n; if (dead.has(key)) return -1;
      for (let j = from; j < s.length; j++){
        if (s[j] === '\\'){ j++; continue; }
        if (s[j] === '`'){ // code is skipped whole: a mark inside it closes nothing
          let k = j; while (s[k] === '`') k++;
          const e = codeEnd(k - j, k);
          j = (e > -1 ? e + k - j : k) - 1; continue;
        }
        if (s[j] !== ch) continue;
        let k = j; while (s[k] === ch) k++;
        const m = k - j;
        if (n === 1 && m === 2 && ch !== '~' && s[k] && !/\s/.test(s[k]) && (ch !== '_' || !alnum(s[j - 1]))){ // "**" that opens
          const e = closer(ch, 2, k); // where its own two start: the end of a run
          if (e > -1){
            if (e > found) return e + 1; // a longer run ends there: its other mark closes this one
            j = e + 1; continue;
          }
          j = k - 1; continue; // never closed: two stars in the text, which close nothing
        }
        const ok = m >= n && (m === n || m - n <= 2) && !/\s/.test(s[j - 1] || ' ') && (ch !== '_' || !alnum(s[k]));
        if (ok){ found = j; return j + (m - n); } // a longer run: its last n characters close this one
        j = k - 1;
      }
      dead.add(key); return -1;
    }
    let runs = null; // where every run of backticks starts, by its length: a code span ends at the next run as long as the one that opens it
    function codeEnd(n, from){ // the start of the first run of exactly n backticks at or after from, or -1
      if (!runs){
        runs = new Map();
        for (let j = 0; j < s.length; j++){
          if (s[j] !== '`') continue;
          let k = j; while (s[k] === '`') k++;
          if (!runs.has(k - j)) runs.set(k - j, []);
          runs.get(k - j).push(j); j = k;
        }
      }
      const at = runs.get(n); if (!at) return -1;
      let lo = 0, hi = at.length;
      while (lo < hi){ const mid = (lo + hi) >> 1; if (at[mid] < from) lo = mid + 1; else hi = mid; }
      return lo < at.length ? at[lo] : -1;
    }
    let pairs = null; // the "]" of every "[", found once for the whole line
    function bracket(from){ // the "]" that closes the "[" at from, or -1
      if (!pairs){
        pairs = new Int32Array(s.length).fill(-1); const open = [];
        for (let j = 0; j < s.length; j++){
          if (s[j] === '\\'){ j++; continue; }
          if (s[j] === '[') open.push(j); else if (s[j] === ']' && open.length) pairs[open.pop()] = j;
        }
      }
      return pairs[from];
    }
    function target(from){ // "(url)" or "(url "title")" at from -> {url, end}, or null. An address is at most URL_MAX long, a title TITLE_MAX
      if (s[from] !== '(') return null;
      let j = from + 1, url = '';
      while (s[j] === ' ') j++;
      if (s[j] === '<'){
        let e = j + 1; const stop = Math.min(s.length, j + URL_MAX);
        while (e < stop && s[e] !== '>' && s[e] !== '\n' && s[e] !== '<') e++;
        if (s[e] !== '>') return null;
        url = s.slice(j + 1, e); j = e + 1;
      } else {
        let d = 0; const st = j, stop = Math.min(s.length, j + URL_MAX);
        for (; j < stop; j++){ const c = s[j]; if (c === '\\'){ j++; continue; } if (c === ' ' || c === '\n' || c === '\t') break; if (c === '('){ if (++d > PARENS_MAX) return null; } else if (c === ')'){ if (!d) break; d--; } }
        if (j >= stop && j < s.length) return null;
        url = s.slice(st, j).replace(/\\([!-\/:-@\[-`{-~])/g, '$1');
      }
      while (s[j] === ' ') j++;
      if (s[j] === '"' || s[j] === "'"){
        let e = j + 1; const stop = Math.min(s.length, j + TITLE_MAX);
        while (e < stop && s[e] !== s[j]) e++;
        if (e >= stop) return null;
        j = e + 1; while (s[j] === ' ') j++;
      }
      return s[j] === ')' ? {url, end: j + 1} : null;
    }
    while (i < s.length){
      const c = s[i];
      if (c === '\\'){
        if (s[i + 1] === '\n'){ text(); out.push({t: 'br'}); i += 2; continue; }
        if (s[i + 1] && PUNCT.test(s[i + 1])){ buf += s[i + 1]; i += 2; continue; }
        buf += c; i++; continue;
      }
      if (c === ' ' || c === '\n'){ // a line break in the source is a space, unless the line ends with two spaces
        let k = i; while (s[k] === ' ') k++;
        if (s[k] !== '\n'){ buf += s.slice(i, k); i = k; continue; }
        if (k - i >= 2){ text(); out.push({t: 'br'}); } else buf += ' ';
        i = k + 1; while (s[i] === ' ') i++; continue;
      }
      if (c === '`'){
        let k = i; while (s[k] === '`') k++;
        const fence = s.slice(i, k), hit = codeEnd(k - i, k);
        if (hit > -1){ text(); let code = s.slice(k, hit).replace(/\n/g, ' '); if (/^ .* $/.test(code) && code.trim()) code = code.slice(1, -1); out.push({t: 'code', text: code}); i = hit + fence.length; continue; }
        buf += fence; i = k; continue;
      }
      if (c === '!' && s[i + 1] === '['){
        const e = bracket(i + 1), tg = e > -1 ? target(e + 1) : null;
        if (tg){ text(); out.push({t: 'image', alt: s.slice(i + 2, e).replace(/\\([!-\/:-@\[-`{-~])/g, '$1'), src: tg.url}); i = tg.end; continue; }
        buf += c; i++; continue;
      }
      if (c === '['){
        const e = bracket(i), tg = e > -1 ? target(e + 1) : null;
        if (tg){ text(); out.push({t: 'link', href: tg.url, c: sub(s.slice(i + 1, e))}); i = tg.end; continue; }
        buf += c; i++; continue;
      }
      if (c === '<'){
        const m = /^<(https?:\/\/[^\s<>]+)>/i.exec(s.substr(i, URL_MAX));
        if (m){ text(); out.push({t: 'link', href: m[1], c: [{t: 'text', text: m[1]}]}); i += m[0].length; continue; }
        const br = /^<br\s*\/?>/i.exec(s.slice(i, i + 8));
        if (br){ text(); out.push({t: 'br'}); i += br[0].length; continue; }
        buf += c; i++; continue;
      }
      if ((c === 'h' || c === 'H') && /^https?:\/\/[^\s<>\/]/i.test(s.substr(i, 9)) && !alnum(s[i - 1])){ // a bare address
        const m = /^https?:\/\/[^\s<>]+/i.exec(s.substr(i, URL_MAX));
        let n = m[0].length, open = 0, close = 0;
        for (const ch of m[0]){ if (ch === '(') open++; else if (ch === ')') close++; }
        for (;;){ // the punctuation that ends a sentence is not part of the address; nor is a ")" with no "(" before it
          const last = m[0][n - 1];
          if ('.,;:!?*_~\'"'.includes(last)) n--; else if (last === ')' && open < close){ n--; close--; } else break;
        }
        const u = m[0].slice(0, n);
        if (/^https?:\/\/[^\s\/]/i.test(u)){ text(); out.push({t: 'link', href: u, c: [{t: 'text', text: u}]}); i += u.length; continue; }
      }
      if (c === '*' || c === '_' || c === '~'){
        let k = i; while (s[k] === c) k++;
        const run = k - i, n = c === '~' ? 2 : Math.min(run, 3);
        const opens = run >= (c === '~' ? 2 : 1) && run <= 3 && !!s[k] && !/\s/.test(s[k]) && (c !== '_' || !alnum(s[i - 1]));
        if (opens){
          let e = -1, used = n, at = k; // at: where what the marks hold starts
          for (; used >= (c === '~' ? 2 : 1); used--){ e = closer(c, used, k); if (e > -1 && e > k - 1) break; e = -1; }
          if (run === 3 && used < 3){ // three marks with no three to close them: one around two ("***a** b*"), else two around one ("***a* b**")
            const one = closer(c, 1, i + 1), two = one > i + 3 ? -1 : closer(c, 2, i + 2);
            if (one > i + 3){ e = one; used = 1; at = i + 1; } else if (two > i + 3){ e = two; used = 2; at = i + 2; }
          }
          if (e > -1){
            const inner = s.slice(at, e), kids = sub(inner);
            text(); if (at === k && run > used) buf += c.repeat(run - used), text();
            out.push(c === '~' ? {t: 'del', c: kids} : used === 3 ? {t: 'strong', c: [{t: 'em', c: kids}]} : used === 2 ? {t: 'strong', c: kids} : {t: 'em', c: kids});
            i = e + used; continue;
          }
        }
        buf += s.slice(i, k); i = k; continue;
      }
      buf += c; i++;
    }
    text();
    return out;
  }

  /* ---------- Markdown: blocks ---------- */
  const RE_HR = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/, RE_QUOTE = /^ {0,3}>[ \t]?/, RE_ITEM = /^(\s*)([-*+]|(\d{1,9})[.)])(?:[ \t]+(.*)|[ \t]*)$/,
    RE_TABLE = /^\s*\|/, RE_COMMENT = /^\s*<!--[^]*?-->\s*$/, RE_SEP = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/; // RE_SEP reads a trimmed line
  // "# Title" and "## Title ##" -> {level, text}; "```lang" and "~~~" -> {ch, n, info}. Read by hand: a pattern for either is slow on a hostile line.
  function headingOf(l){
    let i = 0; while (i < 3 && l[i] === ' ') i++;
    let n = 0; while (n < 7 && l[i + n] === '#') n++;
    const next = l[i + n];
    if (n < 1 || n > 6 || (next !== undefined && next !== ' ' && next !== '\t')) return null;
    let t = l.slice(i + n).trim(), e = t.length;
    while (e > 0 && t[e - 1] === '#') e--;
    if (e < t.length && (e === 0 || t[e - 1] === ' ' || t[e - 1] === '\t')) t = t.slice(0, e).trim(); // the closing "##"
    return {level: n, text: t};
  }
  function fenceOf(l){
    let i = 0; while (i < 3 && l[i] === ' ') i++;
    const ch = l[i]; if (ch !== '`' && ch !== '~') return null;
    let n = 0; while (l[i + n] === ch) n++;
    const info = l.slice(i + n).trim();
    return n < 3 || (ch === '`' && info.includes('`')) ? null : {ch, n, info};
  }
  const indentOf = l => /^[ \t]*/.exec(l)[0].replace(/\t/g, '    ').length;
  const cells = r => r.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  function parseMarkdown(src, depth = 0){
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n'), out = [];
    let para = [], i = 0;
    const flush = () => { if (para.length){ out.push({t: 'p', c: parseInline(para.join('\n'))}); para = []; } };
    const nest = text => depth >= DEPTH_MAX ? [{t: 'p', c: [{t: 'text', text: text.replace(/\s+/g, ' ').trim()}]}].filter(b => b.c[0].text) : parseMarkdown(text, depth + 1);
    while (i < lines.length){
      const l = lines[i]; let m;
      if (!l.trim()){ flush(); i++; continue; }
      if ((m = fenceOf(l))){
        flush();
        const body = []; i++;
        for (; i < lines.length; i++){ const f = fenceOf(lines[i]); if (f && f.ch === m.ch && f.n >= m.n && !f.info) break; body.push(lines[i]); }
        i++; out.push({t: 'code', text: body.join('\n'), lang: m.info.split(/\s/, 1)[0]}); continue;
      }
      if (RE_COMMENT.test(l)){ flush(); i++; continue; }
      if (RE_TABLE.test(l)){
        flush();
        const rows = []; while (i < lines.length && RE_TABLE.test(lines[i])) rows.push(lines[i++]);
        const sep = rows.length > 1 && RE_SEP.test(rows[1].trim());
        out.push({t: 'table', head: cells(rows[0]).map(c => parseInline(c)), rows: rows.slice(sep ? 2 : 1).map(r => cells(r).map(c => parseInline(c))),
          align: sep ? cells(rows[1]).map(c => /^:-+:$/.test(c) ? 'center' : /^-+:$/.test(c) ? 'right' : /^:-+$/.test(c) ? 'left' : '') : []});
        continue;
      }
      if ((m = headingOf(l))){ flush(); out.push({t: 'h', level: m.level, c: parseInline(m.text)}); i++; continue; }
      if (RE_HR.test(l)){ flush(); out.push({t: 'hr'}); i++; continue; } // under a paragraph too, as the page reads it: a line of dashes is never a heading mark (nor is "===", which stays text)
      if (RE_QUOTE.test(l)){
        flush();
        const q = []; while (i < lines.length && RE_QUOTE.test(lines[i])) q.push(lines[i++].replace(RE_QUOTE, ''));
        out.push({t: 'quote', blocks: nest(q.join('\n'))}); continue;
      }
      if ((m = RE_ITEM.exec(l)) && !(para.length && m[3] && m[3] !== '1')){ // "2020. A year" in the middle of a paragraph is not a list
        flush();
        const ind = indentOf(l), ordered = m[3] !== undefined, mark = ordered ? m[2].slice(-1) : m[2];
        const list = {t: 'list', ordered, start: ordered ? Number(m[3]) : 1, items: []};
        while (i < lines.length){
          const it = RE_ITEM.exec(lines[i]);
          if (!it || indentOf(lines[i]) !== ind || (it[3] !== undefined) !== ordered || (ordered ? it[2].slice(-1) : it[2]) !== mark) break;
          const body = [it[4] || '']; i++;
          const more = []; // the lines under the item: indented further than its marker, blank lines between them kept
          while (i < lines.length){
            if (!lines[i].trim()){ let k = i; while (k < lines.length && !lines[k].trim()) k++; if (k < lines.length && indentOf(lines[k]) > ind){ while (i < k){ more.push(''); i++; } continue; } break; }
            if (indentOf(lines[i]) <= ind) break;
            more.push(lines[i++]);
          }
          const cut = more.reduce((n, x) => x.trim() ? Math.min(n, indentOf(x)) : n, Infinity);
          for (const x of more) body.push(x.trim() ? x.replace(/\t/g, '    ').slice(cut) : '');
          let first = body[0], task = null;
          const tk = /^\[([ xX])\][ \t]+/.exec(first); if (tk){ task = tk[1] !== ' '; first = first.slice(tk[0].length); }
          list.items.push({task, blocks: nest([first, ...body.slice(1)].join('\n'))});
          let k = i; while (k < lines.length && !lines[k].trim()) k++; // a blank line between two items of one list
          const nx = k < lines.length ? RE_ITEM.exec(lines[k]) : null;
          if (k > i && nx && indentOf(lines[k]) === ind && (nx[3] !== undefined) === ordered) i = k;
        }
        out.push(list); continue;
      }
      para.push(l.trim() + (l.endsWith('  ') ? '  ' : '')); i++;
    }
    flush();
    return out;
  }
  const plain = nodes => nodes.map(n => n.t === 'text' || n.t === 'code' ? n.text : n.t === 'br' ? ' ' : n.t === 'image' ? n.alt : plain(n.c || [])).join(''); // the text of a line, marks dropped

  /* ---------- zip: stored, CRC-32 ---------- */
  let CRC = null;
  function crc32(bytes){
    if (!CRC){ CRC = new Uint32Array(256); for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const utf8 = s => new TextEncoder().encode(s);
  function zip(files){
    const parts = files.map(f => ({name: utf8(f.name), data: f.data instanceof Uint8Array ? f.data : utf8(String(f.data))}));
    const size = parts.reduce((n, p) => n + 30 + 46 + 2 * p.name.length + p.data.length, 22);
    const out = new Uint8Array(size), v = new DataView(out.buffer);
    let at = 0; const heads = [];
    const u16 = n => { v.setUint16(at, n, true); at += 2; }, u32 = n => { v.setUint32(at, n >>> 0, true); at += 4; }, put = b => { out.set(b, at); at += b.length; };
    for (const p of parts){
      const crc = crc32(p.data), off = at;
      u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021); u32(crc); u32(p.data.length); u32(p.data.length); u16(p.name.length); u16(0); // names in UTF-8; 1 January 1980, so the same input gives the same file
      put(p.name); put(p.data);
      heads.push({p, crc, off});
    }
    const dir = at;
    for (const {p, crc, off} of heads){
      u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021); u32(crc); u32(p.data.length); u32(p.data.length); u16(p.name.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(off);
      put(p.name);
    }
    const dirSize = at - dir;
    u32(0x06054b50); u16(0); u16(0); u16(parts.length); u16(parts.length); u32(dirSize); u32(dir); u16(0);
    return out;
  }

  /* ---------- images: what kind, how large ---------- */
  function imageInfo(b){ // -> {ext, type, w, h} in pixels, or null when it is not a PNG, JPEG or GIF
    if (!(b instanceof Uint8Array) || b.length < 24) return null;
    const be = i => (b[i] << 8) | b[i + 1];
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return {ext: 'png', type: 'image/png', w: be(16) * 65536 + be(18), h: be(20) * 65536 + be(22)};
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return {ext: 'gif', type: 'image/gif', w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8)};
    if (b[0] === 0xFF && b[1] === 0xD8){
      for (let i = 2; i + 9 < b.length;){
        if (b[i] !== 0xFF){ i++; continue; }
        const k = b[i + 1];
        if (k === 0xFF){ i++; continue; }
        if (k >= 0xC0 && k <= 0xCF && k !== 0xC4 && k !== 0xC8 && k !== 0xCC) return {ext: 'jpeg', type: 'image/jpeg', w: be(i + 7), h: be(i + 5)};
        if (k === 0xD8 || k === 0x01 || (k >= 0xD0 && k <= 0xD7)){ i += 2; continue; }
        i += 2 + be(i + 2);
      }
      return {ext: 'jpeg', type: 'image/jpeg', w: 0, h: 0};
    }
    return null;
  }

  /* ---------- WordprocessingML ---------- */
  const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships', NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
    NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main', NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const headingStyle = level => 'Heading' + Math.max(1, Math.min(3, level)); // Heading 1 to 3
  // one run of text with its marks: {b, i, strike, code, link}. A line feed is a line break, a tab a tab.
  function run(text, m = {}){
    const t = cleanText(text); if (!t) return '';
    const rpr = (m.link ? '<w:rStyle w:val="Hyperlink"/>' : m.code ? '<w:rStyle w:val="CodeChar"/>' : '') + (m.b ? '<w:b/><w:bCs/>' : '') + (m.i ? '<w:i/><w:iCs/>' : '') + (m.strike ? '<w:strike/>' : '');
    const body = t.split(/(\n|\t)/).map(x => x === '\n' ? '<w:br/>' : x === '\t' ? '<w:tab/>' : x ? `<w:t xml:space="preserve">${esc(x)}</w:t>` : '').join('');
    return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}${body}</w:r>`;
  }
  // Text with its indicators (D.iocs: the findings of the shared recogniser, a Source's address left out) as plain monospaced runs, never links
  function textRuns(text, D, m = {}){
    const t = typeof text === 'string' ? text : '', found = !m.link && !m.code && D && D.iocs ? D.iocs(t) : [];
    let x = '', at = 0;
    for (const f of Array.isArray(found) ? found : []){
      if (!f || typeof f.value !== 'string' || !f.value || !(f.index >= at) || t.substr(f.index, f.value.length) !== f.value) continue;
      x += run(t.slice(at, f.index), m) + run(f.value, {...m, code: true}); at = f.index + f.value.length;
    }
    return x + run(t.slice(at), m);
  }
  function inlineXml(nodes, D, m = {}){
    let x = '';
    for (const n of nodes){
      if (n.t === 'text') x += textRuns(n.text, D, m);
      else if (n.t === 'br') x += `<w:r><w:br/></w:r>`;
      else if (n.t === 'code') x += run(n.text, {...m, code: !m.link});
      else if (n.t === 'strong') x += inlineXml(n.c, D, {...m, b: true});
      else if (n.t === 'em') x += inlineXml(n.c, D, {...m, i: true});
      else if (n.t === 'del') x += inlineXml(n.c, D, {...m, strike: true});
      else if (n.t === 'image') x += imageRun(n.src, n.alt, D) || run(n.alt ? `[Image: ${n.alt}]` : '[Image]', {...m, i: true});
      else if (n.t === 'link'){
        const safe = m.link ? '' : safeUrl(n.href), url = safe && D.live(n.href) ? safe : '', kids = url ? inlineXml(n.c.length ? n.c : [{t: 'text', text: url}], D, {...m, link: true}) : '';
        if (url && kids) x += `<w:hyperlink r:id="${D.rel('hyperlink', url, true)}" w:history="1">${kids}</w:hyperlink>`;
        else if (safe && plain(n.c) !== n.href) x += inlineXml(n.c, D, m) + textRuns(` (${n.href})`, D, m); // an address the caller's rule refuses (linkLive): the text and the address, "text (url)", and no link
        else x += inlineXml(n.c, D, m); // not http(s), a link inside a link, or the address is the text: its text alone
      }
    }
    return x;
  }
  // a paragraph: P = {style, num: {id, lvl}, ind (twentieths of a point), jc, tight, keep, border}
  function para(inner, P = {}){
    const ppr = (P.style ? `<w:pStyle w:val="${P.style}"/>` : '') + (P.keep ? '<w:keepNext/>' : '') + (P.num ? `<w:numPr><w:ilvl w:val="${P.num.lvl}"/><w:numId w:val="${P.num.id}"/></w:numPr>` : '')
      + (P.border ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A6A6A6"/></w:pBdr>' : '') + (P.tight ? '<w:spacing w:after="0"/>' : '') + (P.ind && !P.num ? `<w:ind w:left="${P.ind}"/>` : '') + (P.jc ? `<w:jc w:val="${P.jc}"/>` : '');
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
  }
  const str = v => typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''; // text, whatever was given
  const GAP = para('', {tight: true}); // the empty paragraph after a table
  function tableXml(b, D){
    const n = Math.max(1, Math.min(COLS_MAX, b.rows.reduce((n, r) => Math.max(n, r.length), b.head.length)));
    const fit = r => r.length <= n ? [...r, ...Array(n - r.length).fill([])] : [...r.slice(0, n - 1), r.slice(n - 1).flatMap((c, i) => i ? [{t: 'text', text: ' | '}, ...c] : c)]; // more cells than Word has columns: the rest share the last one
    const w = Math.floor(TEXT_W / n), jc = i => b.align[i] === 'center' ? 'center' : b.align[i] === 'right' ? 'right' : '';
    const row = (r, head) => `<w:tr>${head ? '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${fit(r).map((c, i) =>
      `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${para(inlineXml(c, D, head ? {b: true} : {}), {tight: true, jc: jc(i)})}</w:tc>`).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>`
      + `<w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>${row(b.head, true)}${b.rows.map(r => row(r, false)).join('')}</w:tbl>`;
  }
  // Markdown blocks as Word. E = {style: a paragraph style for plain paragraphs, ind, lvl: the depth of the list around, shift: how far a heading moves}
  function blocksXml(blocks, D, E = {}){
    let x = '';
    blocks.forEach((b, bi) => {
      if (b.t === 'p') x += para(inlineXml(b.c, D), {style: E.style, ind: E.ind});
      else if (b.t === 'h') x += para(inlineXml(b.c, D), {style: headingStyle(b.level - 1), ind: E.ind});
      else if (b.t === 'code') x += para(run(b.text, {}), {style: 'Code', ind: E.ind});
      else if (b.t === 'hr') x += para('', {border: true, ind: E.ind});
      else if (b.t === 'quote') x += blocksXml(b.blocks, D, {...E, style: 'Quote'});
      else if (b.t === 'table') x += tableXml(b, D) + (blocks[bi + 1] && blocks[bi + 1].t === 'p' ? '' : GAP); // a paragraph after every table, so two tables never run together
      else if (b.t === 'list'){
        const lvl = Math.min(8, E.lvl === undefined ? 0 : E.lvl + 1), id = b.ordered ? D.numbered(lvl, b.start) : 1, ind = 720 * (lvl + 1);
        for (const it of b.items){
          const mark = it.task === null ? [] : [{t: 'text', text: it.task ? '☒ ' : '☐ '}];
          const first = it.blocks[0] && it.blocks[0].t === 'p' ? it.blocks[0] : null;
          x += para(inlineXml([...mark, ...(first ? first.c : [])], D), {style: b.ordered ? 'ListNumber' : 'ListBullet', num: {id, lvl}});
          x += blocksXml(first ? it.blocks.slice(1) : it.blocks, D, {...E, lvl, ind});
        }
      }
    });
    return x;
  }
  function imageRun(key, alt, D){ // the run that shows a stored image, or '' when its bytes were not given (or are not an image Word reads)
    const img = D.image(key); if (!img) return '';
    const s = Math.min(1, IMG_W_MAX / (img.w * EMU_PX), IMG_H_MAX / (img.h * EMU_PX)), cx = Math.max(1, Math.round(img.w * EMU_PX * s)), cy = Math.max(1, Math.round(img.h * EMU_PX * s)), n = ++D.pics;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${esc(alt)}"/>`
      + `<a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}"><pic:pic xmlns:pic="${NS_PIC}"><pic:nvPicPr><pic:cNvPr id="${n}" name="${img.name}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${img.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
      + `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  // one block of the export model
  function blockXml(b, D){
    if (!b || typeof b !== 'object') return '';
    if (b.type === 'heading') return para(textRuns(str(b.text), D), {style: headingStyle((Number(b.level) || 3) - 1), keep: true});
    if (b.type === 'markdown') return blocksXml(parseMarkdown(b.md), D);
    if (b.type === 'quote') return ('"' + str(b.text) + '"' + (b.cite ? ' ' + str(b.cite) : '')).split(/\n+/).map(l => para(textRuns(l, D), {style: 'Quote'})).join(''); // word for word: never read as Markdown
    if (b.type === 'table'){ // the caption sits right under its table
      const x = blocksXml(parseMarkdown(b.md), D);
      return str(b.caption) ? (x.endsWith(GAP) ? x.slice(0, -GAP.length) : x) + para(inlineXml(parseInline(b.caption), D), {style: 'Caption'}) : x;
    }
    if (b.type === 'image'){
      const pic = imageRun(b.asset, b.alt, D), alt = String(b.alt || '').replace(/\s+/g, ' ').trim(), cap = String(b.caption || '').replace(/\s+/g, ' ').trim();
      return (pic ? para(pic, {jc: 'center', keep: !!cap}) : para(run(alt ? `[Image: ${alt}]` : '[Image]', {i: true}), {keep: !!cap})) + (cap ? para(inlineXml(parseInline(cap), D), {style: 'Caption'}) : '');
    }
    return '';
  }
  function documentXml(model, D){
    let x = '';
    if (model.pub && typeof model.pub === 'object'){ // the title, the header block (one line a field, close together), the credit line
      x += para(textRuns(str(model.pub.title), D), {style: 'Title'});
      const lines = (Array.isArray(model.pub.lines) ? model.pub.lines : []).filter(Array.isArray), credit = str(model.pub.credit);
      lines.forEach(([k, v], i) => { x += para(run(str(k) + ': ', {b: true}) + textRuns(str(v), D), {tight: i < lines.length - 1 || !!credit}); });
      if (credit) x += para(run(credit, {i: true}));
    }
    const list = v => (Array.isArray(v) ? v : []).filter(s => s && typeof s === 'object');
    for (const s of [...list(model.sections), ...list(model.appendices)]) x += para(textRuns(str(s.title), D), {style: 'Heading1'}) + (Array.isArray(s.blocks) ? s.blocks : []).map(b => blockXml(b, D)).join('');
    if (!x) x = para('');
    return `${XML}<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}"><w:body>${x}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  }
  function stylesXml(lang){
    const font = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>', mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas" w:cs="Consolas"/>';
    const p = (id, name, rest, o = {}) => `<w:style w:type="paragraph"${o.def ? ' w:default="1"' : ''} w:styleId="${id}"><w:name w:val="${name}"/>${o.def ? '' : '<w:basedOn w:val="Normal"/>'}${o.next ? `<w:next w:val="${o.next}"/>` : ''}<w:qFormat/>${rest}</w:style>`;
    const head = (n, sz, before) => p('Heading' + n, 'heading ' + n, `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="1F2937"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`, {next: 'Normal'});
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('');
    return `${XML}<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="22"/><w:szCs w:val="22"/>${lang ? `<w:lang w:val="${lang}"/>` : ''}</w:rPr></w:rPrDefault>`
      + `<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + p('Normal', 'Normal', '', {def: true})
      + p('Title', 'Title', '<w:pPr><w:spacing w:after="240" w:line="240" w:lineRule="auto"/><w:contextualSpacing/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr>', {next: 'Normal'})
      + head(1, 32, 360) + head(2, 26, 240) + head(3, 24, 200)
      + p('Quote', 'Quote', '<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="A6A6A6"/></w:pBdr><w:ind w:left="567" w:right="567"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="404040"/></w:rPr>')
      + p('ListBullet', 'List Bullet', '<w:pPr><w:contextualSpacing/></w:pPr>') + p('ListNumber', 'List Number', '<w:pPr><w:contextualSpacing/></w:pPr>')
      + p('Caption', 'caption', '<w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="404040"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>', {next: 'Normal'})
      + p('Code', 'Code', `<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr>${mono}<w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>`)
      + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
      + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>'
      + `<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr>${mono}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>`
      + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
      + `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders>${borders}</w:tblBorders></w:tblPr></w:style>`
      + '</w:styles>';
  }
  // numbering.xml: one bullet list (numId 1), and a numbered list of its own for every list in the text, so each starts where it says
  function numberingXml(nums){
    const lvls = f => Array.from({length: 9}, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/>${f(i)}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
    return `${XML}<w:numbering xmlns:w="${NS_W}">`
      + `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(i => `<w:numFmt w:val="bullet"/><w:lvlText w:val="${['•', '◦', '▪'][i % 3]}"/>`)}</w:abstractNum>`
      + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(i => `<w:numFmt w:val="${['decimal', 'lowerLetter', 'lowerRoman'][i % 3]}"/><w:lvlText w:val="%${i + 1}."/>`)}</w:abstractNum>`
      + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
      + nums.map((n, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${n.lvl}"><w:startOverride w:val="${n.start}"/></w:lvlOverride></w:num>`).join('')
      + '</w:numbering>';
  }
  function toDocx(model, opts){
    const o = opts && typeof opts === 'object' ? opts : {}, m = model && typeof model === 'object' ? model : {};
    const lang = typeof o.lang === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(o.lang) ? o.lang : '';
    const given = o.images instanceof Map ? o.images : new Map(o.images && typeof o.images === 'object' ? Object.entries(o.images) : []);
    const rels = [], relOf = new Map(), nums = [], media = new Map();
    const D = {pics: 0,
      live: typeof o.linkLive === 'function' ? u => { try { return !!o.linkLive(u); } catch (e) { return false; } } : () => false, // may this address be a hyperlink: no, unless the caller's rule says so
      iocs: typeof o.iocs === 'function' ? t => { try { return o.iocs(t); } catch (e) { return []; } } : null,
      rel(type, target, external){ // one relationship of the document, each target once
        const key = type + ' ' + target; let r = relOf.get(key);
        if (!r){ rels.push(r = {id: 'rId' + (rels.length + 1), type, target, external: !!external}); relOf.set(key, r); }
        return r.id;
      },
      numbered(lvl, start){ nums.push({lvl, start: Number.isFinite(start) && start >= 0 ? Math.min(start, 32767) : 1}); return nums.length + 1; },
      image(key){ // key: a stored image's id, or the address Markdown names it by: "/_blob/<id>" and nothing else (never an address somewhere else that ends in an id)
        const k = typeof key === 'string' ? key : '', id = given.has(k) ? k : k.startsWith('/_blob/') && given.has(k.slice(7)) ? k.slice(7) : null;
        if (id === null) return null;
        if (media.has(id)) return media.get(id);
        const info = imageInfo(given.get(id)); if (!info) return null;
        const name = `image${media.size + 1}.${info.ext}`, img = {name, bytes: given.get(id), ext: info.ext, type: info.type, w: info.w || 600, h: info.h || 400, rid: D.rel('image', 'media/' + name)};
        media.set(id, img); return img;
      }};
    D.rel('styles', 'styles.xml'); D.rel('numbering', 'numbering.xml'); D.rel('settings', 'settings.xml');
    const doc = documentXml(m, D), exts = [...new Map([...media.values()].map(i => [i.ext, i.type]))];
    const title = str(m.pub && m.pub.title) || str(m.title) || str(m.draft && m.draft.name);
    const files = [
      ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
        + exts.map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join('')
        + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        + '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
        + '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
        + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
      ['_rels/.rels', `${XML}<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="word/document.xml"/>`
        + `<Relationship Id="rId2" Type="${NS_REL}/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
      ['docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`],
      ['word/document.xml', doc],
      ['word/styles.xml', stylesXml(lang)],
      ['word/numbering.xml', numberingXml(nums)],
      ['word/settings.xml', `${XML}<w:settings xmlns:w="${NS_W}"><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
      ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="${NS_REL}">${rels.map(r => `<Relationship Id="${r.id}" Type="${NS_R}/${r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`]
    ].map(([name, data]) => ({name, data: utf8(data)}));
    for (const i of media.values()) files.push({name: 'word/media/' + i.name, data: i.bytes});
    return zip(files);
  }

  return {toDocx, parseMarkdown, parseInline, plainText: plain, zip, crc32, safeUrl, cleanText, imageInfo, MIME: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_DOCX;
