// One card or one draft section shown inline in the chat (F70, ticket #37, spec #31). Two model-facing tools, show_card
// and show_section, each linked to a second, small UI resource (ui://tia-report-builder/card.html) rather than the whole
// builder page: view/card.html and view/card.js, put together by build.js into dist/card-view.html.
//
// What reaches the model is text only, fenced as data like the other draft tools (draft-tools.js). What the view draws
// travels in the result's _meta (VIEW_META), which hosts pass to the view and keep out of the model's context (MCP Apps
// spec 2026-01-26, "Tool Result"). A host that drops it: the view asks the app-only op view.item for the same data.
// Everything here comes from report files and is untrusted: the view escapes all of it and opens only http(s) links.
import fs from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import {registerAppTool, registerAppResource, RESOURCE_MIME_TYPE} from '@modelcontextprotocol/ext-apps/server';
import {MCP_DIR} from './config.js';
import {loadCards, bakedData, draftList, loadDraft, clip, ToolError} from './evidence.js';
import {UNTRUSTED} from './draft-tools.js';
import {OPENAI_UI_INLINE} from './openai.js';

export const CARD_URI = 'ui://tia-report-builder/card.html';
export const VIEW_META = 'tia-report-builder/view'; // the key in a result's _meta that holds what the view draws
const CSP = {}; // no outside resources: IBM Plex is inlined (engine/fonts/, #76), as app.js
const PARAS_MAX = 12, CARDS_MAX = 30;

// The element shapes and each role's glyph (ELEMENTS.md; engine/template.html GLYPHS, ROLES, typeGlyph). Kept in step by hand.
const GLYPHS = ['square', 'diamond', 'triangle', 'disc', 'quote', 'hexagon', 'target', 'ring', 'half', 'bracket', 'shield'];
const ROLE_GLYPH = {quote: 'quote', incident: 'triangle', finding: 'disc', entity: 'square', defence: 'target', analysis: 'half', limit: 'bracket', source: 'ring', vulnerability: 'shield'};

export function cardViewHtml(){
  const file = path.join(MCP_DIR, 'dist', 'card-view.html');
  if (!fs.existsSync(file)) throw new Error('dist/card-view.html is missing: run npm install (or npm run build) in the mcp folder');
  return fs.readFileSync(file, 'utf8');
}

