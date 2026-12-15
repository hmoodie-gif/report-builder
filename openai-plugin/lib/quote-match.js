// The quote matcher (#45, spec #43): one rule for "is this quote word for word in its source", shared by the page
// (build.py inlines this file into engine/template.html at the /*__QUOTE_MATCH__*/ placeholder), the MCP server (mcp/ requires
// it from here) and, by the shared test vectors in tests/quote-vectors.json, the plugin's Python checker (plugin-src/check_quotes.py).
// Plain JavaScript, no DOM, no I/O. It only reports: nothing here changes a card, a quote or a source.
//
// The rule, ported from the Research tool's squash (tools/cti/cti_add_source.py): Unicode NFKC, Markdown link targets and HTML
// tags removed, soft hyphens removed, lower case, then only a-z and 0-9 kept (and Japanese kana, CJK ideographs and Hangul when
// the quote holds any of them). So curly quotes, dashes, line breaks, spacing, punctuation and link markup never decide a match;
// the words and their order do. An ellipsis ("..." or "…") splits a quote into parts that must all appear, in order.
//
// A source's text marks where each page or section starts, on a line of its own: <!-- page: N --> or <!-- section: N | heading -->.
// A page marker may carry a note after "|" (<!-- page: N | no text --> for a page with no text layer); the note is not part of the text.
// A location is cited as "p. N", "pp. N-M" or "§N" (several joined by "," or ";"). Statuses, worst first (STATUS_ORDER):
//   not-found   the quote is not in the source text anywhere
//   elsewhere   it is, but not under the cited location (foundAt names where)
//   no-marker   (an entry with no quote) the cited location has no marker in the text
//   no-text     the report holds no text for the source, so nothing can be checked
//   verified    the quote is under the cited location (or the text has no markers at all and the quote is in it: `unmarked`)
//   located     (an entry with no quote) the cited location's marker is in the text
'use strict';
const RB_QUOTES = (() => {
  const CJK = '぀-ヿ㐀-鿿가-힯';
  const DROP = new RegExp('[^a-z0-9]', 'g'), DROP_CJK = new RegExp('[^a-z0-9' + CJK + ']', 'g'), HAS_CJK = new RegExp('[' + CJK + ']');
  const ELLIPSIS = /\.\s*\.\s*\.|…/;
  // A location marker: <!-- page: N --> or <!-- section: N.N --> with an optional note after "|". Hostile text must not
  // make this slow, so every part has one way to match and a bound: a number is at most 9 digits, a section at most ten
  // numbers, a note at most 400 characters with no "<" or ">" in it, ending at the first "-->".
  // plugin-src/check_quotes.py and the page's reading view (srcReadParts in engine/template.html) use the same rule.
  const MARKER = /<!--\s*(?:page:?\s*(\d{1,9})|section:?\s*(\d{1,9}(?:\.\d{1,9}){0,9}))\s*(?:\|[^<>]{0,400}?)?-->/gi;
  const STATUS_ORDER = ['not-found', 'elsewhere', 'no-marker', 'no-text', 'verified', 'located'];

  // text -> the letters and digits the rule compares
  function normalise(text, opts){
    let s = String(text == null ? '' : text).normalize('NFKC');
    s = s.replace(/\]\([^)]*\)/g, '').replace(/<[^>]+>/g, '').replace(/­/g, '').toLowerCase();
    return s.replace(opts && opts.cjk ? DROP_CJK : DROP, '');
  }
  const hasCjk = s => HAS_CJK.test(String(s || '').normalize('NFKC'));

  // Markdown with location markers -> {location: text}, in the order the text gives them. Text before the first marker is under ''.
  // A location named twice (a section split by another) gets both parts, joined.
  function splitLocations(markdown){
    const md = String(markdown == null ? '' : markdown), out = {};
    let at = 0, key = '', m;
    MARKER.lastIndex = 0;
    while ((m = MARKER.exec(md))){
      out[key] = (out[key] || '') + md.slice(at, m.index);
      key = m[1] ? 'p. ' + Number(m[1]) : '§' + m[2];
      at = m.index + m[0].length;
    }
    out[key] = (out[key] || '') + md.slice(at);
    if (out[''] !== undefined && !out[''].trim() && Object.keys(out).length > 1) delete out[''];
    return out;
  }

  // "p. 3", "pp. 3-4", "§2.1", "p. 3; §4" -> ['p. 3'], ['p. 3', 'p. 4'], ['§2.1'], ['p. 3', '§4']; [] when none can be read
  function parseLocation(loc){
    const out = [];
    for (const part of String(loc || '').split(/[;,]|\band\b/)){
      const p = part.trim();
      let m = /^pp?\.?\s*(\d+)(?:\s*[-‐‑‒–—]\s*(\d+))?/i.exec(p);
      if (m){
        const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
        for (let n = a; n <= Math.min(b, a + 50); n++) out.push('p. ' + n);
        continue;
      }
      m = /^§\s*(\d+(?:\.\d+)*)(?:\s*[-‐‑‒–—]\s*§?\s*(\d+(?:\.\d+)*))?/.exec(p);
      if (m){ out.push('§' + m[1]); if (m[2]) out.push({to: '§' + m[2]}); }
    }
    return out;
  }

  // a source's text, split and normalised once, for checking many quotes against it
  function prepare(sourceText){
    if (sourceText && sourceText.prepared === true) return sourceText;
    const text = typeof sourceText === 'string' ? sourceText : '';
    const locs = splitLocations(text), order = Object.keys(locs);
    const cache = {plain: null, cjk: null};
    const norm = cjk => { const k = cjk ? 'cjk' : 'plain'; if (!cache[k]) cache[k] = order.map(l => normalise(locs[l], {cjk})); return cache[k]; };
    return {prepared: true, empty: !text.trim(), order, marked: !(order.length === 1 && order[0] === ''), norm};
  }

  const quoteParts = (quote, cjk) => String(quote == null ? '' : quote).normalize('NFKC').split(ELLIPSIS).map(p => normalise(p, {cjk})).filter(Boolean);

  // the end index of the parts found in order in hay from `from`, with the first part's start; null when they are not
  function findParts(hay, parts){
    let at = 0, start = -1;
    for (const p of parts){ const i = hay.indexOf(p, at); if (i < 0) return null; if (start < 0) start = i; at = i + p.length; }
    return {start, end: at};
  }

  // the cited labels, as indexes into the source's order (a "§2-§4" range takes every location between them)
  function citedIndexes(order, loc){
    const want = parseLocation(loc), idx = [];
    for (let i = 0; i < want.length; i++){
      const w = want[i];
      if (typeof w === 'object') continue;
      const a = order.indexOf(w); if (a < 0) continue;
      const next = want[i + 1];
      if (next && typeof next === 'object'){ const b = order.indexOf(next.to); if (b > a){ for (let k = a; k <= b; k++) idx.push(k); continue; } }
      idx.push(a);
    }
    const asked = want.filter(w => typeof w === 'string');
    return {asked: asked.length, missing: asked.filter(w => !order.includes(w)), idx: [...new Set(idx)].sort((x, y) => x - y)};
  }

  // {quote, location} and a source's text (or prepare(text)) -> {status, foundAt: [location]}
  function checkQuote(entry, sourceText){
    const e = entry || {}, src = prepare(sourceText == null ? '' : sourceText);
    if (src.empty) return {status: 'no-text', foundAt: []};
    const cjk = hasCjk(e.quote), parts = quoteParts(e.quote, cjk), norm = src.norm(cjk);
    const cited = citedIndexes(src.order, e.location);
    if (!parts.length){ // no quote: is the cited location's marker in the text?
      return {status: cited.asked && !cited.missing.length ? 'located' : 'no-marker', foundAt: cited.idx.map(i => src.order[i])};
    }
    if (!src.marked) return findParts(norm[0], parts) ? {status: 'verified', foundAt: [], unmarked: true} : {status: 'not-found', foundAt: []};
    if (cited.idx.length){ // the cited locations, joined; a quote that starts there may run on into the location after them
      const here = cited.idx.map(i => norm[i]).join(''), last = cited.idx[cited.idx.length - 1];
      const hit = findParts(here + (last + 1 < norm.length ? norm[last + 1] : ''), parts);
      if (hit && hit.start < here.length) return {status: 'verified', foundAt: cited.idx.map(i => src.order[i])};
    }
    const foundAt = [];
    for (let i = 0; i < norm.length; i++) if (findParts(norm[i], parts)) foundAt.push(src.order[i]);
    if (!foundAt.length) for (let i = 0; i + 1 < norm.length; i++){ // across a page or section break
      const hit = findParts(norm[i] + norm[i + 1], parts);
      if (hit && hit.start < norm[i].length) foundAt.push(src.order[i]);
    }
    return foundAt.length ? {status: 'elsewhere', foundAt: foundAt.map(l => l || 'before the first marker')} : {status: 'not-found', foundAt: []};
  }

  // the worse of statuses (a card's status is its worst entry's)
  const worst = list => { let w = ''; for (const s of list) if (STATUS_ORDER.includes(s) && (!w || STATUS_ORDER.indexOf(s) < STATUS_ORDER.indexOf(w))) w = s; return w; };
  // does `quote` appear in `text`, parts in order, by the rule (no locations): for a draft's quote against a card's quote
  const inText = (quote, text) => { const cjk = hasCjk(quote), parts = quoteParts(quote, cjk); return parts.length > 0 && !!findParts(normalise(text, {cjk}), parts); };

  return {normalise, splitLocations, parseLocation, prepare, checkQuote, worst, inText, STATUS_ORDER};
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_QUOTES;
