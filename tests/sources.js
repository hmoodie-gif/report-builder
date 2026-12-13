/* The Sources register (#44, spec #43): sources/<citekey> and sourcetext/<citekey> in the builder's database. Run by run_runtime.py.
   window.__CASE__: "add" (an empty register: add a source by hand, paste marked text, read it back as after a reload, a 300 KiB text in two chunks,
   refused citekeys, delete after a confirm naming the cards that cite it) or "seeded" (documents already in the database, some unsafe). */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const type = (sel, v) => { const el = $(sel); if (!el) throw new Error('no field ' + sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const click = sel => { const el = $(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const until = async (fn, ms = 3000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const openSources = async () => { ui.tab = 'build'; ui.side = 'library'; ui.lib = true; render(); await tick(); click('[data-act="lib-view"][data-v="sources"]'); await tick(); };
  const TEXT = '<!-- page: 1 -->\nVolt Typhoon actors pre-position themselves on IT networks.\n\n<!-- page: 2 -->\nThe actors used living off the land techniques.\n';
  const run = async () => {
    await wait(500);
    const C = window.__CASE__;
    if (C === 'add'){
      await openSources();
      ok('the library has a Sources view', ui.libSrc === true && !!$('.src-list'), $('#fwPanel') && $('#fwPanel').textContent.slice(0, 200));
      ok('an empty register says so', /No sources yet/.test($('.src-list').textContent), $('.src-list').textContent);
      click('[data-act="src-add"]'); await tick();
      ok('Add a source opens the form, with the marker help line', !!$('[data-srcf="key"]') && /<!-- page: N -->/.test($('.src-box').textContent) && /<!-- section: N \| heading -->/.test($('.src-box').textContent), $('#layer').textContent.slice(0, 300));
      // citekey rules: letters, digits and -, 3 to 64, starting with a letter
      for (const bad of ['1cisa', 'ab', 'cisa_volt', 'x'.repeat(65), 'cisa volt']){
        type('[data-srcf="key"]', bad); type('[data-srcf="title"]', 'A title'); click('[data-act="src-save"]'); await tick();
        ok('citekey refused: ' + bad.slice(0, 20), !__db.docs.has('sources/' + bad) && /citekey/i.test($('.src-box [role="status"]').textContent), $('.src-box [role="status"]').textContent);
      }
      type('[data-srcf="key"]', 'cisa-volt-2024'); type('[data-srcf="title"]', 'PRC state-sponsored actors compromise US critical infrastructure');
      type('[data-srcf="publisher"]', 'CISA'); type('[data-srcf="date"]', '2024-02-07'); type('[data-srcf="url"]', 'https://www.cisa.gov/aa24-038a');
      type('[data-srcf="accessed"]', '2026-12-08'); type('[data-srcf="licence"]', 'US government work, public domain'); type('[data-srcf="text"]', TEXT);
      { const k = $('[data-srcf="kind"]'); k.value = 'web'; k.dispatchEvent(new Event('change', {bubbles: true})); }
      click('[data-act="src-save"]'); await until(() => !$('.src-box'));
      const meta = __db.docs.get('sources/cisa-volt-2024'), head = __db.docs.get('sourcetext/cisa-volt-2024');
      ok('saved: sources/<citekey> with v 1 and every field', meta && meta.v === 1 && meta.key === 'cisa-volt-2024' && meta.publisher === 'CISA' && meta.date === '2024-02-07' && meta.url === 'https://www.cisa.gov/aa24-038a' && meta.accessed === '2026-12-08' && meta.licence === 'US government work, public domain' && meta.kind === 'web', JSON.stringify(meta));
      ok('saved: sourcetext/<citekey> holds the text, marked, in one chunk', head && head.v === 1 && head.text === TEXT && head.chunk === 1 && head.of === 1, JSON.stringify(head));
      ok('saved: the list shows the source with its text held', /cisa-volt-2024/.test($('.src-list').textContent) && /Text held/.test($('[data-src="cisa-volt-2024"]').textContent), $('.src-list').textContent);
      ok('the Sources view has no sideways scroll', document.documentElement.scrollWidth <= innerWidth + 1 && $('#fwPanel').scrollWidth <= $('#fwPanel').clientWidth + 1, document.documentElement.scrollWidth + ' / ' + innerWidth);
      ok('saved: the list counts the cards and the quotes that cite it', /Cited by 3 cards, 2 quotes/.test($('[data-src="cisa-volt-2024"]').textContent), $('[data-src="cisa-volt-2024"]').textContent);
      ok('a card is matched to its source by its citation', srcOfCard(CARDS.get('F-01')) === 'cisa-volt-2024' && srcCitedBy('cisa-volt-2024').join() === 'F-01,F-02,F-04', srcCitedBy('cisa-volt-2024').join());
      ok('a card is matched by its source field when it has no citation', srcOfCard(CARDS.get('F-02')) === 'cisa-volt-2024' && srcsOfCard(CARDS.get('F-02')).length === 1 && srcsOfCard(CARDS.get('F-02'))[0].from === 'source', JSON.stringify(srcsOfCard(CARDS.get('F-02'))));
      // many to many: a card citing three sources counts for all three
      const f4 = srcsOfCard(CARDS.get('F-04')), keys4 = [...new Set(f4.map(s => s.key))];
      ok('a card citing three sources counts for all three', keys4.join() === 'cisa-volt-2024,mandiant-apt-2023,dragos-yir-2025' && keys4.every(k => srcCitedBy(k).includes('F-04')), JSON.stringify(f4));
      ok('the headline quote joins its citation, and the same use in cites is not counted twice', f4.filter(s => s.key === 'cisa-volt-2024' && s.loc === 'p. 2').length === 1 && f4.find(s => s.key === 'cisa-volt-2024' && s.loc === 'p. 2').quote === 'The actors used living off the land techniques.', JSON.stringify(f4));
      ok('cquote counts as contradicts, against the source its footer names', f4.some(s => s.key === 'mandiant-apt-2023' && s.loc === '§4' && s.role === 'contradicts' && s.quote === 'We saw no such activity.' && s.from === 'cquote'), JSON.stringify(f4));
      ok('cites keeps its role, quote and register row id', f4.some(s => s.key === 'dragos-yir-2025' && s.role === 'context' && s.eid === 'E-1' && s.quote === 'Volt Typhoon targets utilities.' && s.from === 'cites'), JSON.stringify(f4));
      const c4 = CARDS.get('F-04').cites || [];
      ok('hostile cites are cleaned: bad citekey, missing or bad location and non-objects dropped; bad role, quote and eid cleaned', c4.length === 3
        && c4.every(x => SRC_KEY.test(x.key) && /^(p\.|§)/.test(x.loc)) && c4[1].role === 'supports' && c4[1].quote === undefined && c4[1].eid === undefined && window.__pwned === undefined, JSON.stringify(c4));
      ok('a source cited by many cards lists them all', srcCitedBy('mandiant-apt-2023').join() === 'F-04,F-05' && srcUses('mandiant-apt-2023').length === 4
        && srcUses('mandiant-apt-2023').some(u => u.id === 'F-05' && u.role === 'qualifies' && u.quote === 'A second quote.'), JSON.stringify(srcUses('mandiant-apt-2023')));
      ok('a source not in the register is still indexed', srcCitedBy('dragos-yir-2025').join() === 'F-04' && srcCitedBy('other-2020').join() === 'F-03');
      ok('rtCard keeps no more than 500 cites', rtCites(Array.from({length: 900}, (_, i) => ({key: 'many-2024', loc: 'p. ' + i}))).length === 500);
      // a card written while the page is open (by Claude, say) joins the index when the data applies again
      __db.set('cards/F-06', {type: 'finding', title: 'Written later', ord: 6, cites: [{key: 'cisa-volt-2024', loc: 'p. 1', quote: 'Volt Typhoon actors pre-position themselves on IT networks.'}]});
      ok('a card written later is indexed when the data applies', await until(() => srcCitedBy('cisa-volt-2024').includes('F-06')), srcCitedBy('cisa-volt-2024').join());
      // as after a reload: forget everything the page holds and read the database again
      srcForget(); await srcReload();
      const s = srcGet('cisa-volt-2024');
      ok('reload: the source is still there', s && s.title === 'PRC state-sponsored actors compromise US critical infrastructure' && s.kind === 'web', JSON.stringify(s));
      ok('reload: its text reads back whole', await srcText('cisa-volt-2024') === TEXT);
      ok('reload: every card that cites it is still counted', srcCitedBy('cisa-volt-2024').join() === 'F-01,F-02,F-04,F-06' && srcUses('mandiant-apt-2023').length === 4, srcCitedBy('cisa-volt-2024').join());
      // a duplicate citekey is refused
      click('[data-act="src-add"]'); await tick();
      type('[data-srcf="key"]', 'cisa-volt-2024'); type('[data-srcf="title"]', 'Another'); click('[data-act="src-save"]'); await tick();
      ok('a duplicate citekey is refused', /already/.test($('.src-box [role="status"]').textContent) && __db.docs.get('sources/cisa-volt-2024').title !== 'Another', $('.src-box [role="status"]').textContent);
      click('[data-act="src-close"]'); await tick();
      // 300 KiB of text: two chunks, split at a marker, read back whole
      const big = Array.from({length: 60}, (_, i) => `<!-- page: ${i + 1} -->\n` + ('Word ' + i + ' ').repeat(800).slice(0, 5300) + '\n').join('');
      ok('the big text is over 300 KiB', big.length >= 300 * 1024, big.length);
      await srcSave({key: 'big-report-2025', title: 'A big report', kind: 'pdf'}, big);
      const h2 = __db.docs.get('sourcetext/big-report-2025'), c2 = __db.docs.get('sourcetext/big-report-2025~2');
      ok('300 KiB: stored as two chunks', h2 && c2 && h2.of === 2 && h2.chunk === 1 && c2.chunk === 2 && c2.of === 2 && !__db.docs.has('sourcetext/big-report-2025~3'), [h2 && h2.of, c2 && c2.chunk].join());
      ok('300 KiB: each chunk is under the 256 KiB document limit', JSON.stringify(h2).length < 262144 && JSON.stringify(c2).length < 262144);
      ok('300 KiB: chunks split where a location starts', /^<!-- page: \d+ -->/.test(c2.text), c2.text.slice(0, 40));
      srcForget(); await srcReload();
      ok('300 KiB: reads back whole after a reload', await srcText('big-report-2025') === big);
      // a shorter text over it leaves no stale chunk behind
      await srcSave({key: 'big-report-2025', title: 'A big report', kind: 'pdf'}, 'short');
      ok('a shorter text removes the old chunks', __db.docs.get('sourcetext/big-report-2025').of === 1 && !__db.docs.has('sourcetext/big-report-2025~2'));
      // edit in the form: the text loads, a change is saved
      render(); await tick();
      click('[data-src="cisa-volt-2024"] [data-act="src-open"]'); await until(() => $('[data-srcf="text"]') && $('[data-srcf="text"]').value === TEXT);
      ok('edit: the form opens with the stored text', $('[data-srcf="text"]').value === TEXT && $('[data-srcf="key"]').readOnly);
      // delete: a confirm that names the cards citing it, then both documents go
      click('[data-act="src-del"]'); await tick();
      ok('delete asks first, naming every card that cites it through any field', /F-01, F-02, F-04, F-06/.test($('.src-box footer').textContent) && __db.docs.has('sources/cisa-volt-2024'), $('.src-box footer').textContent);
      click('[data-act="src-del-no"]'); await tick();
      ok('Keep leaves it', __db.docs.has('sources/cisa-volt-2024') && !!$('.src-box'));
      click('[data-act="src-del"]'); await tick(); click('[data-act="src-del-yes"]'); await until(() => !$('.src-box'));
      ok('delete removes the source and its text', !__db.docs.has('sources/cisa-volt-2024') && !__db.docs.has('sourcetext/cisa-volt-2024') && !srcGet('cisa-volt-2024'));
      ok('delete leaves the citing card as it was', CARDS.get('F-01').citation === '[cisa-volt-2024, p. 2]');
      return;
    }
    // seeded: documents written by someone else, some of them hostile
    await openSources();
    const row = $('[data-src="evil-src"]');
    ok('seeded: the list shows the sources from the database', !!row && !!$('[data-src="good-src"]') && !!$('[data-src="chunked-src"]'), $('.src-list') && $('.src-list').textContent.slice(0, 300));
    ok('seeded: markup in a source renders as text (rtSource)', !!row && /<img src=x/.test(row.textContent) && /<script>/.test(row.textContent) && !$$('.src-list img, .src-list script').length && window.__pwned === undefined, row && row.innerHTML.slice(0, 300));
    ok('seeded: a javascript: link is dropped, an unknown kind is manual', srcGet('evil-src').url === '' && srcGet('evil-src').kind === 'manual' && !$$('.src-list a[href^="javascript"]').length, JSON.stringify(srcGet('evil-src')));
    ok('seeded: a document with a bad citekey is not shown, and is named', !srcGet('x') && src.skipped.some(t => /^x:/.test(t)) && /can’t be shown/.test($('.src-list').textContent), JSON.stringify(src.skipped));
    ok('seeded (a fresh load): cites read from the database count for every source', srcCitedBy('good-src').join() === 'F-01,F-02' && srcCitedBy('chunked-src').join() === 'F-02'
      && srcUses('chunked-src')[0].role === 'contradicts' && /Cited by 2 cards, 1 quote/.test($('[data-src="good-src"]').textContent), $('[data-src="good-src"]').textContent);
    ok('seeded: text held is shown from the document', /Text held/.test($('[data-src="good-src"]').textContent) && /No text/.test(row.textContent), $('[data-src="good-src"]').textContent);
    ok('seeded: a chunked text reads back whole', await srcText('chunked-src') === 'AAA<!-- page: 2 -->\nBBB');
    ok('seeded: a text with a chunk missing counts as no text', await srcText('broken-src') === null);
    // the form shows hostile values as text too
    click('[data-src="evil-src"] [data-act="src-open"]'); await tick();
    ok('seeded: the form shows markup as text', $('[data-srcf="title"]').value.includes('<img src=x') && !$$('.src-box img').length && window.__pwned === undefined);
    click('[data-act="src-close"]'); await tick();
    // live: a source Claude writes appears without a reload
    __db.set('sourcetext/live-src', {v: 1, text: 'Live text', chunk: 1, of: 1});
    __db.set('sources/live-src', {v: 1, key: 'live-src', title: 'Written by Claude', publisher: 'Claude', kind: 'manual'});
    ok('seeded: a source written elsewhere appears live', await until(() => !!$('[data-src="live-src"]')), $('.src-list').textContent.slice(0, 200));
    ok('seeded: its text reads (no summary in the document)', await srcText('live-src') === 'Live text');
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
