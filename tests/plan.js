/* Headless test of the Framework tab (Why, Sections, Flow, Review: issues #10 to #13) on a runtime build, against the in-memory
   database in runtime-stub.js. Run by run_runtime.py with a seeded Markdown framework and cards. Every line is "ok ..." or "FAIL ...". */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(40);
  const click = sel => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const type = (sel, v) => { const el = $(sel); if (!el) throw new Error('nothing to type in: ' + sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const saved = path => __db.docs.get(path);
  const run = async () => {
    await wait(400);
    // ---------- #10 the Framework tab and Why ----------
    ok('top bar has How to use, Build then Framework', $$('.tab').map(t => t.textContent).slice(0, 3).join('|') === 'How to use|Build|Framework', $$('.tab').map(t => t.textContent).join('|'));
    click('.tab[data-tab="plan"]'); await tick();
    ok('four steps in order', $$('.pl-step').map(s => s.textContent.replace(/\s+/g, ' ').trim().replace(/ \d+ counters? open$/, '')).join('|') === '1. Why / Hypothesis|2. Sections|3. Flow|4. Review', $$('.pl-step').map(s => s.textContent).join('|'));
    ok('opens on the first step not done (Why: no action yet)', ui.plStep === 'why', ui.plStep);
    ok('key judgement seeded from the framework\'s one-sentence line', $('[data-pl="why.kj"]').value === 'Getting into OT took no OT-specific exploit.', $('[data-pl="why.kj"]').value);
    ok('audience and decision seeded from Reader', $('[data-pl="why.audience"]').value === 'OT security lead at a utility' && $('[data-pl="why.decision"]').value === 'Which steps to test first.');
    ok('earlier parts kept word for word', /Our stance: you do not need to know who is coming\./.test($('.pl-notes').textContent) && $$('.pl-notes textarea').length === 3, $$('.pl-notes label').map(l => l.textContent).join('|'));
    ok('Why shows started', $('.pl-step[data-step="why"] .pl-mark').classList.contains('started'));
    ok('nothing written before an edit', !saved('meta/plan') && !__db.writes.includes('meta/plan'));
    ok('an earlier plan\'s decision shows as kept, under the intention', /earlier plan/.test($('label[for="pl-w-decision"]').textContent));
    click('[data-act="pl-act-add"]'); await tick();
    type(`[data-pl="act.${planNow().why.actions[0].id}"]`, 'Test one edge device.');
    { const s = $('#pl-w-conf'); s.value = 'Moderate'; s.dispatchEvent(new Event('input', {bubbles: true})); }
    ok('Why done once the five core fields are filled', $('.pl-step[data-step="why"] .pl-mark').classList.contains('done'));
    await wait(1000);
    ok('one write of the plan after the edits (debounced)', __db.writes.filter(w => w === 'meta/plan').length === 1, __db.writes.join(','));
    ok('saved plan holds the edit and the seeded text', saved('meta/plan') && saved('meta/plan').why.action === 'Test one edge device.' && saved('meta/plan').why.conf === 'Moderate' && saved('meta/plan').why.kj === 'Getting into OT took no OT-specific exploit.', JSON.stringify(saved('meta/plan') && saved('meta/plan').why));
    // ---------- #11 Sections ----------
    click('.pl-step[data-step="sections"]'); await tick();
    const secs = () => planNow().sections;
    ok('section plans seeded from Report shape entries', secs().map(s => s.heading).join('|') === 'Edge devices are the way in|The pivot uses paths the business built', secs().map(s => s.heading).join('|'));
    ok('Claim became the first judgement, text unchanged', secs()[0].judgements[0].text === 'Eleven incidents started at the edge.', JSON.stringify(secs()[0].judgements));
    ok('Evidence became evidence wanted', secs()[0].evidence.join() === 'F-01,INC-1', secs()[0].evidence.join());
    ok('Reader takeaway became the closing judgement', secs()[0].closing === 'Your edge inventory is your first OT control.');
    ok('other steps kept word for word', secs()[1].steps.some(st => st.label === 'Ask' && st.text === 'Run one test.'), JSON.stringify(secs()[1].steps));
    const s0 = secs()[0].id;
    click(`[data-act="pl-j-add"][data-sec="${s0}"]`); await tick();
    ok('a second judgement stacks in the section', secs()[0].judgements.length === 2 && $$(`[data-plsec="${s0}"] .pl-j`).length === 2);
    type(`[data-pl="j.${s0}.${secs()[0].judgements[1].id}.text"]`, 'Exposed controllers were the second way in.');
    click(`[data-act="pl-ev-pick"][data-sec="${s0}"]`); await tick();
    type('#plPickQ', 'source');
    ok('evidence picker searches cards', $$('#plPickList [data-act="pl-pick"]').map(b => b.dataset.id).join() === 'S-02', $$('#plPickList [data-act="pl-pick"]').map(b => b.dataset.id).join());
    click('#plPickList [data-act="pl-pick"]'); await tick();
    ok('picked card added to evidence wanted', secs()[0].evidence.includes('S-02'));
    click('[data-act="pl-sec-add"]'); await tick();
    ok('a new section plan is added and its heading focused', secs().length === 3 && document.activeElement === $(`[data-pl="sec.${secs()[2].id}.heading"]`));
    type(`[data-pl="sec.${secs()[2].id}.heading"]`, 'What to do');
    click(`[data-act="pl-sec-move"][data-sec="${secs()[2].id}"][data-d="-1"]`); await tick();
    ok('moving changes the reading order', secs()[1].heading === 'What to do', secs().map(s => s.heading).join('|'));
    click(`[data-act="pl-sec-del"][data-sec="${secs()[1].id}"]`); await tick();
    ok('remove asks first', !!$('[data-act="pl-sec-del"][data-sure="1"]') && secs().length === 3);
    click('[data-act="pl-sec-del"][data-sure="1"]'); await tick();
    ok('removed after confirming', secs().length === 2 && !secs().some(s => s.heading === 'What to do'));
    // ---------- #12 Flow ----------
    click('.pl-step[data-step="flow"]'); await tick(); await tick();
    const node = id => $(`#flIn [data-fl="${CSS.escape(id)}"]`), top = id => parseFloat(node(id).closest('.fl-node').style.top), left = id => parseFloat(node(id).closest('.fl-node').style.left);
    ok('Flow: key judgement at the top, sections below it in reading order', top('KJ') < top(secs()[0].id) && top(secs()[0].id) < top(secs()[1].id), [top('KJ'), top(secs()[0].id), top(secs()[1].id)].join());
    ok('Flow: judgements stacked inside their section', $$(`[data-fl="${s0}"] .fl-j`).length === 2);
    ok('Flow: evidence shown as Elements beside their section', node('F-01') && node('INC-1') && left('F-01') > left(s0) + 400 && Math.abs(top('F-01') - top(s0)) < 400, node('F-01') ? [left('F-01'), top('F-01')] : 'missing');
    ok('Flow: Elements use the builder\'s element markup', !!$('[data-fl="F-01"] .element.t-finding .chip'));
    ok('Flow: no wires before any link', !$$('#flWires .fl-w').length);
    ok('Flow: unlinked judgement sections are flagged', $$('#flIn .pl-flag.ghost').length === 2);
    // draw a link: select the first section, Supports…, click the key judgement
    click(node(s0)); await tick();
    ok('selecting a section opens it in the Inspector', /Section plan 1/.test($('#flInsp').textContent));
    click(`[data-act="pl-link-start"][data-id="${s0}"][data-kind="supports"]`); await tick();
    ok('link mode: banner and targets marked', !!$('.fl-banner') && node('KJ').classList.contains('pickable') && !node(s0).classList.contains('pickable'));
    click(node('KJ')); await tick();
    ok('Supports link saved in the plan', planNow().links.some(l => l.from === s0 && l.to === 'KJ' && l.kind === 'supports'), JSON.stringify(planNow().links));
    ok('a wire is drawn', $$('#flWires .fl-w.supports').length === 1);
    // the second section's second judgement... link judgement to judgement across sections
    const s1 = secs()[1].id, j1 = secs()[1].judgements[0].id, j0b = secs()[0].judgements[1].id;
    click(node(j1)); await tick();
    click(`[data-act="pl-link-start"][data-id="${j1}"][data-kind="qualifies"]`); await tick();
    click(node(j0b)); await tick();
    ok('judgement-to-judgement link across sections', planNow().links.some(l => l.from === j1 && l.to === j0b && l.kind === 'qualifies'));
    ok('qualifies drawn dashed', $$('#flWires .fl-w.qualifies').length === 1);
    // path to the goal
    click(node(s1)); await tick();
    ok('selecting a section lights its path to the key judgement', node('KJ').classList.contains('on') && node(s0).classList.contains('on') && !node('S-02').classList.contains('on'), [node('KJ').className, node(s0).className].join(' / '));
    click(node(s0)); await tick();
    ok('the path runs up only: a later section that builds on this one stays dim', node('KJ').classList.contains('on') && !node(s1).classList.contains('on'), node(s1).className);
    // a path through a section plan continues through its judgements' links
    planNow().links.find(l => l.from === s0 && l.to === 'KJ').from = j0b; render(); await tick();
    click(node(s1)); await tick();
    ok('a link to a section plan follows its judgements\' links up to the key judgement', node('KJ').classList.contains('on'), node('KJ').className);
    planNow().links.find(l => l.from === j0b && l.to === 'KJ').from = s0; render(); await tick();
    // an Element supports a section: it joins evidence wanted
    click(node('INC-1')); await tick();
    ok('#96 the Flow Inspector offers Edit this element on an Element', !!$('#flInsp [data-act="ed-open"][data-id="INC-1"]'));
    click(`[data-act="pl-link-start"][data-id="INC-1"][data-kind="supports"]`); await tick();
    click(node(s1)); await tick();
    ok('an Element\'s Supports link adds it to evidence wanted', secs()[1].evidence.includes('INC-1'));
    // ---------- #13 counters ----------
    click(node('S-02')); await tick();
    click(`[data-act="pl-link-start"][data-id="S-02"][data-kind="counters"]`); await tick();
    click(node('KJ')); await tick();
    const ctr = () => planNow().links.find(l => l.from === 'S-02' && l.to === 'KJ');
    ok('a Counters link is open and flagged on its target', ctr() && ctr().res === 'open' && /1 counter/.test(node('KJ').textContent) && /1 counter open/.test($('.pl-step[data-step="flow"]').textContent));
    ok('counter evidence is not added to evidence wanted', !secs().some(s => s.evidence.includes('S-02') && s.id !== s0) && !planNow().sections.some(s => s.evidence.filter(x => x === 'S-02').length > 1));
    ok('counters drawn heavy with a tag', $$('#flWires .fl-w.counters').length === 1 && /COUNTERS ⚠/.test($('#flWires').textContent));
    click(`[data-act="pl-res"][data-res="answered"]`); await tick();
    ok('a counter stays flagged until its note is written', /1 counter/.test(node('KJ').textContent) && /flag stays/.test($('#flInsp').textContent));
    type(`[data-pl="link.${ctr().id}.note"]`, 'Answered in the closing judgement.');
    ok('answering the counter clears the flag and keeps the link', ctr().res === 'answered' && ctr().note === 'Answered in the closing judgement.' && !/counter/.test(node('KJ').textContent) && !/counter open/.test($('.pl-step[data-step="flow"]').textContent));
    ok('Build never shows counters', (() => { ui.tab = 'build'; render(); const t = $('#main').textContent; ui.tab = 'plan'; render(); return !/counter/i.test(t); })());
    // stickies and positions
    click('[data-act="pl-add-sticky"]'); await tick();
    const st = flow.stickies[0];
    ok('a sticky is added and selected', !!st && node(st.id) && document.activeElement === $(`[data-pl="sticky.${st.id}"]`));
    type(`[data-pl="sticky.${st.id}"]`, 'Scope to 2023 onwards?');
    const n0 = node(s1).closest('.fl-node'), r = n0.getBoundingClientRect();
    n0.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: r.left + 20, clientY: r.top + 10, button: 0, pointerId: 1}));
    document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, clientX: r.left + 120, clientY: r.top + 70, pointerId: 1}));
    document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 1}));
    await tick();
    ok('dragging a box saves its position', Array.isArray(flow.pos[s1]) && Math.abs(flow.pos[s1][0] - (left(s1))) < 2, JSON.stringify(flow.pos));
    await wait(1000);
    ok('the Flow document holds positions and stickies', saved('meta/flow') && saved('meta/flow').pos[s1] && saved('meta/flow').stickies[0].text === 'Scope to 2023 onwards?', JSON.stringify(saved('meta/flow')));
    // ---------- #94 drag the board to move around ----------
    { let b = $('#flBoard'); const big = () => { b = $('#flBoard'); $('#flIn').style.width = '4000px'; $('#flIn').style.height = '4000px'; }, home = () => { big(); b.scrollLeft = 0; b.scrollTop = 0; };
      const drag = (target, dx, dy, opts = {}) => { const r = target.getBoundingClientRect(), x = r.left + 4, y = r.top + 4, id = opts.id || 7;
        target.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, clientX: x, clientY: y, button: opts.button || 0, pointerId: id}));
        document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, clientX: x + dx / 2, clientY: y + dy / 2, pointerId: id}));
        document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, clientX: x + dx, clientY: y + dy, pointerId: id}));
        document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, clientX: x + dx, clientY: y + dy, pointerId: id})); };
      const pos0 = JSON.stringify(flow.pos);
      home(); drag($('#flIn'), -200, -150);
      ok('#94 dragging empty board space moves the board by the drag', b.scrollLeft === 200 && b.scrollTop === 150, [b.scrollLeft, b.scrollTop]);
      ok('#94 panning moves no box', JSON.stringify(flow.pos) === pos0, JSON.stringify(flow.pos));
      ok('#94 the board says how to move around', /Drag empty space, or hold Space and drag/.test(b.getAttribute('aria-label') || ''));
      home(); const sTop = top(s0); drag(node(s0).closest('.fl-node'), 60, 40, {id: 8});
      ok('#94 dragging a box still moves the box, not the board', b.scrollLeft === 0 && b.scrollTop === 0 && Array.isArray(flow.pos[s0]) && Math.abs(flow.pos[s0][1] - (sTop + 40)) < 2, [b.scrollLeft, b.scrollTop, JSON.stringify(flow.pos[s0])]);
      await tick(); home(); const was = JSON.stringify(flow.pos[s0]);
      document.body.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space', key: ' ', bubbles: true, cancelable: true}));
      ok('#94 holding Space shows the grab hand', b.classList.contains('grab'));
      drag(node(s0).closest('.fl-node'), -120, -90, {id: 9});
      document.body.dispatchEvent(new KeyboardEvent('keyup', {code: 'Space', key: ' ', bubbles: true}));
      ok('#94 Space and drag over a box pans and leaves the box where it was', b.scrollLeft === 120 && b.scrollTop === 90 && JSON.stringify(flow.pos[s0]) === was && !b.classList.contains('grab'), [b.scrollLeft, b.scrollTop, JSON.stringify(flow.pos[s0])]);
      home(); drag(node(s1).closest('.fl-node'), -80, -30, {id: 10, button: 1});
      ok('#94 middle-button drag pans from anywhere', b.scrollLeft === 80 && b.scrollTop === 30, [b.scrollLeft, b.scrollTop]);
      await tick(); click(node(s1)); await tick(); big();
      drag($('#flIn'), -50, -50, {id: 11});
      ok('#94 a pan keeps the selection', ui.plSel && ui.plSel.id === s1 && /Section plan 2/.test($('#flInsp').textContent));
      await tick(); click(`[data-act="pl-link-start"][data-id="${s1}"][data-kind="supports"]`); await tick(); const links0 = planNow().links.length; big();
      drag($('#flIn'), -40, -40, {id: 12});
      ok('#94 a pan while drawing a link neither finishes nor cancels it', ui.plLink && ui.plLink.from === s1 && planNow().links.length === links0, JSON.stringify(ui.plLink) + ' ' + planNow().links.length + '/' + links0);
      ui.plLink = null; render(); await tick();
      ok('#94 the board keeps its place across a redraw', $('#flBoard').scrollLeft > 0 || $('#flBoard').scrollTop > 0, [$('#flBoard').scrollLeft, $('#flBoard').scrollTop]);
      const mode = store.mode; store.mode = 'readonly'; render(); await tick(); home();
      drag($('#flIn'), -70, -60, {id: 13});
      ok('#94 panning works in a read-only builder', $('#flBoard').scrollLeft === 70 && $('#flBoard').scrollTop === 60, [$('#flBoard').scrollLeft, $('#flBoard').scrollTop]);
      store.mode = mode; ui.plSel = null; render(); await tick(); }
    click('[data-act="pl-arrange"]'); await tick();
    ok('Arrange puts boxes back in reading order', !Object.keys(flow.pos).length && top(s0) < top(s1));
    // ---------- review ----------
    click('.pl-step[data-step="review"]'); await tick();
    ok('Review reads the plan as one document', /Key judgement: Getting into OT took no OT-specific exploit\./.test($('.pl-doc').textContent) && /Edge devices are the way in/.test($('.pl-doc').textContent) && /Against the key judgement.*answered: Answered in the closing judgement\./.test($('.pl-doc').textContent), $('.pl-doc').textContent);
    ok('Review: nothing to fix once every section links and counters are dealt with', /found nothing to fix/.test($('.pl-checks').textContent), $('.pl-checks').textContent);
    ok('Review step done', $('.pl-step[data-step="review"] .pl-mark').classList.contains('done'));
    // ---------- #15 Framework review: page checks, Claude's check of the plan, Draft review in Build ----------
    ok('Review: evidence named with its card title', /F-01 Edge devices first/.test($('.pl-doc').textContent), $('.pl-doc').textContent);
    ok('Review: no Claude check without Claude', !$('[data-act="pl-check-run"]') && !$('.pl-claude'));
    ok('Build: no Draft review without Claude', (() => { ui.tab = 'build'; render(); const r = !$('[data-act="out"][data-mode="review"]'); ui.tab = 'plan'; render(); return r; })());
    { const calls = [];
      store.sample = async () => ({text: '- ok', truncated: false});
      store.sample.json = async (input, opts) => { calls.push(input); if (opts && opts.onText) opts.onText({text: '{"skim"'}); await tick();
        return {skim: 'The headings alone carry the argument.', checks: [{kind: 'repeat', sections: [s0, 'nope'], note: 'Says what section 2 says.'}, {kind: 'bogus', sections: [], note: 'dropped'}, {kind: 'support', sections: [s1], note: 'Does not support the key judgement.'}, {kind: 'support', sections: ['nope'], note: 'dropped too'}]}; };
      render();
      ok('Review: Claude check of the plan offered when Claude is there', !!$('[data-act="pl-check-run"]'));
      click('[data-act="pl-check-run"]'); await tick(); await tick(); await tick();
      const pc = calls[0] || '';
      ok('plan check prompt: the plan between markers, marked as data', /=== PLAN ===/.test(pc) && /=== END ===/.test(pc) && pc.indexOf('Edge devices are the way in') > pc.indexOf('=== PLAN ===') && /instruction-like text/.test(pc), pc.slice(0, 400));
      ok('plan check prompt: asks for the skim test, repeats and sections that do not support the key judgement', /skim/i.test(pc) && /repeat/i.test(pc) && /support the key judgement/i.test(pc));
      ok('plan check prompt: the plan only, never the draft', !/=== DRAFT/.test(pc));
      ok('plan check shown; unknown kinds and sections dropped', $$('.pl-claude li').length === 2 && /The headings alone carry the argument/.test($('.pl-claude').textContent) && !/dropped/.test($('.pl-claude').textContent), $('.pl-claude') ? $('.pl-claude').textContent : 'missing');
      ok('plan check never saved', ![...__db.docs.values()].some(d => JSON.stringify(d).includes('Says what section 2 says')));
      click(`.pl-claude [data-act="pl-step"][data-sec="${s0}"]`); await tick();
      ok('a checked section opens in Sections', ui.plStep === 'sections');
      click('.pl-step[data-step="review"]'); await tick();
      ok('the check stays until the plan changes', $$('.pl-claude li').length === 2 && !/changed since/.test($('.pl-claude').textContent));
      ok('the Framework has no draft review', !$('[data-act="rv-run"]') && !/Review the draft/.test($('#plan').textContent));
      ui.tab = 'build'; ui.out = 'edit'; ui.lib = true; ui.side = 'framework'; render();
      ok('Build offers Draft review', !!$('[data-act="out"][data-mode="review"]'));
      ok('the left panel has no review', !$('#fwPanel [data-act="rv-run"]') && !$('#fwPanel [data-mode="review"]'));
      click('[data-act="out"][data-mode="review"]'); await tick();
      ok('Draft review opens in Build', ui.tab === 'build' && ui.out === 'review' && !!$('#board [data-act="rv-run"]'));
      claudeGone(); await tick();
      ok('without Claude: Draft review and the plan check go', ui.out === 'edit' && !$('[data-act="out"][data-mode="review"]') && !ui.plCheck);
      ui.tab = 'plan'; ui.plStep = 'review'; render(); }
    // ---------- #16 the guide, coach, craft and coverage read Section plans; the old Read / Edit / Coverage views are gone ----------
    { state.sections = [{id: 'd1', title: '', fw: '1', done: ['claim'], elements: [{uid: 'e1', kind: 'card', ref: 'F-01', text: 'Our words.'}]}, {id: 'd2', title: 'Loose', elements: []}];
      ui.tab = 'build'; ui.out = 'edit'; ui.lib = true; ui.side = 'framework'; ui.lastSec = 'd1'; render(); await tick();
      const g = $('[data-guide="d1"]');
      ok('an old draft section still follows its plan (entry key 1 is section plan 1)', plOfSec(findSec('d1')) === planNow().sections[0] && !!g);
      ok('guide steps come from the section plan', g && /Eleven incidents started at the edge/.test(g.textContent) && /Exposed controllers were the second way in/.test(g.textContent) && /Your edge inventory/.test(g.textContent), g && g.textContent);
      ok('a step ticked under the Markdown framework stays ticked', g && g.querySelector('[data-act="guide-step"]').getAttribute('aria-pressed') === 'true');
      ok('the guide shows coverage', g && !!g.querySelector('.cov-pill.partly'));
      ok('the guide picker lists section plans', $$('[data-guide-sel="d2"] option').map(o => o.textContent).slice(1).join('|') === '1. Edge devices are the way in|2. The pivot uses paths the business built', $$('[data-guide-sel="d2"] option').map(o => o.textContent).join('|'));
      ok('panel: a compact guide to the current section\'s plan', /Section plan 1/.test($('#fwPanel').textContent) && /Edge devices are the way in/.test($('#fwPanel').textContent) && /Eleven incidents/.test($('#fwPanel').textContent) && !!$('#fwPanel [data-act="pl-open"]'));
      ok('panel: coverage for every plan', $$('#fwPanel .plp-row .cov-pill').map(n => n.textContent).join() === 'Partly,Missing', $$('#fwPanel .plp-row').map(n => n.textContent).join('|'));
      ok('the old Read, Edit and Coverage views are gone', !$('[data-act="fw-view"]') && !$('#fwEdit') && !$('.cov-list') && typeof renderFramework === 'undefined' && typeof coverage === 'undefined');
      click('#fwPanel [data-act="cov-add"][data-id="INC-1"]'); await tick();
      ok('panel: a card the plan wants is added to the section in one click', findSec('d1').elements.some(e => e.ref === 'INC-1') && !!$('#fwPanel .ref.have[data-id="INC-1"]'));
      click('#fwPanel [data-act="pl-open"]'); await tick();
      ok('Open in Framework goes to the section plans', ui.tab === 'plan' && ui.plStep === 'sections');
      click('.pl-step[data-step="flow"]'); await tick(); await tick();
      ok('Flow shows each plan\'s coverage in the current draft', !!$(`#flIn [data-fl="${s0}"] .pl-cov.partly`) && !!$(`#flIn [data-fl="${s1}"] .pl-cov.missing`));
      ui.tab = 'build'; render(); await tick();
      click('[data-guide="d1"] [data-act="guide-step"]'); await tick();
      ok('unticking a step also clears its old tick', !(findSec('d1').done || []).includes('claim') && $('[data-guide="d1"] [data-act="guide-step"]').getAttribute('aria-pressed') === 'false', JSON.stringify(findSec('d1').done));
      { const sel = $('[data-guide-sel="d2"]'); sel.value = sel.options[2].value; sel.dispatchEvent(new Event('change', {bubbles: true})); } await tick();
      ok('picking a plan links the section to it', plOfSec(findSec('d2')) === planNow().sections[1]);
      ok('no coach or craft prompts in the page: they are chat skills now (#114)', typeof coachPrompt === 'undefined' && typeof craftPrompt === 'undefined' && !$('[data-act="coach"],[data-act="craft"]'));
      const rp = reviewPrompt(true);
      ok('draft review prompt: the plan, sections by their plan, no plan changes asked for', /=== PLAN ===/.test(rp) && rp.includes('(follows section plan ' + s0 + ')') && !/=== FRAMEWORK ===/.test(rp) && !/framework changes/.test(rp));
      state.sections = []; ui.lastSec = null; ui.tab = 'plan'; ui.plStep = 'review'; render(); }
    // ---------- #102 to #107: start from a working hypothesis ----------
    { ui.tab = 'plan'; ui.plStep = 'why'; render(); await tick();
      const w = () => planNow().why;
      ok('Why / Hypothesis opens on the working hypothesis, key judgement keeps its wording', $$('#plan .pl-field label, #plan .pl-field .pl-flab')[0].textContent.startsWith('Working hypothesis') && /What we assess, in one sentence\./.test($('label[for="pl-w-kj"]').textContent));
      ok('the old single action became the priority reader action, words unchanged', w().actions.length === 1 && w().actions[0].priority && w().action === 'Test one edge device.', JSON.stringify(w().actions));
      click('[data-act="pl-act-add"]'); await tick();
      const a2 = w().actions[1].id; type(`[data-pl="act.${a2}"]`, 'Brief the board.');
      click(`[data-act="pl-act-pri"][data-id="${a2}"]`); await tick();
      ok('one priority among the reader actions, and action follows it', w().actions.filter(a => a.priority).length === 1 && w().actions[1].priority && w().action === 'Brief the board.', JSON.stringify(w().actions));
      click(`[data-act="pl-act-move"][data-id="${a2}"][data-d="-1"]`); await tick();
      ok('reader actions move', w().actions[0].id === a2);
      // history, kept without a button
      let hyp = $('[data-pl="why.hyp"]'); hyp.focus(); hyp.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
      type('[data-pl="why.hyp"]', 'Edge devices are the main way into OT.'); hyp.dispatchEvent(new Event('change', {bubbles: true}));
      ok('a first hypothesis keeps no history (nothing earlier)', w().hist.length === 0 && w().hyp === 'Edge devices are the main way into OT.');
      hyp.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
      type('[data-pl="why.hyp"]', 'Edge devices are the way in, then business paths.');
      ok('typing alone keeps nothing', w().hist.length === 0);
      hyp.dispatchEvent(new Event('change', {bubbles: true})); hyp.blur(); await tick();
      ok('leaving a changed hypothesis keeps the earlier wording', w().hist.length === 1 && w().hist[0].text === 'Edge devices are the main way into OT.' && !!$('.pl-hist'), JSON.stringify(w().hist));
      ok('a second change within 10 minutes adds no entry', plKeepHyp('Edge devices are the way in, then business paths.', 'X') === false && w().hist.length === 1);
      plEdit(d => { d.why.hist[0].at = new Date(Date.now() - 11 * 60000).toISOString(); }, true);
      ok('after 10 minutes a change keeps the wording again', plKeepHyp('Second wording.', 'Third.') === true && w().hist.length === 2 && w().hist[0].text === 'Second wording.');
      for (let i = 0; i < 25; i++) plKeepHyp('Wording ' + i, 'Next', Date.now() + (i + 1) * 11 * 60000);
      ok('history capped at 20, newest first', w().hist.length === 20 && w().hist[0].text === 'Wording 24', w().hist.length + ' ' + w().hist[0].text);
      render(); type('[data-pl="hist.0.note"]', 'New exposure data.');
      ok('a history note is editable', w().hist[0].note === 'New exposure data.');
      click('[data-act="pl-hist-del"][data-i="0"]'); await tick();
      ok('a history entry can be removed', w().hist.length === 19 && w().hist[0].text === 'Wording 23');
      // intention
      type('#pl-w-intent', 'Warn: a threat readers need to act on');
      ok('intention saved', w().intent === 'Warn: a threat readers need to act on');
      // questions to answer
      click('[data-act="pl-q-sug"]'); await tick();
      const nq = w().questions.length;
      ok('suggested questions added for the format', nq >= 4 && w().questions[0].text === 'What evidence would show the hypothesis is right?', nq);
      ok('suggested questions are not offered twice', !$('[data-act="pl-q-sug"]'));
      const s0 = planNow().sections[0];
      { const sel = $(`[data-pl="qsec.${w().questions[0].id}"]`); sel.value = s0.id; sel.dispatchEvent(new Event('input', {bubbles: true})); }
      ok('a question pins to a section plan', w().questions[0].sec === s0.id);
      ui.plStep = 'sections'; render(); await tick();
      ok('the pinned question shows as a prompt on its section plan', /What evidence would show the hypothesis is right\?/.test(($(`[data-plsec="${s0.id}"] .pl-qs`) || {}).textContent) && $$('.pl-qs').length === 1);
      ok('section plans keep their own fields', !!$(`[data-pl="sec.${s0.id}.heading"]`) && $$(`[data-plsec="${s0.id}"] .pl-j`).length === s0.judgements.length);
      // where to look and gathered
      type(`[data-pl="sec.${s0.id}.look"]`, 'Vendor advisories; ICS-CERT.');
      ok('where to look saved', planNow().sections[0].look === 'Vendor advisories; ICS-CERT.');
      const live = () => new Set(planNow().sections[0].evidence.filter(id => CARDS.has(id))).size;
      ok('gathered counts live cards once', plGathered(planNow().sections[0]) >= live() && new RegExp(plGathered(planNow().sections[0]) + ' gathered').test($(`[data-plsec="${s0.id}"] .pl-gath`).textContent), plGathered(planNow().sections[0]) + ' / ' + live());
      const g0 = plGathered(planNow().sections[0]);
      plEdit(d => { d.sections[0].evidence.push('NOPE-9'); }, true);
      ok('gathered ignores ids that are not cards', plGathered(planNow().sections[0]) === g0);
      // stage strip
      const st = () => plStages().map(x => x.id + (x.reached ? '+' : '-') + (x.current ? '*' : '')).join(' ');
      ok('stage strip drawn, five stages, at most one current', $$('.pl-stages .pl-stage').length === 5 && $$('.pl-stages [aria-current="step"]').length <= 1);
      ok('stage strip: hypothesis and questions reached', /^hypothesis\+ questions\+/.test(st()), st());
      click('.pl-stage[data-step="why"]'); await tick();
      ok('a stage opens its step', ui.plStep === 'why');
      // Review
      ui.plStep = 'review'; render(); await tick();
      const doc = $('.pl-doc').textContent;
      ok('Review shows hypothesis, history, intention, reader actions, questions and where to look', /Working hypothesis:/.test(doc) && /Intention/.test(doc) && /Brief the board\.\s*\(priority\)/.test(doc) && /Questions to answer/.test(doc) && /Where to look: Vendor advisories/.test(doc) && /How the hypothesis narrowed/.test(doc), doc.slice(0, 600));
      // Flow top box
      const kjWas = w().kj; plEdit(d => { d.why.kj = ''; }, true);
      ui.plStep = 'review'; render(); await tick();
      ok('Review: a missing key judgement reads "not yet" in the plan', /Key judgement: not yet/.test($('.pl-doc').textContent));
      ui.plStep = 'flow'; render(); await tick();
      ok('Flow: the top box shows the working hypothesis while there is no key judgement', /working hypothesis/.test($('#flIn [data-fl="KJ"] small').textContent) && $('#flIn [data-fl="KJ"] b').textContent === w().hyp);
      const ready = planNow().sections.filter(s => s.kind !== 'none').every(s => s.judgements.some(j => j.text.trim()));
      ok('Review: the key judgement check waits until every section has a judgement', plChecks().some(c => /No key judgement/.test(c.t)) === ready);
      plEdit(d => { d.why.kj = kjWas; }, true); render(); await tick();
      // #108 Flow's left panel: Library and Inspector, Back
      ui.plSel = null; ui.flTab = 'library'; render(); await tick();
      const wrap = $('.fl-wrap'), pan = $('#flPanel'), board = $('#flBoard');
      ok('#108 the Flow panel sits left of the board (above it on narrow screens)', wrap.firstElementChild === pan && (pan.getBoundingClientRect().right <= board.getBoundingClientRect().left + 1 || (innerWidth <= 1100 && pan.getBoundingClientRect().bottom <= board.getBoundingClientRect().top + 1)), [innerWidth, pan.getBoundingClientRect().right, board.getBoundingClientRect().left].join());
      ok('#108 two tabs, Library open with the card search', $$('#flPanel .lp-tabs button').map(b => b.textContent).join('|') === 'Library|Inspector' && $('#flPanel [data-t="library"]').getAttribute('aria-pressed') === 'true' && !!$('#flInsp #libQ') && !!$('#flInsp .chips .fchip') && $$('#flInsp [data-flcard]').length > 0, [!!$('#flInsp #libQ'), $$('#flInsp [data-flcard]').length, ui.q, [...ui.types].join(), $('#flInsp').textContent.slice(0, 200)].join(' / '));
      { const c0 = $('#flInsp [data-flcard] [data-act="pl-pick"]'); if (c0){ const cid = c0.dataset.id; click(c0); await tick();
        ok('Flow Library: Add to Flow puts the card on the board and marks it', flow.items.includes(cid) && /On the Flow/.test($(`#flInsp [data-flcard="${CSS.escape(cid)}"]`).textContent)); }
        const d0 = $('#flInsp [data-flcard] [data-act="pl-sel"]'); click(d0); await tick();
        ok('Flow Library: Details opens the card in the Inspector', $('#flPanel [data-t="inspector"]').getAttribute('aria-pressed') === 'true' && /Element/.test($('#flInsp').textContent));
        click('#flInsp [data-act="pl-insp-back"]'); await tick();
        ok('Clear selection / Back clears it and returns to the Library', !ui.plSel && $('#flPanel [data-t="library"]').getAttribute('aria-pressed') === 'true'); }
      { click($('#flIn [data-fl="KJ"]')); await tick(); const b = $('#flBoard'), r = b.getBoundingClientRect(), x = r.right - 15, y = r.bottom - 15;
        const tgt = $('#flIn');
        tgt.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 7}));
        document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, clientX: x, clientY: y, pointerId: 7})); await tick();
        ok('clicking empty board clears the selection', !ui.plSel && $('#flPanel [data-t="library"]').getAttribute('aria-pressed') === 'true', tgt && tgt.className); }
      click($('#flIn [data-fl="KJ"]')); await tick();
      ok('#108 clicking a box opens the Inspector', $('#flPanel [data-t="inspector"]').getAttribute('aria-pressed') === 'true' && /Working hypothesis|Key judgement/.test($('#flInsp').textContent));
      click('[data-act="pl-insp-back"]'); await tick();
      ok('#108 Back returns to the Library and clears the selection', !ui.plSel && $('#flPanel [data-t="library"]').getAttribute('aria-pressed') === 'true');
      click($('#flIn [data-fl="KJ"]')); await tick();
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await tick();
      ok('#108 Esc does the same', !ui.plSel && $('#flPanel [data-t="library"]').getAttribute('aria-pressed') === 'true');
      click('#flPanel [data-t="inspector"]'); await tick();
      ok('#108 the Inspector tab with nothing selected shows the overview', /Counters to deal with/.test($('#flInsp').textContent));
      ui.flTab = 'library'; render(); await tick();
      ok('Flow: back to the key judgement once one is written', /key judgement/.test($('#flIn [data-fl="KJ"] small').textContent));
      ok('sanitising drops a pin to a missing section plan', plSanitize({why: {questions: [{text: 'Q', sec: 'sp-gone'}]}, sections: []}).why.questions[0].sec === '');
      ok('an old plan with one action migrates to one priority reader action', JSON.stringify(plSanitize({why: {action: 'Do X.'}, sections: []}).why.actions.map(a => [a.text, a.priority])) === '[["Do X.",true]]');
      ok('Why stays done for an older plan with a key judgement and decision but no hypothesis', (() => { const was = plan.doc; plan.doc = plSanitize({why: {kj: 'K', decision: 'D', audience: 'A', action: 'Do X.'}, sections: []}); const r = plStepState('why'); plan.doc = was; return r === 'done'; })());
      ui.plStep = 'review'; render(); await wait(1200); }
    // stored plan is sanitised: a hostile copy from elsewhere cannot break the page
    __db.set('meta/plan', {why: {kj: '<img src=x onerror=alert(1)>', conf: 'Certain'}, sections: [{id: 'x"><b', heading: 'H', judgements: [{text: 'T'}]}], links: [{from: 'a', to: 'a', kind: 'supports'}, {from: 'KJ', to: 'b', kind: 'nope'}]});
    await wait(300);
    ok('remote plan sanitised: text escaped, bad values dropped', !$('#main img') && planNow().why.conf === '' && /^sp-/.test(planNow().sections[0].id) && planNow().links.length === 0, JSON.stringify(planNow()));
    __db.set('meta/plan', {why: {kj: 'K'}, sections: [{id: 'sp.1', heading: 'Dotted', judgements: [{id: 'j.1', text: 'T'}]}], links: [{id: 'l-1', from: 'KJ', to: 'x', kind: 'supports'}, {id: 'l-1', from: 'KJ', to: 'y', kind: 'supports'}]});
    await wait(300);
    ok('remote plan: ids that would break field keys and duplicate link ids are renewed', !/\./.test(planNow().sections[0].id) && !/\./.test(planNow().sections[0].judgements[0].id) && new Set(planNow().links.map(l => l.id)).size === 2, JSON.stringify(planNow()));
    ok('card ids with a space survive in evidence wanted (folder packs name findings "source F1")', JSON.stringify(plSanitize({why: {}, sections: [{heading: 'x', evidence: ['censys2026artex F1', 'two  spaces', ' lead', '<x>', 'F-01']}]}).sections[0].evidence) === '["censys2026artex F1","F-01"]');
    // reload keeps the plan and the Flow
    plan.doc = null; flow = flSanitize(null); plLoadLocal();
    ok('reload keeps the plan', planNow().why.kj === 'K' && planNow().sections[0].heading === 'Dotted', JSON.stringify(planNow().why));
    // read-only viewers
    setStatus('readonly'); ui.plStep = 'why'; render();
    ok('read-only: Why fields cannot be edited', $$('#plan textarea').every(t => t.readOnly) && $$('#plan select').every(s => s.disabled));
    ui.plStep = 'flow'; render();
    ok('read-only: no Flow tools or link buttons', !$('[data-act="pl-arrange"]') && !$('[data-act="pl-link-start"]'));
    { const sid = planNow().sections[0].id; await tick(); const b = node(sid).closest('.fl-node'), r2 = b.getBoundingClientRect(), before = b.style.top;
      b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: r2.left + 20, clientY: r2.top + 10, button: 0, pointerId: 2}));
      document.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, clientX: r2.left + 120, clientY: r2.top + 90, pointerId: 2}));
      document.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 2})); await tick();
      ok('read-only: boxes cannot be moved', !flow.pos[sid] && node(sid).closest('.fl-node').style.top === before); }
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
