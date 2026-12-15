// A report's Draft as the plain data the shared export module takes (lib/export.js, the same file the page inlines), read
// from the report's files with no builder open. The export rules are in that module and only there; this file only reads:
//   pack      the title and quoteCite: a built report's own (baked into its page), a standalone report's pack/manifest over the base page's;
//             and exportSlug, the start of an export's file name (the module does not read it)
//   draft     drafts/<id> and its name from meta/drafts; with no Draft named, defaultDraftId's
//   cards     a standalone report's cards (its store's), cleaned as the page cleans them; a built report's baked cards, each with its
//             card edit (meta/cardedits) laid over it once the edit is cleaned the same way: an edit the page drops is dropped here.
//             A card keeps its grading (confidence, reliability), only the values on the scales
//   sources   the Sources register: the sources a built report bakes in, then the store's sources/* (the store's record wins)
//   settings  the Draft's publication settings and audience (meta/draftopts), the audience falling back to the plan's (meta/plan)
//   refOrder  meta/settings
//   style     the pack's default style, then the report's own (meta/style): the scales and the report's own wording of the reliability
//             grades with them
//   grading   the Draft's Show grading setting (meta/draftopts); each card element keeps the Draft's own grading of its card
// Everything read from a store is untrusted: each value is checked for its type and cut to the page's limits before it is used.
// Known limit: the page reads the audience from the framework text when the report has no saved plan; that is not done here.
// Nothing here writes. Usage:
//   const input = exportInput(reports, reports.get('my-report'), 'main');
//   const md = EXPORT.toMarkdown(EXPORT.exportModel(input, {pub: true}));
import {createRequire} from 'node:module';
import {bakedData, loadCards, cardEdits, EDIT_STR, EDIT_LIST, loadDraft, draftList, ToolError, FORMATS} from './evidence.js';

export const EXPORT = createRequire(import.meta.url)('../../lib/export.js');

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const cut = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const url = v => typeof v === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(v) ? v.slice(0, 2000) : '';

// The card fields the export reads, as the page keeps a card it reads from a store: text fields as strings cut to the page's
// limits, detail facts as [label, value] pairs, links with an http(s) URL. A card with no title, with an id that is not one,
// or of a type the report does not have, is not in the page's library, so it is left out here too (the types are not checked
// when none can be read).
const CARD_STR = ['title', 'body', 'quote', 'source', 'loc', 'citation', 'cquote', 'cloc', 'cquoteFooter'], CARD_LIST = ['detailFacts', 'links', 'cites'];
const CARD_ID = /^(?=.{1,64}$)[A-Za-z0-9](?:[A-Za-z0-9._:-]| (?=[A-Za-z0-9._:-]))*$/, TYPE_KEY = /^[A-Za-z][\w-]{0,23}$/;
function cleanCard(raw, id, typeKeys){
  if (!isObj(raw) || typeof id !== 'string' || !CARD_ID.test(id) || typeof raw.title !== 'string' || !raw.title.trim() || typeof raw.type !== 'string' || (typeKeys.size && !typeKeys.has(raw.type))) return null;
  const c = {id, type: raw.type};
  for (const k of CARD_STR) if (typeof raw[k] === 'string') c[k] = raw[k].slice(0, k === 'body' ? 60000 : 20000);
  const facts = (Array.isArray(raw.detailFacts) ? raw.detailFacts : []).filter(x => Array.isArray(x) && x.length >= 2).slice(0, 60)
    .map(x => [String(x[0] ?? '').slice(0, 200), String(x[1] ?? '').slice(0, 4000)]);
  if (facts.length) c.detailFacts = facts;
  const links = (Array.isArray(raw.links) ? raw.links : []).filter(l => isObj(l) && url(l.url)).slice(0, 40).map(l => ({url: l.url.slice(0, 2000), label: cut(l.label, 300) || url(l.url)}));
  if (links.length) c.links = links;
  const cites = EXPORT.readCites(raw.cites);
  if (cites.length) c.cites = cites;
  Object.assign(c, EXPORT.gradeRead(raw)); // grading: only the values on the scales
  return c;
}

