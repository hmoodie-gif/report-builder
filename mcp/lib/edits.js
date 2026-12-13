// The Claude edit setting and direct edits from the chat (ticket #144, spec #141; DATA-MODEL.md
// "Claude edits"). The same documents the page reads and writes:
//   meta/settings                 {v: 1, claudeEdits: 'suggest' | 'direct', refOrder?}: Suggest only (the default) or Edit directly;
//                                 refOrder ('first' | 'alpha', #46) is the page's references order, kept as it is
//   snapshots/<draft>~<n>         the whole draft as it was, taken before every direct edit (automatic ones capped at 20)
//   snapshotIndex/<draft>         their list
//   claudeEdits/<id>              the edit record: one entry per change, with why, which the page lists with Restore
// apply_edit refuses unless the report is set to Edit directly. Under Edit directly it takes a Snapshot, then writes the
// draft, then the edit record entry, and returns the diff. suggest_edit (draft-tools.js) is unchanged.
// The ChatGPT desktop app shows the same setting on the plugin's settings page (OpenAI MCP Extensions "Structured
// settings": capability openai/settings with a read tool and an update tool); registerSettingsTools adds them.
import crypto from 'node:crypto';
import {z} from 'zod';
import {loadCards, loadDraft, clip, ToolError, FORMATS} from './evidence.js';
import {paragraphQuotes, UNTRUSTED} from './draft-tools.js';

export const SNAP_AUTO_MAX = 20;
const PARA_MAX = 4000, REASON_MAX = 300, REQUEST_MAX = 2000, TITLE_MAX = 300;
const DRAFT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const hex = n => crypto.randomBytes(n).toString('hex');

/* ---------- the setting ---------- */
export function editSetting(store){
  try { const d = store.get('meta/settings'); return d.exists && d.data && d.data.claudeEdits === 'direct' ? 'direct' : 'suggest'; }
  catch (e) { return 'suggest'; }
}
export function setEditSetting(store, value){
  if (value !== 'suggest' && value !== 'direct') throw new ToolError('invalid_setting', 'the setting is suggest or direct');
  const d = store.get('meta/settings');
  const old = d.exists && d.data && typeof d.data === 'object' && !Array.isArray(d.data) ? d.data : {};
  store.set('meta/settings', {...old, v: FORMATS.current('meta/settings'), claudeEdits: value}); // other keys are kept, as the page does
  return value;
}

/* ---------- Snapshots ---------- */
function snapIndex(store, draftId){
  const d = store.get('snapshotIndex/' + draftId), list = d.exists && d.data && Array.isArray(d.data.list) ? d.data.list : [], seen = new Set();
  return list.filter(x => x && Number.isInteger(x.n) && x.n > 0 && !seen.has(x.n) && seen.add(x.n)).map(x => ({n: x.n, name: String(x.name || '').slice(0, 120), at: String(x.at || '').slice(0, 40), auto: x.auto === true}));
}
// a Snapshot of the whole draft document as it is now; returns its id <draft>~<n>
export function takeSnapshot(store, draftId, name, draftDoc){
  let list = snapIndex(store, draftId);
  const n = list.reduce((m, x) => Math.max(m, x.n), 0) + 1, at = new Date().toISOString();
  store.set(`snapshots/${draftId}~${n}`, {v: FORMATS.current('snapshots/*'), name, at, auto: true, draft: JSON.parse(JSON.stringify(draftDoc)), canvas: null});
  list.push({n, name, at, auto: true});
  const autos = list.filter(x => x.auto).sort((a, b) => a.n - b.n);
  for (const x of autos.slice(0, Math.max(0, autos.length - SNAP_AUTO_MAX))){
    list = list.filter(y => y.n !== x.n);
    try { store.delete(`snapshots/${draftId}~${x.n}`); } catch (e) {}
  }
  store.set('snapshotIndex/' + draftId, {v: FORMATS.current('snapshotIndex/*'), list});
  return `${draftId}~${n}`;
}

/* ---------- the edit itself ---------- */
const elementsOf = s => Array.isArray(s.elements) ? s.elements : Array.isArray(s.items) ? s.items : [];
const side = s => s ? {paras: elementsOf(s).filter(e => e && e.kind === 'note').map(e => String(e.text || '')), cards: elementsOf(s).filter(e => e && e.kind === 'card').map(e => String(e.ref || ''))} : null;
export function sectionDiff(before, after){
  const B = new Map(before.map(s => [s.id, s])), A = new Map(after.map(s => [s.id, s])), out = [];
  for (const a of after){
    const b = B.get(a.id);
    if (!b) out.push({id: a.id, title: String(a.title || ''), before: null, after: side(a)});
    else if (JSON.stringify(b) !== JSON.stringify(a)) out.push({id: a.id, title: String(a.title || ''), before: side(b), after: side(a)});
  }
  for (const b of before) if (!A.has(b.id)) out.push({id: b.id, title: String(b.title || ''), before: side(b), after: null});
  return out.slice(0, 60);
}

