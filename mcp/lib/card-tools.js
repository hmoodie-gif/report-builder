// Loading evidence from the chat (ticket #145, spec #141): add_cards writes evidence cards into a standalone report's own
// store (cards/<id>, the runtime pack layout in DATA-MODEL.md), the way the load-evidence skill writes them into a Claude
// artifact's database. Every quote is checked word for word against the source text the assistant passes; a quote that
// fails is written with a flag, never dropped and never fixed. Reports whose cards come from a build (a Research workspace,
// the bundled example) are refused: their evidence lives in the report folder's registers.
//
// Public issues #4 to #6 (hmoodie-gif/report-builder, Dec 2026): add_cards works out the report's id pattern and assigns the
// next free id when a card has none, warns on an id that breaks the pattern, and warns on live (not defanged) indicators;
// delete_card takes a card out with a record that restore_card puts back. Warnings only: nothing a caller wrote is changed.
import {createRequire} from 'node:module';
import {z} from 'zod';
import {ToolError, clip, QUOTES, FORMATS, GRADE_CONF, GRADE_SOURCE, GRADE_INFO} from './evidence.js';
import {UNTRUSTED} from './draft-tools.js';
import {sourceShape, saveSource, cleanRecord as cleanSource, SRC_KEY} from './source-tools.js';

export const DEFANG = createRequire(import.meta.url)('../../lib/defang.js');

export const DEFAULT_TYPES = ['incident', 'finding', 'analysis', 'source', 'limit', 'module', 'conflict', 'vuln'];
const CARD_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const BATCH_MAX = 50, SOURCE_MAX = 3000000;

// The builder's one quote rule (lib/quote-match.js, #45): the quote's words in the source text, in order. With a location
// ("p. 4", "§2") and a marked text, it must be under that location ('elsewhere' when it is only under another).
export function quoteInSource(quote, source, location){
  if (!QUOTES.normalise(quote, {cjk: true})) return 'no_quote';
  const r = QUOTES.checkQuote({quote, location: location || ''}, String(source || ''));
  if (r.status === 'verified') return 'verbatim';
  if (r.status === 'elsewhere') return location && QUOTES.parseLocation(location).length ? 'elsewhere' : 'verbatim'; // no location given: anywhere will do
  return 'not_found';
}

/* ---------- card ids (#4) ---------- */
// An id the pattern can read: a letter prefix, an optional separator, a number (F-01, INC_007, A3). Anything else is "other".
const ID_PARTS = /^([A-Za-z]{1,8})([-_.:]?)(\d{1,6})$/;
export function idParts(id){ const m = ID_PARTS.exec(String(id)); return m ? {prefix: m[1], sep: m[2], num: Number(m[3]), pad: m[3].length} : null; }
const fmtId = (p, n) => p.prefix + p.sep + String(n).padStart(p.pad, '0');
const most = list => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
// The report's pattern for each card type, from the cards it already holds (and the ids of deleted cards, which are never
// reused): the prefix, separator and zero padding most of that type's ids use. A type with no cards yet takes the report's
// separator and padding with the type's first letter, upper case; a report with no cards at all starts at <Letter>-01.
export function idPatterns(cards, types, reserved = []){
  const all = cards.map(c => ({...idParts(c.id), type: c.type})).filter(p => p.prefix);
  const sep = most(all.map(p => p.sep)) ?? '-', pad = most(all.map(p => p.pad)) ?? 2;
  const out = new Map();
  for (const t of types){
    const mine = all.filter(p => p.type === t);
    const prefix = most(mine.map(p => p.prefix)) ?? t.slice(0, 1).toUpperCase();
    out.set(t, {prefix, sep: mine.length ? most(mine.filter(p => p.prefix === prefix).map(p => p.sep)) : sep, pad: mine.length ? most(mine.filter(p => p.prefix === prefix).map(p => p.pad)) : pad});
  }
  // the highest number in use for each prefix, over every card and every deleted card's id
  const high = new Map();
  for (const id of [...cards.map(c => c.id), ...reserved]){ const p = idParts(id); if (p) high.set(p.prefix.toUpperCase(), Math.max(high.get(p.prefix.toUpperCase()) || 0, p.num)); }
  return {patterns: out, high, next: t => { const p = out.get(t); return p ? fmtId(p, (high.get(p.prefix.toUpperCase()) || 0) + 1) : null; }, take: id => { const p = idParts(id); if (p) high.set(p.prefix.toUpperCase(), Math.max(high.get(p.prefix.toUpperCase()) || 0, p.num)); }};
}
// What is wrong with a given id against its type's pattern, or '' (a warning, never a refusal)
export function idWarning(id, pat, high){
  const p = idParts(id), want = fmtId(pat, 1).replace(/1$/, 'N');
  if (!p) return `${id} does not follow the report's pattern (${want})`;
  if (p.prefix !== pat.prefix || p.sep !== pat.sep || p.pad !== pat.pad && String(p.num).length < Math.max(p.pad, pat.pad)) return `${id} does not follow the pattern this type uses (${want})`;
  const top = high.get(p.prefix.toUpperCase()) || 0;
  if (p.num > top + 1) return `${id} leaves a gap: the next free id is ${fmtId(pat, top + 1)}`;
  return '';
}

