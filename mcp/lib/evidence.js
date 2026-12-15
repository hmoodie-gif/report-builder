// What Claude's draft tools read (draft-tools.js): a report's evidence cards and drafts, and the word-for-word quote check.
// A workspace's cards are baked into its built page by build.py (`const BAKED = {...}` in engine/template.html); a
// standalone report's cards are its store's cards/* documents (runtime pack, DATA-MODEL.md). Nothing here writes.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

// Format versions (#50): the one registry of document kinds, shared with the page (lib/formats.js). Older documents are
// upgraded in memory as they are read; nothing here writes them. A document from a newer builder is read as it is and flagged.
export const FORMATS = createRequire(import.meta.url)('../../lib/formats.js');
const up = (kind, doc) => { try { return FORMATS.upgrade(kind, doc); } catch (e) { return {doc, newer: FORMATS.versionOf(kind, doc) || 1}; } };

export class ToolError extends Error { constructor(code, message){ super(message || code); this.code = code; } }

const baked = new Map(); // page file -> {tag, data}: one parse of a built page per build

// The JSON build.py wrote into the page (one line), else the dist/pack-data.json written beside it.
export function bakedData(page){
  const st = fs.statSync(page), tag = `${st.mtimeMs}-${st.size}`, hit = baked.get(page);
  if (hit && hit.tag === tag) return hit.data;
  let data = null;
  const html = fs.readFileSync(page, 'utf8'), at = html.indexOf('const BAKED = ');
  if (at >= 0){
    const end = html.indexOf('\n', at), line = html.slice(at + 'const BAKED = '.length, end < 0 ? undefined : end);
    try { data = JSON.parse(line.trimEnd().replace(/;\s*(\/\/.*)?$/, '')); } catch (e) { data = null; } // trimEnd: a page saved with CRLF line ends
  }
  if (!data){
    try { data = JSON.parse(fs.readFileSync(path.join(path.dirname(page), 'pack-data.json'), 'utf8')); } catch (e) { data = null; }
  }
  if (!data || !Array.isArray(data.cards)) throw new ToolError('no_cards', 'the built page holds no evidence cards that could be read; rebuild it (python build.py)');
  baked.set(page, {tag, data});
  return data;
}

// Every card of a report, as {cards: Map(id -> card), types: Map(k -> label), typeDefs: Map(k -> the pack's type entry)}
// Card edits (#97): on a built pack, "Edit this element" keeps the changed fields in the report's own store (meta/cardedits), laid over
// the baked card, so Claude reads what the page shows. Untrusted: only the fields the page's editor writes, as strings or plain lists.
export const EDIT_STR = ['title', 'body', 'quote', 'source', 'loc', 'citation', 'cquote', 'cloc', 'sub', 'snip', 'itemSnip', 'cardTitle', 'drawerTitle', 'search', 'quoteFooter', 'cquoteFooter', 'quoteLabel', 'type', 'bodyFormat'];
export const EDIT_LIST = ['links', 'quotes', 'facts', 'detailFacts', 'chips', 'refs'];
export function cardEdits(reports, report){
  try {
    const d = reports.store(report.id).get('meta/cardedits');
    const e = d.exists && d.data && d.data.edits && typeof d.data.edits === 'object' && !Array.isArray(d.data.edits) ? d.data.edits : {};
    return Object.fromEntries(Object.entries(e).filter(([, x]) => x && x.fields && typeof x.fields === 'object'));
  } catch (err) { return {}; }
}
function withEdit(c, x){
  const out = {...c};
  for (const [k, v] of Object.entries(x.fields)){
    if (v === null){ if (EDIT_STR.includes(k) || EDIT_LIST.includes(k)) delete out[k]; continue; }
    if (EDIT_STR.includes(k) && typeof v === 'string') out[k] = v.slice(0, k === 'body' ? 60000 : 20000);
    else if (EDIT_LIST.includes(k) && Array.isArray(v)) out[k] = JSON.parse(JSON.stringify(v.slice(0, 200)));
  }
  if (!str(out.title)) out.title = c.title;
  out.edited = true;
  return out;
}

