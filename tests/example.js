/* The Artex example (plugin/skills/open-example/assets/artex-example/): the real pack-data.json and seed-store.json served beside
   the page, on an empty database, as a person's first visit after the open-example skill publishes it. Run by run_runtime.py. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = async () => {
    await wait(1500);
    const EX = window.__EXAMPLE__;
    ok('example: every bundled card loads', DATA.cards.length === EX.cards, DATA.cards.length);
    ok('example: the report title comes from the bundled pack', !!$('h1') && $('h1').textContent.trim().length > 0, $('h1') && $('h1').textContent);
    ok('example: the seed is written once (meta/seeded)', !!__db.docs.get('meta/seeded') && __db.writes.filter(p => p === 'meta/seeded').length === 1, __db.writes.join());
    for (const p of EX.docs) ok('example: seeded ' + p, __db.docs.has(p), __db.writes.join());
    const d = __db.docs.get('drafts/main') || {sections: []};
    ok('example: the draft is the full report', d.name === 'AI attack frameworks: more reach, no new ways in' && d.sections.length >= 9, d.name + ' / ' + d.sections.length);
    const refs = d.sections.flatMap(s => s.elements).filter(e => e.kind === 'card').map(e => e.ref);
    const missing = refs.filter(r => !CARDS.has(r));
    ok('example: every card the draft places is in the library (' + refs.length + ')', refs.length > 50 && !missing.length, missing.join());
    ok('example: the Sources register comes from the bundled file (' + EX.sources + ')', EX.sources > 30 && srcList().length === EX.sources, srcList().length);
    ok('example: a source\'s full text is held and reads from the file', (await srcText('censys2026artex') || '').startsWith('<!-- section: 1 |'));
    ok('example: the register writes nothing to the database', ![...__db.docs.keys()].some(k => /^source/.test(k)), [...__db.docs.keys()].join());
    ok('example: the draft list names it', /AI attack frameworks: more reach, no new ways in/.test(document.body.textContent));
    // #56: the Markdown export of every example draft is byte for byte the recorded one (tests/export-golden/artex-<draft>.md).
    // RB_EXPORT_UPDATE=1 python3 -I tests/run_runtime.py rewrites those files from what the page exports: only for a change you meant.
    for (const dr of drafts.list){
      await switchDraft(dr.id); await wait(400);
      // plain, and For publication (artex-<draft>.pub.md). mcp/test/export-module.test.js builds both from the same files with the shared
      // export module alone and compares with the same golden files: that is how the page and the server are shown to export alike.
      for (const [key, md] of [[dr.id, toMarkdown()], [dr.id + '.pub', toMarkdown(exportModel({pub: true}))]]){
        const want = (EX.golden || {})[key];
        if (EX.update) out.push('GOLDEN ' + key + ' ' + JSON.stringify(md));
        else ok('example: export of ' + key + ' matches tests/export-golden/artex-' + key + '.md (' + md.length + ' chars)', drafts.active === dr.id && md === want,
          want === undefined ? 'no golden file' : 'first difference at ' + [...md].findIndex((ch, i) => ch !== want[i]) + ': ' + JSON.stringify(md.slice(0, 200)));
      }
    }
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