export const CHANGES = ['add_card', 'add_paragraph', 'replace_paragraph', 'remove_element', 'retitle_section', 'add_section'];

// the changed sections array (a deep copy; nothing else in the draft document changes)
function applyChange(sections, args, cards){
  const secs = JSON.parse(JSON.stringify(sections));
  const uids = new Set(secs.flatMap(s => elementsOf(s).map(e => e && e.uid)));
  const uid = () => { let u; do { u = 'e-' + hex(4); } while (uids.has(u)); uids.add(u); return u; };
  if (args.change === 'add_section'){
    const title = String(args.title || '').trim();
    if (!title) throw new ToolError('invalid_title', 'give the new section\'s title');
    const ids = new Set(secs.map(s => s.id)); let id; do { id = 's-' + hex(4); } while (ids.has(id));
    const at = args.after_section ? secs.findIndex(s => s.id === args.after_section) : secs.length - 1;
    if (args.after_section && at < 0) throw new ToolError('unknown_section', 'no section with that id to add after; read_draft gives the ids');
    secs.splice(at + 1, 0, {id, title: title.slice(0, TITLE_MAX), elements: []});
    return {secs, section: id};
  }
  const sec = secs.find(s => s.id === args.section);
  if (!sec) throw new ToolError('unknown_section', 'no section with that id in this draft; read_draft gives the ids');
  if (!Array.isArray(sec.elements)){ sec.elements = elementsOf(sec); delete sec.items; }
  const els = sec.elements;
  switch (args.change){
    case 'retitle_section': {
      const t = String(args.title || '').trim(); if (!t) throw new ToolError('invalid_title', 'give the new title');
      sec.title = t.slice(0, TITLE_MAX); break;
    }
    case 'add_card': {
      if (!args.card || !cards.has(args.card)) throw new ToolError('unknown_card', `no card ${clip(args.card || '', 80)} in this report; find_evidence gives the ids`);
      if (els.some(e => e && e.kind === 'card' && e.ref === args.card)) throw new ToolError('already_there', `${args.card} is already on this section`);
      els.push({uid: uid(), kind: 'card', ref: args.card, text: '', details: false}); break;
    }
    case 'add_paragraph': case 'replace_paragraph': {
      const t = String(args.text || '').trim(); if (!t) throw new ToolError('invalid_text', 'give the paragraph text');
      const uses = [...new Set(args.uses || [])], bad = uses.filter(id => !cards.has(id));
      if (bad.length) throw new ToolError('unknown_card', `not cards in this report: ${bad.slice(0, 5).join(', ')}`);
      if (args.change === 'add_paragraph'){
        const el = {uid: uid(), kind: 'note', text: t.slice(0, PARA_MAX), ...(uses.length ? {uses} : {})};
        const at = args.after ? els.findIndex(e => e && e.uid === args.after) : els.length - 1;
        if (args.after && at < 0) throw new ToolError('unknown_element', 'no element with that uid in this section; read_draft gives the uids');
        els.splice(at + 1, 0, el);
      } else {
        const p = els.find(e => e && e.kind === 'note' && e.uid === args.paragraph);
        if (!p) throw new ToolError('unknown_paragraph', 'no paragraph with that uid in this section; read_draft gives the uids');
        p.text = t.slice(0, PARA_MAX); if (uses.length) p.uses = uses;
      }
      break;
    }
    case 'remove_element': {
      const i = els.findIndex(e => e && e.uid === args.element);
      if (i < 0) throw new ToolError('unknown_element', 'no element with that uid in this section; read_draft gives the uids');
      els.splice(i, 1); break;
    }
    default: throw new ToolError('invalid_change', 'unknown change');
  }
  return {secs, section: sec.id};
}