export function loadCards(reports, report){
  if (report.kind === 'standalone'){
    const store = reports.store(report.id);
    const cards = new Map();
    for (const d of store.list('cards', 5000)){ const u = up('cards/*', d.data); if (u.doc && !u.newer) cards.set(d.id, {...u.doc, id: d.id}); } // a newer builder's card is left out, as the page does
    const m = store.get('pack/manifest'), md = m.exists ? up('pack/manifest', m.data).doc : null, types = new Map(), typeDefs = new Map();
    for (const t of (md && Array.isArray(md.types)) ? md.types : []) if (t && typeof t.k === 'string'){ types.set(t.k, String(t.label || t.k)); typeDefs.set(t.k, t); }
    return {cards, types, typeDefs};
  }
  if (!report.built) throw new ToolError('not_built', `${report.title} is not built yet (python build.py ${report.pack})`);
  const data = bakedData(report.page), cards = new Map(), types = new Map(), typeDefs = new Map(), edits = cardEdits(reports, report);
  for (const c of data.cards) if (c && typeof c.id === 'string') cards.set(c.id, Object.hasOwn(edits, c.id) ? withEdit(c, edits[c.id]) : c);
  for (const t of (data.pack && Array.isArray(data.pack.types)) ? data.pack.types : []) if (t && typeof t.k === 'string'){ types.set(t.k, String(t.label || t.k)); typeDefs.set(t.k, t); }
  return {cards, types, typeDefs};
}

const str = v => typeof v === 'string' ? v : '';

// Grading: a card's confidence and source reliability, as the page reads them (engine gradeRead). Untrusted: only values on the scales.
export const GRADE_CONF = ['high', 'moderate', 'low'], GRADE_SOURCE = ['A', 'B', 'C', 'D', 'E', 'F'], GRADE_INFO = ['1', '2', '3', '4', '5', '6'];
export function grading(c){ // -> {confidence?, reliability?: {source?, info?}}
  const out = {}, r = c && c.reliability && typeof c.reliability === 'object' && !Array.isArray(c.reliability) ? c.reliability : {}, rel = {};
  if (c && GRADE_CONF.includes(c.confidence)) out.confidence = c.confidence;
  if (GRADE_SOURCE.includes(r.source)) rel.source = r.source;
  if (GRADE_INFO.includes(r.info)) rel.info = r.info;
  if (Object.keys(rel).length) out.reliability = rel;
  return out;
}
export const clip = (s, n) => { s = str(s); return s.length > n ? s.slice(0, n) + '…' : s; };

// The draft list (meta/drafts; absent means Draft 1 alone, as the page reads it)
export function draftList(store){
  const m = store.get('meta/drafts'), md = m.exists ? up('meta/drafts', m.data).doc : null;
  const list = md && Array.isArray(md.drafts) ? md.drafts : [{id: 'main', name: 'Draft 1'}];
  return list.filter(d => d && typeof d.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(d.id))
    .map((d, i) => ({id: d.id, name: str(d.name) || `Draft ${i + 1}`, ...(d.archived === true ? {archived: true} : {})}));
}

export function loadDraft(store, id){
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new ToolError('invalid_draft', 'a draft id is 1 to 64 letters, digits, _ or -');
  const known = draftList(store).find(d => d.id === id);
  if (!known) throw new ToolError('unknown_draft', `no draft called ${id}; list_drafts gives the ids`);
  const doc = store.get('drafts/' + id), u = doc.exists ? up('drafts/*', doc.data) : {doc: null, newer: 0};
  const data = u.doc && typeof u.doc === 'object' ? u.doc : {};
  const sections = (Array.isArray(data.sections) ? data.sections : []).filter(s => s && typeof s === 'object').map(s => ({
    ...s, id: str(s.id), title: str(s.title), elements: (Array.isArray(s.elements) ? s.elements : Array.isArray(s.items) ? s.items : []).filter(e => e && typeof e === 'object')
  }));
  return {id, name: known.name, sections, exists: doc.exists, ...(u.newer ? {newer: u.newer} : {})}; // newer: saved by a newer builder (its format)
}