const str = v => typeof v === 'string' ? v : '';
const safeUrl = u => { const s = str(u).trim(); return s.length <= 2000 && /^https?:\/\/[^\s"'<>`]+$/i.test(s) ? s : ''; };
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

// A report's types: its own (a workspace's built page, a standalone report's pack/manifest), else the base template's
function typesOf(r, typeDefs){
  if (typeDefs.size || r.kind !== 'standalone' || !r.built) return typeDefs;
  try { const m = new Map(); for (const t of bakedData(r.page).pack.types || []) if (t && typeof t.k === 'string') m.set(t.k, t); return m; } catch (e) { return typeDefs; }
}
// A type as the view shows it: label, colour and glyph (the pack's own glyph, else its role's, else the next in order)
function typeView(defs, k){
  const list = [...defs.values()], i = list.findIndex(t => t.k === k), t = defs.get(k);
  if (!t) return {k: clip(str(k), 40), label: clip(str(k) || 'Card', 60)};
  const glyph = GLYPHS.includes(t.glyph) ? t.glyph : ROLE_GLYPH[t.role] || GLYPHS[i % GLYPHS.length];
  return {k: t.k, label: clip(str(t.label) || t.k, 60), glyph, ...(/^#[0-9a-fA-F]{6}$/.test(str(t.colour)) ? {colour: t.colour} : {})};
}

function cardData(c, defs){
  const quotes = [];
  if (str(c.quote)) quotes.push({text: clip(c.quote, 1500), cite: clip(str(c.citation) || [str(c.source), str(c.loc)].filter(Boolean).join(' · '), 300)});
  if (str(c.cquote)) quotes.push({label: 'Qualifying quote', text: clip(c.cquote, 1500), cite: clip(c.cquoteFooter, 300)});
  if (Array.isArray(c.quotes)) for (const q of c.quotes.slice(0, 6)) if (q && str(q.text) && q.text !== c.quote && q.text !== c.cquote) quotes.push({text: clip(q.text, 1500), cite: clip(q.src, 300)});
  const facts = (Array.isArray(c.facts) ? c.facts : []).filter(f => Array.isArray(f) && f.length >= 2).slice(0, 12)
    .map(f => [clip(String(f[0] ?? ''), 80), clip(String(f[1] ?? ''), 400), ...(safeUrl(f[2]) ? [safeUrl(f[2])] : [])]);
  const links = [], seen = new Set();
  const link = (url, label) => { const u = safeUrl(url); if (u && !seen.has(u) && links.length < 6){ seen.add(u); links.push({url: u, label: clip(str(label) || u, 200)}); } };
  for (const l of Array.isArray(c.links) ? c.links : []) if (l) link(l.url, l.label);
  link(c.link, 'Source'); link(c.url, 'Source');
  const snip = quotes.length ? '' : clip(str(c.snip) || str(c.body), 600);
  return {id: c.id, type: typeView(defs, c.type), title: clip(c.title, 300), ...(str(c.sub) ? {sub: clip(c.sub, 300)} : {}),
    ...(quotes.length ? {quotes: quotes.slice(0, 6)} : {}), ...(snip ? {snip} : {}), ...(facts.length ? {facts} : {}), ...(links.length ? {links} : {})};
}

// What the view draws for {card} or {draft?, section}: throws ToolError for anything that is not there (nothing is invented)
export function viewData(reports, r, {card, draft, section} = {}){
  const report = {id: r.id, title: clip(r.title, 200)};
  if (card !== undefined){
    const {cards, typeDefs} = loadCards(reports, r), c = cards.get(card);
    if (!c) throw new ToolError('unknown_card', `no card ${JSON.stringify(clip(str(card), 80))} in report ${r.id}; find_evidence gives the ids`);
    return {kind: 'card', report, card: cardData(c, typesOf(r, typeDefs))};
  }
  if (typeof section !== 'string' || !section) throw new ToolError('invalid_args', 'give `card`, or `section` (and `draft`)');
  const store = reports.store(r.id), d = loadDraft(store, draft || (draftList(store)[0] || {}).id || 'main');
  const sec = d.sections.find(s => s.id === section);
  if (!sec) throw new ToolError('unknown_section', `draft ${d.id} has no section ${JSON.stringify(clip(section, 64))}; read_draft gives the section ids`);
  let cards = new Map(), defs = new Map(); try { const l = loadCards(reports, r); cards = l.cards; defs = typesOf(r, l.typeDefs); } catch (e) {}
  return sectionView(report, {id: d.id, name: clip(d.name, 100)}, sec, cards, defs);
}
function sectionView(report, draft, sec, cards, defs){
  const paras = [], cited = [];
  for (const e of sec.elements){
    if (e.kind === 'note'){
      const uses = (Array.isArray(e.uses) ? e.uses : []).filter(x => typeof x === 'string' && ID.test(x)).slice(0, 20);
      cited.push(...uses);
      if (str(e.text).trim()) paras.push({text: clip(e.text, 2000), ...(uses.length ? {uses} : {})});
    } else if (e.kind === 'card' && typeof e.ref === 'string'){
      cited.push(e.ref);
      const t = str(e.text) || str(e.note);
      if (t.trim() && ID.test(e.ref)) paras.push({text: clip(t, 2000), card: e.ref});
    }
  }
  const ids = [...new Set(cited)].slice(0, CARDS_MAX);
  return {kind: 'section', report, draft, section: {id: clip(str(sec.id), 64), title: clip(str(sec.title), 300),
    ...(str(sec.claim) ? {claim: clip(sec.claim, 600)} : {}), paragraphs: paras.slice(0, PARAS_MAX), ...(paras.length > PARAS_MAX ? {more: paras.length - PARAS_MAX} : {})},
    cards: ids.map(id => { const c = cards.get(id); return c ? {id, title: clip(c.title, 200), type: typeView(defs, c.type)} : {id: clip(id, 80), missing: true}; })};
}

// What Claude hands the view from a report's Claude artifact, the master copy (#136): a card or a draft
// section as Claude read it from the artifact's database, shown as it is (untrusted, clipped and escaped like file data).
const TYPE_DEF = z.object({k: z.string().max(40), label: z.string().max(80).optional(), role: z.string().max(40).optional(), glyph: z.string().max(20).optional(), colour: z.string().max(10).optional()});
export const ARTIFACT_ARGS = {
  artifact: z.string().max(300).optional().describe('The report\'s Claude artifact link, https://claude.ai/artifact/<id>: the view\'s button opens it.'),
  report_title: z.string().max(200).optional().describe('With card_data or section_data: the report\'s title, from the artifact\'s pack/manifest.'),
  types: z.array(TYPE_DEF).max(40).optional().describe('With card_data or section_data: the artifact\'s card types (pack/manifest types), for labels and colours.')
};
const ART = /^https:\/\/claude\.ai\/(?:artifact|public\/artifacts)\/[A-Za-z0-9_-]{6,80}(?:[/?#][^\s"'<>`]{0,200})?$/;
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
export function handedView({card_data, section_data, cards_data, draft, report_title, types, artifact}){
  const defs = new Map(); for (const t of Array.isArray(types) ? types : []) if (t && typeof t.k === 'string') defs.set(t.k, t);
  const report = {id: '', title: clip(str(report_title) || 'Report', 200), ...(ART.test(str(artifact)) ? {artifact: artifact} : {})};
  if (card_data !== undefined){
    if (!plain(card_data) || !ID.test(str(card_data.id)) || !str(card_data.title)) throw new ToolError('invalid_card', 'card_data must be a card as stored in the artifact (cards/<id>): an id and a title at least');
    return {kind: 'card', report, card: cardData(card_data, defs)};
  }
  if (!plain(section_data) || !Array.isArray(section_data.elements || section_data.items)) throw new ToolError('invalid_section', 'section_data must be one section of drafts/<id> as stored in the artifact: id, title, elements');
  const cards = new Map(); for (const c of Array.isArray(cards_data) ? cards_data.slice(0, CARDS_MAX) : []) if (plain(c) && ID.test(str(c.id))) cards.set(c.id, c);
  const sec = {...section_data, elements: (section_data.elements || section_data.items).filter(plain)};
  return sectionView(report, {id: clip(str(draft) || 'main', 64), name: clip(str(draft) || 'Draft', 100)}, sec, cards, defs);
}

// What the model is told about what it showed: the same content, with type labels, fenced as data
function forModel(v){
  const ty = t => t && t.label;
  if (v.kind === 'card') return {report: v.report.id, card: {...v.card, type: ty(v.card.type)}};
  return {report: v.report.id, draft: v.draft, section: v.section, cited_cards: v.cards.map(c => c.missing ? {id: c.id, title: '(not in the library)'} : {id: c.id, type: ty(c.type), title: c.title})};
}

export const VIEW_OPS = {
  // the view's fallback when a host drops the tool result's _meta (not an engine op; the builder page never calls it)
  'view.item': {
    describe: 'What the inline card or section view shows: a card ({card}) or a draft section ({draft?, section}).',
    input: {card: z.string().max(80).optional(), draft: z.string().max(64).optional(), section: z.string().max(64).optional()},
    run: (ctx, a) => viewData(ctx.reports, ctx.report, a)
  }
};

export function registerCardTools(server, {reports, asData}){
  registerAppResource(server, 'Report Builder card view', CARD_URI, {description: 'One evidence card or one draft section of a report, shown inline in the chat.'},
    async () => ({contents: [{uri: CARD_URI, mimeType: RESOURCE_MIME_TYPE, text: cardViewHtml(), _meta: {ui: {csp: CSP, prefersBorder: false}, ...OPENAI_UI_INLINE}}]}));

  const RO = {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false};
  const reportArg = z.string().max(40).describe('The report id (list_drafts gives them).');
  const show = (name, def, label, after) => registerAppTool(server, name, {...def, annotations: RO, _meta: {ui: {resourceUri: CARD_URI, visibility: ['model']}}}, async args => {
    try {
      const handed = args.card_data !== undefined || args.section_data !== undefined;
      if (!handed && typeof args.report !== 'string') throw new ToolError('invalid_args', 'give `report` (a report folder here), or the item itself from the Claude artifact (card_data / section_data)');
      const v = handed ? handedView(args) : viewData(reports, reports.get(args.report), args);
      if (!handed && ART.test(str(args.artifact))) v.report.artifact = args.artifact;
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData(label(v), forModel(v))}\n${after}`}], _meta: {[VIEW_META]: v}};
    } catch (e) {
      return {isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]};
    }
  });

  show('show_card', {
    title: 'Show an evidence card in the chat',
    description: 'Shows one evidence card inline in the chat, for the analyst to read: its type, id, title, verbatim quote with citation, facts and source links, with a button to open the whole report. This is the small in-chat view for small tasks (see one card, after fixing or adding one); a whole report opens as its Claude artifact (open_report). For a report whose master copy is a Claude artifact, pass the card as you read it from the artifact\'s database (card_data, cards/<id>) with the artifact link; for a report folder here, pass report and card. Read-only.',
    inputSchema: z.object({report: reportArg.optional(), card: z.string().max(80).optional().describe('The card id, for a report folder here.'),
      card_data: z.record(z.string(), z.unknown()).optional().describe('The card itself, as stored in the Claude artifact\'s database (cards/<id>), with its id.'), ...ARTIFACT_ARGS})
  }, v => `Card ${v.card.id} shown to the analyst`, 'The card is shown to the analyst in the chat. Its quote is verbatim; find_evidence reads the card in full.');

  show('show_section', {
    title: 'Show a draft section in the chat',
    description: 'Shows one section of a draft inline in the chat, for the analyst to read: its title, the claim it argues, its paragraphs and the cards it cites, with a button to open the whole report. The small in-chat view for small tasks; a whole report opens as its Claude artifact (open_report). For a report whose master copy is a Claude artifact, pass the section as you read it from the artifact\'s drafts/<id> (section_data) and the cards it cites (cards_data), with the artifact link; for a report folder here, pass report, draft and section (read_draft gives the ids; draft defaults to the first). Read-only.',
    inputSchema: z.object({report: reportArg.optional(), draft: z.string().max(64).optional().describe('The draft id.'), section: z.string().max(64).optional().describe('The section id, for a report folder here.'),
      section_data: z.record(z.string(), z.unknown()).optional().describe('The section itself, from the artifact\'s drafts/<id> (id, title, claim, elements).'),
      cards_data: z.array(z.record(z.string(), z.unknown())).max(30).optional().describe('The cards the section cites, from the artifact\'s cards/<id>.'), ...ARTIFACT_ARGS})
  }, v => `Section ${v.section.id} of draft ${v.draft.name} shown to the analyst`, 'The section is shown to the analyst in the chat. read_draft reads the whole draft.');
}