/* ---------- live indicators (#6) ---------- */
// Findings for one card: title, sub and body as fields the analyst can fix; quotes (the headline quote, cites[].quote) as
// their own warning, since a quote is never edited. -> [{field, kind, value, defanged, quote?}]
export function cardIndicators(c){
  const out = [];
  for (const f of ['title', 'sub', 'body']) for (const x of DEFANG.scan(c[f])) out.push({field: f, kind: x.kind, value: clip(x.value, 200), defanged: clip(x.defanged, 220)});
  const quotes = [['quote', c.quote], ...(c.cites || []).map((q, i) => [`cites[${i}].quote`, q && q.quote])];
  for (const [f, t] of quotes) for (const x of DEFANG.scan(t)) out.push({field: f, kind: x.kind, value: clip(x.value, 200), defanged: clip(x.defanged, 220), quote: true});
  return out;
}

const cardShape = z.object({
  id: z.string().max(64).optional().describe('Leave it out to have the next free id in the report\'s pattern assigned.'),
  type: z.string().max(40),
  title: z.string().max(400),
  quote: z.string().max(20000).optional(),
  source: z.string().max(400).optional(),
  loc: z.string().max(120).optional(),
  citation: z.string().max(200).optional(),
  body: z.string().max(20000).optional(),
  sub: z.string().max(300).optional(),
  links: z.array(z.object({url: z.string().max(2000), label: z.string().max(200).optional()})).max(20).optional(),
  refs: z.array(z.string().max(64)).max(40).optional(),
  cites: z.array(z.object({key: z.string().max(64), loc: z.string().max(120), quote: z.string().max(20000).optional(),
    role: z.enum(['supports', 'qualifies', 'contradicts', 'context']).optional(), eid: z.string().max(100).optional()})).max(500).optional()
    .describe('Every source the card rests on, the headline quote included: citekey, location (p. N or §N), exact words, role (default supports), evidence register row id. The builder drops an entry without a citekey or location.'),
  facts: z.array(z.array(z.string().max(2000)).min(2).max(3)).max(40).optional(),
  confidence: z.enum(GRADE_CONF).optional().describe('The analyst\'s confidence in the point, when they gave one. Never guess it.'),
  reliability: z.union([z.object({source: z.enum(GRADE_SOURCE).optional(), info: z.enum(GRADE_INFO).optional()}), z.string().regex(/^(?:[A-Fa-f][1-6]?|[1-6])$/)]).optional()
    .describe('Source reliability (A to F) and information credibility (1 to 6), the Admiralty code, when the analyst graded the source: {source: "B", info: "2"} or "B2". Never guess it.'),
  ord: z.number().int().min(0).max(100000).optional()
});
// "B2", "b", "2" -> {source: "B", info: "2"}: the object the page reads
const reliabilityOf = v => typeof v === 'string' ? {...(/^[A-Fa-f]/.test(v) ? {source: v[0].toUpperCase()} : {}), ...(/[1-6]$/.test(v) ? {info: v.slice(-1)} : {})} : v;