// A built report's card with its card edit laid over it, as the page does it: the edited card is cleaned as a card from a store
// is, the fields the edit names are taken from the cleaned card (a value of the wrong type takes the field off), and an edit that
// leaves no card the page would show (no title, a type the report does not have) is not applied at all. Only the fields the
// page's editor writes and the export reads are touched; x.fields is untrusted.
function editedCard(base, x, typeKeys){
  const mine = Object.entries(isObj(x) && isObj(x.fields) ? x.fields : {}).filter(([k]) => EDIT_STR.includes(k) || EDIT_LIST.includes(k));
  if (!mine.length) return base;
  const merged = {...base};
  for (const [k, v] of mine){ if (v === null) delete merged[k]; else merged[k] = v; }
  const chk = cleanCard(merged, base.id, typeKeys);
  if (!chk) return base;
  const c = {...base};
  for (const [k] of mine) if (k === 'type' || CARD_STR.includes(k) || CARD_LIST.includes(k)){ if (chk[k] === undefined) delete c[k]; else c[k] = chk[k]; }
  return c;
}

// The types a standalone report's manifest sets, as the page reads them: an entry needs a key, a label and a colour; at most 16
function manifestTypes(v){
  const keys = new Set();
  for (const t of Array.isArray(v) ? v : []){
    if (!isObj(t) || typeof t.k !== 'string' || !TYPE_KEY.test(t.k) || t.k === 'note' || t.k === 'gone' || keys.has(t.k)) continue;
    if (typeof t.colour !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(t.colour) || !cut(t.label, 60).trim()) continue;
    if (keys.size < 16) keys.add(t.k);
  }
  return keys;
}

// One draft element with the page's length limits on the fields the export reads (the page cuts them as it loads a draft)
function cutElement(e){
  if (e.kind === 'card'){ // the Draft's own grading of the card: only the values on the scales, as the page keeps it
    const {grading, ...o} = e, g = isObj(grading) ? EXPORT.gradeRead(grading) : {};
    return {...o, ...(typeof e.detailsText === 'string' ? {detailsText: e.detailsText.slice(0, 20000)} : {}), ...(Object.keys(g).length ? {grading: g} : {})};
  }
  if (e.kind === 'table') return {...e, md: String(e.md ?? '').slice(0, 20000), caption: String(e.caption ?? '').replace(/\s*\n\s*/g, ' ').slice(0, 300)};
  if (e.kind === 'image') return {...e, alt: String(e.alt || '').slice(0, 300), caption: String(e.caption || '').slice(0, 300)};
  return e;
}

// One record of the Sources register, as the page reads it (each field trimmed and cut to the page's limit); null when its citekey is not one
export function sourceRecord(raw, key){
  const k = typeof key === 'string' ? key : isObj(raw) ? raw.key : '';
  if (!isObj(raw) || !EXPORT.SRC_KEY.test(String(k || ''))) return null;
  return {key: k, title: cut(raw.title, 400).trim(), publisher: cut(raw.publisher, 200).trim(), date: cut(raw.date, 40).trim(), url: url(raw.url), accessed: cut(raw.accessed, 40).trim()};
}

// One store document, upgraded to the current format in memory. -> {data, newer}: newer when a newer builder saved it (read as it is)
function read(store, kind, p, newer){
  const d = store.get(p);
  if (!d.exists || !isObj(d.data)) return null;
  let u = {doc: d.data}; if (FORMATS.kinds.includes(kind)) try { u = FORMATS.upgrade(kind, d.data); } catch (e) { u = {doc: d.data, newer: 1}; }
  if (u.newer) newer.push(p);
  return isObj(u.doc) ? u.doc : null;
}

// The Draft to export when none is named. No host keeps an "open" Draft in the store, so: of the Drafts that are not archived, the one
// saved last (the `updatedAt` of drafts/<id>, written on every save); when none of them carries a time, the first in the list. A report
// whose Drafts are all archived gives the first of them.
export function defaultDraftId(store){
  const list = draftList(store), live = list.filter(d => !d.archived);
  let best = null, at = -Infinity;
  for (const d of live){
    let t = NaN; try { const doc = store.get('drafts/' + d.id); t = doc.exists && isObj(doc.data) && typeof doc.data.updatedAt === 'string' ? Date.parse(doc.data.updatedAt) : NaN; } catch (e) {}
    if (t > at){ at = t; best = d; }
  }
  return (best || live[0] || list[0] || {id: 'main'}).id;
}

