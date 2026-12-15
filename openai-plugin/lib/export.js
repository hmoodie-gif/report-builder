// The export rules: one copy, for the page and for Node. What is in a report and how it is laid out is decided here and
// only here. Shared like quote-match.js and defang.js: build.py inlines this file into engine/template.html (the
// /*__EXPORT__*/ placeholder) and mcp/ requires it from here. Plain JavaScript, no DOM, no I/O, no state: every function
// is a pure function of what it is given. It rests on one other shared file, the indicator recogniser (lib/defang.js):
// RB_DEFANG in the page, where it is inlined first, and required from beside this file in Node.
//
// INTERFACE
//
//   exportModel(input, {pub})  -> model     plain data in, the export model out ({pub: true}: For publication)
//   toMarkdown(model)          -> string    a renderer: it only lays a model out, it never decides what is in the report
//   toDocx(model, opts)        -> Uint8Array  the Word renderer (a .docx file). It lives in lib/docx.js with its Markdown parser
//                                           and zip writer; opts.images gives the bytes of the stored images (see that file)
//   toHtml(model, {images})    -> string    a renderer: one self-contained HTML file, styled for the screen and for print
//
// A new format is one more renderer, (model) => output, with a case for every block type. A new appendix is one more
// entry in APPENDICES. Neither needs a change to the other.
//
// input (plain data; nothing is changed; anything of the wrong type reads as empty, a card or source that is not an object as missing):
//   pack      {title, quoteCite}              the report's title; quoteCite 'card' sets a card's citation after its quote
//   draft     {id, name, sections: [{id, title, elements: [Element]}]}
//               Element, by kind:  card   {uid, ref, text, details, detailsText?, grading?}   ref: the card id; details true puts the
//                                                                                   card's details in the report; grading: the Draft's
//                                                                                   own grading of the card ({confidence?, reliability?})
//                                  note   {uid, text, uses?: [card id]}             a paragraph and the cards it rests on
//                                  table  {uid, md, caption, wide?}
//                                  image  {uid, asset, alt, caption}
//                                  visual                                           a note to self: never in the report
//   cards     Map(id -> card), [card] or {id: card}, with any card edits already applied. A card marked `gone` and a
//             card that is missing are treated alike: left out. A card may carry its grading: `confidence` (high, moderate, low)
//             and `reliability` ({source: 'A' to 'F', info: '1' to '6'}); a value off the scales reads as not graded.
//   sources   Map(citekey -> source) or [source]: the Sources register ({key, publisher, title, date, url, accessed})
//   settings  the Draft's publication settings: {status, marking, asOf, credit, suffix, sources, evidence, defang,
//             indicators}; read through settings(), which fills the defaults
//   audience  who the Draft is for (the publication header)
//   refOrder  'first' (order of first citation) or 'alpha': the order of the References list
//   style     {mark, dateFormat, uncertaintyScale, reliabilityScale, reliabilityLabels}: the report's style settings, already
//             resolved (styleOf lays several layers over each other; reliabilityLabels grade by grade)
//   grading   true: Show grading, a setting of the Draft. Each card in the report gets its grading, "(Confidence: High;
//             reliability: B2, Usually reliable, Probably true)", after its quote's citation, or on a line of its own when the
//             card has no quote. The grading is the card's own with the Draft's laid over it part by part; a part whose scale
//             the style sets to none (or an uncertainty scale with no confidence levels) is left out.
//   assets    the URL prefix of a stored image ('/_blob/' by default)
//
// model (v 1):
//   {v: 1, title, draft: {id, name}, sections: [Section], appendices: [Appendix], pub: null | {title, lines: [[label, value]], credit}}
//   Section  = {id, title, blocks: [Block]}     title is never empty ('Untitled section'); a section with no title and no blocks is left out
//   Appendix = {id, title, blocks: [Block]}     rendered after the last section, as a section is ("## <title>" in Markdown)
//   Block    = {type, from, ...}                from = {uid, kind, ref?}: the draft element it came from (ref: the card id)
//     {type: 'heading', level: 3, text}         a card's title, as the heading of what the card adds
//     {type: 'markdown', md}                    text the author wrote (a paragraph, a card's report text) or a card's details: Markdown
//                                               source, kept as written (trimmed); a renderer for another format parses it
//     {type: 'quote', text, cite}               a card's quote, word for word; cite is what is set after it: the citation, then the
//                                               grading when Show grading is on ('' when neither)
//     {type: 'table', md, caption, wide}        one Markdown table, its caption and the Wide switch
//     {type: 'image', alt, caption, asset, src} asset: the stored image id; src: its URL (assets + asset)
//   pub (For publication only): "# <title>", one line per header field, then the credit line, above the sections.
//
// INDICATORS (an IP address, a domain, a URL, an email address, a file hash: lib/defang.js finds them)
//   Defang indicators (settings.defang) writes every live indicator in its defanged form (hxxps://evil.example[.]com,
//   198.51.100[.]7, name[@]example[.]com) so nothing in the report can be clicked or resolved by accident. It is done here,
//   on the model, so every renderer gets the same text; the stored Draft and the cards are never changed. It reaches section
//   titles, every block of every section, the publication header and each card's title in the Evidence appendix.
//   It is done last: the appendices are built from the sections as written, so a citation, a source and a location are read
//   before anything is rewritten.
//   The indicator appendix (settings.indicators) lists each indicator in the report's sections once: the indicator (always
//   in its defanged form), its type, the sections it appears in (their titles defanged too) and the cards it came from.
//   Both settings are true (every export), false (never) or left out: then they are on for the For publication export
//   only, and the plain export is as before.
//   What is not an indicator:
//   - a URL that resolves to a Source, that is the `url` of a record in the Sources register or one of a card's `links`.
//     Those stay live wherever they are written, and the References list and the Sources appendix are never defanged or
//     listed (they name sources: NOT_DEFANGED). isSourceUrl is that rule, in one place;
//   - anything inside a citation group, "[cisa-aa22, §4.2.1.3]" (citeSpans: the groups citeScan reads), a quote's citation
//     (`cite`) and a card's source and location in the Evidence appendix. A citation is never rewritten, so the References
//     list and the pre-export check read the same citations whether the export is defanged or not.
//   liveScan (what the pre-export check lists) and linkLive (may a renderer make this URL a link) rest on the same rules.
//   An explicit Markdown link, [text](url), with or without a title: when the URL resolves to a Source it is left as
//   written. Any other is an indicator: a renderer shows the text and the address and makes no link (linkLive), and with
//   Defang indicators on the export writes "text (hxxps://evil.example[.]com/x)", so no Markdown tool can turn it into a
//   link either. The same goes for an image loaded from an address ("![alt](url)" becomes "alt (url)"), an address in
//   angle brackets ("<url>" loses them) and a link definition ("[ref]: url" has its bracket escaped): mdUnlink.
//
// APPENDICES: [(model, ctx, safe) => {id, title, blocks} | null], called in order once the sections are built (as written:
// nothing is defanged yet; safe(text) gives a text as this export will write it); each sees the
// appendices added before it in model.appendices. ctx is context(input): the input read once, with cards and sources as
// Maps and element(uid) for the draft element a block came from. Built in: Sources (from the cards, For publication),
// Evidence (For publication), Indicators, References.
//
// Before an export, the page and the export_draft tool show what to look at first: citeFindings(model, input) (a citekey the
// Sources register does not hold, a citation with no location, a card id cited as a source) and liveFindings(model, input)
// (indicators written live, read with lib/defang.js; never a URL that resolves to a Source). Each gives
// rows {sec, secTitle, kind, label, cite, where}; they only report, nothing is taken out of the report. orderFindings(model, rows)
// is how both list them: each row once, in report order.
//
// Also here, because the export rests on them and the page uses the same rule elsewhere: srcsOfCard (every source a card
// cites), citeScan (the one parser of citations in text the analyst wrote), refCites and refKeys (the citations and the
// citekeys of a model), readCites (a card's `cites` list as read), cardDetails (what "Add to report" adds for a card), and
// the grading tables and readers (GRADE_CONF, GRADE_REL, gradeRead, gradeLabels, gradeOf, gradeScales, gradeLabel, gradeText).
'use strict';
const RB_EXPORT = (() => {
  const DEFANG = typeof RB_DEFANG !== 'undefined' ? RB_DEFANG : require('./defang.js'); // the indicator recogniser: inlined before this file in the page
  const TABLE_WIDE_MARK = '<!-- table: wide -->'; // an HTML comment line just above a wide table, hidden by other Markdown tools
  const SRC_KEY = /^[A-Za-z][A-Za-z0-9-]{2,63}$/, SRC_LOC = /^(?:pp?\.|§)\s?\S/, SRC_ROLES = ['supports', 'qualifies', 'contradicts', 'context'],
    SRC_CITES_MAX = 500, SRC_EID = /^[A-Za-z0-9][A-Za-z0-9._:~-]{0,99}$/;
  const SRC_GROUP = /\[([^\[\]]{3,2000})\]/g, SRC_ITEM = /^\s*([A-Za-z][A-Za-z0-9-]{2,63})\s*(?:,\s*([^]*?))?\s*$/;
  const CITE_CARDID = /^[A-Z]{1,5}-\d{1,3}[A-Za-z]?$/, CITE_PART = /^([A-Za-z][A-Za-z0-9-]{2,63})(?:\s*,\s*|\s+)([^]+)$/;
  const STATUSES = ['Draft', 'Final'], REF_ORDERS = ['first', 'alpha'], INDICATORS_MAX = 2000;
  const STYLE_DEFAULT = {mark: '', dateFormat: 'en-US', uncertaintyScale: 'first-cti-sig', reliabilityScale: 'admiralty'};
  const UNCERTAINTY_SCALES = ['first-cti-sig', 'icd-203', 'phia', 'none'], RELIABILITY_SCALES = ['admiralty', 'none'];
  const GRADE_NO_CONF = ['none', 'phia']; // uncertainty scales with no confidence levels: confidence is not offered, shown or exported under them
  const GRADE_CONF = {high: 'High', moderate: 'Moderate', low: 'Low'}; // a card's confidence: the confidence levels of the uncertainty scales
  const GRADE_REL = {source: {A: 'Completely reliable', B: 'Usually reliable', C: 'Fairly reliable', D: 'Not usually reliable', E: 'Unreliable', F: 'Reliability cannot be judged'},
    info: {1: 'Confirmed by other sources', 2: 'Probably true', 3: 'Possibly true', 4: 'Doubtful', 5: 'Improbable', 6: 'Truth cannot be judged'}}; // the Admiralty code's own wording; a style's reliabilityLabels rewords a grade
  const GRADE_PARTS = [['confidence', 'Confidence'], ['source', 'Source reliability'], ['info', 'Information credibility']], GRADE_LABEL_MAX = 60;
  const txt = v => typeof v === 'string' ? v : '';
  const num = v => typeof v === 'number' ? String(v) : txt(v); // text, or a number as its digits
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  /* ---------- the input, read once ---------- */
  // The Draft's publication settings with the defaults filled in: the Evidence appendix and Sources from the cards are on unless the draft turns them off.
  // defang and indicators: true (every export), false (never), or null when the draft has not said: on for the For publication export only (settingOn)
  function settings(raw){
    const p = isObj(raw) ? raw : {}, one = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    return {status: STATUSES.includes(p.status) ? p.status : 'Draft', marking: one(p.marking), asOf: typeof p.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.asOf) ? p.asOf : '',
      credit: one(p.credit), suffix: one(p.suffix), sources: typeof p.sources === 'boolean' ? p.sources : true, evidence: typeof p.evidence === 'boolean' ? p.evidence : true,
      defang: typeof p.defang === 'boolean' ? p.defang : null, indicators: typeof p.indicators === 'boolean' ? p.indicators : null};
  }
  const settingOn = (v, pub) => typeof v === 'boolean' ? v : !!pub; // a setting that is on for publication unless the draft says otherwise
  // The style settings the export reads, from one or more layers (the pack's default style, then the report's own): a later layer wins field by
  // field, and a field that does not fit is left to the layer before it
  function styleOf(...layers){
    const s = {...STYLE_DEFAULT};
    for (const o of layers){
      if (!isObj(o)) continue;
      if (Object.hasOwn(o, 'mark') && typeof o.mark === 'string') s.mark = o.mark.replace(/[^\p{L}\p{N} &.,'()\/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (typeof o.dateFormat === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(o.dateFormat)){ try { if (Intl.DateTimeFormat.supportedLocalesOf([o.dateFormat]).length) s.dateFormat = o.dateFormat; } catch (e) {} }
      if (UNCERTAINTY_SCALES.includes(o.uncertaintyScale)) s.uncertaintyScale = o.uncertaintyScale;
      if (RELIABILITY_SCALES.includes(o.reliabilityScale)) s.reliabilityScale = o.reliabilityScale;
      const labels = mergeLabels(s.reliabilityLabels, gradeLabels(o.reliabilityLabels)); if (labels) s.reliabilityLabels = labels;
    }
    return s;
  }

  /* ---------- grading: confidence and source reliability on a card ----------
     Two shapes: stored {confidence?, reliability?: {source?, info?}} (on a card, and in a draft element's `grading`); flat {confidence, source,
     info} ('' for none) to work with. gradeRead is the one reader of the stored shape, gradeLabels of a style's own wording. */
  const styleText = (v, n) => String(v).replace(/[^\p{L}\p{N} &.,'()\/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n); // a name that can sit in a prompt and a header
  // A style's reliabilityLabels (untrusted) -> {source: {A: text}, info: {"1": text}} with only the labels that fit, or null when it is not that shape.
  // R (optional): a recorder with add(code, field, detail), told every label cut short.
  function gradeLabels(raw, R){
    if (!isObj(raw) || Object.keys(raw).some(g => !Object.hasOwn(GRADE_REL, g) || !isObj(raw[g]) || Object.entries(raw[g]).some(([k, x]) => !Object.hasOwn(GRADE_REL[g], k) || typeof x !== 'string'))) return null;
    const out = {};
    for (const g of Object.keys(raw)) for (const [k, x] of Object.entries(raw[g])){ if (R && x.length > GRADE_LABEL_MAX) R.add('too-long', 'style', {max: GRADE_LABEL_MAX}); const v = styleText(x, GRADE_LABEL_MAX); if (v) (out[g] = out[g] || {})[k] = v; }
    return out;
  }
  // One layer's wording laid over another's grade by grade, so wording one grade keeps the earlier layer's wording of the others. -> undefined when neither has any
  function mergeLabels(a, b){
    const out = {};
    for (const g of Object.keys(GRADE_REL)){ const m = {...(isObj(a) && a[g]), ...(isObj(b) && b[g])}; if (Object.keys(m).length) out[g] = m; }
    return Object.keys(out).length ? out : undefined;
  }
  // The grading on a card or in an element's `grading` (untrusted) -> the stored shape, only what fits. R (optional): a recorder with add(code, field),
  // told what was left out; field: the name it is reported under
  function gradeRead(raw, R, field){
    const g = {}, has = k => !!raw && typeof raw === 'object' && Object.hasOwn(raw, k), add = f => { if (R) R.add('grading', field || f); };
    if (has('confidence')){ if (typeof raw.confidence === 'string' && Object.hasOwn(GRADE_CONF, raw.confidence)) g.confidence = raw.confidence; else add('confidence'); }
    if (has('reliability')){
      const r = raw.reliability, o = {}; let bad = !isObj(r);
      if (!bad) for (const k of ['source', 'info']) if (Object.hasOwn(r, k)){ if (typeof r[k] === 'string' && Object.hasOwn(GRADE_REL[k], r[k])) o[k] = r[k]; else bad = true; }
      if (bad) add('reliability');
      if (Object.keys(o).length) g.reliability = o;
    }
    return g;
  }
  const gradeFlat = g => ({confidence: (g && g.confidence) || '', source: (g && g.reliability && g.reliability.source) || '', info: (g && g.reliability && g.reliability.info) || ''});
  const gradeNest = f => ({...(f.confidence ? {confidence: f.confidence} : {}), ...(f.source || f.info ? {reliability: {...(f.source ? {source: f.source} : {}), ...(f.info ? {info: f.info} : {})}} : {})});
  // Which parts a style offers: a scale set to none, or an uncertainty scale with no confidence levels, hides its part everywhere
  function gradeScales(style){ const s = isObj(style) ? style : STYLE_DEFAULT, rel = s.reliabilityScale !== 'none'; return {confidence: !GRADE_NO_CONF.includes(s.uncertaintyScale), source: rel, info: rel}; }
  const gradeLabel = (part, k, style) => part === 'confidence' ? GRADE_CONF[k] : ((((isObj(style) && style.reliabilityLabels) || {})[part] || {})[k] || GRADE_REL[part][k]); // a grade's wording: the style's own, else the scale's
  // card id -> the grading a draft gives it (flat): its first element of that card that carries one
  function draftGrades(sections){
    const m = new Map();
    for (const s of Array.isArray(sections) ? sections : []) for (const e of (isObj(s) && Array.isArray(s.elements) ? s.elements : [])) if (isObj(e) && e.kind === 'card' && e.grading && !m.has(e.ref)) m.set(e.ref, gradeFlat(gradeRead(e.grading)));
    return m;
  }
  // The grading that applies to a card (flat): its own, the draft's (flat, or none) laid over it part by part, less any part whose scale is off
  function gradeOf(c, d, style){
    const g = gradeFlat(gradeRead(c)), on = gradeScales(style);
    for (const [p] of GRADE_PARTS){ if (d && d[p]) g[p] = d[p]; if (!on[p]) g[p] = ''; }
    return g;
  }
  function gradeText(g, style){ // "Confidence: High; reliability: B2, Usually reliable, Probably true", or '' when there is none
    const rel = g.source || g.info ? `reliability: ${g.source}${g.info}, ${[g.source && gradeLabel('source', g.source, style), g.info && gradeLabel('info', g.info, style)].filter(Boolean).join(', ')}` : '';
    const t = [g.confidence ? `confidence: ${gradeLabel('confidence', g.confidence, style)}` : '', rel].filter(Boolean).join('; ');
    return t ? t[0].toUpperCase() + t.slice(1) : '';
  }
  // What Show grading puts after a card's citation in the report: "(…)", or '' when the Draft does not show grading or the card has none
  function gradeNote(c, id, ctx){
    if (!ctx.grading) return '';
    const t = gradeText(gradeOf(c, ctx.grades.get(id), ctx.style), ctx.style); return t ? `(${t})` : '';
  }
  const toMap = (v, key) => v instanceof Map ? v : new Map((Array.isArray(v) ? v : isObj(v) ? Object.entries(v).map(([k, x]) => isObj(x) ? {...x, [key]: k} : null) : [])
    .filter(x => isObj(x) && typeof x[key] === 'string').map(x => [x[key], x]));
  // One draft element as the rules read it: the fields of its kind, each of the right type. An element of an unknown kind is left out.
  function elementOf(it, uid){
    if (!isObj(it)) return null;
    if (it.kind === 'card'){
      if (typeof it.ref !== 'string') return null;
      const g = isObj(it.grading) ? gradeRead(it.grading) : {};
      return {uid, kind: 'card', ref: it.ref, text: String(it.text ?? it.note ?? ''), details: it.details === true, ...(typeof it.detailsText === 'string' ? {detailsText: it.detailsText} : {}), ...(Object.keys(g).length ? {grading: g} : {})};
    }
    if (it.kind === 'note'){ const uses = [...new Set((Array.isArray(it.uses) ? it.uses : []).filter(r => typeof r === 'string'))]; return {uid, kind: 'note', text: String(it.text || ''), ...(uses.length ? {uses} : {})}; }
    if (it.kind === 'table') return {uid, kind: 'table', md: String(it.md ?? ''), caption: String(it.caption ?? '').replace(/\s*\n\s*/g, ' '), ...(it.wide === true ? {wide: true} : {})};
    if (it.kind === 'image') return typeof it.asset !== 'string' || !it.asset ? null : {uid, kind: 'image', asset: it.asset, caption: String(it.caption || ''), alt: String(it.alt || '')};
    if (it.kind === 'visual') return {uid, kind: 'visual'};
    return null;
  }
  function context(input){
    if (input && input.rbExportContext === true) return input;
    const i = isObj(input) ? input : {}, pack = isObj(i.pack) ? i.pack : {}, d = isObj(i.draft) ? i.draft : {};
    const byUid = new Map(), seen = new Set(); let n = 0;
    const uidOf = v => { let u = String(v || '').replace(/[^\w-]/g, ''); while (!u || seen.has(u)) u = 'x' + (++n); seen.add(u); return u; };
    const sections = (Array.isArray(d.sections) ? d.sections : []).filter(isObj).map(s => ({id: String(s.id || ''), title: String(s.title ?? ''),
      elements: (Array.isArray(s.elements) ? s.elements : Array.isArray(s.items) ? s.items : []).map(it => elementOf(it, isObj(it) ? uidOf(it.uid) : '')).filter(Boolean)}));
    for (const s of sections) for (const e of s.elements) byUid.set(e.uid, e);
    return {rbExportContext: true, pack: {title: txt(pack.title), quoteCite: pack.quoteCite === 'card' ? 'card' : 'none'},
      draft: {id: txt(d.id), name: txt(d.name) || 'Draft', sections}, cards: toMap(i.cards, 'id'), sources: toMap(i.sources, 'key'),
      settings: settings(i.settings), audience: txt(i.audience), refOrder: REF_ORDERS.includes(i.refOrder) ? i.refOrder : 'first',
      style: styleOf(i.style), grading: i.grading === true, grades: draftGrades(sections), assets: typeof i.assets === 'string' ? i.assets : '/_blob/', element: uid => byUid.get(uid) || null};
  }
  const cardOf = (ctx, id) => { const c = ctx.cards.get(id); return isObj(c) && !c.gone ? c : null; };

  /* ---------- what is in the report ---------- */
  // What "Add to report" adds for a card: its body, then its detail facts as a list
  function cardDetails(c){
    const out = [], body = txt(c && c.body).trim();
    if (body) out.push(body);
    const f = (c && Array.isArray(c.detailFacts) ? c.detailFacts : []).filter(x => Array.isArray(x) && x[1] && String(x[1]).trim()).map(([k, v]) => `- **${k}:** ${String(v).replace(/\s+/g, ' ').trim()}`);
    if (f.length) out.push(f.join('\n'));
    return out.join('\n\n');
  }
  // the details an element puts in the report: the author's edit when there is one, else the card's own
  const detailsOf = (it, c) => typeof it.detailsText === 'string' ? it.detailsText.trim() : cardDetails(c);
  // Section titles, the author's own points, tables and images are in the report; a card is in the report once its details are added
  // (or it has report text of its own). Any other card only supports its section. A visual element is a note to self: never in the report.
  const inReport = it => it.kind === 'card' ? it.details === true || String(it.text || '').trim() !== '' : it.kind !== 'visual';
  function elementBlocks(it, ctx){ // the blocks one draft element adds to the report: [] when it adds none
    const from = {uid: it.uid, kind: it.kind, ...(it.kind === 'card' ? {ref: it.ref} : {})};
    if (it.kind === 'visual') return [];
    if (it.kind === 'note'){ const md = it.text.trim(); return md ? [{type: 'markdown', md, from}] : []; }
    if (it.kind === 'table'){ // the table as written, the wide marker above it, the caption under it
      const md = it.md.trim(), cap = it.caption.replace(/[*\n]+/g, ' ').trim();
      return md ? [{type: 'table', md, caption: cap, wide: !!it.wide, from}] : [];
    }
    if (it.kind === 'image') return [{type: 'image', alt: it.alt, caption: it.caption, asset: it.asset, src: ctx.assets + it.asset, from}]; // a publishing system needs the image file itself separately
    const c = cardOf(ctx, it.ref); if (!c || !inReport(it)) return [];
    const q = txt(c.quote).trim(), det = it.details ? detailsOf(it, c) : '', own = it.text.trim();
    const grade = gradeNote(c, it.ref, ctx); // Show grading: after the quote's citation, or on its own line when the card has no quote
    return [{type: 'heading', level: 3, text: num(c.title), from},
      ...(det ? [{type: 'markdown', md: det, from}] : []), ...(own ? [{type: 'markdown', md: own, from}] : []),
      ...(q ? [{type: 'quote', text: q, cite: [ctx.pack.quoteCite === 'card' ? txt(c.citation) : '', grade].filter(Boolean).join(' '), from}] : grade ? [{type: 'markdown', md: grade, from}] : [])];
  }
  const APPENDICES = []; // (model, ctx, safe) => {id, title, blocks} or null; safe(text): the text as this export writes it (defanged, when the export is)
  function exportModel(input, opts){
    const ctx = context(input);
    const sections = ctx.draft.sections.map(sec => ({id: sec.id, title: sec.title.trim() || 'Untitled section', blocks: sec.elements.flatMap(it => elementBlocks(it, ctx)), named: !!sec.title.trim()}))
      .filter(s => s.named || s.blocks.length).map(({named, ...s}) => s);
    const pub = opts && opts.pub ? pubFront(ctx) : null, defang = settingOn(ctx.settings.defang, pub), safe = t => defang ? defangOne(t, ctx) : txt(t);
    // The appendices are built from the sections as written, and only then is anything defanged: a citation, a source and a location are read
    // before the defang rule can touch them, and the indicator appendix counts what the analyst wrote.
    const model = {v: 1, title: ctx.pack.title || '', draft: {id: ctx.draft.id, name: ctx.draft.name}, sections, appendices: [], pub};
    for (const f of APPENDICES){
      const a = f(model, ctx, safe); if (!a || !a.title) continue;
      model.appendices.push({id: a.id || '', title: String(a.title), blocks: a.blocks || []});
    }
    if (defang){
      model.sections = sections.map(s => defangPart(s, ctx));
      model.appendices = model.appendices.map(a => NOT_DEFANGED.includes(a.id) ? a : defangPart(a, ctx));
      if (pub) model.pub = {title: safe(pub.title), lines: pub.lines.map(([k, v]) => [k, safe(v)]), credit: safe(pub.credit)};
    }
    return model;
  }

  /* ---------- indicators: which URLs are sources, and the defanged model ---------- */
  // A URL as it is compared: the scheme and host in lower case, no fragment, no "/" at the end
  const urlKey = u => { const m = /^([a-z][a-z0-9+.-]{0,20}):\/\/([^\/?#\s]*)([^#\s]*)/i.exec(txt(u).trim()); return m ? (m[1] + '://' + m[2]).toLowerCase() + m[3].replace(/\/+$/, '') : ''; };
  // Every URL that resolves to a Source: the url of each record in the Sources register and every card's links. Read once for a context.
  function sourceUrls(input){
    const ctx = context(input); if (ctx.srcUrls) return ctx.srcUrls;
    const set = new Set(), add = u => { const k = /^https?:\/\//i.test(txt(u).trim()) ? urlKey(u) : ''; if (k) set.add(k); };
    for (const s of ctx.sources.values()) if (isObj(s)) add(s.url);
    for (const c of ctx.cards.values()) if (isObj(c) && Array.isArray(c.links)) for (const l of c.links.slice(0, 200)) if (isObj(l)) add(l.url);
    return ctx.srcUrls = set;
  }
  // The one rule for "this URL is a source, not an indicator" (written live or defanged)
  const isSourceUrl = (url, input) => { const k = urlKey(DEFANG.refang(txt(url).trim())); return !!k && sourceUrls(input).has(k); };
  const linkLive = isSourceUrl; // may a renderer make this URL a link: only a URL that resolves to a Source
  const notSource = (f, ctx) => !((f.type || f.kind) === 'url' && isSourceUrl(f.value, ctx));
  // i -> is index i inside one of the spans ([[start, end]], in order)? Asked with indexes that never go back.
  const inSpans = spans => { let k = 0; return i => { while (k < spans.length && spans[k][1] <= i) k++; return k < spans.length && spans[k][0] <= i; }; };
  // What DEFANG found in a piece of the report's text, less what is not an indicator there: a URL that resolves to a Source, and anything inside a
  // citation group ("[cisa-aa22, §4.2.1.3]": a location is not an address, and a citation is never rewritten)
  function iocOnly(list, text, ctx){ if (!list.length) return list; const cited = inSpans(citeSpans(text, ctx)); return list.filter(f => notSource(f, ctx) && !cited(f.index)); }
  const iocFind = (text, ctx) => iocOnly(DEFANG.find(text), text, ctx);
  // What needs fixing in a piece of the report's text: the indicators written live and the defangs gone wrong (DEFANG.scan), with the same two exceptions
  const liveScan = (text, input) => iocOnly(DEFANG.scan(text), text, context(input));
  // Appendices left as built. References and Sources name sources; Evidence defangs each card's title itself and leaves its source and location as
  // they are; the indicator appendix is written defanged.
  const NOT_DEFANGED = ['references', 'sources', 'evidence', 'indicators'];
  // Markdown that would make a link, or load an image, from an address that is an indicator, written so that it cannot: "[text](url)" and
  // "![alt](url)", also with a title or with brackets in the address, become "text (url)"; "<url>" loses its angle brackets; a link definition
  // ("[ref]: url") has its first bracket escaped. A link to a Source, to a stored image, or to anything that holds no indicator is left as written.
  // One pass over the text, with a bounded read at each "](".
  const MD_TARGET = /\]\(\s{0,8}(<[^<>\n]{1,2000}>|[^\s<>]{1,2000})/y, MD_REST = /(?:\s{1,8}(?:"[^"\n]{0,300}"|'[^'\n]{0,300}'|\([^()\n]{0,300}\)))?\s{0,8}\)/y;
  const MD_AUTO = /<([a-z][a-z0-9+\-]{1,15}:\/\/[^\s<>]{1,2000})>/gi, MD_DEF = /^( {0,3})\[([^\[\]\n]{1,300})\]:([ \t]{0,8})<?([^\s<>]{1,2000})>?/gm;
  const isIoc = (target, ctx) => !/^(?:\/_blob\/|#)/.test(target) && !isSourceUrl(target, ctx) && DEFANG.find(target).some(f => !/^(?:md5|sha1|sha256)$/.test(f.type));
  function mdUnlink(s, ctx){
    if (s.includes('](')){
      let out = '', pos = 0, dead = 0; const opens = [];
      for (let i = 0; i < s.length; i++){
        const c = s.charCodeAt(i);
        if (c === 91){ if (opens.length > 63) opens.shift(); opens.push(i); continue; }
        if (c !== 93) continue;
        const from = opens.length ? opens.pop() : -1;
        if (from < pos || i - from > 1000 || i < dead || s.charCodeAt(i + 1) !== 40) continue;
        MD_TARGET.lastIndex = i; const m = MD_TARGET.exec(s); if (!m) continue;
        let target = m[1], at = MD_TARGET.lastIndex;
        if (target[0] === '<') target = target.slice(1, -1);
        else { // the address runs to the bracket that closes the link: one opened inside the address belongs to it
          let depth = 0, k = 0;
          for (; k < target.length; k++){ const ch = target.charCodeAt(k); if (ch === 40) depth++; else if (ch === 41){ if (!depth) break; depth--; } }
          if (k < target.length){ at -= target.length - k; target = target.slice(0, k); }
        }
        MD_REST.lastIndex = at; if (!MD_REST.exec(s)){ dead = at; continue; } // no ")" closes it: not a link, and nothing before `at` is one either
        if (!isIoc(target, ctx)) continue;
        const end = MD_REST.lastIndex, img = from > 0 && s.charCodeAt(from - 1) === 33, text = s.slice(from + 1, i).trim();
        const inside = s.slice(i + 2, end - 1).trim().replace(/^<([^<>]*)>/, '$1');
        out += s.slice(pos, img ? from - 1 : from) + (text && text !== target ? `${text} (${inside})` : inside);
        pos = end; i = end - 1; opens.length = 0;
      }
      if (pos) s = out + s.slice(pos);
    }
    if (s.includes('<')) s = s.replace(MD_AUTO, (all, u) => isIoc(u, ctx) ? u : all);
    if (s.includes(']:')) s = s.replace(MD_DEF, (all, sp, label, gap, u) => isIoc(u, ctx) ? `${sp}\\[${label}]:${gap || ' '}${u}` : all);
    return s;
  }
  // One piece of text with every live indicator written defanged, but for a Source's address and whatever stands inside a citation group.
  // md: Markdown source, where a link to an indicator is unwrapped first ("text (address)").
  function defangOne(t, ctx, md){
    let s = txt(t); if (!DEFANG.has(s)) return s;
    if (md) s = mdUnlink(s, ctx);
    const cited = inSpans(citeSpans(s, ctx));
    return DEFANG.defangText(s, f => !notSource(f, ctx) || cited(f.index));
  }
  function defangBlock(b, ctx){ // a block with its text defanged: a new block, the one given is not changed. A quote's citation is left as it is.
    const d = (t, md) => defangOne(t, ctx, md);
    return b.type === 'heading' ? {...b, text: d(b.text)} : b.type === 'markdown' ? {...b, md: d(b.md, true)} : b.type === 'quote' ? {...b, text: d(b.text)}
      : b.type === 'table' ? {...b, md: d(b.md, true), caption: d(b.caption)} : b.type === 'image' ? {...b, alt: d(b.alt), caption: d(b.caption)} : b;
  }
  const defangPart = (p, ctx) => ({...p, title: defangOne(p.title, ctx), blocks: p.blocks.map(b => defangBlock(b, ctx))}); // a section or an appendix
  // the text of a block that may hold an indicator: all a reader sees but a quote's citation
  const shownText = b => b.type === 'heading' ? b.text : b.type === 'quote' ? b.text : b.type === 'image' ? (b.alt || '') + '\n' + (b.caption || '') : blockText(b);
  // Every indicator in the report's sections, each once, in order of first appearance: [{type, value, sections: [title], cards: [card id]}].
  // value is the defanged form, and so is an indicator in a section's title: a row holds nothing live. A URL that resolves to a Source is not
  // an indicator, nor is anything inside a citation group; appendices are not read.
  function indicators(model, input){
    const ctx = context(input), rows = new Map();
    for (const sec of model.sections){
      const title = defangOne(sec.title, ctx);
      for (const [t, b] of [[sec.title, null], ...sec.blocks.map(b => [shownText(b), b])]) for (const f of iocFind(txt(t), ctx)){
        const k = f.type + ' ' + f.key; let r = rows.get(k);
        if (!r){ if (rows.size >= INDICATORS_MAX) continue; rows.set(k, r = {type: f.type, value: f.defanged, sections: [], cards: []}); }
        if (!r.sections.includes(title)) r.sections.push(title);
        if (b && b.from && b.from.ref && !r.cards.includes(b.from.ref)) r.cards.push(b.from.ref);
      }
    }
    return [...rows.values()];
  }

  /* ---------- which sources a card cites ---------- */
  // A card's `cites` as read (untrusted) -> [{key, loc, quote?, role, eid?}]; an entry without a citekey or a p. N / §N location is dropped.
  // R (optional): a recorder with add(code, field, detail), told every entry left out or shortened.
  function readCites(v, R){
    const out = [], all = (Array.isArray(v) ? v : []).slice(0, SRC_CITES_MAX * 4), add = (code, o) => { if (R) R.add(code, 'cites', o); };
    const cut = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
    for (const [i, x] of all.entries()){
      const ok = x && typeof x === 'object' && !Array.isArray(x), key = ok && typeof x.key === 'string' ? x.key.trim() : '', loc = ok ? cut(x.loc, 120).trim() : '';
      if (!SRC_KEY.test(key) || !SRC_LOC.test(loc)){ add('cite-entry', {value: i + 1}); continue; }
      if (out.length >= SRC_CITES_MAX){ add('too-many', {max: SRC_CITES_MAX}); break; }
      if (x.loc.length > 120) add('too-long', {max: 120});
      const o = {key, loc}, q = cut(x.quote, 20000);
      if (typeof x.quote === 'string' && x.quote.length > 20000) add('too-long', {max: 20000});
      else if (Object.hasOwn(x, 'quote') && typeof x.quote !== 'string' && R) R.add('not-text', 'cites.quote');
      if (q.trim()) o.quote = q;
      o.role = SRC_ROLES.includes(x.role) ? x.role : 'supports';
      if (Object.hasOwn(x, 'role') && o.role !== x.role) add('cite-role', {value: i + 1});
      if (typeof x.eid === 'string' && SRC_EID.test(x.eid)) o.eid = x.eid; else if (x.eid) add('cite-eid', {value: i + 1});
      out.push(o);
    }
    return out;
  }
  function srcCiteGroups(t){ // "[a-2024, p. 3]; [b-2025, §2; c-2020, p. 1]" -> [{key, loc}], every citekey in every bracket group
    const out = [];
    for (const m of String(t || '').slice(0, 20000).matchAll(SRC_GROUP)) for (const part of m[1].split(';')){
      const x = SRC_ITEM.exec(part); if (x && SRC_KEY.test(x[1])) out.push({key: x[1], loc: (x[2] || '').trim().slice(0, 120)});
    }
    return out;
  }
  const srcNormLoc = l => String(l || '').toLowerCase().replace(/\s+/g, ''), srcNormQ = q => String(q || '').replace(/\s+/g, ' ').trim();
  function srcsOfCard(c){ // every source this card cites, de-duplicated: [{key, loc, quote, role, from}] (quote '' when none)
    if (!c || typeof c !== 'object') return [];
    const out = [];
    const add = (key, loc, quote, role, from, eid) => {
      if (!SRC_KEY.test(String(key || '')) || out.length >= SRC_CITES_MAX + 20) return;
      const l = srcNormLoc(loc), q = srcNormQ(quote);
      const same = out.find(x => x.key === key && x.role === role && srcNormLoc(x.loc) === l && (!q || !x.quote || srcNormQ(x.quote) === q)); // the same use, named twice
      if (same){ if (q && !same.quote) same.quote = String(quote); if (!same.loc && loc) same.loc = String(loc); if (eid && !same.eid) same.eid = eid; return; }
      out.push({key, loc: String(loc || ''), quote: q ? String(quote) : '', role, from, ...(eid ? {eid} : {})});
    };
    const str = k => typeof c[k] === 'string' ? c[k] : '';
    const groups = srcCiteGroups(str('citation')), srcKey = SRC_KEY.test(str('source').trim()) ? str('source').trim() : '';
    for (const g of groups) add(g.key, g.loc, '', 'supports', 'citation');
    const head = groups[0] ? groups[0].key : srcKey;
    if (head && (str('quote').trim() || str('loc').trim())){ // the headline quote: onto its citation's entry when the location matches (or it is the only one)
      const mine = out.filter(x => x.key === head && x.from === 'citation' && !x.quote);
      const at = mine.find(x => srcNormLoc(x.loc) === srcNormLoc(str('loc'))) || (mine.length === 1 && !str('loc').trim() ? mine[0] : null);
      if (at){ if (str('quote').trim()) at.quote = str('quote'); }
      else add(head, str('loc') || (mine[0] ? mine[0].loc : ''), str('quote'), 'supports', str('quote').trim() ? 'quote' : groups.length ? 'citation' : 'source');
    }
    if (str('cquote').trim()){ const f = srcCiteGroups(str('cquoteFooter'))[0]; add(f ? f.key : head, str('cloc') || (f ? f.loc : ''), str('cquote'), 'contradicts', 'cquote'); }
    for (const g of srcCiteGroups(str('cite'))) add(g.key, g.loc, '', 'supports', 'cite');
    for (const x of readCites(c.cites)) add(x.key, x.loc, x.quote || '', x.role, 'cites', x.eid);
    if (!out.length && srcKey) add(srcKey, str('loc'), '', 'supports', 'source');
    return out;
  }

  /* ---------- citations in the text, and the References list ----------
     citeScan(text, input): the one citation parser for text the analyst wrote: "[citekey, p. N]", "[citekey, §N]" and ";" lists inside one bracket,
       resolved against the Sources register. It also finds a card id cited the old way ("[M-03]").
       -> [{kind: 'cite', key, loc, known, locOk, raw} | {kind: 'cardid', id, raw}], in the order they appear. A bracket that is not a citation
          (a link's text, a footnote, "[sic]") is skipped: a part counts when its citekey is in the register or its location reads p. N or §N.
     refCites(model, input): every citation in the export model, in order: the sources of each card in the report (srcsOfCard, many to many) and the
       citations in every paragraph, card text, details, quote citation, table and caption.
     refKeys(model, input): the citekeys of the References list, each once, only those in the register (a card cited by its id counts for the sources
       that card cites), ordered by first citation or A to Z (refOrder).
     The References list is an appendix: one entry per source, the source alone, from its register record. Card ids never reach it. */
  function citeEach(t, ctx, hit){ // hit(item, m): each citation and card id read, with the match of the bracket group it stands in
    const s = String(t || '').slice(0, 400000);
    for (const m of s.matchAll(/\[([^\[\]\n]{2,2000})\]/g)){
      const raw = m[0], body = m[1], before = s[m.index - 1], after = s[m.index + raw.length];
      if (body[0] === '^' || before === '!' || after === '(' || (after === ':' && (m.index === 0 || before === '\n'))) continue; // a footnote, an image, a link, a link definition
      for (const part of body.split(';')){
        const p = part.trim(); if (!p) continue;
        if (ctx.sources.get(p)){ hit({kind: 'cite', key: p, loc: '', known: true, locOk: false, raw}, m); continue; }
        if (ctx.cards.has(p) || CITE_CARDID.test(p)){ hit({kind: 'cardid', id: p, raw}, m); continue; }
        const x = CITE_PART.exec(p); if (!x) continue;
        const key = x[1], loc = x[2].trim(), known = !!ctx.sources.get(key), locOk = SRC_LOC.test(loc);
        if (known || locOk) hit({kind: 'cite', key, loc, known, locOk, raw}, m);
      }
    }
  }
  function citeScan(t, input){ const out = []; citeEach(t, context(input), x => out.push(x)); return out; }
  // Where the citation groups stand in the text: [[start, end]], in order, one for each bracket group citeScan reads a citation or a card id in
  function citeSpans(t, input){ const out = []; citeEach(t, context(input), (x, m) => { if (!out.length || out[out.length - 1][0] !== m.index) out.push([m.index, m.index + m[0].length]); }); return out; }
  const blockText = b => b.type === 'markdown' || b.type === 'table' ? b.md + (b.caption ? '\n' + b.caption : '') : b.type === 'quote' ? b.cite || '' : b.type === 'image' ? b.caption || '' : '';
  function refCites(model, input){ // -> [{sec, secTitle, from: 'card' | 'text', key?, loc?, known?, locOk?, kind?, id?, raw?, card?, role?}]
    const ctx = context(input), out = [];
    for (const sec of model.sections) for (const b of sec.blocks){
      const at = {sec: sec.id, secTitle: sec.title};
      if (b.type === 'heading' && b.from && b.from.ref){
        const c = cardOf(ctx, b.from.ref);
        for (const s of srcsOfCard(c)) out.push({...at, from: 'card', kind: 'cite', key: s.key, loc: s.loc, known: !!ctx.sources.get(s.key), locOk: true, role: s.from, card: c});
      }
      for (const x of citeScan(blockText(b), ctx)) out.push({...at, from: 'text', ...x, ...(b.from && b.from.ref ? {card: ctx.cards.get(b.from.ref)} : {})});
    }
    return out;
  }
  function refKeys(model, input){
    const ctx = context(input);
    const keys = [...new Set(refCites(model, ctx).flatMap(x => x.kind === 'cite' ? (x.known ? [x.key] : [])
      : ctx.cards.has(x.id) ? srcsOfCard(ctx.cards.get(x.id)).map(s => s.key).filter(k => ctx.sources.get(k)) : []))]; // a card cited by its id (flagged) still lists the sources it rests on
    return ctx.refOrder === 'alpha' ? keys.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? -1 : 1)) : keys;
  }
  const one = v => num(v || '').replace(/\s+/g, ' ').trim();
  function refEntry(s){ // one source, the built-in style: **citekey**: Publisher, *Title*, date. URL (accessed date)
    const title = one(s.title).replace(/\*/g, ''), parts = [one(s.publisher), title ? `*${title}*` : '', one(s.date)].filter(Boolean);
    return `**${s.key}**` + (parts.length ? ': ' + parts.join(', ') + '.' : '') + (txt(s.url) ? ' ' + s.url : '') + (txt(s.accessed) ? ` (accessed ${one(s.accessed)})` : '');
  }

  /* ---------- For publication: front matter and two more appendices ----------
     model.pub = {title, lines: [[label, value]], credit}. Appendices (only for publication): Sources built from the cards, and the Evidence
     appendix (on unless the draft turns it off): every card the draft cites, in order of first use, with its title, source and location. */
  function pubFront(input){
    const ctx = context(input), p = ctx.settings, base = (ctx.pack.title || ctx.draft.name).trim(), title = p.suffix ? `${base}: ${p.suffix}` : base;
    const asOf = p.asOf ? new Date(p.asOf + 'T12:00:00').toLocaleString(ctx.style.dateFormat, {year: 'numeric', month: 'long', day: 'numeric'}) : '';
    const lines = [['Status', p.status], ['Handling', p.marking || ctx.style.mark || ''], ['Audience', ctx.audience], ['Information current as of', asOf]].filter(x => x[1]);
    return {title, lines, credit: p.credit};
  }
  function pubCardIds(model, ctx){ // every card the exported draft cites, in order of first use: cards in the report, a paragraph's uses, a card id in the text
    const ids = [];
    const add = id => { if (id && cardOf(ctx, id) && !ids.includes(id)) ids.push(id); };
    for (const sec of model.sections) for (const b of sec.blocks){
      if (b.type === 'heading' && b.from && b.from.ref) add(b.from.ref);
      if (b.from && b.from.kind === 'note'){ const e = ctx.element(b.from.uid); for (const u of (e && e.uses) || []) add(u); }
      for (const x of citeScan(blockText(b), ctx)) if (x.kind === 'cardid') add(x.id);
    }
    return ids;
  }
  APPENDICES.push((model, ctx) => { // Sources from the cards: a report with no Sources register still lists what it rests on
    if (!model.pub || !ctx.settings.sources || model.appendices.some(a => a.id === 'references')) return null;
    const seen = new Map();
    for (const id of pubCardIds(model, ctx)){
      const c = ctx.cards.get(id), keys = srcsOfCard(c).map(s => s.key), link = Array.isArray(c.links) && isObj(c.links[0]) && /^https?:\/\//i.test(txt(c.links[0].url)) ? c.links[0].url : '';
      for (const k of keys.length ? keys : (one(c.source) ? [one(c.source)] : [])) if (!seen.has(k)) seen.set(k, {src: one(c.source), link});
    }
    if (!seen.size) return null;
    const list = [...seen].map(([k, v]) => `- ${v.src && v.src !== k ? `**${k}**: ${v.src}.` : `**${k}**.`}${v.link ? ' ' + v.link : ''}`);
    const asOf = model.pub.lines.find(x => x[0] === 'Information current as of');
    return {id: 'sources', title: 'Sources', blocks: [{type: 'markdown', md: list.join('\n') + (asOf ? `\n\nSources as accessed on or before ${asOf[1]}.` : '')}]};
  });
  APPENDICES.push((model, ctx, safe = x => x) => { // the Evidence appendix: what each card id in the draft stands for. safe: the defang rule of this export, for the card's title alone
    if (!model.pub || !ctx.settings.evidence) return null;
    const ids = pubCardIds(model, ctx); if (!ids.length) return null;
    return {id: 'evidence', title: 'Evidence', blocks: [{type: 'markdown', md: ids.map(id => { const c = ctx.cards.get(id), src = [one(c.source), one(c.loc)].filter(Boolean).join(', ') || one(c.citation);
      return `- **${id}**: ${safe(one(c.title))}. ${src ? src + '.' : 'Analyst note.'}`; }).join('\n')}]};
  });
  APPENDICES.push((model, ctx) => { // the indicator appendix: each indicator in the sections, once, as a table
    if (!settingOn(ctx.settings.indicators, model.pub)) return null;
    const list = indicators(model, ctx), cell = v => String(v).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(); if (!list.length) return null;
    const md = ['| Indicator | Type | Sections | Cards |', '| --- | --- | --- | --- |', ...list.map(r => `| \`${cell(r.value).replace(/`/g, '')}\` | ${DEFANG.TYPES[r.type] || r.type} | ${cell(r.sections.join('; '))} | ${cell(r.cards.join(', '))} |`)].join('\n');
    return {id: 'indicators', title: 'Indicators', blocks: [{type: 'table', md, caption: '', wide: true}]};
  });
  APPENDICES.push((model, ctx) => { // the References list: each source the report cites, once
    const list = refKeys(model, ctx).map(k => ctx.sources.get(k)).filter(isObj);
    return list.length ? {id: 'references', title: 'References', blocks: [{type: 'markdown', md: list.map(s => '- ' + refEntry(s)).join('\n')}]} : null;
  });

  /* ---------- what to look at before exporting ----------
     Rows {sec, secTitle, kind, label, cite, where}, in report order. Flags only: nothing is removed from the report. */
  const FINDING_LABEL = {unknown: 'Not in the Sources register', noloc: 'No location (p. N or §N)', cardid: 'Card id, not a citation'};
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
  // Citations: an unknown citekey (only once the report has a Sources register: with none, no citekey can resolve), a citation with no
  // location, a card id cited where a source belongs
  function citeFindings(model, input){
    const ctx = context(input), rows = [], hasReg = ctx.sources.size > 0;
    const add = (x, kind, cite, where) => rows.push({sec: x.sec, secTitle: x.secTitle, kind, label: FINDING_LABEL[kind], cite, where});
    for (const x of refCites(model, ctx)){
      const where = x.card ? `card “${clip(x.card.title || x.card.id, 60)}”` : 'paragraph';
      if (x.kind === 'cardid') add(x, 'cardid', x.raw, where);
      else if (!x.known && hasReg && !(x.from === 'card' && x.role === 'source')) add(x, 'unknown', x.from === 'text' ? x.raw : `[${x.key}${x.loc ? ', ' + x.loc : ''}]`, where);
      else if (x.known && !x.locOk) add(x, 'noloc', x.raw, where);
    }
    return rows;
  }
  // Indicators written live (an IP address, domain or URL not defanged) anywhere in the sections, a quote's citation aside; the appendices are not read. Each value once
  // per section, 200 rows at most. A URL that resolves to a Source is not listed (liveScan).
  function liveFindings(model, input){
    const ctx = context(input), out = [], seen = new Set();
    for (const sec of model.sections) for (const b of sec.blocks){
      for (const x of liveScan(b.type === 'heading' || b.type === 'quote' ? b.text : blockText(b), ctx)){
        const k = sec.id + '\u0001' + x.value; if (seen.has(k) || out.length >= 200) continue; seen.add(k);
        const c = b.from && b.from.ref ? ctx.cards.get(b.from.ref) : null;
        out.push({sec: sec.id, secTitle: sec.title, kind: 'live', label: `Live ${x.kind === 'malformed' ? 'indicator, defanged wrongly' : x.kind === 'url' ? 'URL' : x.kind === 'domain' ? 'domain' : x.kind === 'email' ? 'email address' : 'IP address'}: write ${x.defanged}`, cite: x.value,
          where: c ? `card “${clip(c.title || b.from.ref, 60)}”${b.type === 'quote' ? ' (its quote: keep it word for word or pick another)' : ''}` : b.type === 'table' ? 'table' : 'paragraph'});
      }
    }
    return out;
  }
  // The findings as they are listed: each row once (the first of the rows alike in section, kind, cite and where), in report order: by section,
  // then as found. A row whose section the model does not hold goes last. The page's pre-export check and export_draft both list through this.
  function orderFindings(model, rows){
    const seen = new Set(), out = [];
    for (const r of rows){ const k = [r.sec, r.kind, r.cite, r.where].join('\u0001'); if (!seen.has(k)){ seen.add(k); out.push(r); } }
    const order = new Map(model.sections.map((s, i) => [s.id, i]));
    return out.map((r, i) => [r, i]).sort((x, y) => (order.get(x[0].sec) ?? 1e9) - (order.get(y[0].sec) ?? 1e9) || x[1] - y[1]).map(x => x[0]);
  }

  /* ---------- Markdown, from the model ---------- */
  function blockMarkdown(b){
    if (b.type === 'heading') return `${'#'.repeat(b.level)} ${b.text}`;
    if (b.type === 'markdown') return b.md;
    if (b.type === 'quote') return ('"' + b.text + '"' + (b.cite ? ' ' + b.cite : '')).split(/\n+/).map(l => '> ' + l).join('\n');
    if (b.type === 'table') return (b.wide ? TABLE_WIDE_MARK + '\n' : '') + b.md + (b.caption ? `\n\n*${b.caption}*` : ''); // caption in italics after a blank line, so no Markdown tool reads it as a row
    if (b.type === 'image'){
      const alt = String(b.alt).replace(/[\[\]*\n]+/g, ' ').trim(), cap = String(b.caption).replace(/[*\n]+/g, ' ').trim();
      return `![${alt}](${b.src})` + (cap ? `\n*${cap}*` : '');
    }
    return '';
  }
  function partMarkdown(s){ return [`## ${s.title}`, '', ...s.blocks.map(blockMarkdown).filter(Boolean).flatMap(b => [b, ''])].join('\n'); } // a section or an appendix
  function pubMarkdown(model){ return [`# ${model.pub.title}`, '', ...model.pub.lines.flatMap(([k, v]) => [`**${k}:** ${v}`, '']), ...(model.pub.credit ? [`*${model.pub.credit}*`, ''] : [])].join('\n') + '\n'; }
  function toMarkdown(model){ return (model.pub ? pubMarkdown(model) + '\n' : '') + [...model.sections, ...model.appendices].map(partMarkdown).join('\n').trim() + '\n'; }

  /* ---------- Markdown to HTML: the one converter ----------
     markdown(hooks) -> {inl(text), table(rows, wide), full(src)}: the page's Rendered views and the HTML export both read Markdown through this,
     so there is one set of safety rules. Everything is escaped first; the only tags that come out are the ones written here. A link is http(s)
     only and an image is a stored one (/_blob/<id>) only: anything else stays as the text the author typed.
     hooks (all optional; the defaults are the page's):
       text(seg)        a run of escaped text between tags -> HTML (the page turns card ids into buttons here)
       img(src, alt)    a stored image -> HTML (src and alt are escaped already)
       link(href, text) a link -> HTML (href is escaped, text is HTML already)
       level(n)         the h-level of a heading written with n hashes (the page: n + 1)
       slug(text)       the id of a heading (none when left out)
       linkLive(url)    may this address be a link (the address as the author wrote it)? When it says no, "[text](url)" comes out as the
                        text and the address, "text (url)", and no link is made. Left out: every http(s) link is a link.
       ioc(html, f)     an indicator in a run of text (lib/defang.js finds them; f is the finding, html its escaped value) -> HTML. With it
                        every indicator in the text is given to this hook and never to text(); an address linkLive allows is not an
                        indicator. Left out: indicators are text like any other.
     Indicators are looked for in runs of text only (iocMark), never inside a tag, an attribute or a stand-in. */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
  const unesc = s => String(s ?? '').replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"}[k])); // esc, undone
  // One run of escaped text (no tag in it) with each indicator given to wrap(html, finding) and the text between them to rest(html). The
  // indicators are found in the text as the author wrote it (the escapes undone first), so an address ends where it ends in the export, and
  // each piece is escaped again on its way out. isSource(url): an address that is a source is left in the text.
  function iocMark(escaped, wrap, rest, isSource){
    const r = typeof rest === 'function' ? rest : x => x, h = String(escaped ?? '');
    if (!DEFANG.has(h)) return r(h);
    const raw = unesc(h); let out = '', at = 0;
    for (const f of DEFANG.find(raw)){
      if (f.index < at || (f.type === 'url' && isSource && isSource(f.value))) continue;
      out += r(esc(raw.slice(at, f.index))) + wrap(esc(f.value), f); at = f.index + f.value.length;
    }
    return at ? out + r(esc(raw.slice(at))) : r(h);
  }
  const TBL_WIDE_RE = /^\s*<!--\s*table:\s*wide\s*-->\s*$/i, TBL_SEP_RE = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/; // written so that no two runs of spaces sit side by side: linear on any line
  const tblCells = r => r.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  // Every [text](target), or ![text](target), in s, left to right: text runs to the first "]" (one character at least for a link), and the
  // target is what `tail` reads from that "]" up to a ")". One pass over s whatever it holds: a regex for the same thing reads the rest of the
  // text again from every "[" that has no "]".
  const MD_IMG_TAIL = /\]\((\/_blob\/[0-9a-f]{32})/y, MD_LINK_TAIL = /\]\((https?:[^)\s<]+)/y;
  function spans(s, lead, tail, make){
    let out = '', pos = 0, prev = -1, dead = 0, i = -1;
    for (let j = s.indexOf(']'); j >= 0; prev = j, j = s.indexOf(']', j + 1)){
      const from = Math.max(pos, prev + 1);
      if (i < from){ i = s.indexOf(lead, from); if (i < 0) break; }
      if (i + lead.length > j - (lead === '[' ? 1 : 0) || j < dead) continue; // no opener before this "]", or a target already read to its end with no ")"
      tail.lastIndex = j; const m = tail.exec(s);
      if (!m || s[tail.lastIndex] !== ')'){ if (m) dead = tail.lastIndex; continue; }
      out += s.slice(pos, i) + make(s.slice(i + lead.length, j), m[1]); pos = tail.lastIndex + 1;
    }
    return out + s.slice(pos);
  }
  function markdown(hooks){
    const h = isObj(hooks) ? hooks : {};
    const img = h.img || ((src, alt) => `<img src="${src}" alt="${alt}" loading="lazy">`);
    const link = h.link || ((href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`);
    const level = h.level || (n => n + 1);
    const run = h.ioc ? seg => iocMark(seg, h.ioc, h.text, h.linkLive) : h.text; // a run of text between tags: its indicators, then the text hook on the rest
    // Nothing is ever generated inside an attribute: a finished image or link waits outside the text behind a stand-in, so no later rule (emphasis,
    // the text hook) reads its attributes; an image's alt text loses any tag an earlier rule put in it; and a link target stops at "<", so it
    // never holds a tag or a stand-in. Escaped text holds no "<", so no author can write a tag or a stand-in.
    function inl(t){
      const held = [], hold = html => `<i:${held.push(html) - 1}>`, back = s => s.replace(/<i:(\d+)>/g, (m, n) => held[n]);
      const finish = s => { // emphasis, then the text hook on the runs of text between tags
        s = s.replace(/(^|[\s(])\*([^\s*][^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
        return run ? s.split(/(<[^>]+>)/).map(seg => seg.startsWith('<') ? seg : run(seg)).join('') : s;
      };
      const s = spans(spans(esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>'),
        '![', MD_IMG_TAIL, (alt, src) => hold(img(src, alt.replace(/<[^>]+>/g, '')))),
        '[', MD_LINK_TAIL, (text, href) => {
          if (h.linkLive && !h.linkLive(unesc(href))) return text === href ? href : `${text} (${href})`; // not a link: the text and the address, read on as text
          const n = held.length; return hold(link(href, finish(text)).replace(/<i:(\d+)>/g, (m, k) => k < n ? held[k] : m)); }); // the images in a link's text go back now: one pass at the end, nothing nested
      return back(finish(s));
    }
    function table(rows, wide){ // wide: the table element's Wide switch, read from the export's marker line
      const head = tblCells(rows[0]), sep = rows[1] && TBL_SEP_RE.test(rows[1]), body = rows.slice(sep ? 2 : 1).map(tblCells);
      const al = sep ? tblCells(rows[1]).map(c => /^:-+:$/.test(c) ? 'center' : /^-+:$/.test(c) ? 'right' : '') : []; // :---: and ---: align a column
      const a = i => al[i] ? ` style="text-align:${al[i]}"` : '';
      return `<div class="tbl-wrap md-tbl${wide ? ' tbl-wide' : ''}"><table><thead><tr>${head.map((x, i) => `<th${a(i)}>${inl(x)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map((c, i) => `<td${a(i)}>${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    function full(src){
      const lines = String(src || '').split('\n'); let out = '', i = 0, para = [], wide = false; const stack = [];
      const flush = () => { if (para.length){ out += `<p>${inl(para.join(' '))}</p>`; para = []; } };
      const closeTo = ind => { while (stack.length && stack[stack.length - 1].indent > ind) out += `</li></${stack.pop().type}>`; };
      while (i < lines.length){
        const l = lines[i]; let m;
        if (!l.trim()){ flush(); closeTo(-1); i++; continue; }
        if (TBL_WIDE_RE.test(l)){ flush(); closeTo(-1); i++; wide = i < lines.length && /^\s*\|/.test(lines[i]); continue; } // the wide marker: never shown, it widens the table right under it
        if (/^\s*\|/.test(l)){ flush(); closeTo(-1); const rows = []; while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]); out += table(rows, wide); wide = false; continue; }
        if ((m = l.match(/^(#{1,4}) (.*)/))){ flush(); closeTo(-1); const n = level(m[1].length); out += `<h${n}${h.slug ? ` id="${h.slug(m[2])}"` : ''}>${inl(m[2])}</h${n}>`; i++; continue; }
        if (/^-{3,}\s*$/.test(l)){ flush(); closeTo(-1); out += '<hr>'; i++; continue; }
        if (/^>\s?/.test(l)){ flush(); closeTo(-1); const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); out += `<blockquote><p>${inl(q.join(' '))}</p></blockquote>`; continue; }
        if ((m = l.match(/^(\s*)(?:[-*]|(\d+)\.) (?:\[( |x)\] )?(.*)/))){
          flush();
          const ind = m[1].length, type = m[2] ? 'ol' : 'ul', task = m[3] !== undefined;
          const top = stack[stack.length - 1];
          if (!top || ind > top.indent){ out += `<${type}${task ? ' class="tasks"' : ''}>`; stack.push({type, indent: ind}); }
          else { closeTo(ind); const t2 = stack[stack.length - 1]; if (t2 && t2.indent === ind) out += '</li>'; else { out += `<${type}${task ? ' class="tasks"' : ''}>`; stack.push({type, indent: ind}); } }
          out += `<li>${task ? `<span class="box ${m[3] === 'x' ? 'on' : ''}" aria-hidden="true"></span>` : ''}${inl(m[4])}`;
          i++; continue;
        }
        if (stack.length && /^\s+\S/.test(l)){ out += ' ' + inl(l.trim()); i++; continue; }
        closeTo(-1); para.push(l.trim()); i++;
      }
      flush(); closeTo(-1); return out;
    }
    return {inl, table, full};
  }

  /* ---------- HTML, from the model ----------
     toHtml(model, opts) -> one self-contained HTML file: the styles are inline, nothing is loaded from anywhere and there is no script (the file's
     own content policy says so too). Every word of the model is untrusted text and is escaped; Markdown blocks go through markdown() above.
     opts.images: Map(asset id -> data: URL), an object or a function of the id. An image with no data: URL here is left out, with a note in its
       place: a stored image's own address (/_blob/<id>) means nothing outside the builder.
     opts.linkLive(url): may this address be a link? Or opts.input, what the model was built from (the input of exportModel, or its context):
       then a link is made only to a URL that resolves to a Source (isSourceUrl). With neither, the file holds no link at all. Any other
       "[text](url)" is written as the text and the address. An indicator anywhere in the text is plain monospaced text (.rb-ioc), never a link.
     opts.lang: the document language ('en').
     htmlParts(model, opts) -> {title, css, pageCss, body}: the same document in pieces, for a page that shows it inside itself (pageCss holds the
       @page rules, which only count at the top of a document).
     htmlAssets(model) -> the asset ids of every image in the model, each once.
     Print: A4 or Letter, whichever the print dialog is set to (no page size is forced); each section and appendix after the first starts a new
     page; a link's address is printed after its text; a heading stays with what follows it; a quote, a figure and a table row are not split. */
  // SVG stays on the list: the builder stores SVG figures, and an SVG shown by an <img> is drawn as a picture only (no script runs in it and it
  // loads nothing), in the file and in the page alike.
  const HTML_IMG = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
  const HTML_SANS = "'IBM Plex Sans','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif", HTML_MONO = "'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
  const HTML_CSS = `html{background:#E9EAEC}
body{margin:0}
.rb-doc{box-sizing:border-box;max-width:820px;margin:32px auto;padding:56px 64px;background:#fff;border:1px solid #C7CBD0;border-radius:2px;color:#1B1E22;font:400 16px/1.6 ${HTML_SANS};text-align:left;overflow-wrap:break-word;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rb-doc *{box-sizing:border-box}
.rb-doc h1{font-size:30px;line-height:1.2;font-weight:600;margin:0 0 16px}
.rb-doc h2{font-size:22px;line-height:1.25;font-weight:600;margin:0 0 16px;padding-bottom:8px;border-bottom:2px solid #1B1E22}
.rb-doc h3{font-size:17px;line-height:1.3;font-weight:600;margin:28px 0 8px}
.rb-doc h4,.rb-doc h5,.rb-doc h6{font-size:15px;line-height:1.3;font-weight:600;margin:20px 0 6px}
.rb-doc p{margin:0 0 12px}
.rb-doc a{color:#1B1E22;text-decoration:underline;text-underline-offset:2px}
.rb-doc code{font:.88em ${HTML_MONO};background:#F3F4F5;border:1px solid #C7CBD0;border-radius:2px;padding:0 4px}
.rb-doc .rb-ioc{font:.9em ${HTML_MONO};overflow-wrap:anywhere}
.rb-doc ul,.rb-doc ol{margin:0 0 12px;padding-left:24px}
.rb-doc li{margin:2px 0}
.rb-doc ul.tasks{list-style:none;padding-left:4px}
.rb-doc .box{display:inline-block;width:.8em;height:.8em;border:1.5px solid #545B64;border-radius:2px;margin-right:8px;vertical-align:-1px}
.rb-doc .box.on{background:#1B1E22;border-color:#1B1E22}
.rb-doc hr{border:0;border-top:1px solid #C7CBD0;margin:24px 0}
.rb-doc blockquote{margin:14px 0 16px;padding:10px 16px;border-left:3px solid #1B1E22;background:#F3F4F5}
.rb-doc blockquote p:last-of-type{margin-bottom:0}
.rb-doc blockquote footer{margin-top:6px;font:12.5px/1.5 ${HTML_MONO};color:#545B64}
.rb-doc figure{margin:16px 0}
.rb-doc img{max-width:100%;height:auto}
.rb-doc figcaption{margin-top:6px;font-size:13px;line-height:1.45;color:#545B64}
.rb-doc .rb-missing{border:1px dashed #B2B7BE;border-radius:2px;padding:2px 6px;color:#545B64;font:13px/1.5 ${HTML_MONO}}
.rb-doc figure>.rb-missing{display:block;margin:0;padding:14px}
.rb-doc .tbl-wrap{overflow-x:auto}
.rb-doc table{border-collapse:collapse;width:100%;color:inherit;font-size:14px;font-style:normal;font-weight:400;line-height:1.4;white-space:normal;text-align:left}
.rb-doc th,.rb-doc td{border:1px solid #B2B7BE;padding:6px 9px;text-align:left;vertical-align:top}
.rb-doc th{background:#E9EAEC;font-weight:600}
.rb-doc tbody tr:nth-child(even) td{background:#F7F7F8}
.rb-doc .tbl-wide table{font-size:12.5px}
.rb-doc .rb-part{margin-top:48px}
.rb-doc .rb-part:first-child{margin-top:0}
.rb-doc .rb-front{padding-bottom:14px;border-bottom:1px solid #C7CBD0}
.rb-doc .rb-front .rb-line{margin:0 0 2px;font:13px/1.5 ${HTML_MONO};color:#545B64}
.rb-doc .rb-front .rb-line strong{color:#1B1E22;font-weight:600}
.rb-doc .rb-front .rb-credit{margin:12px 0 0;color:#545B64}
@media screen and (max-width:700px){.rb-doc{margin:0;padding:24px 18px;border:0}}
@media print{
html{background:none}
.rb-doc{max-width:none;margin:0;padding:0;border:0;background:none;font-size:10.5pt;line-height:1.5}
.rb-doc h1{font-size:22pt}
.rb-doc h2{font-size:15pt}
.rb-doc h3{font-size:12pt;margin-top:16pt}
.rb-doc h4,.rb-doc h5,.rb-doc h6{font-size:10.5pt}
.rb-doc h1,.rb-doc h2,.rb-doc h3,.rb-doc h4,.rb-doc h5,.rb-doc h6{break-after:avoid;page-break-after:avoid}
.rb-doc .rb-part{margin-top:20pt}
.rb-doc .rb-part+.rb-part{break-before:page;page-break-before:always;margin-top:0}
.rb-doc p{orphans:3;widows:3}
.rb-doc blockquote,.rb-doc figure.rb-fig,.rb-doc tr,.rb-doc li{break-inside:avoid;page-break-inside:avoid}
.rb-doc thead{display:table-header-group}
.rb-doc .tbl-wrap{overflow:visible}
.rb-doc table{font-size:9pt}
.rb-doc .tbl-wide table{font-size:7.5pt}
.rb-doc th,.rb-doc td{padding:3pt 5pt}
.rb-doc td{overflow-wrap:anywhere}
.rb-doc figcaption,.rb-doc blockquote footer,.rb-doc .rb-front .rb-line{font-size:8.5pt}
.rb-doc a[href]:not(.rb-same)::after{content:" (" attr(href) ")";font:.85em ${HTML_MONO};overflow-wrap:anywhere}
}
`;
  const cssText = s => '"' + [...String(s)].map(ch => /[A-Za-z0-9 ]/.test(ch) ? ch : '\\' + ch.codePointAt(0).toString(16) + ' ').join('') + '"'; // any text as a CSS string
  function htmlPageCss(model){ // the page box: margins, the page number, and the handling mark at the head of every page
    const mark = model && model.pub ? (model.pub.lines.find(x => x[0] === 'Handling') || [])[1] : '', box = `font:8pt ${HTML_MONO};color:#545B64`;
    return `@page{margin:20mm 18mm 22mm;@bottom-right{content:counter(page);${box}}${mark ? `@top-right{content:${cssText(mark)};${box}}` : ''}}\n`;
  }
  function htmlAssets(model){
    const ids = new Set(), parts = model ? [...model.sections, ...model.appendices] : [];
    for (const p of parts) for (const b of p.blocks){
      if (b.type === 'image' && b.asset) ids.add(b.asset);
      if (b.type === 'markdown' || b.type === 'table') spans(String(b.md), '![', MD_IMG_TAIL, (alt, src) => (ids.add(src.slice(7)), ''));
    }
    return [...ids];
  }
  // may a renderer make this address a link: opts.linkLive(url), or a URL that resolves to a Source of opts.input; with neither, never
  const liveOf = o => typeof o.linkLive === 'function' ? u => !!o.linkLive(u) : o.input ? (ctx => u => isSourceUrl(u, ctx))(context(o.input)) : () => false;
  function htmlParts(model, opts){
    const o = isObj(opts) ? opts : {}, im = o.images;
    const dataOf = id => { const v = typeof im === 'function' ? im(id) : im instanceof Map ? im.get(id) : isObj(im) && Object.hasOwn(im, id) ? im[id] : ''; return typeof v === 'string' && HTML_IMG.test(v) ? v : ''; };
    const missing = alt => `<span class="rb-missing">[Image not included${alt ? ': ' + alt : ''}]</span>`; // alt: escaped already
    const live = liveOf(o);
    const ioc = v => `<span class="rb-ioc">${v}</span>`, mark = t => iocMark(esc(t), ioc, null, live); // plain text with its indicators marked
    const md = markdown({level: n => n, linkLive: live, ioc, // a heading keeps the level it has in the Markdown export
      img: (src, alt) => { const d = dataOf(src.slice(7)); return d ? `<img src="${d}" alt="${alt}">` : missing(alt); },
      link: (href, text) => `<a href="${href}" rel="noopener noreferrer"${text === href ? ' class="rb-same"' : ''}>${text}</a>`});
    const block = b => {
      if (b.type === 'heading'){ const n = Math.min(6, Math.max(1, b.level | 0)); return `<h${n}>${mark(b.text)}</h${n}>`; }
      if (b.type === 'markdown') return md.full(b.md);
      if (b.type === 'quote') return `<blockquote class="rb-quote">${('"' + b.text + '"').split(/\n+/).map(l => `<p>${mark(l)}</p>`).join('')}${b.cite ? `<footer>${esc(b.cite)}</footer>` : ''}</blockquote>`; // word for word: no Markdown is read in a quote
      if (b.type === 'table') return `<figure class="rb-table${b.wide ? ' rb-wide' : ''}">${md.full((b.wide ? TABLE_WIDE_MARK + '\n' : '') + b.md)}${b.caption ? `<figcaption>${md.inl(b.caption)}</figcaption>` : ''}</figure>`;
      if (b.type === 'image'){
        const d = dataOf(txt(b.asset)), alt = esc(String(b.alt ?? '').replace(/\s+/g, ' ').trim()), cap = String(b.caption ?? '').replace(/[*\n]+/g, ' ').trim();
        return `<figure class="rb-fig">${d ? `<img src="${d}" alt="${alt}">` : missing(alt)}${cap ? `<figcaption>${md.inl(cap)}</figcaption>` : ''}</figure>`;
      }
      return '';
    };
    const part = (s, cls) => `<section class="rb-part${cls}">\n<h2>${mark(s.title)}</h2>\n${s.blocks.map(block).filter(Boolean).join('\n')}\n</section>`;
    const m = isObj(model) ? model : {sections: [], appendices: []}, pub = isObj(m.pub) ? m.pub : null;
    const front = pub ? `<header class="rb-front">\n<h1>${esc(pub.title)}</h1>\n${pub.lines.map(([k, v]) => `<p class="rb-line"><strong>${esc(k)}:</strong> ${esc(v)}</p>`).join('\n')}${pub.credit ? `\n<p class="rb-credit"><em>${esc(pub.credit)}</em></p>` : ''}\n</header>\n` : '';
    const body = `<main class="rb-doc">\n${front}${[...m.sections.map(s => part(s, '')), ...m.appendices.map(a => part(a, ' rb-appendix'))].join('\n')}\n</main>`;
    return {title: (pub && pub.title) || txt(m.title) || txt(m.draft && m.draft.name) || 'Report', css: HTML_CSS, pageCss: htmlPageCss(m), body};
  }
  function toHtml(model, opts){
    const p = htmlParts(model, opts), lang = opts && typeof opts.lang === 'string' && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(opts.lang) ? opts.lang : 'en';
    return `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n`
      + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">\n<title>${esc(p.title)}</title>\n<style>\n${p.css}${p.pageCss}</style>\n</head>\n<body>\n${p.body}\n</body>\n</html>\n`;
  }

  /* ---------- Word, from the model ----------
     The renderer is lib/docx.js: the page inlines it beside this file (RB_DOCX), Node loads it from here. */
  const docx = () => typeof RB_DOCX !== 'undefined' ? RB_DOCX : require('./docx.js');
  /* opts.linkLive(url) or opts.input, as toHtml takes them: a hyperlink is made only to a URL that resolves to a Source, and with neither the
     file holds no hyperlink. Any other "[text](url)" is written as the text and the address, and an indicator anywhere in the text is a plain
     monospaced run. */
  function toDocx(model, opts){
    const o = isObj(opts) ? opts : {}, live = liveOf(o);
    return docx().toDocx(model, {...o, input: undefined, linkLive: live, iocs: t => DEFANG.has(t) ? DEFANG.find(t).filter(f => !(f.type === 'url' && live(f.value))) : []});
  }

  /* ---------- the question check: which of a blueprint's questions a draft answers ----------
     A blueprint may name, for each of its questions (`pirs`), the sections meant to answer it: `pirSections`, by position, a list of section headings.
     A draft may set its own for a question (meta/draftopts, `links`: {<question index>: [draft section ids]}), which replace the blueprint's.
     Each question is "answered" (every linked section has something in the report), "open" (a linked section is not in the draft, or has nothing
     in the report; one parked on the draft's canvas is not in the report) or "not_linked". The analyst's own tick wins: `answered` is true when the question is ticked, whatever the check says.
     This is the one copy of the rule: the page's This draft panel and Review step, and read_plan, all ask it. Everything given is untrusted. */
  const QUESTIONS_MAX = 60, QUESTION_LINKS_MAX = 20, SECTION_ID = /^[\w-]{1,64}$/;
  const oneLine = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
  // A blueprint's links as read: for each of its n questions, the headings (of `headings`, the blueprint's own) it names, once each
  function questionLinks(raw, headings, n){
    const known = new Set(headings), list = Array.isArray(raw) ? raw : [];
    return Array.from({length: Math.max(0, Math.min(n, QUESTIONS_MAX))}, (_, i) =>
      [...new Set((Array.isArray(list[i]) ? list[i].slice(0, 200) : []).map(h => oneLine(h, 200)).filter(h => known.has(h)))].slice(0, QUESTION_LINKS_MAX));
  }
  // A draft's own links as read: {<question index>: [section ids]} with only what fits, or null when there is none. An empty list is kept: it says "not linked"
  function draftLinks(raw){
    const out = {};
    if (isObj(raw)) for (const [k, v] of Object.entries(raw).slice(0, 200))
      if (/^(?:0|[1-9]\d?)$/.test(k) && +k < QUESTIONS_MAX && Array.isArray(v)) out[k] = [...new Set(v.slice(0, 200).filter(id => typeof id === 'string' && SECTION_ID.test(id)))].slice(0, QUESTION_LINKS_MAX);
    return Object.keys(out).length ? out : null;
  }
  const tableKey = md => txt(md).split('\n').map(l => l.trim()).filter(Boolean).join('\n');
  const tableFilled = md => { const rows = tableKey(md).split('\n'), at = rows.findIndex(l => TBL_SEP_RE.test(l)); return at > 0 && rows.slice(at + 1).some(r => tblCells(r).some(Boolean)); };
  // Does a draft section have something in the report: an element the export writes (inReport, elementBlocks). The title alone is not content.
  // opts.seedTable: the table the blueprint section starts with, which is not content until it is changed; opts.hasCard(id): is the card still in the report
  function sectionWritten(sec, opts){
    const o = isObj(opts) ? opts : {}, seed = tableKey(o.seedTable), has = typeof o.hasCard === 'function' ? o.hasCard : () => true;
    const els = isObj(sec) ? (Array.isArray(sec.elements) ? sec.elements : Array.isArray(sec.items) ? sec.items : []) : [];
    return els.some(raw => {
      const it = elementOf(raw, '');
      if (!it || !inReport(it)) return false;
      if (it.kind === 'note') return !!it.text.trim();
      if (it.kind === 'table') return tableFilled(it.md) && !(seed && tableKey(it.md) === seed);
      return it.kind === 'image' || !!has(it.ref);
    });
  }
  // input: {blueprint (as stored, or as the page holds it), sections (the draft's), ticks (the draft's ticked question indexes), links (the draft's own), hasCard}
  // input.canvas: the sections parked on the draft's canvas, beside the report (optional).
  // -> one entry for each question: {n, question, ticked, state, answered, own, sections: [{heading, state: 'written' | 'empty' | 'canvas' | 'missing', id?}]}.
  // own: the draft set this question's links itself. heading: the draft section's title (the blueprint's heading when it is missing; '' for a
  // section of the draft's own links that is no longer there). canvas: the section is on the canvas, not in the report (it has its id; a missing one has none).
  function questionCheck(input){
    const i = isObj(input) ? input : {}, b = isObj(i.blueprint) ? i.blueprint : null; if (!b) return [];
    const secs = (Array.isArray(b.sections) ? b.sections.slice(0, 60) : []).filter(x => isObj(x) && oneLine(x.heading, 200)), heads = secs.map(x => oneLine(x.heading, 200));
    const raw = Array.isArray(b.pirs) ? b.pirs : [], given = Array.isArray(b.pirSections) ? b.pirSections : [];
    const qs = raw.map((q, k) => ({q: oneLine(q, 400), l: given[k]})).filter(x => x.q).slice(0, QUESTIONS_MAX); // a link stays with its question when one before it is left out
    const links = questionLinks(qs.map(x => x.l), heads, qs.length), own = draftLinks(i.links) || {};
    const draft = (Array.isArray(i.sections) ? i.sections : []).filter(isObj), ticks = new Set(Array.isArray(i.ticks) ? i.ticks : []);
    const parked = (Array.isArray(i.canvas) ? i.canvas : []).filter(isObj), onCanvas = s => ({heading: title(s), state: 'canvas', id: txt(s.id)});
    const state = (s, seedTable) => sectionWritten(s, {seedTable, hasCard: i.hasCard}) ? 'written' : 'empty';
    const title = s => oneLine(s.title, 200) || 'Untitled section';
    // the table the blueprint section a draft section follows starts with: unchanged, it is not the writer's, whichever link finds the section
    const fwOf = at => `bp.${b.id}.${at + 1}`, seedOf = s => { const at = typeof s.fw === 'string' ? secs.findIndex((_, n) => fwOf(n) === s.fw) : -1; return at < 0 ? undefined : secs[at].table; };
    return qs.map(({q}, k) => {
      const mine = Object.hasOwn(own, k) ? own[k] : null;
      const sections = mine ? mine.map(id => { const s = draft.find(x => x.id === id), c = s ? null : parked.find(x => x.id === id); return s ? {heading: title(s), state: state(s, seedOf(s)), id} : c ? onCanvas(c) : {heading: '', state: 'missing'}; })
        : links[k].map(h => { const at = heads.indexOf(h), fw = fwOf(at), hit = draft.filter(x => x.fw === fw), c = hit.length ? null : parked.find(x => x.fw === fw);
            return hit.length ? {heading: title(hit[0]), state: hit.some(x => state(x, secs[at].table) === 'written') ? 'written' : 'empty', id: txt(hit[0].id)} : c ? onCanvas(c) : {heading: h, state: 'missing'}; });
      const st = !sections.length ? 'not_linked' : sections.every(x => x.state === 'written') ? 'answered' : 'open', ticked = ticks.has(k);
      return {n: k + 1, question: q, ticked, state: st, answered: ticked || st === 'answered', own: !!mine, sections};
    });
  }

  return {exportModel, toMarkdown, toDocx, toHtml, htmlParts, htmlAssets, markdown, iocMark, esc, tblCells, TBL_WIDE_RE, TBL_SEP_RE, HTML_IMG, APPENDICES, context, settings, settingOn, styleOf,
    indicators, sourceUrls, isSourceUrl, linkLive, liveScan, citeSpans, NOT_DEFANGED,
    GRADE_CONF, GRADE_REL, GRADE_PARTS, GRADE_LABEL_MAX, GRADE_NO_CONF, UNCERTAINTY_SCALES, RELIABILITY_SCALES,
    gradeRead, gradeLabels, mergeLabels, gradeFlat, gradeNest, gradeScales, gradeLabel, draftGrades, gradeOf, gradeText,
    blockMarkdown, partMarkdown, pubMarkdown, pubFront, pubCardIds, blockText, citeFindings, liveFindings, orderFindings, FINDING_LABEL,
    cardDetails, detailsOf, inReport, elementBlocks, srcsOfCard, srcCiteGroups, readCites, citeScan, refCites, refKeys, refEntry,
    questionCheck, questionLinks, draftLinks, sectionWritten, QUESTIONS_MAX, QUESTION_LINKS_MAX, SECTION_ID,
    TABLE_WIDE_MARK, SRC_KEY, SRC_LOC, SRC_ROLES, SRC_CITES_MAX, SRC_EID, SRC_GROUP, SRC_ITEM, CITE_CARDID, CITE_PART, STATUSES, REF_ORDERS};
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_EXPORT;