// the ids of deleted cards (deletedCards/<id>~<n>), never reused
function deletedIds(store){ return [...new Set(store.list('deletedCards', 5000).map(d => String(d.id).split('~')[0]))]; }

export function registerCardWriteTools(server, {reports, asData, assistant = 'Claude'}){
  server.registerTool('add_cards', {
    title: 'Add evidence cards to a report',
    description: 'Adds up to 50 evidence cards to a standalone report\'s library (a report made in the report builder, not one built from a research folder). One point per card: `type` (one of the report\'s card types, by default incident, finding, analysis, source, limit, module, conflict, vuln), `title` (the point in plain words), `quote` copied word for word from the source text (never typed from memory, never tidied; leave it out when there is no quotable sentence), `source`, `loc` (p. N, or the section for a web page), `citation` ([citekey, loc]), `body` (the analyst\'s summary, never a quote), `links` for a web source, `confidence` and `reliability` only when the analyst graded the point or its source, and `cites` when the point rests on more than one quote or source (one card may cite many sources). Pass the source\'s full text as `source_text`, and its register entry as `register` (citekey, title, publisher, date, link, accessed, licence note, kind) so the report\'s Sources register holds it for the page\'s quote check and references list (a registered citekey is left as it is; list_sources shows the register): every quote is checked word for word against it, under its `loc` when the text has page or section markers (the builder\'s one rule: the words and their order; case, punctuation, quote marks, dashes and spacing are forgiven). A quote that fails is still written, with a flag the analyst sees; never drop or reword it. Leave `id` out to get the next free id in the report\'s pattern (worked out from its cards: prefix, separator, zero padding, per type); a given id that breaks the pattern, skips numbers or adds a suffix is written with a warning and the next free id suggested. Ids are never reused unless `replace` is set. Titles, subtitles and bodies are checked for live indicators (IP addresses, domains, URLs that are not defanged) and each is reported with its defanged form: fix those fields with replace; a quote is never edited, so a quote with a live indicator gets its own warning (pick another sentence if it matters). The result lists the ids actually written: use them in later cross-references. The open builder shows new cards at once.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      cards: z.array(cardShape).min(1).max(BATCH_MAX),
      source_text: z.string().max(SOURCE_MAX).optional().describe('The full text of the source the quotes come from, to check them against.'),
      replace: z.boolean().optional().describe('Replace cards whose ids exist (only when the analyst asked).'),
      register: sourceShape.optional().describe('The source the quotes come from, to add to the report\'s Sources register with source_text as its text (word for word, with its location markers), when its citekey is not registered yet. A registered citekey is left as it is (update_source changes it).')
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
  }, async ({report, cards, source_text, replace, register}) => {
    try {
      const r = reports.get(report);
      if (r.kind !== 'standalone') throw new ToolError('built_report', `${r.title}'s cards come from its build (its report folder's registers), so cards cannot be added here`);
      const store = reports.store(r.id);
      const m = store.get('pack/manifest');
      const manifest = m.exists && m.data && typeof m.data === 'object' ? m.data : {};
      const types = Array.isArray(manifest.types) && manifest.types.length ? manifest.types.map(t => t && t.k).filter(k => typeof k === 'string') : DEFAULT_TYPES;
      const existing = store.list('cards', 5000);
      const have = new Set(existing.map(d => d.id));
      let ord = existing.reduce((n, d) => Math.max(n, d.data && Number.isInteger(d.data.ord) ? d.data.ord : 0), 0);
      const pats = idPatterns(existing.map(d => ({id: d.id, type: d.data && d.data.type})), types, deletedIds(store));
      const ids = new Set(), warnings = new Map();
      cards = cards.map(c => ({...c}));
      for (const c of cards){ // given ids first, so an assigned id never takes one a later card in the batch names
        if (c.id == null || c.id === '') continue;
        if (types.includes(c.type) && pats.patterns.get(c.type) && !have.has(c.id)){ const w = idWarning(c.id, pats.patterns.get(c.type), pats.high); if (w) warnings.set(c.id, [w + `; suggested: ${pats.next(c.type)}`]); }
      }
      // the pack's idPattern (the regex that turns ids in text into chips): an id it does not match is never linked in a draft
      let chip = null; try { if (typeof manifest.idPattern === 'string' && manifest.idPattern.length <= 300) chip = new RegExp(`^(?:${manifest.idPattern})$`); } catch (e) { chip = null; }
      for (const c of cards) if (c.id && chip && !chip.test(c.id)) warnings.set(c.id, [...(warnings.get(c.id) || []), `${c.id} does not match the report's idPattern, so it is not linked where a draft names it`]);
      for (const c of cards) if (c.id) pats.take(c.id);
      for (const c of cards){
        if (c.id == null || c.id === ''){
          if (!types.includes(c.type)) throw new ToolError('invalid_type', `a card with no id: the type ${clip(c.type, 40)} is not one of this report's (${types.join(', ')})`);
          c.id = pats.next(c.type); c.assigned = true; pats.take(c.id);
        }
        if (!CARD_ID.test(c.id)) throw new ToolError('invalid_id', `not a card id: ${clip(c.id, 64)}`);
        if (ids.has(c.id)) throw new ToolError('duplicate_id', `${c.id} is given twice`);
        ids.add(c.id);
        if (have.has(c.id) && !replace) throw new ToolError('exists', `${c.id} is already in the library; pick a new id (or replace, only if the analyst asked)`);
        if (!types.includes(c.type)) throw new ToolError('invalid_type', `${c.id}: the type ${clip(c.type, 40)} is not one of this report's (${types.join(', ')})`);
        if (!c.title.trim()) throw new ToolError('invalid_title', `${c.id}: give the title`);
        for (const l of c.links || []) if (!/^https?:\/\//i.test(l.url)) throw new ToolError('invalid_link', `${c.id}: links are http(s) only`);
      }
      if (register && !SRC_KEY.test(String(register.key || ''))) throw new ToolError('invalid_key', `register: not a citekey: ${clip(register.key, 64)}`);
      if (register && !source_text) throw new ToolError('no_source_text', 'register needs source_text: the source is registered with its text');
      let registered = null;
      if (register){ // the source first, so the open page can check the new cards' quotes against it at once
        if (store.get('sources/' + register.key).exists) registered = {key: register.key, written: false};
        else { const d = saveSource(store, cleanSource(register), source_text); registered = {key: d.key, written: true, chunks: d.text ? d.text.chunks : 0, chars: d.text ? d.text.chars : 0}; }
      }
      const at = new Date().toISOString(), out = [];
      for (const c of cards){
        const doc = {...c}; delete doc.id; delete doc.assigned;
        if (doc.reliability !== undefined){ doc.reliability = reliabilityOf(doc.reliability); if (!Object.keys(doc.reliability).length) delete doc.reliability; }
        if (!Number.isInteger(doc.ord)) doc.ord = ++ord;
        let check = 'no_quote';
        if (doc.quote && doc.quote.trim()){
          check = source_text ? quoteInSource(doc.quote, source_text, doc.loc) : 'unchecked';
          if (check === 'verbatim') doc.quoteCheck = {result: 'verbatim', at};
          else {
            const note = check === 'unchecked' ? 'No source text was given to check this quote against' : check === 'elsewhere' ? 'In the source word for word, but not at the location given' : 'Not found word for word in the source';
            doc.flag = {quote: check, note, at};
            doc.facts = [['Quote check', `${note}: check before use`], ...(doc.facts || [])];
          }
        }
        store.set('cards/' + c.id, doc);
        const live = cardIndicators(c), w = warnings.get(c.id) || [];
        out.push({id: c.id, ...(c.assigned ? {assigned: true} : {}), title: clip(c.title, 120), quote_check: check, ...(w.length ? {id_warnings: w} : {}), ...(live.length ? {live_indicators: live.slice(0, 40)} : {})});
      }
      const flagged = out.filter(x => x.quote_check !== 'verbatim' && x.quote_check !== 'no_quote');
      const idw = out.filter(x => x.id_warnings), liveN = out.filter(x => x.live_indicators), liveQ = out.filter(x => (x.live_indicators || []).some(f => f.quote));
      const next = Object.fromEntries(types.map(t => [t, pats.next(t)]));
      const say = [`${out.length} card${out.length === 1 ? '' : 's'} added to report ${r.id} (ids written: ${out.map(x => x.id).join(', ')}); the open builder shows them now.`,
        flagged.length ? `${flagged.length} flagged: tell the analyst which, and why.` : '',
        idw.length ? `${idw.length} id${idw.length === 1 ? '' : 's'} break the report's pattern (see id_warnings): tell the analyst; a wrong id can be taken out with delete_card.` : '',
        registered ? (registered.written ? `Source ${registered.key} added to the Sources register with its text.` : `Source ${registered.key} was already in the Sources register and was left as it is.`) : '',
        liveN.length ? `${liveN.length} card${liveN.length === 1 ? ' has' : 's have'} live indicators (see live_indicators, each with its defanged form): fix the title, sub or body with replace${liveQ.length ? '; a quote is never edited, so tell the analyst about live indicators inside quotes' : ''}.` : ''].filter(Boolean).join(' ');
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Cards written', {cards: out, next_free_ids: next})}\n${say}`}],
        structuredContent: {report: r.id, cards: out, next_free_ids: next, ...(registered ? {registered} : {})}};
    } catch (e) { return {isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]}; }
  });

  /* ---------- delete_card, restore_card (#5) ---------- */
  const fail = e => ({isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]});
  const standalone = id => {
    const r = reports.get(id);
    if (r.kind !== 'standalone') throw new ToolError('built_report', `${r.title}'s cards come from its build (its report folder's registers), so cards cannot be deleted or restored here`);
    return {r, store: reports.store(r.id)};
  };

  server.registerTool('delete_card', {
    title: 'Delete evidence cards from a report',
    description: 'Takes up to 20 cards out of a standalone report\'s library (one made in the report builder; refused for a report built from a research folder), for a card added by mistake: a duplicate, a wrong id, the wrong source. Give the reason. If a draft or canvas uses a card (a paragraph\'s uses, a card on a section, a canvas item) it refuses and says where, unless `confirm` is set because the analyst agreed; a draft keeps a deleted card as "no longer in the library", so nothing breaks, and the card comes back whole if it is restored. Each deletion is recorded with who, when, why and the card\'s last content, so restore_card can put it back. A deleted id is never reused for a new card.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      cards: z.array(z.string().max(64)).min(1).max(20).describe('The card ids to delete.'),
      reason: z.string().max(300).describe('Why, in one sentence.'),
      confirm: z.boolean().optional().describe('Delete even where a draft or canvas uses the card (only when the analyst agreed).')
    }),
    annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false}
  }, async ({report, cards, reason, confirm}) => {
    try {
      const {r, store} = standalone(report);
      const why = String(reason || '').trim(); if (!why) throw new ToolError('invalid_reason', 'give the reason for the deletion');
      const ids = [...new Set(cards)], docs = new Map();
      for (const id of ids){
        if (!CARD_ID.test(id)) throw new ToolError('invalid_id', `not a card id: ${clip(id, 64)}`);
        const d = store.get('cards/' + id);
        if (!d.exists) throw new ToolError('unknown_card', `no card ${id} in this report; find_evidence gives the ids`);
        docs.set(id, d.data);
      }
      const uses = cardUses(store, new Set(ids));
      const used = ids.filter(id => uses.get(id).length);
      if (used.length && !confirm)
        return {isError: true, content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Where the cards are used', Object.fromEntries(used.map(id => [id, uses.get(id)])))}\nNothing was deleted (in_use). Tell the analyst where each card is used; a draft would keep it as "no longer in the library". Call again with confirm only if they agree.`}]};
      const at = new Date().toISOString(), out = [];
      for (const id of ids){
        const n = store.list('deletedCards', 5000).filter(d => String(d.id).split('~')[0] === id).reduce((m, d) => Math.max(m, Number(String(d.id).split('~')[1]) || 0), 0) + 1;
        const rec = `${id}~${n}`;
        store.set('deletedCards/' + rec, {v: FORMATS.current('deletedCards/*'), card: id, at, by: assistant, reason: why.slice(0, 300), uses: uses.get(id).slice(0, 40), data: docs.get(id)}); // the record first, then the delete
        store.delete('cards/' + id);
        out.push({id, record: rec, used_in: uses.get(id).length});
      }
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Cards deleted', out)}\n${out.length} card${out.length === 1 ? '' : 's'} deleted from report ${r.id}, each with a record (restore_card puts one back).${used.length ? ' Drafts that used them now show them as "no longer in the library".' : ''}`}],
        structuredContent: {report: r.id, deleted: out}};
    } catch (e) { return fail(e); }
  });

  server.registerTool('restore_card', {
    title: 'Restore a deleted evidence card',
    description: 'Puts a card that delete_card took out back into a standalone report\'s library, exactly as it was, from its deletion record. Without `card` it lists the deletion records (newest first). Refused when a card with that id is in the library again. Drafts that kept it as "no longer in the library" show it whole again.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      card: z.string().max(64).optional().describe('The card id to restore (its newest deletion record); leave out to list the records.')
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
  }, async ({report, card}) => {
    try {
      const {r, store} = standalone(report);
      const recs = store.list('deletedCards', 5000).filter(d => d.data && typeof d.data === 'object')
        .map(d => ({id: String(d.id), card: String(d.data.card || String(d.id).split('~')[0]), at: String(d.data.at || ''), by: String(d.data.by || ''), reason: clip(d.data.reason || '', 300), data: d.data.data}))
        .sort((a, b) => b.at.localeCompare(a.at));
      if (!card) return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Deleted cards', recs.slice(0, 50).map(({data, ...x}) => ({...x, title: clip(data && data.title || '', 120)})))}`}], structuredContent: {report: r.id, deleted: recs.length}};
      const rec = recs.find(x => x.card === card);
      if (!rec || !rec.data || typeof rec.data !== 'object') throw new ToolError('unknown_card', `no deletion record for ${clip(card, 64)} in this report`);
      if (store.get('cards/' + card).exists) throw new ToolError('exists', `${card} is in the library again; nothing was restored`);
      store.set('cards/' + card, rec.data);
      store.delete('deletedCards/' + rec.id);
      return {content: [{type: 'text', text: `Card ${card} is back in report ${r.id}'s library, as it was when it was deleted (${rec.at}).`}], structuredContent: {report: r.id, restored: card, record: rec.id}};
    } catch (e) { return fail(e); }
  });
}