/* ---------- the model-facing tool ---------- */
export function registerEditTools(server, {reports, asData, assistant = 'Claude'}){
  const fail = e => ({isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]});
  const reportArg = z.string().max(40).describe('The report id (list_drafts gives them).');

  server.registerTool('apply_edit', {
    title: 'Edit a draft directly (only under Edit directly)',
    description: `Changes a draft directly, for a change the analyst asked for, but only when the report's edit setting is Edit directly (the analyst sets it in the builder, or on the plugin's settings page in ChatGPT). Under Suggest only, the default, it refuses: use suggest_edit instead and tell the analyst they can switch. Before writing, it keeps a Snapshot of the whole draft, so the analyst can Restore it from the edit record in the builder. One change per call: add_card, add_paragraph (after the element \`after\`, else at the end), replace_paragraph, remove_element, retitle_section or add_section (after \`after_section\`, else at the end). Change only what was asked. Card quotes are verbatim: never reword one. Quotes in new text are checked word for word and failures are reported, never dropped. Give the reason and the analyst's words that asked for it. Returns the diff.`,
    inputSchema: z.object({
      report: reportArg,
      draft: z.string().max(64).describe('The draft id (list_drafts gives them).'),
      change: z.enum(CHANGES),
      section: z.string().max(64).optional().describe('The section id, from read_draft (every change but add_section).'),
      card: z.string().max(80).optional().describe('add_card: the card id.'),
      text: z.string().max(PARA_MAX).optional().describe('add_paragraph, replace_paragraph: the paragraph text (Markdown).'),
      paragraph: z.string().max(64).optional().describe('replace_paragraph: the paragraph\'s uid.'),
      element: z.string().max(64).optional().describe('remove_element: the element\'s uid.'),
      after: z.string().max(64).optional().describe('add_paragraph: put it after this element uid.'),
      after_section: z.string().max(64).optional().describe('add_section: put it after this section id.'),
      title: z.string().max(TITLE_MAX).optional().describe('retitle_section, add_section: the title.'),
      uses: z.array(z.string().max(80)).max(40).optional().describe('add_paragraph, replace_paragraph: the card ids the paragraph draws on.'),
      reason: z.string().max(REASON_MAX).describe('Why, in one sentence.'),
      request: z.string().max(REQUEST_MAX).describe('The analyst\'s words that asked for this change.')
    }),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false}
  }, async args => {
    try {
      const r = reports.get(args.report), store = reports.store(r.id);
      if (editSetting(store) !== 'direct')
        return {isError: true, content: [{type: 'text', text: `Report ${r.id} is set to Suggest only, so nothing was changed (suggest_only). Offer the change with suggest_edit instead, and tell the analyst they can switch the report to Edit directly in the builder${assistant === 'ChatGPT' ? ' or on the plugin\'s settings page' : ''} if they want you to make changes yourself.`}]};
      if (!DRAFT_ID.test(String(args.draft))) throw new ToolError('invalid_draft', 'a draft id is 1 to 64 letters, digits, _ or -');
      loadDraft(store, args.draft); // a known draft, or unknown_draft
      const reason = String(args.reason || '').trim(), request = String(args.request || '').trim();
      if (!reason) throw new ToolError('invalid_reason', 'give the reason for the change');
      if (!request) throw new ToolError('invalid_request', 'give the analyst\'s words that asked for the change');
      const cards = (() => { try { return loadCards(reports, r).cards; } catch (e) { return new Map(); } })();
      const got = store.get('drafts/' + args.draft);
      const doc = got.exists && got.data && typeof got.data === 'object' && !Array.isArray(got.data) ? got.data : {sections: []};
      const before = Array.isArray(doc.sections) ? doc.sections : [];
      const {secs, section} = applyChange(before, args, cards);
      const checks = (args.change === 'add_paragraph' || args.change === 'replace_paragraph') ? paragraphQuotes(store, r, cards, String(args.text), [...new Set(args.uses || [])]).checks : [];
      // in this order: Snapshot (and its index), the draft, the edit record entry
      const snapshot = takeSnapshot(store, args.draft, `Before ${assistant}'s edit`, doc);
      const sections = sectionDiff(before, secs);
      store.set('drafts/' + args.draft, {...doc, sections: secs, updatedAt: new Date().toISOString()});
      const id = 'ce-' + hex(5);
      const relies = [...new Set([...(args.card ? [args.card] : []), ...(args.uses || [])])].slice(0, 40);
      store.set('claudeEdits/' + id, {v: FORMATS.current('claudeEdits/*'), draft: args.draft, kind: 'direct', state: 'applied', at: new Date().toISOString(), by: assistant,
        why: {reason: reason.slice(0, REASON_MAX), request: request.slice(0, REQUEST_MAX), relies}, snapshot, suggestion: null, sections});
      const failed = checks.filter(c => !c.verbatim).length;
      return {content: [{type: 'text', text: `${UNTRUSTED}\n${asData('The change', {report: r.id, draft: args.draft, section, change: args.change, snapshot, edit_record: id, diff: sections, ...(checks.length ? {quote_checks: checks} : {})})}\nDone. A Snapshot of the draft as it was is kept (${snapshot}); the analyst can Restore it from the edit record in the builder.${failed ? ` ${failed} quote${failed === 1 ? '' : 's'} in the new text did not match any card word for word: tell the analyst.` : ''}`}],
        structuredContent: {report: r.id, draft: args.draft, section, snapshot, edit: id, diff: sections, quote_checks: checks}};
    } catch (e) { return fail(e); }
  });

  server.registerTool('get_edit_setting', {
    title: 'Read a report\'s edit setting',
    description: 'Says whether a report is set to Suggest only (the default: you offer changes with suggest_edit and the analyst accepts or dismisses them) or Edit directly (you may change a draft with apply_edit when the analyst asks, with a Snapshot first). Only the analyst changes the setting. Read-only.',
    inputSchema: z.object({report: reportArg}),
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}
  }, async ({report}) => {
    try {
      const r = reports.get(report), v = editSetting(reports.store(r.id));
      return {content: [{type: 'text', text: `Report ${r.id} is set to ${v === 'direct' ? 'Edit directly: you may change a draft with apply_edit when the analyst asks for the change.' : 'Suggest only: offer changes with suggest_edit; nothing changes until the analyst accepts.'}`}], structuredContent: {report: r.id, setting: v}};
    } catch (e) { return fail(e); }
  });
}

