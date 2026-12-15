// The Sources register from the chat: list_sources, add_source, update_source and delete_source write a standalone report's
// sources/<citekey> and sourcetext/<citekey>(~<n>) documents the way the page's Sources view does (srcSave, srcDelete in
// engine/template.html; DATA-MODEL.md, "Sources"), so a folder-based host can do what the load-evidence skill does in an
// artifact: register the source the cards come from, with its text, so the page's quote check and references list can read it.
// Same rules as the page: the citekey rule, the record's field limits, the text split before a location marker into chunks
// under 240,000 bytes of JSON, later chunks written first and chunk 1 last, then the record. Reports whose evidence comes from
// a build keep their sources in the report folder (extract.py), so they are refused, as add_cards refuses them.
import {z} from 'zod';
import {ToolError, clip} from './evidence.js';
import {UNTRUSTED} from './draft-tools.js';

export const SRC_KEY = /^[A-Za-z][A-Za-z0-9-]{2,63}$/;
export const SRC_KINDS = ['web', 'pdf', 'manual'];
export const SRC_CHUNK = 240000, SRC_TEXT_MAX = 8000000, SRC_CHUNKS_MAX = 99;
const URL_OK = /^https?:\/\/[^\s"'<>]+$/i;

const textPath = (key, n) => n === 1 ? 'sourcetext/' + key : `sourcetext/${key}~${n}`;
const jsonBytes = s => Buffer.byteLength(JSON.stringify(s)) - 2; // what a string adds to a JSON document

// The text in pieces, each under `max` bytes of JSON, split before a location marker where possible: the page's srcChunks
export function srcChunks(text, max = SRC_CHUNK){
  const pieces = [];
  for (const block of String(text).split(/(?=^<!--\s*(?:page|section):)/m)){
    if (jsonBytes(block) <= max){ pieces.push(block); continue; }
    for (const line of block.split(/(?<=\n)/)){ // a location longer than a chunk: by lines, and a line longer than that by characters
      if (jsonBytes(line) <= max){ pieces.push(line); continue; }
      const cs = Array.from(line); for (let i = 0; i < cs.length; i += 20000) pieces.push(cs.slice(i, i + 20000).join(''));
    }
  }
  const out = []; let cur = '', n = 0;
  for (const p of pieces){ const b = jsonBytes(p); if (cur && n + b > max){ out.push(cur); cur = ''; n = 0; } cur += p; n += b; }
  out.push(cur);
  return out;
}

// The record's fields, checked as the page's rtSource cleans them; a value the page would drop is refused here instead
const fields = {
  title: z.string().max(400).optional(),
  publisher: z.string().max(200).optional(),
  date: z.string().max(40).optional().describe('Publication date, ISO (YYYY-MM-DD) where known.'),
  url: z.string().max(2000).optional().describe('http(s) only.'),
  accessed: z.string().max(40).optional().describe('When the source was read, ISO where known.'),
  licence: z.string().max(400).optional().describe('A note on the licence or terms of use.'),
  kind: z.enum(SRC_KINDS).optional().describe('web, pdf or manual (default manual).')
};
export const sourceShape = z.object({key: z.string().max(64).describe('The citekey: letters, digits and "-", 3 to 64 characters, starting with a letter (publisher plus keyword, with the date where known).'), ...fields});
const textArg = z.string().max(SRC_TEXT_MAX).optional()
  .describe('The source\'s words, word for word, as Markdown, with a marker on its own line where each location starts: <!-- page: N --> for a PDF (N the PDF page number), <!-- section: N | heading --> for a web page (cited as §N).');

export function cleanRecord(s){
  const key = String(s.key || '');
  if (!SRC_KEY.test(key)) throw new ToolError('invalid_key', `not a citekey: ${clip(key, 64)} (letters, digits and "-", 3 to 64 characters, starting with a letter)`);
  if (s.url && !URL_OK.test(s.url)) throw new ToolError('invalid_url', `${key}: the url must be http(s), with no spaces or quotes`);
  const t = v => String(v || '').trim();
  return {key, title: t(s.title), publisher: t(s.publisher), date: t(s.date), url: t(s.url), accessed: t(s.accessed), licence: t(s.licence), kind: SRC_KINDS.includes(s.kind) ? s.kind : 'manual'};
}

const headOf = (store, key) => { const h = store.get(textPath(key, 1)); return h.exists && h.data && Number.isInteger(h.data.of) ? Math.min(Math.max(h.data.of, 1), SRC_CHUNKS_MAX) : h.exists ? 1 : 0; };
function deleteText(store, key){ for (let i = headOf(store, key); i >= 1; i--) store.delete(textPath(key, i)); }

// Writes the text (when given) and then the record, in the page's order. text undefined: the text is left as it is; '': removed.
export function saveSource(store, rec, text){
  const old = store.get('sources/' + rec.key);
  let summary = old.exists && old.data && old.data.text && typeof old.data.text === 'object' ? old.data.text : undefined;
  if (text !== undefined){
    text = String(text);
    if (text.length > SRC_TEXT_MAX) throw new ToolError('too_long', `${rec.key}: the text is over ${SRC_TEXT_MAX} characters`);
    if (text){
      const parts = srcChunks(text);
      if (parts.length > SRC_CHUNKS_MAX) throw new ToolError('too_long', `${rec.key}: the text needs more than ${SRC_CHUNKS_MAX} chunks`);
      const oldOf = headOf(store, rec.key);
      for (let i = parts.length; i >= 1; i--) store.set(textPath(rec.key, i), {v: 1, text: parts[i - 1], chunk: i, of: parts.length});
      for (let i = oldOf; i > parts.length; i--) store.delete(textPath(rec.key, i));
      summary = {chunks: parts.length, chars: text.length};
    } else { deleteText(store, rec.key); summary = undefined; }
  }
  const doc = {v: 1, ...rec, ...(summary ? {text: summary} : {}), updatedAt: new Date().toISOString()};
  store.set('sources/' + rec.key, doc);
  return doc;
}

// The citekeys a card names, picked as the page's srcsOfCard picks them (engine/template.html; keep the two in step): its citation
// groups ([key, loc; key2, loc]); its source when that is a citekey and carries the headline quote or location with no citation;
// the cquote's footer key (or that headline key) when it has a cquote; its cite groups; cites[].key; and its source when nothing else names one
const GROUP = /\[([^\[\]]{3,2000})\]/g, ITEM = /^\s*([A-Za-z][A-Za-z0-9-]{2,63})\s*(?:,|$)/;
const groupKeys = v => { const out = []; if (typeof v !== 'string') return out; for (const m of v.slice(0, 20000).matchAll(GROUP)) for (const part of m[1].split(';')){ const x = ITEM.exec(part); if (x) out.push(x[1]); } return out; };
export function cardKeys(c){
  const out = new Set(), str = k => typeof c[k] === 'string' ? c[k] : '';
  const groups = groupKeys(str('citation')), srcKey = SRC_KEY.test(str('source').trim()) ? str('source').trim() : '', head = groups[0] || srcKey;
  for (const k of groups) out.add(k);
  if (head && (str('quote').trim() || str('loc').trim())) out.add(head);
  if (str('cquote').trim()){ const f = groupKeys(str('cquoteFooter'))[0] || head; if (f) out.add(f); }
  for (const k of groupKeys(str('cite'))) out.add(k);
  for (const e of Array.isArray(c.cites) ? c.cites : []) if (e && SRC_KEY.test(String(e.key || ''))) out.add(e.key);
  if (!out.size && srcKey) out.add(srcKey);
  return out;
}
export function citedBy(store, key){ return store.list('cards', 5000).filter(d => d.data && typeof d.data === 'object' && cardKeys(d.data).has(key)).map(d => d.id); }

const brief = d => ({key: d.key, title: clip(d.title || '', 200), publisher: d.publisher || '', date: d.date || '', url: d.url || '', accessed: d.accessed || '', kind: d.kind || 'manual',
  text: d.text && typeof d.text === 'object' ? (d.text.chars > 0 ? `held (${d.text.chars} characters)` : 'emptied') : 'not recorded'});

export function registerSourceTools(server, {reports, asData}){
  const fail = e => ({isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]});
  const standalone = id => {
    const r = reports.get(id);
    if (r.kind !== 'standalone') throw new ToolError('built_report', `${r.title}'s sources come from its build (its report folder), so they are changed there, not here`);
    return {r, store: reports.store(r.id)};
  };

  server.registerTool('list_sources', {
    title: 'List a report\'s sources',
    description: 'Lists the Sources register of a standalone report: each source\'s citekey, title, publisher, dates, link, kind, whether its text is held, and the cards that cite it. Use it before add_source (to reuse a citekey rather than make a second one) and to see which cited sources are not registered yet.',
    inputSchema: z.object({report: z.string().max(40).describe('The report id (list_drafts gives them).')}),
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}
  }, async ({report}) => {
    try {
      const {r, store} = standalone(report);
      const cards = store.list('cards', 5000).filter(d => d.data && typeof d.data === 'object');
      const uses = new Map(); for (const d of cards) for (const k of cardKeys(d.data)) uses.set(k, [...(uses.get(k) || []), d.id]);
      const list = store.list('sources', 2000).filter(d => d.data && typeof d.data === 'object' && SRC_KEY.test(d.id)).map(d => ({...brief({...d.data, key: d.id}), cited_by: (uses.get(d.id) || []).slice(0, 60)}));
      const have = new Set(list.map(s => s.key)), missing = [...uses.keys()].filter(k => !have.has(k)).sort();
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Sources register', {sources: list, cited_but_not_registered: missing})}\n${list.length} source${list.length === 1 ? '' : 's'} in report ${r.id}'s register${missing.length ? `; ${missing.length} citekey${missing.length === 1 ? ' is' : 's are'} cited by cards but not registered` : ''}.`}],
        structuredContent: {report: r.id, sources: list, cited_but_not_registered: missing}};
    } catch (e) { return fail(e); }
  });

  server.registerTool('add_source', {
    title: 'Add a source to a report\'s Sources register',
    description: 'Registers one source in a standalone report\'s Sources register (the page\'s Library, Sources view), with its text, so the page\'s quote check, the evidence appendix and the references list can read it. Give the citekey the cards cite (`citation` [citekey, loc], `cites` key), the title, publisher, date, link, when it was accessed, a licence note and the kind. Pass the source\'s full text as `text`, word for word (never summarised or tidied), with location markers: <!-- page: N --> for a PDF, <!-- section: N | heading --> for a web page. Long texts are split into chunks the way the page splits them. A citekey that is already registered is refused unless `replace` is set because the analyst asked. Cards are never changed. The open builder shows the source at once.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      source: sourceShape,
      text: textArg,
      replace: z.boolean().optional().describe('Replace a source with this citekey that is already registered (only when the analyst asked). Without text, its text is kept.')
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
  }, async ({report, source, text, replace}) => {
    try {
      const {r, store} = standalone(report);
      const rec = cleanRecord(source);
      const exists = store.get('sources/' + rec.key).exists;
      if (exists && !replace) throw new ToolError('exists', `${rec.key} is already in the register; use update_source to change it, or replace only if the analyst asked`);
      const doc = saveSource(store, rec, text);
      const cites = citedBy(store, rec.key);
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Source written', {...brief(doc), cited_by: cites.slice(0, 60)})}\n${rec.key} ${exists ? 'replaced in' : 'added to'} report ${r.id}'s Sources register${doc.text ? `, with its text (${doc.text.chars} characters in ${doc.text.chunks} chunk${doc.text.chunks === 1 ? '' : 's'})` : ', without text: the quote check cannot read it until text is added'}; ${cites.length} card${cites.length === 1 ? ' cites' : 's cite'} it. The open builder shows it now.`}],
        structuredContent: {report: r.id, source: brief(doc), replaced: exists, cited_by: cites}};
    } catch (e) { return fail(e); }
  });

  server.registerTool('update_source', {
    title: 'Change a source in a report\'s Sources register',
    description: 'Changes the details of a source already in a standalone report\'s Sources register: only the fields given change, the rest are kept. `text` replaces the source\'s text (word for word, with location markers); an empty string removes it. The citekey cannot change here (cards cite it): add the source under the new citekey and delete the old one. Cards are never changed.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      key: z.string().max(64).describe('The citekey of the source to change.'),
      ...fields,
      text: textArg
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false}
  }, async ({report, key, text, ...change}) => {
    try {
      const {r, store} = standalone(report);
      const cur = SRC_KEY.test(String(key)) ? store.get('sources/' + key) : {exists: false};
      if (!cur.exists || !cur.data || typeof cur.data !== 'object') throw new ToolError('unknown_source', `no source ${clip(key, 64)} in this report's register; list_sources gives them, add_source adds one`);
      const given = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined));
      if (!Object.keys(given).length && text === undefined) throw new ToolError('nothing_to_change', 'give at least one field or the text');
      const rec = cleanRecord({...cur.data, ...given, key});
      const doc = saveSource(store, rec, text);
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Source changed', brief(doc))}\n${key} changed in report ${r.id}'s Sources register (${[...Object.keys(given), ...(text !== undefined ? [text ? 'text' : 'text removed'] : [])].join(', ')}).`}],
        structuredContent: {report: r.id, source: brief(doc), changed: [...Object.keys(given), ...(text !== undefined ? ['text'] : [])]}};
    } catch (e) { return fail(e); }
  });

  server.registerTool('delete_source', {
    title: 'Delete a source from a report\'s Sources register',
    description: 'Takes a source and its text out of a standalone report\'s Sources register, for one added by mistake or under the wrong citekey. If cards cite it, it refuses and names them, unless `confirm` is set because the analyst agreed: the cards are never changed, but their quotes can no longer be checked and the source leaves the references list. There is no undo: add_source puts a source back only if its text is given again.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      key: z.string().max(64).describe('The citekey of the source to delete.'),
      confirm: z.boolean().optional().describe('Delete even though cards cite it (only when the analyst agreed).')
    }),
    annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false}
  }, async ({report, key, confirm}) => {
    try {
      const {r, store} = standalone(report);
      if (!SRC_KEY.test(String(key)) || !store.get('sources/' + key).exists) throw new ToolError('unknown_source', `no source ${clip(key, 64)} in this report's register; list_sources gives them`);
      const cites = citedBy(store, key);
      if (cites.length && !confirm)
        return {isError: true, content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Cards that cite it', cites.slice(0, 60))}\nNothing was deleted (in_use): ${cites.length} card${cites.length === 1 ? ' cites' : 's cite'} ${key}. Tell the analyst; call again with confirm only if they agree.`}]};
      deleteText(store, key);
      store.delete('sources/' + key);
      return {content: [{type: 'text', text: `${key} and its text were deleted from report ${r.id}'s Sources register.${cites.length ? ` ${cites.length} card${cites.length === 1 ? ' still cites' : 's still cite'} it; their quotes can no longer be checked against it.` : ''}`}],
        structuredContent: {report: r.id, deleted: key, cited_by: cites}};
    } catch (e) { return fail(e); }
  });
}