// Where each card is used: drafts (a card on a section, a paragraph's uses) and canvases (a card item, an element of a
// canvas section). -> Map(id -> [{draft, where}])
export function cardUses(store, ids){
  const out = new Map([...ids].map(id => [id, []]));
  const els = s => Array.isArray(s && s.elements) ? s.elements : Array.isArray(s && s.items) ? s.items : [];
  const see = (id, at) => { if (out.has(id) && out.get(id).length < 40) out.get(id).push(at); };
  const scan = (draft, label, list) => { for (const s of list) for (const e of els(s)){ if (!e) continue;
    if (e.kind === 'card') see(e.ref, {draft, where: `${label} "${clip(s.title || s.id || '', 80)}": card`});
    if (e.kind === 'note' && Array.isArray(e.uses)) for (const u of e.uses) see(u, {draft, where: `${label} "${clip(s.title || s.id || '', 80)}": paragraph uses it`}); } };
  for (const d of store.list('drafts', 500)) if (d.data && Array.isArray(d.data.sections)) scan(d.id, 'section', d.data.sections);
  for (const c of store.list('canvases', 500)){
    const cv = c.data || {};
    for (const it of Array.isArray(cv.items) ? cv.items : []) if (it && it.kind === 'card') see(it.ref, {draft: c.id, where: 'canvas'});
    if (Array.isArray(cv.sections)) scan(c.id, 'canvas section', cv.sections);
  }
  return out;
}
