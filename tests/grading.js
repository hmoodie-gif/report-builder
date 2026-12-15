/* Headless test of grading: confidence and source reliability on a card, with the scales from the report's style.
   window.__CASE__:
     "runtime"  a runtime builder (run_runtime.py, GRADE seed): Details sets the grading on the card's own document; the Library filters; the export
                with and without "Show grading"; a custom reliability scale in the style; a scale switched off; untrusted values.
     "reload"   a fresh load of the documents the first case writes (run_runtime.py, GRADED seed).
     "folder"   a built pack (run_cardedits.py): the evidence is read-only, so the grading is kept on the draft's elements.
     "folder-reload"  a fresh load of a draft whose element carries a grading.
   Every line is "ok ..." or "FAIL ...". */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 500)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const details = id => { ui.tab = 'build'; ui.open = id; ui.side = 'detail'; ui.lib = true; render(); };
  const library = () => { ui.tab = 'build'; ui.open = null; ui.side = 'library'; ui.lib = true; render(); };
  const pick = (sel, v) => { const el = $(sel); if (!el) throw new Error('no control ' + sel); el.value = v; if (el.value !== v) throw new Error(`no option ${v} in ${sel}`); el.dispatchEvent(new Event('change', {bubbles: true})); };
  const grade = (part, v) => pick(`#fwPanel [data-gr="${part}"]`, v);
  const shown = () => $$('.lib-list .card[data-card]').map(c => c.dataset.card).join();
  const opts = sel => [...$(sel).options].map(o => o.textContent).join(' | ');
  const exportMd = async show => { openExport(true); await tick(); const box = $('[data-gr-show]'); if (box.checked !== show){ box.checked = show; box.dispatchEvent(new Event('change', {bubbles: true})); await tick(); } const md = $('#mdOut').value; $('[data-act="modal-close"]').click(); await tick(); return md; };
  const G1 = '(Confidence: High; reliability: B2, Usually reliable, Probably true)', G2 = '(Confidence: Low; reliability: C3, Fairly reliable, Possibly true)';

  const runtime = async () => {
    const db = () => __db.docs;
    ok('loaded: a card’s grading is read', JSON.stringify(gradeOf(CARDS.get('F-02'))) === '{"confidence":"low","source":"C","info":"3"}', JSON.stringify(CARDS.get('F-02')));
    ok('loaded: values off the scales are left out, the rest kept', CARDS.get('INC-1').confidence === undefined && JSON.stringify(CARDS.get('INC-1').reliability) === '{"source":"B"}', JSON.stringify(CARDS.get('INC-1')));
    ok('loaded: a card without the fields has none', CARDS.get('F-01').confidence === undefined && CARDS.get('F-01').reliability === undefined);
    // set both in Details
    details('F-01'); await tick();
    ok('Details has a Grading row with the three parts, each not graded', $$('#fwPanel .dp-grade select').length === 3 && $$('#fwPanel .dp-grade select').every(s => s.value === ''), $('#fwPanel') && $('#fwPanel').textContent.slice(0, 300));
    ok('the scales are the defaults: high, moderate, low and the Admiralty code', opts('#fwPanel [data-gr="confidence"]') === 'Not graded | High | Moderate | Low' && /B: Usually reliable/.test(opts('#fwPanel [data-gr="source"]')) && /2: Probably true/.test(opts('#fwPanel [data-gr="info"]')), opts('#fwPanel [data-gr="source"]'));
    ok('in a runtime builder there is no note about the draft', !/in this draft/.test($('#fwPanel .dp-grade').textContent));
    grade('confidence', 'high'); await until(() => (db().get('cards/F-01') || {}).confidence === 'high');
    grade('source', 'B'); await until(() => ((db().get('cards/F-01') || {}).reliability || {}).source === 'B');
    grade('info', '2'); await until(() => ((db().get('cards/F-01') || {}).reliability || {}).info === '2');
    const doc = db().get('cards/F-01');
    ok('set: the card’s own document carries confidence and reliability', doc.confidence === 'high' && JSON.stringify(doc.reliability) === '{"source":"B","info":"2"}', JSON.stringify(doc));
    ok('set: the card’s other fields are kept', doc.quote === 'Quoted words.' && doc.citation === '[src-2026, p. 1]' && doc.title === 'A finding' && doc.v === 1, JSON.stringify(doc));
    ok('set: nothing is written to the draft', !JSON.stringify(state).includes('grading'));
    await until(() => CARDS.get('F-01').confidence === 'high');
    details('F-01'); await tick();
    ok('set: Details shows what was chosen', $('#fwPanel [data-gr="confidence"]').value === 'high' && $('#fwPanel [data-gr="source"]').value === 'B' && $('#fwPanel [data-gr="info"]').value === '2');
    // the Library filters
    library(); await tick();
    ok('the Library offers a filter for each part', $$('.lib-grade select').map(s => s.dataset.grf).join() === 'confidence,source,info', $('.lib-head').textContent.slice(0, 300));
    ok('a filter lists only the grades in use', opts('.lib-grade [data-grf="confidence"]') === 'Confidence | High | Low', opts('.lib-grade [data-grf="confidence"]'));
    pick('.lib-grade [data-grf="confidence"]', 'high'); await tick();
    ok('filter by confidence', shown() === 'F-01', shown());
    pick('.lib-grade [data-grf="confidence"]', ''); pick('.lib-grade [data-grf="source"]', 'C'); await tick();
    ok('filter by source reliability', shown() === 'F-02', shown());
    pick('.lib-grade [data-grf="source"]', 'B'); await tick();
    ok('filter by source reliability: two cards graded B', shown().split(',').sort().join() === 'F-01,INC-1', shown());
    pick('.lib-grade [data-grf="info"]', '2'); await tick();
    ok('filters combine', shown() === 'F-01', shown());
    pick('.lib-grade [data-grf="source"]', ''); pick('.lib-grade [data-grf="info"]', ''); await tick();
    ok('filters cleared: every card again', shown().split(',').length === 4, shown());
    // the export
    const plain = await exportMd(false);
    ok('export without Show grading: no grading', !/Confidence|reliability/i.test(plain) && plain.includes('> "Quoted words." [src-2026, p. 1]\n'), plain);
    const withG = await exportMd(true);
    ok('export with Show grading: after the card’s citation', withG.includes(`> "Quoted words." [src-2026, p. 1] ${G1}\n`), withG);
    ok('export with Show grading: a card with no quote gets its own line', withG.includes(`Our text.\n\n${G2}\n`), withG);
    ok('export with Show grading: an ungraded card adds nothing', !/### No grade\n\nPlain text\.\n\n\(/.test(withG) && withG.includes('### No grade'), withG);
    await until(() => ((db().get('meta/draftopts') || {}).drafts || {}).main);
    ok('Show grading is saved with the draft', db().get('meta/draftopts').drafts.main.grading === true, JSON.stringify(db().get('meta/draftopts')));
    ok('Report output shows what the export gives', reportMarkdown() === withG);
    const off = await exportMd(false);
    ok('Show grading off again: the export is as before', off === plain, off);
    await exportMd(true);
    // a custom reliability scale in the style
    __db.set('meta/style', {v: 1, reliabilityLabels: {source: {B: 'Trusted partner'}, info: {2: 'Corroborated <b>twice</b>'}}}); await wait(300);
    details('F-01'); await tick();
    ok('custom scale: Details shows the report’s own wording, the rest as the scale has it', /B: Trusted partner/.test(opts('#fwPanel [data-gr="source"]')) && /A: Completely reliable/.test(opts('#fwPanel [data-gr="source"]')) && /2: Corroborated b twice \/b/.test(opts('#fwPanel [data-gr="info"]')), opts('#fwPanel [data-gr="source"]') + ' / ' + opts('#fwPanel [data-gr="info"]'));
    library(); await tick();
    ok('custom scale: the filter shows it', /B: Trusted partner/.test(opts('.lib-grade [data-grf="source"]')), opts('.lib-grade [data-grf="source"]'));
    ok('custom scale: the export shows it', toMarkdown().includes('(Confidence: High; reliability: B2, Trusted partner, Corroborated b twice /b)'), toMarkdown());
    ok('custom scale: a label is text, never markup', !$('#main b') || !/twice/.test($('#main b').textContent));
    // the Style dialog
    $('#settingsBtn').click(); await tick(); $('[data-act="style-open"]').click(); await tick();
    ok('Style dialog: the reliability scale and its twelve grades', !!$('.modal [data-styf="reliabilityScale"]') && $$('.modal [data-styrl]').length === 12 && $('.modal [data-styrl="source.B"]').value === 'Trusted partner' && $('.modal [data-styrl="source.A"]').placeholder === 'Completely reliable');
    { const f = $('.modal [data-styrl="source.C"]'); f.value = 'Seen it before'; }
    $('[data-act="style-save"]').click(); await wait(300);
    const sd = db().get('meta/style');
    ok('Style dialog: the wording is saved in meta/style', sd.reliabilityLabels.source.C === 'Seen it before' && sd.reliabilityLabels.source.B === 'Trusted partner' && sd.reliabilityLabels.info['2'] === 'Corroborated b twice /b' && !('reliabilityScale' in sd), JSON.stringify(sd));
    ok('Style dialog: the new wording shows', toMarkdown().includes('(Confidence: Low; reliability: C3, Seen it before, Possibly true)'), toMarkdown());
    // untrusted style
    __db.set('meta/style', {v: 1, reliabilityLabels: {source: {B: 7, Z: 'x'}}}); await wait(300);
    ok('untrusted: labels of the wrong shape are ignored', gradeLabel('source', 'B') === 'Usually reliable' && styleNow().reliabilityLabels === undefined, JSON.stringify(styleNow()));
    // the builder's default wording (the pack's style) and the report's own are merged grade by grade
    { const man = db().get('pack/manifest');
      __db.set('pack/manifest', {...man, style: {reliabilityLabels: {source: {A: 'Pack A', B: 'Pack B'}}}}); __db.set('meta/style', {v: 1, reliabilityLabels: {source: {A: 'Report A'}}}); await wait(400);
      ok('pack default and one report label: the report’s grade, the pack’s for the rest, then the scale’s', gradeLabel('source', 'A') === 'Report A' && gradeLabel('source', 'B') === 'Pack B' && gradeLabel('source', 'C') === 'Fairly reliable' && gradeLabel('info', '2') === 'Probably true', JSON.stringify(styleNow()));
      $('#settingsBtn').click(); await tick(); $('[data-act="style-open"]').click(); await tick();
      ok('pack default and one report label: the dialog shows the pack’s wording as what a blank keeps', $('.modal [data-styrl="source.B"]').value === '' && $('.modal [data-styrl="source.B"]').placeholder === 'Pack B' && $('.modal [data-styrl="source.A"]').value === 'Report A');
      $('[data-act="style-save"]').click(); await wait(300);
      ok('pack default and one report label: saved, only the report’s own grade is stored and the pack’s B still shows', JSON.stringify(db().get('meta/style').reliabilityLabels) === '{"source":{"A":"Report A"}}' && gradeLabel('source', 'B') === 'Pack B', JSON.stringify(db().get('meta/style')));
      __db.set('pack/manifest', man); await wait(300); }
    // a scale with no confidence levels
    __db.set('meta/style', {v: 1, uncertaintyScale: 'phia'}); await wait(300);
    details('F-01'); await tick();
    ok('a scale with no confidence levels: confidence is not offered', $$('#fwPanel .dp-grade select').map(s => s.dataset.gr).join() === 'source,info' && !/Confidence/.test(toMarkdown()), toMarkdown());
    // a scale switched off
    __db.set('meta/style', {v: 1, reliabilityScale: 'none'}); await wait(300);
    details('F-01'); await tick();
    ok('reliability scale off: only confidence is offered', $$('#fwPanel .dp-grade select').map(s => s.dataset.gr).join() === 'confidence');
    ok('reliability scale off: the export shows confidence only', toMarkdown().includes('[src-2026, p. 1] (Confidence: High)\n') && !/reliability/.test(toMarkdown()), toMarkdown());
    library(); await tick();
    ok('reliability scale off: only the confidence filter', $$('.lib-grade select').map(s => s.dataset.grf).join() === 'confidence');
    ok('reliability scale off: the stored grade is kept', JSON.stringify(db().get('cards/F-01').reliability) === '{"source":"B","info":"2"}');
    __db.set('meta/style', {v: 1, uncertaintyScale: 'none', reliabilityScale: 'none'}); await wait(300);
    details('F-01'); await tick();
    ok('both scales off: no Grading row, no filters, nothing in the export', !$('#fwPanel .dp-grade') && !$('.lib-grade') && !/Confidence/.test(toMarkdown()));
    __db.set('meta/style', {v: 1}); await wait(300);
    // taking a grade off
    details('F-01'); await tick();
    grade('confidence', ''); await until(() => !('confidence' in db().get('cards/F-01')));
    grade('source', ''); await until(() => !db().get('cards/F-01').reliability.source);
    grade('info', ''); await until(() => !('reliability' in db().get('cards/F-01')));
    ok('Not graded: the fields leave the card', !('confidence' in db().get('cards/F-01')) && !('reliability' in db().get('cards/F-01')), JSON.stringify(db().get('cards/F-01')));
    // a grading the draft carries (a draft that came from a builder with read-only evidence) moves onto the card when the card is graded here
    state.sections[0].elements.find(e => e.ref === 'F-03').grading = {confidence: 'low'}; render();
    details('F-03'); await tick();
    ok('a draft’s own grading shows in a runtime builder', $('#fwPanel [data-gr="confidence"]').value === 'low');
    grade('source', 'A'); await until(() => (db().get('cards/F-03') || {}).reliability);
    ok('grading the card moves the draft’s grading onto it', db().get('cards/F-03').confidence === 'low' && db().get('cards/F-03').reliability.source === 'A' && !JSON.stringify(state).includes('grading'), JSON.stringify(db().get('cards/F-03')) + JSON.stringify(state).slice(0, 300));
    // a write that fails: the card is as it was, and the draft keeps the grading it carried
    { const el = state.sections[0].elements.find(e => e.ref === 'F-03'); el.grading = {reliability: {info: '4'}}; render();
      __db.failOn = 'cards/'; __db.failCode = 'quota_exceeded';
      await gradeSet('F-03', 'confidence', 'high'); await tick();
      ok('a failed write: the card is as it was', db().get('cards/F-03').confidence === 'low' && CARDS.get('F-03').confidence === 'low' && !(db().get('cards/F-03').reliability || {}).info, JSON.stringify(db().get('cards/F-03')));
      ok('a failed write: the draft keeps its grading', JSON.stringify(state.sections[0].elements.find(e => e.ref === 'F-03').grading) === '{"reliability":{"info":"4"}}' && gradeOf(CARDS.get('F-03')).info === '4', JSON.stringify(state.sections[0].elements));
      __db.failOn = null; __db.failCode = undefined;
      await gradeSet('F-03', 'confidence', 'high'); await tick();
      ok('the write tried again: the grading moves onto the card', db().get('cards/F-03').confidence === 'high' && db().get('cards/F-03').reliability.info === '4' && db().get('cards/F-03').reliability.source === 'A' && !JSON.stringify(state).includes('grading'), JSON.stringify(db().get('cards/F-03'))); }
    // untrusted: a hostile value never reaches the page
    await gradeSet('F-01', 'confidence', '<img src=x onerror="window.__pwn=1">'); await tick();
    ok('untrusted: a value off the scale is not written', !('confidence' in db().get('cards/F-01')) && !window.__pwn);
    ok('no sideways scroll', document.documentElement.scrollWidth <= innerWidth + 1);
  };

  const reload = async () => {
    ok('reload: the grading set before is on the card', JSON.stringify(gradeOf(CARDS.get('F-01'))) === '{"confidence":"high","source":"B","info":"2"}', JSON.stringify(CARDS.get('F-01')));
    details('F-01'); await tick();
    ok('reload: Details shows it', $('#fwPanel [data-gr="confidence"]').value === 'high' && $('#fwPanel [data-gr="source"]').value === 'B' && $('#fwPanel [data-gr="info"]').value === '2');
    library(); await tick();
    pick('.lib-grade [data-grf="confidence"]', 'high'); await tick();
    ok('reload: filter by confidence', shown() === 'F-01', shown());
    pick('.lib-grade [data-grf="confidence"]', ''); pick('.lib-grade [data-grf="info"]', '3'); await tick();
    ok('reload: filter by information credibility', shown() === 'F-02', shown());
    pick('.lib-grade [data-grf="info"]', ''); await tick();
    ok('reload: Show grading was saved, so the export has it', toMarkdown().includes(`> "Quoted words." [src-2026, p. 1] ${G1}\n`) && toMarkdown().includes(G2), toMarkdown());
    openExport(true); await tick();
    ok('reload: the Export dialog shows Show grading ticked', $('[data-gr-show]').checked === true);
    $('[data-gr-show]').checked = false; $('[data-gr-show]').dispatchEvent(new Event('change', {bubbles: true})); await tick();
    ok('reload: unticked, the export has no grading', !/Confidence/.test($('#mdOut').value), $('#mdOut').value);
  };

  const folder = async () => {
    const vul = new Set(TYPES.filter(t => t.role === 'vulnerability').map(t => t.k));
    const c = BAKED.cards.find(x => !vul.has(x.type) && x.title && !x.confidence && !x.reliability), id = c.id;
    if (window.__CASE__ === 'folder-reload'){
      ok('folder reload: the draft’s grading of the card is read', JSON.stringify(gradeOf(CARDS.get(id))) === '{"confidence":"moderate","source":"D","info":""}', JSON.stringify(state).slice(0, 300));
      details(id); await tick();
      ok('folder reload: Details shows it, as this draft’s', $('#fwPanel [data-gr="confidence"]').value === 'moderate' && $('#fwPanel [data-gr="source"]').value === 'D' && /Your grading in this draft/.test($('#fwPanel .dp-grade').textContent), $('#fwPanel .dp-grade') && $('#fwPanel .dp-grade').textContent);
      library(); await tick();
      pick('.lib-grade [data-grf="source"]', 'D'); await tick();
      ok('folder reload: the Library filters by the draft’s grading', shown() === id, shown());
      pick('.lib-grade [data-grf="source"]', ''); await tick();
      return;
    }
    ok('folder: no card is graded, so the Library has no grading filters', !$('.lib-grade'));
    details(id); await tick();
    ok('folder: a card that is not on the draft and has no grading shows no Grading row', !$('#fwPanel .dp-grade'), $('#fwPanel .dp-grade') && $('#fwPanel .dp-grade').textContent);
    { const o = BAKED.cards.find(x => x.id !== id && !vul.has(x.type) && x.title && !x.confidence && !x.reliability), oc = CARDS.get(o.id);
      oc.confidence = 'high'; details(o.id); await tick(); // a card whose own evidence carries a grading
      ok('folder: a card that carries a grading shows it, not on the draft, with where to grade it', !$('#fwPanel .dp-grade select') && /Confidence\s*High/.test($('#fwPanel .dp-grade').textContent) && /Not graded/.test($('#fwPanel .dp-grade').textContent) && /add the card to a section/.test($('#fwPanel .dp-grade').textContent), $('#fwPanel .dp-grade') && $('#fwPanel .dp-grade').textContent);
      oc.confidence = undefined; details(id); await tick(); }
    $('#fwPanel [data-act="add-to-sec"]').click(); await tick(); details(id); await tick();
    ok('folder: on the draft, Details offers the grading with a note that it is this draft’s', $$('#fwPanel .dp-grade select').length === 3 && /Your grading in this draft/.test($('#fwPanel .dp-grade').textContent) && /not changed/.test($('#fwPanel .dp-grade').textContent), $('#fwPanel .dp-grade') && $('#fwPanel .dp-grade').textContent);
    grade('confidence', 'moderate'); await tick(); grade('source', 'D'); await tick();
    const el = state.sections.flatMap(s => s.elements).find(e => e.kind === 'card' && e.ref === id);
    ok('folder: the grading is stored on the draft’s element', JSON.stringify(el.grading) === '{"confidence":"moderate","reliability":{"source":"D"}}', JSON.stringify(el));
    ok('folder: the card and the card edits are untouched', CARDS.get(id).confidence === undefined && BAKED.cards.find(x => x.id === id).confidence === undefined && !cardEdits.edits[id]);
    ok('folder: Details shows it', $('#fwPanel [data-gr="confidence"]').value === 'moderate' && $('#fwPanel [data-gr="source"]').value === 'D' && $('#fwPanel [data-gr="info"]').value === '');
    library(); await tick();
    pick('.lib-grade [data-grf="confidence"]', 'moderate'); await tick();
    ok('folder: the Library filters by it', shown() === id, shown());
    pick('.lib-grade [data-grf="confidence"]', ''); await tick();
    el.details = true; render(); await tick();
    const plain = await exportMd(false), withG = await exportMd(true);
    ok('folder: the export shows it only with Show grading', !plain.includes('(Confidence: Moderate') && withG.includes('(Confidence: Moderate; reliability: D, Not usually reliable)'), withG.slice(-600));
    await exportMd(false);
    await until(() => { const d = __db.docs.get('drafts/' + drafts.active); return d && JSON.stringify(d).includes('"grading"'); }, 5000);
    const saved = __db.docs.get('drafts/' + drafts.active);
    ok('folder: saved in the draft document', !!saved && JSON.stringify(saved).includes('"grading":{"confidence":"moderate","reliability":{"source":"D"}}'), JSON.stringify(saved).slice(0, 400));
    details(id); await tick();
    grade('confidence', ''); await tick(); grade('source', ''); await tick();
    ok('folder: Not graded takes it off the element', !('grading' in el), JSON.stringify(el));
    ok('folder: ungraded again, Show grading adds nothing', !(await exportMd(true)).includes('(Confidence') && (await exportMd(false)) === plain);
    // a second element of a graded card, added later, carries the draft's grading too, so removing the first keeps it
    details(id); await tick(); grade('confidence', 'low'); await tick();
    const first = state.sections.find(s => s.elements.includes(el));
    state.sections.push({id: 'grade-second', title: 'Second', elements: []}); cardOnSec(state.sections.at(-1), id); scheduleSave(); render(); await tick();
    const second = state.sections.at(-1).elements[0];
    ok('folder: a second element of a graded card gets the draft’s grading', JSON.stringify(second.grading) === '{"confidence":"low"}' && second.grading !== el.grading, JSON.stringify(second));
    first.elements = first.elements.filter(e => e !== el); scheduleSave(); render(); await tick();
    ok('folder: with the first element removed the grading stays', gradeOf(CARDS.get(id)).confidence === 'low', JSON.stringify(state.sections.map(s => s.elements)).slice(0, 400));
  };

  const run = async () => {
    await wait(600);
    const C = window.__CASE__;
    if (C === 'runtime') await runtime(); else if (C === 'reload') await reload(); else await folder();
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
