/* The example pack's checks (#77): small, readable facts about the built page, compared with tests/example-expect.json.
   Run by run_example.py, which puts an error catcher at the top of the page and this file at the end. A changed fact fails the check:
   if the change is meant (more evidence, a renamed tab), update the expectations file in the same PR. */
(function(){
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const tick = () => new Promise(r => setTimeout(r, 40));
  const facts = {}, problems = [];
  const count = (list, key) => list.reduce((m, x) => (m[key(x)] = (m[key(x)] || 0) + 1, m), {});
  const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1));
  const run = async () => {
    await tick();
    facts.title = document.title;
    facts.cards = DATA.cards.length;
    facts.cardsByType = sorted(count(DATA.cards, c => c.type));
    facts.typeRoles = sorted(Object.fromEntries((PACK.types || []).map(t => [t.k, t.role || ''])));
    facts.tabs = $$('.tab').map(t => t.textContent.trim());
    facts.cardIdsUnique = new Set(DATA.cards.map(c => c.id)).size === DATA.cards.length;
    facts.firstOpen = ui.tab; // How to use opens by itself on a first open (#164)
    if (ui.tab !== 'build'){ $('.tab[data-tab="build"]')?.click(); await tick(); }
    // a sample draft: three sections, each with a card put into the report, then Report output
    const types = Object.keys(facts.cardsByType), titles = ['First section', 'Second section', 'Third section'];
    titles.forEach((t, i) => { const sec = addSection(t); addCard(DATA.cards.find(c => c.type === types[i % types.length]).id, sec.id, null, true); });
    await tick();
    facts.draftSections = state.sections.map(s => s.title);
    $('[data-act="out"][data-mode="read"]')?.click(); await tick();
    facts.reportHeadings = $$('.report-out .ro-sec:not(.ro-app) h3').map(h => h.textContent.trim());
    facts.reportHasEvidence = $$('.report-out .ro-sec:not(.ro-app)').length === 3 && $$('.report-out .ro-sec:not(.ro-app)').every(s => s.textContent.length > 40);
    // the references list (#46): an appendix after the sections, one entry per source the three cards cite
    facts.reportAppendices = $$('.report-out .ro-app h3').map(h => h.textContent.trim());
    facts.reportReferences = $$('.report-out .ro-app li').length;
    // the Sources register (#44): the report's sources, baked into the page with their text, shown read-only in the library
    facts.sources = srcList().length;
    facts.sourcesWithText = srcList().filter(s => s.held).length;
    $('.tab[data-tab="build"]')?.click(); ui.side = 'library'; ui.lib = true; ui.out = 'edit'; render(); await tick();
    $('[data-act="lib-view"][data-v="sources"]')?.click(); await tick();
    facts.sourcesShown = $$('.src-list .src-row').length;
    // many to many: every quote in the evidence register reaches its finding card as `cites`
    facts.cardsWithCites = DATA.cards.filter(c => (c.cites || []).length).length;
    facts.citesTotal = DATA.cards.reduce((n, c) => n + (c.cites || []).length, 0);
    facts.sourcesCited = srcList().filter(s => srcCitedBy(s.key).length).length;
    facts.censysUses = {cards: srcCitedBy('censys2026artex').length, uses: srcUses('censys2026artex').length};
    facts.sourceTextMatchesFile = (await srcText('censys2026artex') || '').startsWith('<!-- section: 1 | ARTEX: Agentic Asbestos -->');
    ui.libSrc = false; render(); await tick();
    // the Framework tab opens on Why / Hypothesis
    $('.tab[data-tab="plan"]')?.click(); await tick();
    facts.frameworkFirst = ($('.pl-page h3') || {textContent: '(missing)'}).textContent.trim();
    facts.frameworkSteps = $$('.pl-steps button, .pl-step').map(b => b.textContent.trim()).filter(Boolean);
  };
  run().catch(e => problems.push('test stopped: ' + e.message)).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out';
    pre.textContent = JSON.stringify({facts, errors: (window.__errors || []).concat(problems)});
    document.body.appendChild(pre);
  });
})();
