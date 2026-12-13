/* Headless test of a runtime (base template) build against the in-memory database in runtime-stub.js. Run by run_runtime.py.
   Unlike smoke.js this one asserts: every line is "ok ..." or "FAIL ...", and the runner exits 1 on any FAIL. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(40);
  const type = (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const click = sel => { let el = $(sel);
    if (!el && /^\.(card|lib)/.test(sel) && ui.tab === 'build'){ ui.side = 'library'; ui.lib = true; render(); el = $(sel); } // the library is a tab of the left panel: open it first
    if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const seeded = !!window.__SEED__;
  const run = async () => {
    await wait(300);
    ok('runtime build', RUNTIME === true && DATA.runtime === true);
    if (seeded){
      // a builder that already has evidence and a draft: the cards are read before the draft, so nothing is dropped
      ok('seeded: title from pack/manifest', $('h1').textContent === 'Seeded builder', $('h1').textContent);
      ok('seeded: document title follows', document.title === 'Seeded builder', document.title);
      ok('seeded: Jira link in the header', !!$('#subtitle a[href="https://example.test/browse/ABC-12"]'), $('#subtitle').innerHTML);
      ok('seeded: 3 cards shown, in ord order', DATA.cards.map(c => c.id).join() === 'S-02,F-01,INC-1', DATA.cards.map(c => c.id).join());
      ok('seeded: types from the manifest', TYPES.map(t => t.k).join() === 'incident,finding,source', TYPES.map(t => t.k).join());
      ok('seeded: unsafe and malformed cards are skipped and named', rt.skipped.length === 4 && !CARDS.has('bad type') && !CARDS.has('X-9'), JSON.stringify(rt.skipped));
      const f = CARDS.get('F-01');
      ok('seeded: a javascript: link is dropped, the https one kept', f.links.length === 1 && f.links[0].url === 'https://example.test/a', JSON.stringify(f.links));
      ok('seeded: a javascript: fact link is dropped', f.facts[0].length === 2, JSON.stringify(f.facts));
      ok('seeded: type keys that could break out of CSS are refused', !/url\(|}/.test(packStyle.textContent.replace(/[{}]/g, m => m === '}' ? '' : m)) && !TYPES.some(t => /[^\w-]/.test(t.k)));
      ok('seeded: draft keeps its card, and the element whose card is gone', state.sections[0].elements.map(e => e.ref).join() === 'F-01,OLD-7', JSON.stringify(state.sections));
      ok('seeded: the gone card is marked', CARDS.get('OLD-7').gone === true && /no longer in the library/.test($('#board').textContent));
      ok('seeded: report output leaves the gone card out', !/OLD-7/.test(reportMarkdown()) && /A finding/.test(reportMarkdown()), reportMarkdown());
      ok('seeded: table tab shown', TABS.map(t => t.id).join() === 'howto,build,plan,edits,inc' && !!TABLES.incidents, TABS.map(t => t.id).join());
      click('[data-tab="inc"]'); await tick();
      ok('seeded: table renders its row', /2026-01-02/.test($('#main').textContent) && !$('#main a[href^="javascript"]'));
      ok('seeded: no Claude tab, coach, craft or title buttons (#114)', !$('[data-act="side"][data-mode="claude"]') && !$('[data-act="coach"],[data-act="craft"],[data-act="cv-titles"]') && typeof libSearch === 'undefined');
      ok('no dictation capability: no mic', !$('#dictBtn') && dict.api === null);
      // #124: a card's details open in the left panel on every tab, pushing the page right. No overlay drawer, no grey scrim
      ui.tab = 'inc'; ui.open = null; render(); await tick();
      click('.ref-view tr.click'); await tick();
      const dp = $('#main .dsplit > #dPanel.lp'), dm = $('#main .dsplit > .dsplit-main');
      ok('#124 a row opens its details in a left panel, the table moved right', !!dp && !!dm && !!dm.querySelector('.ref-view') && (innerWidth > 860 ? dp.getBoundingClientRect().right <= dm.getBoundingClientRect().left : dp.getBoundingClientRect().bottom <= dm.getBoundingClientRect().top) && /INC-1/.test(dp.textContent), $('#main').innerHTML.slice(0, 300));
      ok('#124 no overlay drawer and no scrim', !$('.scrim') && !$('.drawer') && !$('#layer').innerHTML.trim(), $('#layer').innerHTML.slice(0, 200));
      click('#dPanel [data-act="d-rail"]'); await tick();
      ok('#124 Minimise folds it to the rail', !$('#dPanel') && !!$('#main .dsplit .lpr [data-act="d-rail"]'));
      click('#main .lpr [data-act="d-rail"]'); await tick();
      ok('#124 the rail opens it again', !!$('#dPanel'));
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await tick();
      ok('#124 Escape closes it and the table takes the full width again', !$('#dPanel') && !$('#main .dsplit') && ui.open === null && !!$('#main .ref-view'));
      ui.tab = 'plan'; ui.plStep = 'why'; render(); await tick(); ui.open = 'F-01'; render(); await tick();
      ok('#124 the Framework tab uses the same left panel', !!$('#main .dsplit > #dPanel') && !!$('#main .dsplit-main #plan'));
      click('#dPanel [data-act="close"]'); await tick();
      // Flow is switched off for now: the Framework tab is Why / Hypothesis, Sections, Review
      ok('Flow backlogged: three steps, no Flow', plSteps().map(x => x[0]).join() === 'why,sections,review' && $$('.pl-step').map(b => b.dataset.step).join() === 'why,sections,review', $$('.pl-step').map(b => b.textContent).join('|'));
      ui.plStep = 'flow'; render(); await tick();
      ok('Flow backlogged: an old Flow step opens another step', ui.plStep !== 'flow' && !$('#flBoard'), ui.plStep);
      ui.plStep = 'sections'; render(); await tick();
      ok('Flow backlogged: Sections leads to Review', !!$('.pl-next [data-step="review"]') && !$('[data-step="flow"]'));
      // the Claude edit setting: two buttons, no stretched empty box 
      ui.tab = 'edits'; render(); await tick();
      { const seg = $('.ck-set .seg'), bs = $$('.ck-set .seg button'), w = bs.reduce((n, b) => n + b.getBoundingClientRect().width, 0);
        ok('Claude edit setting: the switch is as wide as its two buttons', bs.length === 2 && seg.getBoundingClientRect().width <= w + 4, seg.getBoundingClientRect().width + ' vs ' + w); }
      // Build's library: each element group folds to its heading 
      ui.tab = 'build'; ui.side = 'library'; ui.lib = true; render(); await tick();
      click('[data-act="lib-fold"][data-grp="incident"]'); await tick();
      ok('library fold: a folded group keeps its heading and hides its cards', !!$('.lib-list .grp.folded [data-act="lib-fold"][data-grp="incident"][aria-expanded="false"]') && !$('.lib-list .card.t-incident') && !!$('.lib-list .card.t-finding'));
      click('[data-act="lib-fold"][data-grp="incident"]'); await tick();
      ok('library fold: unfolding shows its cards again', !!$('.lib-list .card.t-incident') && !$('.lib-list .grp.folded'));
      click('[data-tab="build"]'); await tick();
      // the card comes back from another session: the element is whole again, without a reload
      __db.set('cards/OLD-7', {type: 'finding', title: 'Restored finding', ord: 9}); await wait(400);
      ok('seeded: a card written elsewhere appears live', CARDS.get('OLD-7').title === 'Restored finding' && !CARDS.get('OLD-7').gone && /Restored finding/.test($('#board').textContent));
      // a card on the draft is deleted elsewhere: it turns into a gone card, the draft is not rewritten without it
      __db.del('cards/F-01'); await wait(400);
      ok('seeded: a card deleted elsewhere stays on the draft as gone', CARDS.get('F-01').gone === true && state.sections[0].elements.length === 2);
      __db.set('pack/manifest', {title: 'Renamed live', types: [{k: 'finding', label: 'Finding', colour: '#FB923C'}]}); await wait(400);
      ok('seeded: a manifest change applies live', $('h1').textContent === 'Renamed live' && TYPES.length === 1);
      ok('seeded: cards of a removed type are hidden and named, not lost', !CARDS.has('INC-1') && rt.skipped.some(x => x.id === 'INC-1' && x.code === 'card-type') && __db.docs.has('cards/INC-1'));
    } else {
      ok('empty: default title', $('h1').textContent === BAKED.pack.title);
      ok('empty: no ticket, no Jira link, no crash', JIRA === null && !$('#subtitle a'));
      ok('empty: Build, Framework and Claude edits tabs', $$('.tab').map(t => t.textContent).join('|') === 'How to use|Build|Framework|Claude edits', $$('.tab').map(t => t.textContent).join('|'));
      ok('empty: library says there is no evidence and offers to add some', /No evidence in this builder yet/.test($('.lib-list').textContent) && !!$('.lib-list [data-act="rt-open"]'));
      ok('empty: status is saved, not local', store.mode === 'saved' || store.mode === 'pending', store.mode);
      click('[data-act="side"][data-mode="framework"]'); await tick();
      ok('empty: the panel\'s Framework tab points to the Framework', /No section plans yet/.test($('#fwPanel').textContent) && !!$('#fwPanel [data-act="pl-open"]'));
      click('[data-act="side"][data-mode="library"]'); await tick();
      // add a card in the page
      click('.lib-head [data-act="rt-open"]'); await tick();
      ok('dialog: opens on Evidence', /0 cards in this builder/.test($('.rt-box').textContent));
      click('[data-act="rt-view"][data-view="card"]'); await tick();
      ok('dialog: suggests an id for the first type', $('[data-rtf="id"]').value === 'I-01', $('[data-rtf="id"]').value);
      { const s = $('[data-rtf="type"]'); s.value = 'finding'; s.dispatchEvent(new Event('change', {bubbles: true})); } await tick();
      ok('dialog: the id follows the type', $('[data-rtf="id"]').value === 'F-01', $('[data-rtf="id"]').value);
      click('[data-act="rt-save-card"]'); await tick();
      ok('dialog: a card needs a title', /title/.test($('.rt-box footer').textContent) && !__db.docs.has('cards/F-01'));
      type('[data-rtf="title"]', 'Vendors re-used remote access'); type('[data-rtf="body"]', 'What it **shows**.'); type('[data-rtf="quote"]', 'Exact words.');
      type('[data-rtf="source"]', 'CISA, 2024'); type('[data-rtf="loc"]', 'p. 3'); type('[data-rtf="citation"]', '[cisa2024, p. 3]'); type('[data-rtf="url"]', 'javascript:alert(1)');
      click('[data-act="rt-save-card"]'); await tick();
      ok('dialog: a link must be http(s)', /https/.test($('.rt-box footer').textContent) && !__db.docs.has('cards/F-01'));
      type('[data-rtf="url"]', 'https://example.test/advisory');
      render(); await tick(); // a re-render must not lose what was typed
      ok('dialog: typed values survive a re-render', $('[data-rtf="title"]').value === 'Vendors re-used remote access');
      click('[data-act="rt-save-card"]'); await wait(300);
      const d = __db.docs.get('cards/F-01');
      ok('card: written to cards/F-01', !!d && d.type === 'finding' && d.quote === 'Exact words.' && d.links[0].url === 'https://example.test/advisory' && d.ord === 1, JSON.stringify(d));
      ok('card: shown in the library', !!$('.card[data-card="F-01"]') && DATA.cards.length === 1);
      // onto the draft, into the report
      click('.card[data-card="F-01"] [data-act="add"]'); await tick(); if ($('.pop [data-act="pop-add"]')) click('.pop [data-act="pop-add"]'); await wait(900);
      click('[data-act="side"][data-mode="elements"]'); await tick(); // the library stays open after an add; supporting cards are in the Elements tab
      ok('#96 each Elements box offers Edit this element', !!$('.element.support [data-act="ed-open"]'));
      ok('draft: the card is on the draft and saved', state.sections.length === 1 && state.sections[0].elements[0].ref === 'F-01' && __db.docs.has('drafts/main'), JSON.stringify(state.sections));
      ok('report: a card that was only added to the draft is supporting, not in the report', !/Exact words/.test(reportMarkdown()) && !!$('.element.support[data-element]') && /1 supporting/.test($('.board-head p').textContent), reportMarkdown());
      // #129 a library card dropped onto the Write area goes into the report there; the tray lists it as in the report
      click('[data-act="side"][data-mode="library"]'); await tick();
      { const dt = {setData(){}, setDragImage(){}, effectAllowed: '', dropEffect: ''};
        const ds = new Event('dragstart', {bubbles: true}); ds.dataTransfer = dt; $('.card[data-card="F-01"]').dispatchEvent(ds);
        const dp = new Event('drop', {bubbles: true, cancelable: true}); dp.clientY = 0; dp.dataTransfer = dt; $('.write-area[data-drop]').dispatchEvent(dp); await tick(); }
      ok('#129 drop on the Write area: the tray card goes into the report, no copy made', state.sections[0].elements.length === 1 && state.sections[0].elements[0].details === true, JSON.stringify(state.sections[0].elements));
      ok('#129 the tray lists it as in the report', !!$('.tray [data-tray-in]') && /In the report/.test($('.tray [data-tray-in]').textContent) && /1 in it/.test($('.tray-head').textContent), $('.tray').textContent);
      ok('#129 the section says where it went', /in the report where you dropped it/.test($('[data-sec-msg]').textContent));
      { const keep = state.sections[0].elements; state.sections[0].elements = []; render(); await tick(); // a card not yet on the section
        const dt = {setData(){}, setDragImage(){}, effectAllowed: '', dropEffect: ''};
        const ds = new Event('dragstart', {bubbles: true}); ds.dataTransfer = dt; $('.card[data-card="F-01"]').dispatchEvent(ds);
        const dp = new Event('drop', {bubbles: true, cancelable: true}); dp.clientY = 0; dp.dataTransfer = dt; $('.write-area[data-drop]').dispatchEvent(dp); await tick();
        ok('#129 a new card dropped on the Write area is added into the report', state.sections[0].elements.length === 1 && state.sections[0].elements[0].ref === 'F-01' && state.sections[0].elements[0].details === true, JSON.stringify(state.sections[0].elements));
        ok('#129 ...and shown in the Write area, not as a tray card', !!$('.write-area [data-element="' + state.sections[0].elements[0].uid + '"]') && !$('.tray .element.support'));
        state.sections[0].elements = []; render(); await tick();
        const ds2 = new Event('dragstart', {bubbles: true}); ds2.dataTransfer = dt; $('.card[data-card="F-01"]').dispatchEvent(ds2);
        const dp2 = new Event('drop', {bubbles: true, cancelable: true}); dp2.clientY = 0; dp2.dataTransfer = dt; $('.tray-list[data-drop]').dispatchEvent(dp2); await tick();
        ok('#129 dropped on the evidence tray it stays evidence, not in the report', state.sections[0].elements.length === 1 && state.sections[0].elements[0].details === false, JSON.stringify(state.sections[0].elements));
        state.sections[0].elements = keep; render(); await tick(); }
      ok('report: quote with its citation', /> "Exact words." \[cisa2024, p. 3\]/.test(reportMarkdown()), reportMarkdown());
      { // #56 the export model: an appendix renders after the last section, as "## <title>", in the export and in Report output
        const m0 = exportModel(), md0 = toMarkdown(m0), last = m0.sections[m0.sections.length - 1], out0 = ui.out;
        ok('#56 export model: sections with blocks that name their element', m0.v === 1 && m0.sections.length > 0 && m0.appendices.length === 0 && m0.sections.some(x => x.blocks.some(b => b.type === 'quote' && b.from && b.from.ref === 'F-01')), JSON.stringify(m0).slice(0, 300));
        const testApp = m => ({id: 'test', title: 'Test appendix', blocks: [{type: 'markdown', md: 'Appendix line for ' + m.sections.length + ' section(s).'}]});
        EXPORT_APPENDICES.push(testApp);
        try {
          const md = toMarkdown(), at = md.indexOf('## Test appendix');
          ok('#56 appendix: after the last section, as ## <title>, the sections unchanged', at > md.lastIndexOf('## ' + last.title) && md === md0.replace(/\n$/, '') + '\n\n## Test appendix\n\nAppendix line for ' + m0.sections.length + ' section(s).\n', JSON.stringify(md.slice(-200)));
          ui.out = 'read'; render(); await tick();
          ok('#56 appendix: Report output shows it after the sections', !!$('.fw-doc .ro-app') && $('.fw-doc').lastElementChild.classList.contains('ro-app') && /Test appendix/.test($('.fw-doc .ro-app').textContent));
          click('#exportBtn'); await tick();
          ok('#56 appendix: the export dialog has it', !!$('#mdOut') && $('#mdOut').value === md, $('#mdOut') && $('#mdOut').value.slice(-120));
          click('[data-act="modal-close"]'); await tick();
        } finally { EXPORT_APPENDICES.splice(EXPORT_APPENDICES.indexOf(testApp), 1); ui.out = out0; render(); await tick(); }
        ok('#56 appendix gone: the export is back to what it was', toMarkdown() === md0);
      }
      // edit, then delete: the draft keeps the element
      click('.card[data-card="F-01"] [data-act="open"]'); await tick();
      // ---------- #96 Edit this element: every field, the title included ----------
      ok('#96 Details offers Edit this element', !!$('#fwPanel [data-act="ed-open"]'));
      rtRaw('F-01').meta = {sector: 'water'}; // a key the form doesn't know is carried over
      click('#fwPanel [data-act="ed-open"]'); await tick();
      ok('#96 edit: opens with the card and a fixed id', $('[data-edid]').readOnly && $('[data-edf="title"]').value === 'Vendors re-used remote access' && $('[data-edl="links.0.0"]').value === 'https://example.test/advisory');
      type('[data-edf="title"]', 'x'.repeat(401)); click('[data-act="ed-save"]'); await tick();
      ok('#96 edit: an over-long title is refused, nothing saved', /Title is too long/.test($('.ed-box footer').textContent) && __db.docs.get('cards/F-01').title === 'Vendors re-used remote access', $('.ed-box footer').textContent);
      type('[data-edf="title"]', 'Vendors re-used access'); type('[data-edf="drawerTitle"]', 'Vendors and their remote access');
      type('[data-edf="quote"]', 'Exact words, changed.');
      ok('#96 edit: a changed quote is flagged as needing to be word for word', !$('#edQuoteNote').hidden);
      click('[data-act="ed-row-add"][data-k="facts"]'); type('[data-edl="facts.0.0"]', 'Sector'); type('[data-edl="facts.0.1"]', 'Water');
      click('[data-act="ed-row-add"][data-k="links"]'); type('[data-edl="links.1.0"]', 'javascript:alert(1)'); type('[data-edl="links.1.1"]', 'Second');
      click('[data-act="ed-row-add"][data-k="quotes"]'); type('[data-edl="quotes.0.0"]', 'Another quote.'); type('[data-edl="quotes.0.1"]', 'CISA, 2024, p. 4');
      ok('#96 edit: rows added keep what was typed', $('[data-edl="facts.0.0"]').value === 'Sector' && $('[data-edf="title"]').value === 'Vendors re-used access');
      click('[data-act="ed-save"]'); await tick();
      ok('#96 edit: a javascript: link is refused', /Link 2 must start with https/.test($('.ed-box footer').textContent) && __db.docs.get('cards/F-01').title === 'Vendors re-used remote access', $('.ed-box footer').textContent);
      type('[data-edl="links.1.0"]', 'https://example.test/second');
      click('[data-act="ed-save"]'); await wait(300);
      { const d = __db.docs.get('cards/F-01');
        ok('#96 edit: one document holds every changed field', d.title === 'Vendors re-used access' && d.drawerTitle === 'Vendors and their remote access' && d.quote === 'Exact words, changed.' && JSON.stringify(d.facts) === '[["Sector","Water"]]'
          && d.links.length === 2 && d.links[1].url === 'https://example.test/second' && d.quotes[0].src === 'CISA, 2024, p. 4' && d.ord === 1 && d.id === 'F-01', JSON.stringify(d));
        ok('#96 edit: an unknown key is kept', d.meta && d.meta.sector === 'water', JSON.stringify(d.meta)); }
      ok('#96 edit: the editor closes and the new title shows at once', !$('.ed-box') && CARDS.get('F-01').title === 'Vendors re-used access' && /Vendors and their remote access/.test($('#fwPanel h3').textContent) && /Vendors re-used access/.test($('#board').textContent), $('#fwPanel h3') && $('#fwPanel h3').textContent);
      ok('#96 edit: the report output follows the edited card', /> "Exact words, changed\." \[cisa2024, p\. 3\]/.test(reportMarkdown()), reportMarkdown());
      click('#fwPanel [data-act="ed-open"]'); await tick();
      type('[data-edf="title"]', '<img src=x onerror="window.__pwn=1">'); click('[data-act="ed-save"]'); await wait(300); rtRefresh(); await tick();
      ok('#96 edit: a hostile title is shown as text', !window.__pwn && !$('#main img[src="x"]') && !document.querySelector('img[src="x"]') && CARDS.get('F-01').title.startsWith('<img') && $('#board').textContent.includes('<img src=x'), $('#board').textContent.slice(0, 400));
      click('#fwPanel [data-act="ed-open"]'); await tick(); type('[data-edf="title"]', 'Vendors re-used access'); click('[data-act="ed-save"]'); await wait(300);
      { const m0 = store.mode; store.mode = 'readonly'; render(); ok('#96 no Edit this element in a read-only builder', !$('[data-act="ed-open"]')); store.mode = m0; render(); await tick(); }
      rtOpen('card', 'F-01'); await tick(); click('[data-act="rt-del"]'); await tick(); click('[data-act="rt-del-yes"]'); await wait(900);
      ok('delete: the document is gone', !__db.docs.has('cards/F-01') && DATA.cards.length === 0);
      ok('delete: the draft keeps the element, marked gone', state.sections[0].elements.length === 1 && CARDS.get('F-01').gone === true && __db.docs.get('drafts/main').sections[0].elements[0].ref === 'F-01');
      ok('delete: the report leaves it out', !/Vendors/.test(reportMarkdown()));
      ok('#96 a card that left the library offers no edit', !edCanEdit(CARDS.get('F-01')));
      click('[data-act="modal-close"]'); await tick();
      // import a pack
      const pack = {built: '2026-11-11', pack: {title: 'Imported report', storage: 'ignored', id: 'ignored', types: [{k: 'finding', label: 'Finding', colour: '#FB923C'}, {k: 'limit', label: 'Limit', colour: '#E3F26D'}], tabs: [{id: 'tbl', label: 'Table', tables: ['t1']}]},
        cards: [{id: 'F-01', type: 'finding', title: 'Back again'}, {id: 'L-1', type: 'limit', title: 'A limit', refs: ['F-01']}, {id: 'no type', type: 'x', title: 'bad'}],
        tables: {t1: {columns: [{label: 'A'}], rows: [{cells: ['one'], open: 'F-01'}, {cells: ['too', 'many']}]}}};
      await rtImport(JSON.stringify(pack)); await wait(400);
      ok('import: cards, manifest and table written', __db.docs.has('cards/F-01') && __db.docs.has('cards/L-1') && __db.docs.get('pack/manifest').title === 'Imported report' && !('storage' in __db.docs.get('pack/manifest')) && __db.docs.has('tables/t1'), [...__db.docs.keys()].join());
      ok('import: bad card skipped and reported', !__db.docs.has('cards/no type') && /Skipped 1/.test(rt.msg), rt.msg);
      ok('import: page follows', $('h1').textContent === 'Imported report' && DATA.cards.length === 2 && TABS.some(t => t.id === 'tbl') && TABLES.t1.rows.length === 1);
      ok('import: the gone element is whole again', !CARDS.get('F-01').gone && /Back again/.test(reportMarkdown()));
      ok('import: cited-by follows refs', (CITED_BY['F-01'] || []).join() === 'L-1');
      // settings
      rtOpen('settings'); await tick();
      type('[data-rtf="title"]', 'Water sector report'); type('[data-rtf="jira"]', 'https://tickets.example.org/browse/RES-9'); click('[data-act="rt-save-settings"]'); await wait(300);
      const m = __db.docs.get('pack/manifest'); // tickets are optional (no Jira since 2026-11-27); a full link still works
      ok('settings: title and ticket saved', m.title === 'Water sector report' && m.jira && m.jira.key === 'RES-9' && m.jira.url === 'https://tickets.example.org/browse/RES-9', JSON.stringify(m.jira));
      ok('settings: header follows', $('h1').textContent === 'Water sector report' && !!$('#subtitle a'));
      rtOpen('settings'); await tick(); type('[data-rtf="types"]', 'note, Note, #FFFFFF'); click('[data-act="rt-save-settings"]'); await tick();
      ok('settings: a reserved or malformed type is refused', /needs a key/.test(rt.msg) && __db.docs.get('pack/manifest').types.length === 2, rt.msg);
      click('[data-act="modal-close"]'); await tick();
      // adding a type from the Evidence home
      rtOpen('home'); await tick();
      const nT = PACK.types.length;
      ok('types: the Evidence home lists the types with their counts', $$('.rt-type').length === nT && !!$('.rt-addtype'), $$('.rt-type').map(e => e.textContent.trim()).join(' | '));
      click('[data-act="rt-add-type"]'); await tick();
      ok('types: a blank name is refused', /Name the new type/.test(rt.msg) && __db.docs.get('pack/manifest').types.length === nT, rt.msg);
      type('[data-rtf="newType"]', 'Conflict'); type('[data-rtf="newColour"]', '#F472B6'); click('[data-act="rt-add-type"]'); await wait(300);
      const mt = __db.docs.get('pack/manifest').types;
      ok('types: the new type is saved, its key made from its name', mt.length === nT + 1 && mt.at(-1).k === 'conflict' && mt.at(-1).label === 'Conflict' && mt.at(-1).colour.toLowerCase() === '#f472b6', JSON.stringify(mt.at(-1)));
      ok('types: the page follows (library chip, card form option, next id)', PACK.types.some(t => t.k === 'conflict') && (ui.side = 'library', render(), !!$('.fchip.t-conflict')) && /C-01/.test(rt.msg), rt.msg);
      rtOpen('home'); await tick(); type('[data-rtf="newType"]', 'conflict'); click('[data-act="rt-add-type"]'); await tick();
      ok('types: a duplicate name is refused', /already a type/.test(rt.msg) && __db.docs.get('pack/manifest').types.length === nT + 1, rt.msg);
      rtOpen('card'); await tick();
      ok('types: the card form offers the new type', !!$('[data-rtf="type"] option[value="conflict"]'));
      click('[data-act="modal-close"]'); await tick();
      // the guide is in the page for a Claude session to read
      ok('guide: embedded in the page', /cards\/<card id>/.test(rtGuide()) && /Make a new builder/.test(rtGuide()));
      rtOpen('guide'); await tick(); ok('guide: renders', /Database layout/.test($('.rt-box').textContent)); click('[data-act="modal-close"]');
      // a failed write is reported, and nothing is half-applied locally
      __db.failOn = 'cards/'; rtOpen('card'); await tick(); type('[data-rtf="title"]', 'Will fail'); click('[data-act="rt-save-card"]'); await wait(2600);
      ok('failed write: reported, card not shown', /Couldn’t save/.test(rt.msg) && DATA.cards.length === 2, rt.msg);
      __db.failOn = null; click('[data-act="modal-close"]'); await tick();
      // this browser's copy of the evidence
      ok('cache: the evidence is kept for an offline open', (JSON.parse(localStorage.getItem(RT_PACK_KEY) || '{}').cards || []).length === 2);
      // #51: an import lists every skipped card, grouped by reason, and the report downloads with the same list
      const bad10 = [{id: '', type: 'finding', title: 'Empty id'}, {id: 'B-2 ', type: 'finding', title: 'Trailing space'}, {id: 'bad/slash', type: 'finding', title: 'Slash'},
        {id: 'B-4', type: 'nope', title: 'Unknown type'}, {id: 'B-5', title: 'No type'}, {id: 'B-6', type: 'finding'}, {id: 'B-7', type: 'finding', title: '   '},
        {id: 'B-8', type: 'finding', title: 'From the future', v: 9}, 'just a string', null,
        {id: 'G-1', type: 'finding', title: 'Good, with an unsafe link', links: [{url: 'javascript:alert(1)', label: 'x'}]}];
      let saved = null; const dl0 = store.downloads; store.downloads = {save: async f => { saved = f; return {}; }};
      rtOpen('home'); await tick();
      await rtImport(JSON.stringify({cards: bad10})); await wait(400);
      const lis = $$('.rt-report .rt-skipped li').map(li => li.textContent);
      ok('#51 import report: all 10 skipped cards listed, each with its reason', lis.length === 10 && rt.report.skipped.length === 10 && rt.report.skipped.every(x => x.code && x.msg), JSON.stringify(rt.report.skipped));
      ok('#51 import report: grouped by reason', $$('.rt-report .rt-skipped .rt-rgroup').map(e => e.dataset.code).join() === 'card-id,card-type,card-title,card-newer,card-not-object', $$('.rt-report .rt-rgroup').map(e => e.dataset.code).join());
      ok('#51 import report: the good card is imported, its dropped link reported', __db.docs.has('cards/G-1') && rt.report.changed.some(x => x.id === 'G-1' && x.code === 'bad-entry') && /Skipped 10/.test(rt.msg), JSON.stringify(rt.report.changed) + rt.msg);
      click('[data-act="rt-report-dl"]'); await wait(200);
      ok('#51 import report: Download report saves the same list', !!saved && /import-report-.*\.txt$/.test(saved.filename) && rt.report.skipped.every(x => saved.data.includes(`- ${x.id}: ${x.msg}`))
        && (saved.data.match(/^- /gm) || []).length === 11, saved && saved.data);
      store.downloads = null; rtOpen('home'); await tick();
      ok('#51 import report: no Download report without the downloads capability', !!$('.rt-report') && !$('[data-act="rt-report-dl"]'));
      store.downloads = dl0;
    }
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
