// Loading evidence from the chat (ticket #145, spec #141): add_cards writes evidence cards into a standalone report's own
// store (cards/<id>, the runtime pack layout in DATA-MODEL.md), the way the load-evidence skill writes them into a Claude
// artifact's database. Every quote is checked word for word against the source text the assistant passes; a quote that
// fails is written with a flag, never dropped and never fixed. Reports whose cards come from a build (a Research workspace,
// the bundled example) are refused: their evidence lives in the report folder's registers.
import {z} from 'zod';
import {ToolError, clip, QUOTES} from './evidence.js';
import {UNTRUSTED} from './draft-tools.js';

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

const cardShape = z.object({
  id: z.string().max(64),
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
  ord: z.number().int().min(0).max(100000).optional()
});

export function registerCardWriteTools(server, {reports, asData}){
  server.registerTool('add_cards', {
    title: 'Add evidence cards to a report',
    description: 'Adds up to 50 evidence cards to a standalone report\'s library (a report made in the report builder, not one built from a research folder). One point per card: `type` (one of the report\'s card types, by default incident, finding, analysis, source, limit, module, conflict, vuln), `title` (the point in plain words), `quote` copied word for word from the source text (never typed from memory, never tidied; leave it out when there is no quotable sentence), `source`, `loc` (p. N, or the section for a web page), `citation` ([citekey, loc]), `body` (the analyst\'s summary, never a quote), `links` for a web source, and `cites` when the point rests on more than one quote or source (one card may cite many sources). Pass the source\'s full text as `source_text`: every quote is checked word for word against it, under its `loc` when the text has page or section markers (the builder\'s one rule: the words and their order; case, punctuation, quote marks, dashes and spacing are forgiven). A quote that fails is still written, with a flag the analyst sees; never drop or reword it. Ids follow the report\'s pattern (e.g. F-01) and are never reused unless `replace` is set. The open builder shows new cards at once.',
    inputSchema: z.object({
      report: z.string().max(40).describe('The report id (list_drafts gives them).'),
      cards: z.array(cardShape).min(1).max(BATCH_MAX),
      source_text: z.string().max(SOURCE_MAX).optional().describe('The full text of the source the quotes come from, to check them against.'),
      replace: z.boolean().optional().describe('Replace cards whose ids exist (only when the analyst asked).')
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
  }, async ({report, cards, source_text, replace}) => {
    try {
      const r = reports.get(report);
      if (r.kind !== 'standalone') throw new ToolError('built_report', `${r.title}'s cards come from its build (its report folder's registers), so cards cannot be added here`);
      const store = reports.store(r.id);
      const m = store.get('pack/manifest');
      const manifest = m.exists && m.data && typeof m.data === 'object' ? m.data : {};
      const types = Array.isArray(manifest.types) && manifest.types.length ? manifest.types.map(t => t && t.k).filter(k => typeof k === 'string') : DEFAULT_TYPES;
      const have = new Set(store.list('cards', 5000).map(d => d.id));
      let ord = store.list('cards', 5000).reduce((n, d) => Math.max(n, d.data && Number.isInteger(d.data.ord) ? d.data.ord : 0), 0);
      const ids = new Set();
      for (const c of cards){
        if (!CARD_ID.test(c.id)) throw new ToolError('invalid_id', `not a card id: ${clip(c.id, 64)}`);
        if (ids.has(c.id)) throw new ToolError('duplicate_id', `${c.id} is given twice`);
        ids.add(c.id);
        if (have.has(c.id) && !replace) throw new ToolError('exists', `${c.id} is already in the library; pick a new id (or replace, only if the analyst asked)`);
        if (!types.includes(c.type)) throw new ToolError('invalid_type', `${c.id}: the type ${clip(c.type, 40)} is not one of this report's (${types.join(', ')})`);
        if (!c.title.trim()) throw new ToolError('invalid_title', `${c.id}: give the title`);
        for (const l of c.links || []) if (!/^https?:\/\//i.test(l.url)) throw new ToolError('invalid_link', `${c.id}: links are http(s) only`);
      }
      const at = new Date().toISOString(), out = [];
      for (const c of cards){
        const doc = {...c}; delete doc.id;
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
        out.push({id: c.id, title: clip(c.title, 120), quote_check: check});
      }
      const flagged = out.filter(x => x.quote_check !== 'verbatim' && x.quote_check !== 'no_quote');
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('Cards written', out)}\n${out.length} card${out.length === 1 ? '' : 's'} added to report ${r.id}; the open builder shows them now.${flagged.length ? ` ${flagged.length} flagged: tell the analyst which, and why.` : ''}`}],
        structuredContent: {report: r.id, cards: out}};
    } catch (e) { return {isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]}; }
  });
}