// -> the input of EXPORT.exportModel for one Draft, plus `newer`: the documents a newer builder saved (read as they are).
// draftId left out: defaultDraftId.
export function exportInput(reports, report, draftId){
  const store = reports.store(report.id), newer = [];
  const id = draftId === undefined || draftId === null || draftId === '' ? defaultDraftId(store) : draftId;
  const draft = loadDraft(store, id);
  if (draft.newer) newer.push('drafts/' + id);

  // the pack: what the page itself holds, and for a standalone report the keys its store may set
  let baked = null;
  if (report.built) try { baked = bakedData(report.page); } catch (e) { if (report.kind !== 'standalone') throw e; }
  if (!baked && report.kind !== 'standalone') throw new ToolError('not_built', `${report.title} is not built yet (python build.py ${report.pack})`);
  const own = isObj(baked && baked.pack) ? baked.pack : {};
  const slug = v => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(v) ? v : '';
  const pack = {title: cut(own.title, 400), quoteCite: own.quoteCite === 'card' ? 'card' : 'none', exportSlug: slug(own.exportSlug) || 'report'};
  const style = [own.style];
  let typeKeys = new Set((Array.isArray(own.types) ? own.types : []).filter(t => isObj(t) && typeof t.k === 'string').map(t => t.k));
  if (report.kind === 'standalone'){
    const m = read(store, 'pack/manifest', 'pack/manifest', newer) || {};
    if (cut(m.title, 200).trim()) pack.title = cut(m.title, 200).trim();
    if (m.quoteCite === 'card' || m.quoteCite === 'none') pack.quoteCite = m.quoteCite;
    if (slug(m.exportSlug)) pack.exportSlug = m.exportSlug;
    if (isObj(m.style)) style.push(m.style);
    const set = manifestTypes(m.types); if (set.size) typeKeys = set;
  }
  style.push(read(store, 'meta/style', 'meta/style', newer));

  // cards: a standalone report's are its store's, cleaned; a built report's are its page's, each with its cleaned card edit over it
  let cards;
  if (report.kind === 'standalone') cards = new Map([...loadCards(reports, report).cards].map(([cid, c]) => [cid, cleanCard(c, cid, typeKeys)]).filter(x => x[1]));
  else {
    const edits = cardEdits(reports, report); cards = new Map();
    for (const c of baked.cards) if (isObj(c) && typeof c.id === 'string') cards.set(c.id, Object.hasOwn(edits, c.id) ? editedCard(c, edits[c.id], typeKeys) : c);
  }

  // the Sources register: baked first, the store's record over it
  const sources = new Map();
  for (const raw of (baked && Array.isArray(baked.sources) ? baked.sources : []).slice(0, 2000)){ const s = sourceRecord(raw); if (s && !sources.has(s.key)) sources.set(s.key, s); }
  for (const d of store.list('sources', 2000)){
    let u; try { u = FORMATS.upgrade('sources/*', d.data); } catch (e) { u = {doc: d.data}; }
    const s = sourceRecord(u.doc, d.id); if (s) sources.set(s.key, s);
  }

  // the Draft's own settings, then the plan's audience
  const opts = read(store, 'meta/draftopts', 'meta/draftopts', newer), mine = opts && isObj(opts.drafts) && Object.hasOwn(opts.drafts, id) && isObj(opts.drafts[id]) ? opts.drafts[id] : {};
  const plan = read(store, 'meta/plan', 'meta/plan', newer), one = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const audience = one(mine.audience) || (plan && isObj(plan.why) && Array.isArray(plan.sections) ? cut(plan.why.audience, 400) : ''); // a plan the page would not read is not read here
  const set = read(store, 'meta/settings', 'meta/settings', newer);

  // an image whose stored id is not one is not on the page's draft; over-long fields are cut as the page cuts them
  const sections = draft.sections.map(sec => ({...sec, elements: sec.elements.filter(e => e.kind !== 'image' || (typeof e.asset === 'string' && /^[0-9a-f]{32}$/.test(e.asset))).map(cutElement)}));

  return {pack, draft: {id, name: draft.name, sections}, cards, sources, settings: EXPORT.settings(mine.pub), audience,
    refOrder: set && EXPORT.REF_ORDERS.includes(set.refOrder) ? set.refOrder : 'first', style: EXPORT.styleOf(...style), grading: mine.grading === true, assets: '/_blob/', newer};
}
