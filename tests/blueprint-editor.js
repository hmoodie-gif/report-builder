/* The blueprint editor: make and change one of the report's own blueprints in a left panel on the Framework tab. Run by run_runtime.py on the
   seed of "your own blueprints": make one from empty (two questions, three sections, reorder, save, read again from the database, start a draft
   from it), copy a built-in one and edit the copy, the unsaved-changes question, what Save refuses, the keyboard, and a read-only report. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 500)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const change = (el, v) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const stored = id => __db.docs.get('blueprints/' + id);
  const panel = () => { ui.tab = 'plan'; ui.doOpen = true; render(); }; // render paints at once: nothing to wait for
  // Waits are on what is waited for, not on time: `idle` is the page's own signal that every blueprint action has finished (ubpIdle), passed in message
  // tasks so the virtual clock stays still; its one tick lets the database's answer to a write (a timer in the stub) arrive. `until` waits for a condition.
  const turn = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const idle = async () => { let done = false; ubpIdle().then(() => { done = true; }); while (!done) await turn(); await tick(); };
  const press = async sel => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing to press: ' + sel); el.click(); await idle(); };
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true}));
  const qs = () => $$('#bpePanel .bpe-q .bpe-line input').map(i => i.value), heads = () => $$('#bpePanel .bpe-s input[data-bpe$=".heading"]').map(i => i.value);
  const txt = s => ($(s) || {textContent: ''}).textContent;

  const run = async () => {
    await until(() => ubp.loaded && !store.pending && !store.writing && !!$('#main')); // the report is open and its blueprints are read
    const builtIn = JSON.stringify(BP.blueprints), first = BP.blueprints[0];
    panel();
    ok('the This draft panel offers New blueprint', !!$('[data-act="bpe-new"]') && !$('#bpePanel'));

    // ---- make one from empty
    await press('.ubp [data-act="bpe-new"]');
    const P = $('#bpePanel');
    ok('New blueprint opens the editor as a left panel that pushes the page right: no dialog, no overlay', !!P && P.tagName === 'ASIDE' && P.parentElement.classList.contains('dsplit') && P.nextElementSibling.classList.contains('dsplit-main')
      && !!P.nextElementSibling.querySelector('.do-panel') && !$('.modal') && !$('.scrim') && getComputedStyle(P).position !== 'fixed' && getComputedStyle(P).position !== 'absolute', P && P.parentElement.className + ' ' + getComputedStyle(P).position);
    ok('it starts empty, with the name focused', $('[data-bpe="name"]').value === '' && document.activeElement === $('[data-bpe="name"]') && !qs().length && !heads().length && $('#bpeFrom').value === '');
    ok('audience is the Framework\'s audience list, format its formats', JSON.stringify($$('#bpe-aud option').map(o => o.value).filter(Boolean)) === JSON.stringify(PL_AUDIENCE) && JSON.stringify($$('#bpe-fmt option').map(o => o.value).filter(Boolean)) === JSON.stringify(PL_FORMATS));
    ok('Start from offers every blueprint, the built-in ones included', $$('#bpeFrom option').length === 1 + bpAll().length && BP.blueprints.every(b => $$('#bpeFrom option').some(o => o.value === b.id)));
    // Save refuses, in the panel
    await press('[data-act="bpe-save"]');
    ok('Save with no name says so in the panel and writes nothing', /name/.test(txt('#bpeErr')) && !$('#bpeErr').hidden && $('#bpeErr').getAttribute('role') === 'alert' && ![...__db.docs.keys()].some(k => k.startsWith('blueprints/')), txt('#bpeErr'));
    type($('[data-bpe="name"]'), 'Weekly SOC note');
    ok('typing clears the message and says there are unsaved changes, without repainting the field', $('#bpeErr').hidden && /Unsaved/.test(txt('#bpeState')) && document.activeElement === $('[data-bpe="name"]'));
    await press('[data-act="bpe-save"]');
    ok('Save with no section says so', /section/.test(txt('#bpeErr')), txt('#bpeErr'));
    change($('#bpe-aud'), PL_AUDIENCE[2]); change($('#bpe-fmt'), PL_FORMATS[1]); type($('#bpe-about'), 'The weekly note for the SOC.');
    // two questions
    await press('[data-act="bpe-add"][data-list="q"]');
    ok('Add a question adds a row and puts the focus in it', qs().length === 1 && document.activeElement === $('#bpePanel .bpe-q .bpe-line input'));
    type($('#bpePanel .bpe-q .bpe-line input'), 'What changed this week?');
    await press('[data-act="bpe-add"][data-list="q"]'); type($$('#bpePanel .bpe-q .bpe-line input')[1], 'What should the SOC do first?');
    ok('a question row is a list item with room under it for more', $$('#bpePanel ol.bpe-list li.bpe-q').length === 2 && $$('#bpePanel li.bpe-q .bpe-more').length === 2);
    // three sections
    for (const [h, g] of [['Summary', 'Three lines **at most**.'], ['Detections', 'One row per detection.'], ['Actions', 'What to do, in order.']]){
      await press('[data-act="bpe-add"][data-list="s"]'); const row = $$('#bpePanel .bpe-s').pop();
      type(row.querySelector('[data-bpe$=".heading"]'), h); type(row.querySelector('textarea'), g); }
    change($$('#bpePanel .bpe-s')[0].querySelector('input[type=checkbox]'), true);
    ok('three sections, each with a heading, guidance and Required', heads().join('|') === 'Summary|Detections|Actions' && $$('#bpePanel .bpe-s textarea').length === 3 && $$('#bpePanel .bpe-s input[type=checkbox]').length === 3);
    // reorder
    ok('the first row cannot move up, the last cannot move down', $$('#bpePanel .bpe-s [data-act="bpe-up"]')[0].disabled && $$('#bpePanel .bpe-s [data-act="bpe-down"]')[2].disabled && !$$('#bpePanel .bpe-s [data-act="bpe-down"]')[0].disabled);
    const up3 = $$('#bpePanel .bpe-s [data-act="bpe-up"]')[2]; up3.focus(); await press(up3);
    ok('Move up moves the section, with what was typed, and the focus follows it', heads().join('|') === 'Summary|Actions|Detections' && $$('#bpePanel .bpe-s textarea')[1].value === 'What to do, in order.'
      && document.activeElement === $$('#bpePanel .bpe-s [data-act="bpe-up"]')[1], heads().join('|') + ' ' + (document.activeElement && document.activeElement.outerHTML.slice(0, 120)));
    await press($$('#bpePanel .bpe-q [data-act="bpe-down"]')[0]);
    ok('Move down moves a question', qs().join('|') === 'What should the SOC do first?|What changed this week?' && !!document.activeElement.closest('#bpePanel'), qs().join('|'));
    await press('[data-act="bpe-add"][data-list="q"]'); type($$('#bpePanel .bpe-q .bpe-line input')[2], 'To be removed'); await press($$('#bpePanel .bpe-q [data-act="bpe-del"]')[2]);
    ok('Remove takes a row out and keeps the focus in the panel', qs().length === 2 && !!document.activeElement.closest('#bpePanel'));
    // authoring rules
    type($('#bpe-r-length'), '600 words'); type($('#bpe-r-include'), 'Detections that shipped.'); type($('#bpe-r-exclude'), 'Vendor news.'); type($('#bpe-r-actions'), 'Start each action with a verb.');
    // a row with guidance and no heading is refused, not dropped
    await press('[data-act="bpe-add"][data-list="s"]'); type($$('#bpePanel .bpe-s textarea')[3], 'Guidance with no heading');
    await press('[data-act="bpe-save"]');
    ok('a section with guidance and no heading is refused, and said', /Section 4/.test(txt('#bpeErr')) && !stored('u-weekly-soc-note'), txt('#bpeErr'));
    type($$('#bpePanel .bpe-s textarea')[3], '');
    // every control can be reached and named
    const ctl = $$('#bpePanel input, #bpePanel select, #bpePanel textarea, #bpePanel button');
    ok('every control in the editor is a real control with a name, and none is taken out of the tab order', ctl.length > 20 && ctl.every(c => c.tabIndex >= 0 && (c.getAttribute('aria-label') || c.labels && c.labels.length || c.textContent.trim())), ctl.filter(c => !(c.tabIndex >= 0 && (c.getAttribute('aria-label') || c.labels && c.labels.length || c.textContent.trim()))).map(c => c.outerHTML.slice(0, 80)).join(' '));
    // save
    await press('[data-act="bpe-save"]');
    const ID = 'u-weekly-soc-note', d = stored(ID) || {};
    ok('Save writes the blueprint as a document of the report, through the one sanitiser', d.v === 1 && d.id === ID && d.name === 'Weekly SOC note' && d.audience === PL_AUDIENCE[2] && d.format === PL_FORMATS[1] && d.about === 'The weekly note for the SOC.', JSON.stringify(d).slice(0, 300) + ' ' + txt('#bpeErr'));
    ok('with its questions and sections in the order set, the empty row left out', JSON.stringify(d.pirs) === JSON.stringify(['What should the SOC do first?', 'What changed this week?'])
      && JSON.stringify(d.sections) === JSON.stringify([{heading: 'Summary', guide: 'Three lines **at most**.', required: true}, {heading: 'Actions', guide: 'What to do, in order.', required: false}, {heading: 'Detections', guide: 'One row per detection.', required: false}]), JSON.stringify([d.pirs, d.sections]));
    ok('and its authoring rules', JSON.stringify(d.rules) === JSON.stringify({length: '600 words', include: 'Detections that shipped.', exclude: 'Vendor news.', actions: 'Start each action with a verb.'}), JSON.stringify(d.rules));
    ok('the editor says it is saved, stays open on the saved blueprint, and the list has it with Edit', /Saved/.test(txt('#bpeState')) && /Edit blueprint/.test(txt('#bpePanel .bpe-title')) && !$('#bpeFrom') && !bpeDirty() && !!$(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`), txt('#bpeState'));
    await press('#bpePanel .bpe-foot [data-act="bpe-close"]');
    ok('Close with nothing unsaved closes at once', !$('#bpePanel') && !bpe.d && !$('.dsplit'));

    // ---- read again from the database: the same blueprint, and the editor opens on it
    ubp.db = new Map(); ubp.loaded = false; await bpReload(); panel();
    const again = bpGet(ID);
    ok('read again from the database, it is the same blueprint', !!again && again.user === true && again.pirs.length === 2 && again.sections.map(x => x.heading).join('|') === 'Summary|Actions|Detections' && again.rules.length === '600 words');
    await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
    ok('Edit opens it with every field as saved', $('[data-bpe="name"]').value === 'Weekly SOC note' && $('#bpe-aud').value === PL_AUDIENCE[2] && qs().length === 2 && heads().join('|') === 'Summary|Actions|Detections' && $$('#bpePanel .bpe-s input[type=checkbox]')[0].checked
      && $('#bpe-r-exclude').value === 'Vendor news.' && !bpeDirty() && txt('#bpeState') === '');
    await press('#bpePanel .lp-head [data-act="bpe-close"]');

    // ---- start a draft from it; the authoring rules show with the guidance in Build and are never in the export
    await bpNewDraft(ID); await until(() => drafts.active !== 'main' && doFor().blueprint === ID); ui.tab = 'build'; render();
    ok('a draft started from it has its sections, in its order, following it', state.sections.map(s => s.title).join('|') === 'Summary|Actions|Detections' && state.sections.every((s, i) => s.fw === `bp.${ID}.${i + 1}`), JSON.stringify(state.sections.map(s => [s.title, s.fw])));
    const g = $$('.bp-guide');
    ok('Build shows each section\'s guidance, as Markdown, with the authoring rules', g.length === 3 && !!g[0].querySelector('.gstep-body strong') && g.every(x => x.querySelector('.bp-rules') && /600 words/.test(x.querySelector('.bp-rules').textContent) && /Vendor news\./.test(x.querySelector('.bp-rules').textContent) && /Start each action with a verb\./.test(x.querySelector('.bp-rules').textContent)), g[0] && g[0].textContent.slice(0, 300));
    const md = toMarkdown() + toMarkdown(exportModel({pub: true}));
    ok('neither guidance nor rules are in the export', /## Summary/.test(md) && !/600 words|Vendor news|Three lines|Start each action/.test(md), md.slice(0, 300));

    // ---- edit it: the unsaved-changes question on Close and on Escape
    panel(); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
    ok('the editor says a draft follows the blueprint, and what moving a section does', /1 draft follows it/.test(txt('.bpe-lead')), txt('.bpe-lead'));
    type($('[data-bpe="name"]'), 'Weekly SOC note, renamed');
    await press('#bpePanel .lp-head [data-act="bpe-close"]');
    ok('Close with unsaved changes asks first, in the panel, and nothing is lost', !!$('#bpePanel .bpe-ask') && /not saved/.test(txt('.bpe-ask')) && $('[data-bpe="name"]').value === 'Weekly SOC note, renamed' && document.activeElement === $('[data-act="bpe-ask-no"]'), txt('.bpe-ask'));
    await press('[data-act="bpe-ask-no"]');
    ok('Keep editing goes back to the editor as it was', !$('.bpe-ask') && $('[data-bpe="name"]').value === 'Weekly SOC note, renamed' && bpeDirty());
    $('[data-bpe="name"]').focus(); key($('[data-bpe="name"]'), 'Escape');
    ok('Escape in the panel asks the same question', !!$('#bpePanel .bpe-ask') && !!bpe.d);
    key($('[data-act="bpe-ask-no"]'), 'Escape');
    ok('Escape again keeps editing', !$('.bpe-ask') && !!$('#bpePanel') && bpeDirty());
    ui.tab = 'build'; render(); ok('on another tab the panel is not shown', !$('#bpePanel'));
    panel(); ok('back on the Framework tab the editor still holds the changes', !!$('#bpePanel') && $('[data-bpe="name"]').value === 'Weekly SOC note, renamed');
    await press('[data-act="bpe-rail"]');
    ok('Minimise folds the panel to a rail, changes kept', !$('#bpePanel') && !!$('.lpr [data-act="bpe-rail"]') && bpeDirty() && document.activeElement === $('.lpr [data-act="bpe-rail"]'));
    await press('.lpr [data-act="bpe-rail"]');
    await press('[data-act="bpe-save"]');
    ok('Save on a blueprint of the report writes over it under the same id', stored(ID).name === 'Weekly SOC note, renamed' && !stored(ID + '-2') && bpGet(ID).name === 'Weekly SOC note, renamed' && !bpeDirty(), JSON.stringify(stored(ID)).slice(0, 120));
    type($('[data-bpe="name"]'), 'Thrown away'); await press('#bpePanel .lp-head [data-act="bpe-close"]'); await press('[data-act="bpe-ask-yes"]');
    ok('Discard changes closes the editor and leaves the blueprint as saved', !$('#bpePanel') && !bpe.d && stored(ID).name === 'Weekly SOC note, renamed');

    // ---- copy a built-in blueprint and edit the copy: the built-in one is unchanged
    panel(); await press('.ubp [data-act="bpe-new"]');
    change($('#bpeFrom'), first.id); await idle();
    ok('Start from a built-in blueprint fills the editor with a copy of it', $('[data-bpe="name"]').value === first.name + ' (copy)' && heads().join('|') === first.sections.map(x => x.heading).join('|') && qs().join('|') === first.pirs.join('|') && $('#bpeFrom').value === first.id && /New blueprint/.test(txt('#bpePanel .bpe-title')), $('[data-bpe="name"]').value);
    ok('an audience that is not on the Framework\'s list is kept as a choice', $('#bpe-aud').value === first.audience);
    type($('[data-bpe="name"]'), 'Board brief'); type($$('#bpePanel .bpe-s input[data-bpe$=".heading"]')[0], 'Changed heading'); type($$('#bpePanel .bpe-s textarea')[0], 'Changed guidance.');
    await press($$('#bpePanel .bpe-s [data-act="bpe-del"]').pop()); type($('#bpe-r-length'), 'One page');
    await press('[data-act="bpe-save"]');
    const c = stored('u-board-brief') || {sections: []};
    ok('the copy is saved as one of the report\'s own, with the changes', c.id === 'u-board-brief' && c.name === 'Board brief' && c.sections.length === first.sections.length - 1 && c.sections[0].heading === 'Changed heading' && c.sections[0].guide === 'Changed guidance.' && c.rules.length === 'One page'
      && JSON.stringify(c.pirs) === JSON.stringify(first.pirs.map(q => q.replace(/\s+/g, ' ').trim().slice(0, 400))), JSON.stringify(c).slice(0, 300) + txt('#bpeErr'));
    ok('what the editor has no field for is kept: the built-in one\'s use cases and section tables', JSON.stringify(c.uses) === JSON.stringify(bpSanitize({...first, id: 'u-x'}).uses) && first.sections.slice(0, -1).every((x, i) => !x.table || c.sections[i].table === x.table));
    ok('the built-in blueprints are unchanged, and have no Edit', JSON.stringify(BP.blueprints) === builtIn && bpGet(first.id).name === first.name && !bpGet(first.id).user && $$('.ubp-list [data-act="bpe-edit"]').length === 2 && !$(`[data-act="bpe-edit"][data-ubp="${first.id}"]`));
    // ---- copy a starter by audience: Start from lists the built-in ones in their groups, and the copy has the starter's sections, questions and rules
    await press('.ubp [data-act="bpe-new"]');
    const starter = BP.blueprints.find(b => b.group === 'audience' && b.id === 'tactical'), fromGroups = $$('#bpeFrom optgroup');
    ok('Start from lists the built-in blueprints in their groups, then the report\'s own', fromGroups.map(g => g.label).join('|') === [...bpGroups().map(g => `Built-in: ${g.label}`), 'This report’s own'].join('|')
      && bpGroups().every((g, i) => [...fromGroups[i].querySelectorAll('option')].map(o => o.value).join() === g.list.map(b => b.id).join()), fromGroups.map(g => g.label).join('|'));
    change($('#bpeFrom'), starter.id); await idle();
    ok('Start from a starter fills the editor with a copy: its audience, questions, sections, required marks and the four rules', $('[data-bpe="name"]').value === starter.name + ' (copy)' && $('#bpe-aud').value === starter.audience && $('#bpe-fmt').value === starter.format
      && heads().join('|') === starter.sections.map(x => x.heading).join('|') && qs().join('|') === starter.pirs.join('|') && $$('#bpePanel .bpe-s input[type=checkbox]').map(c => c.checked).join() === starter.sections.map(x => !!x.required).join()
      && ['length', 'include', 'exclude', 'actions'].every(k => $('#bpe-r-' + k).value === starter.rules[k]), $('[data-bpe="name"]').value + ' ' + heads().join('|'));
    type($('[data-bpe="name"]'), 'Our SOC advisory'); await press('[data-act="bpe-save"]');
    const sc = stored('u-our-soc-advisory') || {sections: [], rules: {}};
    ok('the copy of the starter is saved as one of the report\'s own: sections with guidance and tables, questions, rules; no group', sc.name === 'Our SOC advisory' && sc.sections.length === starter.sections.length
      && sc.sections.every((x, i) => x.heading === starter.sections[i].heading && x.guide === starter.sections[i].guide && (x.table || '') === (starter.sections[i].table || '')) && JSON.stringify(sc.pirs) === JSON.stringify(starter.pirs)
      && JSON.stringify(sc.rules) === JSON.stringify(starter.rules) && !('group' in sc) && bpGet('u-our-soc-advisory').user === true, JSON.stringify(sc).slice(0, 300) + txt('#bpeErr'));
    ok('the starter itself is unchanged', JSON.stringify(BP.blueprints) === builtIn);
    await press('#bpePanel .lp-head [data-act="bpe-close"]'); await bpDelete('u-our-soc-advisory'); await idle(); panel(); // taken out again: the steps below count the report's blueprints
    // the same name again: a second id, never over the first
    await press('.ubp [data-act="bpe-new"]'); type($('[data-bpe="name"]'), 'Board brief'); await press('[data-act="bpe-add"][data-list="s"]'); type($('#bpePanel .bpe-s input[data-bpe$=".heading"]'), 'Only');
    await press('[data-act="bpe-save"]');
    ok('a new blueprint with a name already used gets its own id', (stored('u-board-brief-2') || {}).name === 'Board brief' && stored('u-board-brief').sections.length === first.sections.length - 1);
    // opening another while this one has changes asks
    type($('[data-bpe="name"]'), 'Board brief, changed'); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
    ok('opening another blueprint with unsaved changes asks first', !!$('.bpe-ask') && /open another/.test(txt('.bpe-ask')) && $('[data-bpe="name"]').value === 'Board brief, changed');
    await press('[data-act="bpe-ask-yes"]');
    ok('Discard changes then opens the other one', $('[data-bpe="name"]').value === 'Weekly SOC note, renamed' && bpe.id === ID && stored('u-board-brief-2').name === 'Board brief');
    await press('#bpePanel .lp-head [data-act="bpe-close"]');
    // from the blueprint a draft has picked
    panel(); change($('[data-do="blueprint"]'), first.id); await until(() => $(`.do-col [data-act="bpe-new"][data-bp="${first.id}"]`));
    ok('a built-in blueprint picked for the draft offers a copy to edit, never Edit', !!$(`.do-col [data-act="bpe-new"][data-bp="${first.id}"]`) && !$('.do-col p [data-act="bpe-edit"]'));
    await press(`.do-col [data-act="bpe-new"][data-bp="${first.id}"]`);
    ok('it opens the editor on a copy', $('[data-bpe="name"]').value === first.name + ' (copy)' && bpe.id === '' && !bpeDirty());
    await press('#bpePanel .lp-head [data-act="bpe-close"]');
    ok('a copy nobody changed closes without a question', !$('#bpePanel'));

    // ---- markup typed into a blueprint stays text
    await press('.ubp [data-act="bpe-new"]'); const X = '<img src=x onerror="window.__pwn=1">';
    type($('[data-bpe="name"]'), X + 'Evil'); await press('[data-act="bpe-add"][data-list="q"]'); type($('#bpePanel .bpe-q .bpe-line input'), X + 'q');
    await press('[data-act="bpe-add"][data-list="s"]'); type($('#bpePanel .bpe-s input[data-bpe$=".heading"]'), X + 'h'); type($('#bpePanel .bpe-s textarea'), X + ' <script>window.__pwn=2<\/script>'); type($('#bpe-r-include'), X);
    await press('[data-act="bpe-save"]'); await press('#bpePanel .lp-head [data-act="bpe-close"]');
    const evil = [...ubp.db.values()].find(b => /Evil$/.test(b.name)); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${evil.id}"]`);
    ok('markup typed into a blueprint is text in the editor and the panel, never HTML', !!evil && !window.__pwn && !$('#main img[src="x"]') && !$('#main [onerror]') && $('[data-bpe="name"]').value === X + 'Evil' && $('#bpePanel .bpe-s textarea').value.includes('<script>'));
    await press('#bpePanel .lp-head [data-act="bpe-close"]');

    // ---- a save on its way: Save cannot be pressed twice, and opening another blueprint meanwhile does not mix the two up
    { const rdb = store.db, writes = id => __db.writes.filter(w => w === 'blueprints/' + id).length, n0 = writes(ID); let release; const gate = new Promise(r => { release = r; });
      store.db = {doc: p => { const d = rdb.doc(p); return {...d, set: async data => { await gate; return d.set(data); }}; }, collection: p => rdb.collection(p)};
      panel(); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
      type($('[data-bpe="name"]'), 'Weekly SOC note, held'); $('[data-act="bpe-save"]').click(); await until(() => bpe.saving);
      ok('while a save is on its way the Save button is disabled', bpe.saving && $('[data-act="bpe-save"]').disabled === true);
      $('[data-act="bpe-save"]').click(); // a second press
      $('.ubp-list [data-act="bpe-edit"][data-ubp="u-board-brief"]').click(); // waits its turn behind the save
      release(); await idle(); store.db = rdb;
      ok('a second press of Save while one is on its way writes nothing more', writes(ID) === n0 + 1 && stored(ID).name === 'Weekly SOC note, held', writes(ID) - n0);
      ok('another blueprint opened while a save is on its way is edited under its own id', !!bpe.d && bpe.id === 'u-board-brief' && $('[data-bpe="name"]').value === 'Board brief' && !bpeDirty() && /u-board-brief\)/.test(txt('.bpe-lead')) && !$('[data-act="bpe-save"]').disabled, bpe.id + ' ' + ($('[data-bpe="name"]') || {}).value);
      type($('#bpe-about'), 'About the board brief'); await press('[data-act="bpe-save"]');
      ok('and its Save writes that blueprint, not the one saved before', stored('u-board-brief').about === 'About the board brief' && stored(ID).name === 'Weekly SOC note, held' && stored(ID).about !== 'About the board brief');
      await press('#bpePanel .lp-head [data-act="bpe-close"]'); }

    // ---- the blueprint was changed, or deleted, somewhere else while the editor was open: Save asks before it writes over that
    { await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
      __db.set('blueprints/' + ID, {...stored(ID), name: 'Changed elsewhere', updatedAt: new Date(Date.now() + 1000).toISOString()}); await until(() => bpGet(ID).name === 'Changed elsewhere');
      document.activeElement.blur(); await until(() => /Changed elsewhere/.test(txt('.ubp-list'))); // the repaint for that change waits until no field has the focus: let it happen before the next step
      type($('#bpe-about'), 'Mine'); await press('[data-act="bpe-save"]');
      ok('Save on a blueprint changed elsewhere asks first, in the panel, and writes nothing', !!$('#bpePanel .bpe-ask') && /somewhere else/.test(txt('.bpe-ask')) && stored(ID).name === 'Changed elsewhere' && document.activeElement === $('[data-act="bpe-ask-no"]'), txt('.bpe-ask') + stored(ID).name + (document.activeElement && document.activeElement.outerHTML.slice(0, 100)));
      await press('[data-act="bpe-ask-no"]');
      ok('Keep editing leaves it as it is elsewhere, with the changes still in the editor', !$('.bpe-ask') && stored(ID).name === 'Changed elsewhere' && $('#bpe-about').value === 'Mine' && bpeDirty());
      await press('[data-act="bpe-save"]'); await press('[data-act="bpe-ask-yes"]');
      ok('Save over it writes the editor\'s copy', !$('.bpe-ask') && stored(ID).name === 'Weekly SOC note, held' && stored(ID).about === 'Mine' && /Saved/.test(txt('#bpeState')) && !bpeDirty(), JSON.stringify(stored(ID)).slice(0, 160) + txt('#bpeErr'));
      type($('#bpe-about'), 'Mine again'); await press('[data-act="bpe-save"]');
      ok('the next Save does not ask again', !$('.bpe-ask') && stored(ID).about === 'Mine again');
      await until(() => !ubp.pend.size); __db.del('blueprints/' + ID); await until(() => !bpGet(ID));
      type($('#bpe-about'), 'Mine, after the delete'); await press('[data-act="bpe-save"]');
      ok('Save on a blueprint deleted elsewhere asks first and does not put it back', !!$('#bpePanel .bpe-ask') && /deleted/.test(txt('.bpe-ask')) && !stored(ID), txt('.bpe-ask') + txt('#bpeState'));
      await press('[data-act="bpe-ask-yes"]');
      ok('Save over it puts the blueprint back', !$('.bpe-ask') && (stored(ID) || {}).about === 'Mine, after the delete' && !!bpGet(ID));
      await press('#bpePanel .lp-head [data-act="bpe-close"]'); }

    // ---- a read-only report: the blueprints are shown, with nothing to edit them
    panel(); change($('[data-do="blueprint"]'), ID); await until(() => doFor().blueprint === ID); await press(`.ubp-list [data-act="bpe-edit"][data-ubp="${ID}"]`);
    const m0 = store.mode; store.mode = 'readonly'; render();
    ok('read-only: the report\'s blueprints are listed, with Export', $$('.ubp-list li').length >= 3 && $$('.ubp-list [data-act="ubp-export"]').length === $$('.ubp-list li').length, txt('.ubp'));
    ok('read-only: no New blueprint, no Edit, no copy to edit, and no editor', !$('[data-act="bpe-new"]') && !$('[data-act="bpe-edit"]') && !$('#bpePanel') && !$('.lpr [data-act="bpe-rail"]') && !$('[data-act="ubp-delete"]'));
    let ro = ''; try { await bpSave({id: 'u-ro', name: 'RO', sections: [{heading: 'One'}]}); } catch (e) { ro = e.code; }
    ok('read-only: nothing is saved', ro === 'readonly' && !stored('u-ro'));
    store.mode = m0; bpe.d = null; render();
    ok('nothing ran as script', !window.__pwn);
  };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