/* ---------- the quote check ---------- */
// One rule for the page, this server and the plugin's checker (#45): lib/quote-match.js. Letters and digits are
// compared (NFKC, lower case, link targets, HTML and soft hyphens removed); parts left out with an ellipsis must appear in order.
export const QUOTES = createRequire(import.meta.url)('../../lib/quote-match.js');
const ws = s => str(s).normalize('NFC').replace(/\s+/g, ' ').trim();

// The card's verbatim source text: its quote, qualifying quote and quote list (never its body, which is the analyst's text)
export function cardQuotes(c){
  const out = [];
  if (str(c.quote)) out.push({field: 'quote', text: c.quote});
  if (str(c.cquote)) out.push({field: 'cquote', text: c.cquote});
  if (Array.isArray(c.quotes)) c.quotes.forEach((q, i) => { if (q && str(q.text)) out.push({field: `quotes[${i}]`, text: q.text}); });
  return out;
}

// Does `quote` appear in the card word for word? Parts left out with an ellipsis must each appear, in order, in one quote.
export function checkQuote(c, quote){
  const want = ws(quote).replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
  if (want.length < 3 || !QUOTES.normalise(want, {cjk: true})) throw new ToolError('invalid_quote', 'give the quoted words to check (at least 3 characters)');
  const omissions = /\.\s*\.\s*\.|…/.test(want), srcs = cardQuotes(c);
  for (const s of srcs) if (QUOTES.inText(want, s.text)) return {verdict: 'verbatim', field: s.field, ...(omissions ? {omissions} : {})};
  if (str(c.body) && QUOTES.inText(want, c.body)) return {verdict: 'body_only'};
  return {verdict: srcs.length ? 'not_found' : 'no_quote'};
}

// A source's text from the report's Sources register (#44): the store's sourcetext/<citekey> documents (chunks ~2 … ~N; a missing chunk
// means no text), else the text a built report bakes in. null when the report holds none.
const CITEKEY = /^[A-Za-z][A-Za-z0-9-]{2,63}$/;
export function sourceText(reports, report, key){
  if (!CITEKEY.test(str(key))) return null;
  try {
    const store = reports.store(report.id), head = store.get('sourcetext/' + key);
    if (head.exists){
      const h = head.data || {}, of = Number.isInteger(h.of) && h.of >= 1 && h.of <= 99 ? h.of : 1, parts = [str(h.text)];
      for (let i = 2; i <= of; i++){ const d = store.get(`sourcetext/${key}~${i}`); if (!d.exists || typeof (d.data || {}).text !== 'string') return null; parts.push(d.data.text); }
      return parts.join('') || null;
    }
  } catch (e) { /* no store: the baked text */ }
  if (report.kind === 'standalone' || !report.built) return null;
  try { const s = (bakedData(report.page).sources || []).find(x => x && x.key === key); return s && typeof s.text === 'string' && s.text ? s.text : null; } catch (e) { return null; }
}

// The citekey and location a check is about: "[citekey, p. 4]" given, else the card's own (its citation, then its source field)
export function citeOf(c, location){
  const m = /\[\s*([A-Za-z][A-Za-z0-9-]{2,63})\s*,\s*([^\]]*)\]/.exec(str(location));
  if (m) return {key: m[1], loc: m[2].trim()};
  const own = /\[\s*([A-Za-z][A-Za-z0-9-]{2,63})\s*(?:,\s*([^\];]*))?/.exec(str(c.citation));
  const key = own ? own[1] : CITEKEY.test(str(c.source).trim()) ? str(c.source).trim() : '';
  return key ? {key, loc: str(location).trim() || str(c.loc).trim() || (own && own[2] ? own[2].trim() : '')} : null;
}

// Quoted passages in a paragraph ("..." or “...”, at least four words), for the check a suggested paragraph gets
export function quotedSpans(text){
  const out = [], re = /[“"]([^”"]{12,1500})[”"]/g; let m;
  while ((m = re.exec(str(text)))) if (m[1].trim().split(/\s+/).length >= 4) out.push(m[1].trim());
  return out.slice(0, 20);
}