/* ---------- ChatGPT's plugin settings page (openai/settings) ---------- */
export const SETTINGS_READ = 'report_settings_read', SETTINGS_UPDATE = 'report_settings_update';
export const SETTINGS_CAPABILITY = {'openai/settings': {readTool: SETTINGS_READ, updateTool: SETTINGS_UPDATE}};
const LABEL = {suggest: 'Suggest only', direct: 'Edit directly'};
const FROM_LABEL = {'Suggest only': 'suggest', 'Edit directly': 'direct'};
const prop = id => 'edits_' + id;

export function settingsRead(reports){
  const properties = {}, values = {}, items = [];
  for (const r of reports.list()){
    let v = 'suggest'; try { v = editSetting(reports.store(r.id)); } catch (e) {}
    properties[prop(r.id)] = {type: 'string', title: r.title, description: 'How ChatGPT edits this report\'s drafts. Suggest only: you accept or dismiss each change in the builder. Edit directly: ChatGPT may change a draft when you ask, keeping a Snapshot first.', enum: [LABEL.suggest, LABEL.direct]};
    values[prop(r.id)] = LABEL[v];
    items.push({kind: 'property', property: prop(r.id)});
  }
  return {schema: {type: 'object', properties}, values, layout: items.length ? [{kind: 'group', title: 'How ChatGPT edits each report', items}] : []};
}

export function registerSettingsTools(server, {reports}){
  const out = r => ({content: [], structuredContent: r});
  server.registerTool(SETTINGS_READ, {
    title: 'Report Builder settings',
    description: 'The plugin\'s settings page: each report\'s edit setting. Read-only.',
    inputSchema: z.object({}).strict(),
    outputSchema: z.object({schema: z.record(z.string(), z.any()), values: z.record(z.string(), z.any()), layout: z.array(z.record(z.string(), z.any())).optional()}),
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}
  }, async () => out(settingsRead(reports)));

  // Only ChatGPT's settings page calls this: hidden from the model (MCP Apps visibility "app"), so the assistant can never
  // change a report's edit setting itself.
  server.registerTool(SETTINGS_UPDATE, {
    title: 'Change Report Builder settings',
    description: 'Called by the plugin\'s settings page when the analyst changes a report\'s edit setting. Never call it from a conversation.',
    inputSchema: z.object({set: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))}),
    outputSchema: z.object({values: z.record(z.string(), z.any())}),
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false},
    _meta: {ui: {visibility: ['app']}}
  }, async ({set}) => {
    try {
      // every change is checked before any is written, so a bad request changes nothing
      const todo = [];
      for (const [k, v] of Object.entries(set || {})){
        if (!k.startsWith('edits_')) continue;
        const value = FROM_LABEL[v] || (v === 'suggest' || v === 'direct' ? v : null);
        if (!value) throw new ToolError('invalid_setting', `${k.slice(0, 60)}: choose Suggest only or Edit directly`);
        todo.push([reports.get(k.slice('edits_'.length)), value]);
      }
      for (const [r, value] of todo) setEditSetting(reports.store(r.id), value);
      return out({values: settingsRead(reports).values});
    } catch (e) { return {isError: true, content: [{type: 'text', text: `${e && e.message || e} (${(e && e.code) || 'error'})`}]}; }
  });
}
