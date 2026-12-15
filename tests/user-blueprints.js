/* Your own blueprints: stored in the report (blueprints/<id>), saved from a Framework, shared as files. Run by run_runtime.py.
   window.__CASE__: "own" (a report with a plan and one draft: save the Framework as a blueprint, start a draft from it, export, delete, import,
   an id already here, a file with markup in its fields, files that are refused, documents written from elsewhere) or "cold" (a report opened
   with a blueprint already in its database: one draft follows it, another follows one that is gone). */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 500)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const change = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const stored = id => __db.docs.get('blueprints/' + id);
  const plain = b => { const o = JSON.parse(JSON.stringify(b)); delete o.updatedAt; return JSON.stringify(o); };
  const panel = async () => { ui.tab = 'plan'; ui.doOpen = true; render(); await tick(); };
  /* The run is on virtual time (run_runtime.py), which runs ahead of work the clock does not see, such as reading a file: a timed wait can end before
     the work has. So nothing here waits on time for the page's blueprint actions. `idle` waits for the page's own signal (ubpIdle: every file read,
     save, delete and answer has finished), and passes the wait in message tasks, which keep the clock still. */
  const turn = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const idle = async () => { let done = false; ubpIdle().then(() => { done = true; }); while (!done) await turn(); await tick(); };
  const press = async sel => { const el = $(sel); if (!el) throw new Error('nothing to press: ' + sel); el.click(); await idle(); };
  const pickFile = async text => { const dt = new DataTransfer(); dt.items.add(new File([text], 'blueprint.json', {type: 'application/json'})); const f = $('#bpFile'); f.files = dt.files; ubp.msg = ''; f.dispatchEvent(new Event('change', {bubbles: true})); await idle(); };
  const msg = () => ($('.ubp-msg') || {textContent: ''}).textContent;

  const own = async () => {
    const built = BP.blueprints.length, ID = 'u-quarterly-brief';
    await panel();
    ok('with no blueprint of your own yet, the panel offers Save this Framework as a blueprint and Import', !!$('[data-act="ubp-save-open"]') && !!$('[data-act="ubp-import"]') && !$$('.ubp-list li').length, ($('.do-panel') || {innerHTML: ''}).innerHTML.slice(0, 300));

    // save the Framework as a blueprint
    $('[data-act="ubp-save-open"]').click(); await tick();
    ok('the save form asks for a name, filled in from the report', !!$('#ubp-name') && /Own blueprint report/.test($('#ubp-name').value), $('#ubp-name') && $('#ubp-name').value);
    type($('#ubp-name'), 'Quarterly brief'); await press('[data-act="ubp-save"]');
    const d = stored(ID) || {};
    ok('the blueprint is a document of the report, with its format version', d.v === 1 && d.id === ID && d.name === 'Quarterly brief' && FMT.kindOf('blueprints/' + ID) === 'blueprints/*', JSON.stringify(d).slice(0, 300));
    ok('it takes the audience, format and questions from the Why', d.audience === 'Operational (CTI leads, campaign defenders)' && d.format === 'Short version or blog' && JSON.stringify(d.pirs) === JSON.stringify(['Which edge devices are exposed?', 'What should be patched first?']), JSON.stringify([d.audience, d.format, d.pirs]));
    ok('and one section per Section plan, its purpose and steps as the guidance', d.sections.map(s => s.heading).join('|') === 'The way in|What to do|Reference tables' && /Show how the intruders got in\./.test(d.sections[0].guide) && /\*\*Opening\*\*: Start with the incident\./.test(d.sections[0].guide)
      && d.sections[0].required === true && d.sections[2].required === false, JSON.stringify(d.sections));
    ok('the report-specific judgements and evidence stay out of the blueprint', !/Eleven incidents/.test(JSON.stringify(d)) && !/F-01/.test(JSON.stringify(d)));
    await panel();
    ok('it is listed under your blueprints, and offered in the draft\'s blueprint list after the built-in ones', $$('.ubp-list li').length === 1 && /Quarterly brief/.test($('.ubp-list').textContent)
      && [...$('[data-do="blueprint"]').options].map(o => o.value).join() === ['', ...BP.blueprints.map(b => b.id), ID].join(), [...$('[data-do="blueprint"]').options].map(o => o.value).join());
    ok('one lookup gives built-in and your own', bpGet(ID) && bpGet(ID).user === true && bpGet(BP.blueprints[0].id) === BP.blueprints[0] && bpAll().length === built + 1);

    // a new draft from it
    ui.tab = 'build'; render(); await tick();
    $('[data-act="draft-new"]').click(); await tick();
    ok('New draft lists it with the built-in ones', $$('.pop [data-act="draft-new-bp"]').length === built + 1 && !!$(`.pop [data-act="draft-new-bp"][data-bp="${ID}"]`));
    $(`.pop [data-act="draft-new-bp"][data-bp="${ID}"]`).click();
    await until(() => drafts.active !== 'main' && doFor().blueprint === ID);
    const did = drafts.active;
    ok('a new draft from your blueprint: its sections, following it, with its audience and format', state.sections.map(s => s.title).join('|') === 'The way in|What to do|Reference tables' && state.sections.every((s, i) => s.fw === `bp.${ID}.${i + 1}`)
      && draftAudience() === 'Operational (CTI leads, campaign defenders)' && draftFormat() === 'Short version or blog', JSON.stringify([state.sections.map(s => [s.title, s.fw]), doFor()]));
    ui.tab = 'build'; render(); await tick();
    ok('Build shows the guidance on each section', $$('.bp-guide').length === 3 && /Quarterly brief: The way in/.test($('.bp-guide').textContent) && /Show how the intruders got in\./.test($('.bp-guide').textContent), ($('.bp-guide') || {textContent: ''}).textContent.slice(0, 200));
    ok('the guidance is never in the export', !/Show how the intruders got in/.test(toMarkdown()) && !/Show how the intruders got in/.test(toMarkdown(exportModel({pub: true}))));
    await panel();
    ok('the panel shows the questions of your blueprint', $$('[data-do-pir]').length === 2 && /Which edge devices are exposed\?/.test($('.do-pirs').textContent));

    // a reload keeps it: the settings are saved, and read again before the blueprints are (the draft still follows it), then with them
    await until(() => (((__db.docs.get('meta/draftopts') || {}).drafts || {})[did] || {}).blueprint === ID);
    await until(() => (__db.docs.get('drafts/' + did) || {}).sections);
    ok('saved: the draft\'s settings name the blueprint and the draft keeps its sections', __db.docs.get('meta/draftopts').drafts[did].blueprint === ID && __db.docs.get('drafts/' + did).sections.length === 3);
    ubp.db = new Map(); dopts = doSanitize(__db.docs.get('meta/draftopts'));
    ok('read again before the blueprints have loaded, the draft still names its blueprint', doFor().blueprint === ID && !bpGet(ID));
    await bpReload();
    ok('read again from the database, the blueprint is the same', plain(bpGet(ID)) === plain(bpSanitize(d, ID)) && bpOfSec(state.sections[1]).x.heading === 'What to do');

    // export
    const saved = []; store.downloads = {save: async o => { saved.push(o); return {}; }};
    await panel(); await press(`[data-act="ubp-export"][data-ubp="${ID}"]`);
    const file = saved[0] || {data: '{}', filename: ''}, fd = JSON.parse(file.data);
    ok('Export blueprint: a JSON file of the document with its format version', /^blueprint-quarterly-brief.*\.json$/.test(file.filename) && fd.v === 1 && fd.id === ID && plain(bpSanitize(fd)) === plain(bpGet(ID)), file.filename + ' ' + file.data.slice(0, 200));
    const before = plain(bpGet(ID));

    // delete: asks first; the draft keeps its sections and says the blueprint is gone
    await press(`[data-act="ubp-delete"][data-ubp="${ID}"]`);
    ok('Delete asks first and says how many drafts follow it', !!stored(ID) && /Delete/.test($('.ubp-ask').textContent) && /1 draft follows it/.test($('.ubp-ask').textContent), ($('.ubp-ask') || {textContent: ''}).textContent);
    await press('[data-act="ubp-ask-yes"]');
    await panel();
    ok('deleted: gone from the database, the list and the lookup', !stored(ID) && !bpGet(ID) && !$$('.ubp-list li').length);
    ok('the draft that followed it keeps its sections and its setting', state.sections.length === 3 && state.sections.every((s, i) => s.fw === `bp.${ID}.${i + 1}`) && doFor().blueprint === ID);
    ok('the panel says the blueprint is gone', !!$('.ubp-gone') && /no longer in this report/.test($('.ubp-gone').textContent) && $('.ubp-gone').textContent.includes(ID), ($('.do-col') || {textContent: ''}).textContent.slice(0, 300));
    ui.tab = 'build'; render(); await tick();
    ok('Build says so on each section that followed it, and keeps the section', $$('.bp-gone').length === 3 && /no longer in this report/.test($('.bp-gone').textContent) && $$('section.sec').length === 3, ($('.bp-gone') || {textContent: ''}).textContent);
    await until(() => !store.pending && !store.writing);
    ok('the saved draft still has its sections', (__db.docs.get('drafts/' + did).sections || []).length === 3);

    // import the exported file: the same blueprint, and the draft follows it again
    await panel(); ok('Import blueprint takes a JSON file', $('#bpFile').accept.includes('.json'));
    await pickFile(file.data);
    ok('Import gives the same blueprint', !!bpGet(ID) && plain(bpGet(ID)) === before && stored(ID).v === 1, bpGet(ID) && plain(bpGet(ID)));
    ui.tab = 'build'; render(); await tick();
    ok('the draft follows it again', $$('.bp-guide').length === 3 && !$('.bp-gone'));

    // an id already here: asks before replacing
    const changed = JSON.stringify({...fd, name: 'Quarterly brief, second edition'});
    await panel(); await pickFile(changed);
    ok('importing an id already here asks before replacing', stored(ID).name === 'Quarterly brief' && !!$('.ubp-ask') && /already/.test($('.ubp-ask').textContent) && !!$('[data-act="ubp-ask-yes"]') && !!$('[data-act="ubp-ask-both"]'), ($('.ubp-ask') || {textContent: ''}).textContent);
    await press('[data-act="ubp-ask-no"]');
    ok('Cancel leaves the one here as it was', stored(ID).name === 'Quarterly brief' && !$('.ubp-ask'));
    await pickFile(changed); await press('[data-act="ubp-ask-both"]');
    ok('Keep both saves the file under a new id', stored(ID).name === 'Quarterly brief' && (stored(ID + '-2') || {}).name === 'Quarterly brief, second edition' && (stored(ID + '-2') || {}).id === ID + '-2');
    await pickFile(changed); await press('[data-act="ubp-ask-yes"]');
    ok('Replace writes the file over the one here', stored(ID).name === 'Quarterly brief, second edition');

    // before the blueprints have been read, a save or an import still asks before replacing; when they cannot be read, nothing is saved
    const third = JSON.stringify({...fd, name: 'Quarterly brief, third edition'});
    await panel(); ubp.db = new Map(); ubp.loaded = false; await pickFile(third);
    ok('an import before the blueprints have loaded waits for them, and asks before replacing', stored(ID).name === 'Quarterly brief, second edition' && !!ubp.ask && ubp.ask.kind === 'clash' && !!$('[data-act="ubp-ask-yes"]'), JSON.stringify([stored(ID).name, ubp.ask, ubp.msg]));
    ubp.ask = null; ubp.db = new Map(); ubp.loaded = false;
    let early = ''; try { await bpSave(JSON.parse(third)); } catch (err) { early = err.code; }
    ok('and the save function refuses to write over it', early === 'exists' && stored(ID).name === 'Quarterly brief, second edition', early);
    const realDb = store.db; store.db = {doc: p => realDb.doc(p), collection: () => { throw new Error('offline'); }}; // store.db is a proxy: swap it, not its method
    ubp.db = new Map(); ubp.loaded = false; early = ''; try { await bpSave(JSON.parse(third)); } catch (err) { early = err.code; }
    ok('when the blueprints cannot be read, nothing is saved', early === 'not_loaded' && stored(ID).name === 'Quarterly brief, second edition', early);
    store.db = realDb; await bpReload(); await panel();

    // a file with markup in its fields: text, never HTML
    const X = '<img src=x onerror="window.__pwn=1">';
    await pickFile(JSON.stringify({v: 1, id: 'u-evil', name: X + 'Evil', audience: X + 'Aud', format: 'Long report', about: '<script>window.__pwn=2<\/script>About', pirs: ['<b class="inj">bold</b> question'],
      uses: [{audience: X + 'SOC', decisions: X + 'decide', data: [X]}], rules: {length: X + '900 words', include: X + 'inc', exclude: X + 'exc', actions: X + 'act'},
      sections: [{heading: X + 'Head', guide: X + ' guide text <script>window.__pwn=3<\/script> [link](javascript:window.__pwn=4) <b class="inj">b</b>', required: true, table: '| A | B |\n| --- | --- |\n| ' + X + ' | 2 |'}], onclick: 'x', extra: {a: 1}}));
    ok('a file with markup is imported: its text kept as text, unknown fields left out', (stored('u-evil') || {}).name === X + 'Evil' && !('onclick' in stored('u-evil')) && !('extra' in stored('u-evil')), JSON.stringify([stored('u-evil') || null, ubp.msg, ubp.ask, ubp.loaded, ubp.failed, [...ubp.db.keys()]]).slice(0, 400));
    await panel(); change($('[data-do="blueprint"]'), 'u-evil'); await tick();
    $('[data-act="bp-seed"]').click(); await tick(); await panel();
    const P = $('.do-panel');
    ok('the panel shows the markup as text', !P.querySelector('img, script, .inj') && P.textContent.includes(X + 'Evil') && P.textContent.includes('<b class="inj">bold</b> question') && P.textContent.includes(X + '900 words'), P.innerHTML.slice(0, 400));
    ui.tab = 'build'; render(); await tick(); $('[data-act="draft-new"]').click(); await tick();
    ok('so does the New draft menu', !$('.pop img') && $('.pop').textContent.includes(X + 'Evil')); pop = null; renderLayer();
    ui.tab = 'build'; ui.bpOpen = new Set(state.sections.map(s => s.id)); render(); await tick();
    const G = $$('.bp-guide').find(g => g.textContent.includes('Head'));
    ok('and the guidance on the section: no element from the file, no script link', !!G && !G.querySelector('img, script, .inj, a[href^="javascript"]') && G.textContent.includes(X + 'Head') && !document.querySelector('#app img[src="x"], img[src="x"]'), G && G.innerHTML.slice(0, 500));
    await wait(200);
    ok('nothing from the file ran', window.__pwn === undefined, window.__pwn);

    // files that are refused say why, and write nothing
    const n = [...__db.docs.keys()].filter(k => k.startsWith('blueprints/')).length;
    await panel();
    await pickFile('not json at all'); ok('not JSON: refused, says why', /not JSON/.test(msg()), msg());
    await pickFile(JSON.stringify({v: 1, id: 'u-x', sections: []})); ok('no name: refused, says why', /no name/.test(msg()), msg());
    await pickFile(JSON.stringify({v: 1, id: 'u-x', name: 'X'})); ok('no sections list: refused, says why', /no list of sections/.test(msg()), msg());
    await pickFile(JSON.stringify({v: 1, id: BP.blueprints[0].id, name: 'X', sections: []})); ok('an id that is not a user blueprint id: refused, says why', /its id/.test(msg()), msg());
    await pickFile(JSON.stringify({v: 99, id: 'u-x', name: 'X', sections: []})); ok('a newer format: refused, says why', /newer/.test(msg()), msg());
    await pickFile(JSON.stringify([1, 2])); ok('not a document: refused, says why', /not a blueprint/.test(msg()), msg());
    await pickFile(JSON.stringify({sections: [{heading: 'One'}]})); ok('no id and no name: refused, and says it has no name', /no name/.test(msg()) && !/its id/.test(msg()), msg());
    ok('a refused file writes nothing', [...__db.docs.keys()].filter(k => k.startsWith('blueprints/')).length === n && !$('.ubp-ask'));
    await pickFile(JSON.stringify({name: 'No id here', sections: [{heading: 'One'}]}));
    ok('a file with no id gets one from its name', (stored('u-no-id-here') || {}).name === 'No id here' && (stored('u-no-id-here') || {}).v === 1, msg());

    // the list never runs behind this page's own writes: an answer that was on its way before a save or a delete does not undo it
    const keys = () => [...ubp.db.keys()].sort().join(), asDocs = () => [...ubp.db.values()].map(b => ({id: b.id, data: () => bpDoc(b)}));
    const was = asDocs(), k0 = keys();
    ok('a cached answer with nothing in it does not empty the list', bpApplyDocs([], {metadata: {fromCache: true}}) === false && keys() === k0 && k0.length > 0, keys());
    const r1 = bpReload(), r2 = bpReload(); ok('a second reload waits for the one on its way', r1 === r2); await r1; ok('and the next one reads again', bpReload() !== r1); await bpReload();
    await bpSave({id: 'u-race', name: 'Race', sections: [{heading: 'One'}]});
    bpApplyDocs(was); ok('an older answer after a save keeps the saved blueprint in the list', !!bpGet('u-race') && !!bpExportJson('u-race'), keys());
    await bpSave({id: 'u-race', name: 'Race, renamed', sections: [{heading: 'One'}]}, {replace: true});
    bpApplyDocs([...was, {id: 'u-race', data: () => ({v: 1, id: 'u-race', name: 'Race', sections: [{heading: 'One'}], updatedAt: '2000-01-01T00:00:00.000Z'})}]);
    ok('and after a replace keeps the newer one', bpGet('u-race').name === 'Race, renamed', bpGet('u-race').name);
    const withRace = asDocs(); await bpDelete('u-race'); bpApplyDocs(withRace);
    ok('an older answer after a delete does not put the blueprint back', !bpGet('u-race') && !stored('u-race'), keys());
    await bpReload(); ok('the database agrees, so nothing is left pending', keys() === k0 && ubp.pend.size === 0, keys() + ' ' + ubp.pend.size);
    { const rdb = store.db; store.db = {doc: () => ({set: async () => { throw new Error('offline'); }, delete: async () => { throw new Error('offline'); }}), collection: p => rdb.collection(p)};
      let failed = 0; try { await bpSave({id: 'u-lost', name: 'Lost', sections: [{heading: 'One'}]}); } catch (e) { failed++; } try { await bpDelete(ID); } catch (e) { failed++; }
      store.db = rdb; ok('a write that fails is taken back out of the list', failed === 2 && !bpGet('u-lost') && !!bpGet(ID) && ubp.pend.size === 0, failed + ' ' + keys()); }

    // a change made elsewhere with an older time: hidden while the page's own write settles, then shown without waiting for another change
    { await bpSave({id: 'u-skew', name: 'Mine', sections: [{heading: 'One'}]});
      __db.set('blueprints/u-skew', {v: 1, id: 'u-skew', name: 'Theirs', sections: [{heading: 'One'}], updatedAt: '2020-01-01T00:00:00.000Z'});
      await until(() => ubp.pend.has('u-skew') && ubp.pend.get('u-skew').done && stored('u-skew').name === 'Theirs', 1000); await wait(200);
      ok('a change from elsewhere with an older time does not undo a save just made', bpGet('u-skew').name === 'Mine', bpGet('u-skew').name);
      const shown = await until(() => bpGet('u-skew').name === 'Theirs', UBP_SETTLE + 3000);
      ok('and it is shown once the save has settled, with no other change needed', shown && ubp.pend.size === 0, bpGet('u-skew').name + ' ' + ubp.pend.size);
      await bpDelete('u-skew'); await until(() => !ubp.pend.size); }
    // a write that fails while a change from elsewhere arrives: the list goes back to what the database has, not to the copy from before the write
    { await bpSave({id: 'u-fail', name: 'Before', sections: [{heading: 'One'}]}); await until(() => !ubp.pend.size);
      const rdb = store.db; let fail; const held = new Promise((_, no) => { fail = no; });
      store.db = {doc: p => ({...rdb.doc(p), set: () => held}), collection: p => rdb.collection(p)};
      const res = bpSave({id: 'u-fail', name: 'Mine', sections: [{heading: 'One'}]}, {replace: true}).then(() => 'saved', () => 'failed');
      await until(() => bpGet('u-fail').name === 'Mine');
      __db.set('blueprints/u-fail', {v: 1, id: 'u-fail', name: 'Theirs', sections: [{heading: 'One'}], updatedAt: new Date().toISOString()}); await wait(200);
      fail(new Error('offline')); const how = await res; store.db = rdb;
      const back = await until(() => bpGet('u-fail').name === 'Theirs', 2000);
      ok('a failed write leaves the list showing what the database has, a change from elsewhere included', how === 'failed' && back && ubp.pend.size === 0, how + ' ' + bpGet('u-fail').name);
      await bpDelete('u-fail'); await until(() => !ubp.pend.size); }

    // documents written from elsewhere are cleaned the same way
    __db.set('blueprints/u-bad', {v: 1, name: 7, sections: []}); __db.set('blueprints/NOPE', {v: 1, name: 'Bad id', sections: []});
    __db.set('blueprints/u-elsewhere', {v: 1, id: 'u-other-id', name: 'From   elsewhere', audience: 9, pirs: ['q1', 3, '', 'q2'], sections: [{heading: 'Kept', guide: 5, required: 'yes', table: 'not a table'}, {guide: 'no heading'}, 'x'], rules: 'none'});
    await until(() => bpGet('u-elsewhere'));
    const e = bpGet('u-elsewhere') || {sections: [{}]};
    ok('a document from elsewhere is cleaned: its id is the document\'s, text only, sections without a heading dropped', e.id === 'u-elsewhere' && e.name === 'From elsewhere' && e.audience === '' && e.pirs.join() === 'q1,q2' && e.sections.length === 1
      && e.sections[0].guide === '' && e.sections[0].required === false && !e.sections[0].table && e.rules.length === '', JSON.stringify(e));
    ok('one that is not a blueprint is not offered, and is named as left out', !bpGet('u-bad') && !bpGet('NOPE') && ubp.skipped.length === 2, JSON.stringify(ubp.skipped));

    // read-only: nothing to change
    store.mode = 'readonly'; await panel();
    ok('read-only: no save, import or delete; export stays', !$('[data-act="ubp-save-open"]') && !$('[data-act="ubp-import"]') && !$('[data-act="ubp-delete"]') && !!$('[data-act="ubp-export"]'));
    let threw = ''; try { await bpSave({id: 'u-ro', name: 'RO', sections: []}); } catch (err) { threw = err.code; }
    ok('and the save function refuses', threw === 'readonly' && !stored('u-ro'), threw);
  };

  const cold = async () => {
    await until(() => bpGet('u-team') && doFor('main').blueprint === 'u-team');
    ok('opened with a blueprint in the database: the draft follows it', doFor().blueprint === 'u-team' && bpGet('u-team').name === 'Team weekly' && bpOfSec(state.sections[0]) && bpOfSec(state.sections[0]).x.heading === 'Summary', JSON.stringify([doFor(), state.sections.map(s => s.fw)]));
    ui.tab = 'build'; render(); await tick();
    ok('its guidance shows on the section', !!$('.bp-guide') && /Team weekly: Summary/.test($('.bp-guide').textContent) && /Three lines at most\./.test($('.bp-guide').textContent), ($('.bp-guide') || {textContent: ''}).textContent);
    await panel();
    ok('the panel names it, with its authoring rules and its question', $('[data-do="blueprint"]').value === 'u-team' && /Blueprint: Team weekly/.test($('.do-panel summary').textContent) && /600 words/.test($('.ubp-rules').textContent)
      && /Leave out/.test($('.ubp-rules').textContent) && /Start each action with a verb/.test($('.ubp-rules').textContent) && $$('[data-do-pir]').length === 1, ($('.do-col') || {textContent: ''}).textContent.slice(0, 400));
    ok('a question ticked is kept on the draft', JSON.stringify(doFor().pirs) === '[0]' && $('[data-do-pir]').checked);
    // the drafts that follow it: only drafts of the report (settings of a deleted draft do not count), archived ones named
    const li = $$('.ubp-list li').find(x => /Team weekly/.test(x.textContent));
    ok('the list counts the drafts that follow it, not settings left by a deleted draft, and says which are archived', !!li && /2 drafts, 1 archived/.test(li.textContent), li && li.textContent);
    await press('[data-act="ubp-delete"][data-ubp="u-team"]');
    ok('so does the delete question', /2 drafts \(1 archived\) follow it/.test(($('.ubp-ask') || {textContent: ''}).textContent), ($('.ubp-ask') || {textContent: ''}).textContent);
    await press('[data-act="ubp-ask-no"]');
    // a section that follows a section the blueprint does not have (the blueprint was replaced by a shorter one)
    ui.tab = 'build'; render(); await tick();
    ok('a section past the end of its blueprint says the blueprint no longer has it, with Stop following', $$('.bp-past').length === 1 && /no longer has this section/.test($('.bp-past').textContent) && !!$('.bp-past [data-act="bp-unfollow"]') && $$('.bp-guide').length === 1, ($('.bp-past') || {textContent: ''}).textContent);
    if ($('.bp-past [data-act="bp-unfollow"]')) $('.bp-past [data-act="bp-unfollow"]').click(); await tick();
    ok('Stop following takes that note off; the section stays', !$('.bp-past') && state.sections.length === 2 && !state.sections[1].fw);
    // the first read fails: the panel says so, not "Loading…" for ever, and not "gone"
    const realDb = store.db, realUnsub = ubp.unsub;
    store.db = {doc: p => realDb.doc(p), collection: () => ({limit: () => ({onSnapshot: (fn, err) => { setTimeout(() => err({code: 'unavailable'}), 300); return () => {}; }})})};
    ubp.db = new Map(); ubp.loaded = false; ubp.unsub = null; bpSubscribe(); await panel();
    ok('while the blueprints load, the draft\'s blueprint says Loading, not gone', /Loading/.test($('[data-do="blueprint"]').selectedOptions[0].textContent) && !$('.ubp-gone'), $('[data-do="blueprint"]').selectedOptions[0].textContent);
    await wait(600); await panel();
    ok('when the read fails, it says the blueprints could not be read: no Loading for ever, and not gone', ubp.loaded && !!$('.ubp-failed') && /not read/.test($('[data-do="blueprint"]').selectedOptions[0].textContent) && !$('.ubp-gone'), ($('.do-col') || {textContent: ''}).textContent.slice(0, 300));
    store.db = realDb; ubp.unsub = realUnsub; await bpReload(); await panel();
    ok('read again, the blueprint is back', !ubp.failed && !!bpGet('u-team') && $('[data-do="blueprint"]').value === 'u-team' && !$('.ubp-failed'));
    await switchDraft('d-two'); await until(() => drafts.active === 'd-two' && state.sections.length === 2);
    ok('a draft whose blueprint is gone keeps its sections and its setting', state.sections.map(s => s.title).join('|') === 'Kept one|Kept two' && doFor().blueprint === 'u-gone' && !bpGet('u-gone'), JSON.stringify([state.sections.map(s => s.title), doFor()]));
    await panel();
    ok('the panel says the blueprint is gone, and lets the draft pick another', !!$('.ubp-gone') && /no longer in this report/.test($('.ubp-gone').textContent) && /Blueprint gone/.test($('.do-panel summary').textContent) && !$('[data-act="bp-seed"]') && $('[data-do="blueprint"]').value === 'u-gone', ($('.do-panel summary') || {textContent: ''}).textContent);
    ui.tab = 'build'; render(); await tick();
    ok('Build says so on the section, with Stop following', $$('.bp-gone').length === 1 && !!$('.bp-gone [data-act="bp-unfollow"]'));
    $('.bp-gone [data-act="bp-unfollow"]').click(); await tick();
    ok('Stop following takes the note off; the section stays', !$('.bp-gone') && state.sections.length === 2 && !state.sections[0].fw);
    await until(() => !store.pending && !store.writing);
    ok('the draft is saved with both sections', (__db.docs.get('drafts/d-two').sections || []).length === 2);
  };

  const run = async () => { await wait(500); await (window.__CASE__ === 'cold' ? cold() : own()); };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
