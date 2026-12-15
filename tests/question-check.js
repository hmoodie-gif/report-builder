/* The question check: the This draft panel shows which of the blueprint's questions the draft answers, from the sections linked to each question.
   Run by run_runtime.py. window.__CASE__:
     "check"  a new draft from the Executive blueprint: every question open while its sections are empty, answered once the linked sections are
              written, open with "section missing" once a linked section is removed (parked on the canvas: "on the canvas, not in the report");
              the tick wins; the draft's own links (a section holding only the blueprint's starter table is not written; at most 20); the Review step; untrusted data.
     "old"    a report saved before question links: ticks in the old stored form still show and win, and a blueprint with plain questions is unchanged.
     "editor" the blueprint editor's section picker under each question: saved, read again, and kept through a reorder, a new heading and a removed section;
              a later section with an earlier one's heading cannot be linked. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 600)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const change = (el, v) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  // waits are on what is waited for: the page's own signal that every blueprint action has finished (ubpIdle), passed in message tasks so the virtual clock stays still
  const turn = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const idle = async () => { let done = false; ubpIdle().then(() => { done = true; }); while (!done) await turn(); await turn(); }; // one more task: what the action does when it is done (its repaint) has run
  const press = async sel => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing to press: ' + sel); el.click(); await idle(); };
  const panel = () => { ui.tab = 'plan'; ui.doOpen = true; render(); }; // render paints at once
  const rows = () => $$('.do-pirs > li.do-q');
  const states = () => rows().map(li => li.dataset.qState).join();
  const pills = () => rows().map(li => li.querySelector('.do-q-pill').textContent).join();
  const secs = i => (rows()[i] ? [...rows()[i].querySelectorAll('.do-q-sec')] : []).map(n => n.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
  const sum = () => ($('.do-panel summary') || {textContent: ''}).textContent;
  const saved = () => ((__db.docs.get('meta/draftopts') || {}).drafts || {})[drafts.active] || {};
  const sec = title => state.sections.find(s => s.title === title);
  const write = (title, text) => { sec(title).elements.push({uid: uid(), kind: 'note', text, uses: []}); scheduleSave(); panel(); };
  const review = async () => { panel(); const b = $('[data-act="pl-step"][data-step="review"]'); b.click(); await until(() => !!$('.do-openq')); return $('.do-openq'); };
  const ready = () => until(() => ubp.loaded && !store.pending && !store.writing && !!$('#main'));

  const check = async () => {
    await ready();
    const B = bpGet('executive');
    ok('every question of every built-in blueprint names sections of its own blueprint', BP.blueprints.every(b => Array.isArray(b.pirSections) && b.pirSections.length === b.pirs.length && b.pirSections.every(a => a.length && a.every(h => b.sections.some(x => x.heading === h)))),
      JSON.stringify(BP.blueprints.map(b => [b.id, (b.pirSections || []).length])));
    // a new draft from the Executive blueprint
    ui.tab = 'build'; render(); await until(() => !!$('[data-act="draft-new"]'));
    $('[data-act="draft-new"]').click(); await until(() => !!$('.pop [data-act="draft-new-bp"][data-bp="executive"]'));
    $('.pop [data-act="draft-new-bp"][data-bp="executive"]').click();
    await until(() => drafts.active !== 'main' && doFor().blueprint === 'executive' && state.sections.length === B.sections.length);
    panel();
    ok('a draft from the Executive blueprint with empty sections: every question is open', rows().length === 3 && states() === 'open,open,open' && pills() === 'Open,Open,Open' && /0 of 3 questions answered/.test(sum()), states() + ' ' + sum());
    ok('each question names its linked sections, and says each has nothing in the report yet', secs(0) === 'Executive Summary nothing in the report yet | Assessment nothing in the report yet' && secs(1) === 'Assessment nothing in the report yet | Outlook nothing in the report yet' && secs(2) === 'Outlook nothing in the report yet', [secs(0), secs(1), secs(2)].join(' // '));
    ok('nothing is ticked, and nothing is blocked: the tick boxes are there to use', $$('[data-do-pir]').length === 3 && $$('[data-do-pir]').every(c => !c.checked && !c.disabled));
    // the draft's own link to a section that holds only the table its blueprint section starts with: not written, as by the blueprint's link
    const pm = sec('Probability Matrix');
    ok('the Probability Matrix section starts with the blueprint\'s table, which the export writes', pm.elements.length === 1 && pm.elements[0].kind === 'table' && RB_EXPORT.sectionWritten(pm) && !RB_EXPORT.sectionWritten(pm, {seedTable: bpOfSec(pm).x.table}), JSON.stringify(pm.elements).slice(0, 200));
    doSet({links: {1: [pm.id]}}); panel();
    ok('a question the draft links to that section alone is open: the blueprint\'s untouched table is not the writer\'s', states() === 'open,open,open' && secs(1) === 'Probability Matrix nothing in the report yet' && rows()[1].querySelector('.do-q-pill').textContent === 'Open', states() + ' // ' + secs(1));
    pm.elements[0].md += '\n| Remote | 05–20% | | | | | |'; panel();
    ok('once a row is added to the table it is', states() === 'open,answered,open' && secs(1) === 'Probability Matrix', states() + ' // ' + secs(1));
    pm.elements[0].md = bpOfSec(pm).x.table; doSet({links: null}); panel();
    let rv = await review();
    ok('the Framework\'s Review step lists the open questions, with their sections', !!rv && rv.querySelectorAll('li').length === 3 && rv.textContent.includes(B.pirs[0]) && /Executive Summary \(nothing in the report yet\); Assessment \(nothing in the report yet\)/.test(rv.textContent) && rv.textContent.includes(activeName()), rv && rv.textContent.slice(0, 400));

    // writing in the linked sections
    write('Executive Summary', 'Edge devices are now the main way in.');
    ok('one of two linked sections written: still open, and it says which is written', states() === 'open,open,open' && secs(0) === 'Executive Summary | Assessment nothing in the report yet', secs(0));
    write('Assessment', 'The trend against last year.');
    ok('both written: the question is answered', states() === 'answered,open,open' && pills() === 'Answered,Open,Open' && /1 of 3 questions answered/.test(sum()) && !$$('[data-do-pir]')[0].checked, states() + ' ' + sum());
    write('Outlook', 'What to watch for.');
    ok('writing in the linked sections turns every question answered', states() === 'answered,answered,answered' && /3 of 3 questions answered/.test(sum()) && secs(1) === 'Assessment | Outlook', states() + ' ' + sum());
    rv = await review();
    ok('Review then lists no open question', !!rv && !rv.querySelector('li') && /No open questions/.test(rv.textContent), rv && rv.textContent);
    // what counts: a card that only supports the section, or the section's title, is not content
    sec('Outlook').elements = [{uid: uid(), kind: 'card', ref: 'F-01', text: '', details: false}]; scheduleSave(); panel();
    ok('a card that only supports its section is not something in the report', states() === 'answered,open,open', states());
    sec('Outlook').elements[0].details = true; scheduleSave(); panel();
    ok('a card added to the report is', states() === 'answered,answered,answered', states());
    // the one difference from the export is said, not waved through: a section holding nothing but its blueprint's starter table is exported, and not written
    const starterOnly = s => { const t = (bpOfSec(s).x || {}).table; return !!t && s.elements.length > 0 && s.elements.every(e => e.kind === 'table' && e.md.trim() === t.trim()); };
    const agree = state.sections.map(s => { const m = exportModel().sections.find(x => x.id === s.id), x = bpOfSec(s).x; return [s.title, RB_EXPORT.sectionWritten(s, {seedTable: x && x.table, hasCard: id => CARDS.has(id)}), !!(m && m.blocks.length), starterOnly(s)]; });
    ok('the check agrees with the export: a section has blocks exactly when it counts as written, but for one holding only its blueprint\'s starter table', agree.every(([, written, blocks, starter]) => written === (blocks && !starter))
      && agree.filter(a => a[3]).map(a => a[0]).join() === 'Probability Matrix' && agree.some(a => a[1]) && agree.some(a => !a[2]), JSON.stringify(agree));

    // a linked section parked on the canvas is beside the report, not in it
    const outlook = sec('Outlook').id, parkedSec = sec('Outlook');
    state.sections = state.sections.filter(s => s.id !== outlook); canvasState.sections.push(Object.assign(parkedSec, {x: 900, y: 0})); scheduleSave(); panel();
    ok('parking a linked section on the canvas turns its questions open, and says where it is', states() === 'answered,open,open' && secs(1) === 'Assessment | Outlook on the canvas, not in the report' && secs(2) === 'Outlook on the canvas, not in the report' && !/section missing/.test($('.do-pirs').textContent), states() + ' // ' + secs(1) + ' // ' + secs(2));
    rv = await review();
    ok('Review says so too', rv.querySelectorAll('li').length === 2 && /Outlook \(on the canvas, not in the report\)/.test(rv.textContent), rv.textContent.slice(0, 300));
    panel(); doLinkSet(2, sec('Key Points').id, true); panel();
    ok('the draft\'s own links keep the parked section, named, and it can be unticked in the picker', JSON.stringify(doFor().links) === JSON.stringify({2: [sec('Key Points').id, outlook]}) && /Outlook on the canvas, not in the report/.test(secs(2))
      && [...rows()[2].querySelectorAll('input[data-do-link]')].some(c => c.checked && c.value === outlook && /^Outlook \(on the canvas, not in the report\)$/.test(c.closest('label').textContent.trim())), JSON.stringify(doFor().links) + ' ' + secs(2));
    doLinkSet(2, null); await until(() => !saved().links);
    // removing a linked section
    canvasState.sections = canvasState.sections.filter(s => s.id !== outlook); panel();
    ok('removing a linked section turns its questions open, with "section missing"', states() === 'answered,open,open' && secs(1) === 'Assessment | Outlook section missing' && secs(2) === 'Outlook section missing' && /1 of 3 questions answered/.test(sum()), states() + ' // ' + secs(1) + ' // ' + secs(2));
    rv = await review();
    ok('Review lists them, saying the section is missing', rv.querySelectorAll('li').length === 2 && /Outlook \(section missing\)/.test(rv.textContent), rv.textContent.slice(0, 300));

    // the tick wins
    panel(); change($$('[data-do-pir]')[2], true);
    await until(() => JSON.stringify(saved().pirs) === '[2]');
    ok('a tick wins over the check: the question counts as answered, the check still shows beside it', $$('[data-do-pir]')[2].checked && states() === 'answered,open,open' && /ticked by hand/.test(rows()[2].textContent) && /2 of 3 questions answered/.test(sum()) && JSON.stringify(saved().pirs) === '[2]', sum() + ' ' + rows()[2].textContent);
    rv = await review();
    ok('a ticked question is no longer listed as open in Review', rv.querySelectorAll('li').length === 1 && rv.textContent.includes(B.pirs[1]) && !rv.textContent.includes(B.pirs[2]), rv.textContent.slice(0, 300));
    panel(); change($$('[data-do-pir]')[2], false);
    ok('unticked, the check is what shows', !$$('[data-do-pir]')[2].checked && !/ticked by hand/.test(rows()[2].textContent) && /1 of 3 questions answered/.test(sum()));

    // the draft's own links
    const pick = i => rows()[i].querySelector('.do-q-pick'), boxes = i => [...pick(i).querySelectorAll('input[data-do-link]')], box = (i, title) => boxes(i).find(c => c.closest('label').textContent.trim() === title);
    ok('each question has a section picker: a fieldset of named checkboxes, one for each section of the draft, the linked ones ticked', $$('.do-q-pick').length === 3 && pick(1).tagName === 'DETAILS' && !!pick(1).querySelector('fieldset > legend') && /question 2/.test(pick(1).querySelector('legend').textContent)
      && boxes(1).length === state.sections.length && boxes(1).every(c => c.type === 'checkbox' && c.labels.length === 1 && c.tabIndex >= 0) && boxes(1).filter(c => c.checked).map(c => c.closest('label').textContent.trim()).join() === 'Assessment'
      && !$('.modal') && !$('.scrim'), pick(1).outerHTML.slice(0, 500));
    pick(1).open = true; pick(1).dispatchEvent(new Event('toggle'));
    box(1, 'Key Points').focus(); box(1, 'Key Points').click();
    await until(() => !!(saved().links || {})[1]);
    const kp = sec('Key Points').id, as = sec('Assessment').id;
    ok('ticking a section sets the draft\'s own links for that question, saved in meta/draftopts', JSON.stringify(saved().links) === JSON.stringify({1: [kp, as]}) && states() === 'answered,open,open' && secs(1) === 'Key Points nothing in the report yet | Assessment' && /set for this draft/.test(pick(1).querySelector('summary').textContent), JSON.stringify(saved().links) + ' ' + secs(1));
    ok('the picker stays open and the focus stays on the box', pick(1).open && document.activeElement === box(1, 'Key Points') && box(1, 'Key Points').checked, document.activeElement && document.activeElement.outerHTML.slice(0, 120));
    box(1, 'Key Points').click();
    await until(() => JSON.stringify((saved().links || {})[1]) === JSON.stringify([as]));
    ok('with only a written section linked, the question is answered: the missing blueprint section no longer counts for this draft', states() === 'answered,answered,open' && secs(1) === 'Assessment', states() + ' ' + secs(1));
    box(1, 'Assessment').click();
    await until(() => JSON.stringify((saved().links || {})[1]) === '[]');
    ok('with every section unticked the question is not linked', states() === 'answered,not_linked,open' && pills() === 'Answered,Not linked,Open' && secs(1) === '', states());
    box(1, 'Assessment').click(); await until(() => JSON.stringify((saved().links || {})[1]) === JSON.stringify([as]));
    // a section of the draft's own links is removed
    state.sections = state.sections.filter(s => s.id !== as); scheduleSave(); panel();
    ok('a section the draft linked itself is removed: open, "section missing", and the picker still lets it be unticked', states() === 'open,open,open' && /no longer in the draft section missing/.test(secs(1)) && boxes(1).some(c => c.checked && c.value === as), secs(1));
    ok('the dropdown list of the draft\'s blueprint, audience and the publication settings are untouched', $('[data-do="blueprint"]').value === 'executive' && !!$('[data-do-pub="marking"]'));
    await press(rows()[1].querySelector('[data-act="do-link-reset"]'));
    await until(() => !saved().links);
    ok('Use the blueprint\'s links goes back to them', !doFor().links && !saved().links && secs(1) === 'Assessment section missing | Outlook section missing' && !rows()[1].querySelector('[data-act="do-link-reset"]'), JSON.stringify(saved()) + secs(1));

    // untrusted: a section title with markup, and links written from elsewhere
    sec('Key Points').title = '<img src=x onerror="window.__pwn=1"><b>Key</b>'; scheduleSave();
    await until(() => !doSync.pending && !doSync.writing);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // a write from elsewhere is held back while a field of the Framework has the focus
    __db.set('meta/draftopts', {v: 1, drafts: {[drafts.active]: {blueprint: 'executive', links: {0: [kp, '<img src=x onerror="window.__pwn=1">', kp, 7], 1: 'x', 2: [], 99: [kp], '-1': [kp], nope: [kp]}}}});
    await until(() => !!(doFor().links || {})[0]);
    panel();
    ok('links from elsewhere are cleaned: only question numbers and section ids, once each', JSON.stringify(doFor().links) === JSON.stringify({0: [kp], 2: []}), JSON.stringify(doFor().links));
    ok('a section title with markup shows as text: nothing in the panel becomes an element', !$('.do-pirs img') && !$('.do-pirs b') && window.__pwn === undefined && secs(0).includes('<img src=x') && boxes(0).some(c => c.closest('label').textContent.includes('<b>Key</b>')), secs(0));
    rv = await review();
    ok('nor in the Review step', !rv.querySelector('img') && !rv.querySelector('b') && rv.textContent.includes('<img src=x') && window.__pwn === undefined, rv.innerHTML.slice(0, 300));
    // at most 20 sections for a question: one more tick is refused, and no other section is dropped for it
    panel(); const tpl = state.sections[0], extra = Array.from({length: 21}, (_, n) => ({...JSON.parse(JSON.stringify(tpl)), id: 'x' + n, title: 'Extra ' + n, fw: '', elements: []}));
    state.sections = [...extra, ...state.sections]; scheduleSave();
    const twenty = extra.slice(1).map(x => x.id); doSet({links: {1: twenty}}); doQOpen.add(1); panel();
    ok('twenty sections linked to a question', boxes(1).filter(c => c.checked).length === RB_EXPORT.QUESTION_LINKS_MAX && JSON.stringify(doFor().links[1]) === JSON.stringify(twenty), JSON.stringify(doFor().links));
    box(1, 'Extra 0').click();
    ok('a twenty-first tick is refused: the box is unticked again and the twenty stay as they were', JSON.stringify(doFor().links[1]) === JSON.stringify(twenty) && !box(1, 'Extra 0').checked && boxes(1).filter(c => c.checked).length === 20 && pick(1).open, JSON.stringify(doFor().links[1]));
    box(1, 'Extra 20').click(); box(1, 'Extra 0').click();
    ok('with one unticked there is room for it', JSON.stringify(doFor().links[1]) === JSON.stringify(['x0', ...twenty.slice(0, 19)]) && box(1, 'Extra 0').checked, JSON.stringify(doFor().links[1]));
    state.sections = state.sections.filter(x => !/^x\d+$/.test(x.id)); doSet({links: {0: [kp], 2: []}}); doQOpen.clear(); scheduleSave(); panel();
    // changing the blueprint forgets the draft's own links
    panel(); change($('[data-do="blueprint"]'), 'strategic');
    ok('picking another blueprint drops the ticks and the draft\'s own links', !doFor().links && !doFor().pirs && rows().length === bpGet('strategic').pirs.length, JSON.stringify(doFor()));
    ok('no sideways scroll in the panel', document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1, document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth);
  };

  const old = async () => {
    await ready(); panel();
    ok('a draft saved before question links: its ticks still show', rows().length === 3 && $$('[data-do-pir]').map(c => c.checked).join() === 'true,false,true' && JSON.stringify(doFor().pirs) === '[0,2]', JSON.stringify(doFor()));
    ok('and win: ticked questions count as answered though their sections are empty; the check shows beside each tick', /2 of 3 questions answered/.test(sum()) && states() === 'open,open,open' && /ticked by hand/.test(rows()[0].textContent) && !/ticked by hand/.test(rows()[1].textContent) && /ticked by hand/.test(rows()[2].textContent), sum() + ' ' + states());
    const rv = await review();
    ok('Review lists only the question that is not ticked', rv.querySelectorAll('li').length === 1 && rv.textContent.includes(bpGet('executive').pirs[1]), rv.textContent.slice(0, 300));
    ok('the stored settings are not rewritten by being read', JSON.stringify(__db.docs.get('meta/draftopts')) === JSON.stringify(window.__SEED__['meta/draftopts']));
    // a blueprint of the report's own, saved before question links: plain questions
    const before = JSON.stringify(__db.docs.get('blueprints/u-old'));
    await switchDraft('d-two'); await until(() => drafts.active === 'd-two' && doFor().blueprint === 'u-old'); panel();
    ok('a blueprint whose questions are plain text works as before: nothing linked, the tick kept', rows().length === 2 && states() === 'not_linked,not_linked' && pills() === 'Not linked,Not linked' && $$('[data-do-pir]').map(c => c.checked).join() === 'false,true' && /1 of 2 questions answered/.test(sum()), states() + ' ' + sum());
    ok('it reads as a blueprint with no links, and its document is untouched', JSON.stringify(bpGet('u-old').pirSections) === '[[],[]]' && JSON.stringify(__db.docs.get('blueprints/u-old')) === before);
    ok('Review says they are not linked, and lists none as open', /2 questions are not linked|1 question is not linked/.test((await review()).textContent) && !$('.do-openq li'), $('.do-openq').textContent);
    panel(); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="u-old"]`);
    type($('[data-bpe="about"]'), 'Edited, links untouched.'); await press('[data-act="bpe-save"]');
    const d = __db.docs.get('blueprints/u-old');
    ok('saved again from the editor with no link set, it still has no links field and the same format version', d.about === 'Edited, links untouched.' && !('pirSections' in d) && d.v === 1 && JSON.stringify(d.pirs) === JSON.stringify(['One?', 'Two?']), JSON.stringify(d));
  };

  const editor = async () => {
    await ready(); panel();
    const picks = () => $$('#bpePanel .bpe-q .bpe-more .bpe-pick'), boxes = i => [...picks()[i].querySelectorAll('input[type=checkbox]')], names = i => boxes(i).map(c => c.closest('label').textContent.trim()).join('|');
    const on = i => boxes(i).filter(c => c.checked).map(c => c.closest('label').textContent.trim()).join('|'), sumOf = i => picks()[i].querySelector('summary').textContent.replace(/\s+/g, ' ').trim();
    const stored = id => __db.docs.get('blueprints/' + id), ID = 'u-linked';
    await press('.ubp [data-act="bpe-new"]');
    type($('[data-bpe="name"]'), 'Linked');
    for (const q of ['What changed?', 'What now?']){ await press('[data-act="bpe-add"][data-list="q"]'); type($$('#bpePanel .bpe-q input[data-bpe^="q."]').pop(), q); }
    ok('with no section yet, a question has no picker', picks().length === 0 && $$('#bpePanel .bpe-q .bpe-more').length === 2);
    for (const h of ['Summary', 'Detail', 'Actions']){ await press('[data-act="bpe-add"][data-list="s"]'); type($$('#bpePanel .bpe-s [data-bpe$=".heading"]').pop(), h); }
    ok('typing a heading names the section in every picker, with no repaint', picks().length === 2 && names(0) === 'Summary|Detail|Actions' && names(1) === 'Summary|Detail|Actions', picks().length + ' ' + (picks()[0] ? names(0) : ''));
    ok('the picker is in the row\'s own slot: a folded group of named checkboxes, no dialog and no overlay', picks()[0].tagName === 'DETAILS' && !picks()[0].open && picks()[0].parentElement.classList.contains('bpe-more') && /question 1/.test(picks()[0].querySelector('fieldset > legend').textContent)
      && boxes(0).every(c => c.labels.length === 1 && c.tabIndex >= 0) && picks()[0].querySelector('summary').tabIndex >= 0 && !$('.modal') && !$('.scrim') && /not linked/.test(sumOf(0)), picks()[0].outerHTML.slice(0, 400));
    picks()[0].open = true; picks()[0].dispatchEvent(new Event('toggle'));
    boxes(0)[0].focus(); boxes(0)[0].click(); boxes(0)[1].click(); boxes(1)[2].click();
    ok('ticking sections links them, the summary line says which, and the editor has unsaved changes', on(0) === 'Summary|Detail' && on(1) === 'Actions' && /Answered in Summary; Detail/.test(sumOf(0)) && /Answered in Actions/.test(sumOf(1)) && bpeDirty() && picks()[0].open, sumOf(0) + ' // ' + sumOf(1));
    await press('[data-act="bpe-save"]');
    ok('Save writes the links beside the questions, as section headings', JSON.stringify((stored(ID) || {}).pirSections) === JSON.stringify([['Summary', 'Detail'], ['Actions']]) && JSON.stringify(stored(ID).pirs) === JSON.stringify(['What changed?', 'What now?']) && stored(ID).v === 1, JSON.stringify(stored(ID)));
    // two sections with one heading: links are stored as headings, so only the first can be linked
    const head = j => $$('#bpePanel .bpe-s [data-bpe$=".heading"]')[j];
    type(head(2), ' Summary ');
    ok('a later section given an earlier one\'s heading cannot be linked: its box is disabled and says why, in every picker', [0, 1].every(i => boxes(i)[2].disabled && !boxes(i)[2].checked && /^Summary\s+same heading as an earlier section$/.test(boxes(i)[2].closest('label').textContent.trim()) && !boxes(i)[0].disabled)
      && on(0) === 'Summary|Detail' && on(1) === '' && /not linked/.test(sumOf(1)), names(1) + ' // ' + sumOf(1));
    boxes(0)[2].click();
    ok('and what would be saved links only the first', JSON.stringify(bpeRaw().pirSections) === JSON.stringify([['Summary', 'Detail'], []]) && !boxes(0)[2].checked, JSON.stringify(bpeRaw().pirSections));
    type(head(2), 'Actions');
    ok('given its own heading again, its box and its link are back, with nothing unsaved', [0, 1].every(i => !boxes(i)[2].disabled) && on(1) === 'Actions' && names(1) === 'Summary|Detail|Actions' && /Answered in Actions/.test(sumOf(1)) && !bpeDirty(), names(1) + ' // ' + on(1));
    // reorder: sections and questions
    await press($$('#bpePanel .bpe-s [data-act="bpe-up"]')[2]); // Actions above Detail
    await press($$('#bpePanel .bpe-q [data-act="bpe-down"]')[0]); // What now? first
    ok('after moving a section and a question, each question keeps its sections', names(0) === 'Summary|Actions|Detail' && on(0) === 'Actions' && on(1) === 'Summary|Detail' && picks()[1].open && !picks()[0].open, on(0) + ' // ' + on(1));
    // a new heading
    type($$('#bpePanel .bpe-s [data-bpe$=".heading"]')[2], 'The detail');
    ok('a new heading for a linked section shows in the pickers at once', names(1) === 'Summary|Actions|The detail' && /Summary; The detail/.test(sumOf(1)), names(1) + ' ' + sumOf(1));
    await press('[data-act="bpe-save"]');
    ok('saved: the links follow the move and the new heading', JSON.stringify(stored(ID).pirs) === JSON.stringify(['What now?', 'What changed?']) && JSON.stringify(stored(ID).pirSections) === JSON.stringify([['Actions'], ['Summary', 'The detail']])
      && stored(ID).sections.map(x => x.heading).join('|') === 'Summary|Actions|The detail', JSON.stringify(stored(ID)));
    await press('#bpePanel .bpe-foot [data-act="bpe-close"]');
    // read again from the database
    ubp.db = new Map(); ubp.loaded = false; await bpReload(); panel();
    ok('read again from the database, the blueprint has its links', JSON.stringify((bpGet(ID) || {}).pirSections) === JSON.stringify([['Actions'], ['Summary', 'The detail']]));
    await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
    ok('and the editor opens with them ticked, nothing unsaved', on(0) === 'Actions' && on(1) === 'Summary|The detail' && !bpeDirty(), on(0) + ' // ' + on(1));
    // a removed section takes its link with it
    await press($$('#bpePanel .bpe-s [data-act="bpe-del"]')[0]); // Summary
    ok('removing a section takes it out of every picker', names(1) === 'Actions|The detail' && on(1) === 'The detail', names(1) + ' ' + on(1));
    await press('[data-act="bpe-save"]');
    ok('saved: the link to the removed section is dropped', JSON.stringify(stored(ID).pirSections) === JSON.stringify([['Actions'], ['The detail']]), JSON.stringify(stored(ID).pirSections));
    // a draft from it is checked against the links
    await press('#bpePanel .bpe-foot [data-act="bpe-close"]');
    await bpNewDraft(ID); await until(() => drafts.active !== 'main' && doFor().blueprint === ID && state.sections.length === 2); panel();
    ok('a draft that follows it is checked against the links', states() === 'open,open' && secs(0) === 'Actions nothing in the report yet' && secs(1) === 'The detail nothing in the report yet', states() + ' ' + secs(0));
    write('Actions', 'Patch the edge devices first.');
    ok('and answered once the linked section is written', states() === 'answered,open', states());
    // links in a file or a document from elsewhere: only this blueprint's own headings, once each
    const b = bpSanitize({id: 'u-file', name: 'From a file', pirs: ['', 'Kept?', 'Other?'], pirSections: [['A'], ['A', 'No such section', 'A', '<img src=x>', 9], 'A', ['A']], sections: [{heading: 'A'}, {heading: 'B'}]});
    ok('a blueprint file\'s links are cleaned: known headings only, and they stay with their question', JSON.stringify(b.pirs) === JSON.stringify(['Kept?', 'Other?']) && JSON.stringify(b.pirSections) === JSON.stringify([['A'], []]), JSON.stringify(b.pirSections));
    // a copy of a built-in blueprint brings its links
    await press('.ubp [data-act="bpe-new"]'); change($('#bpeFrom'), 'strategic'); await idle();
    ok('a copy of a built-in blueprint starts with its links', picks().length === bpGet('strategic').pirs.length && on(0) === 'Bottom line|What has changed' && !bpeDirty(), picks().length + ' ' + (picks()[0] ? on(0) : ''));
    // Save this Framework as a blueprint: a question pinned to a Section plan is linked to that section
    const p = planNow(), fp = bpFromPlan('From the plan', {...p, why: {...p.why, questions: [{id: 'q1', text: 'Pinned?', sec: p.sections[0].id}, {id: 'q2', text: 'Loose?'}]}});
    ok('a Framework question pinned to a Section plan is linked to that section in the blueprint made from it', JSON.stringify(bpSanitize(fp).pirSections) === JSON.stringify([[p.sections[0].heading], []]), JSON.stringify(fp.pirSections));
  };
  const run = {check, old, editor}[window.__CASE__];
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
