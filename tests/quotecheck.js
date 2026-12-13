/* The quote check (#45, spec #43): every card's quotes checked word for word against its sources' text, in the page. Run by run_runtime.py.
   The seed has a verified card, a card whose quote is on another page, a card whose quote is not in the source, a card with several cites
   (all verified), a card citing a source with no text, a card citing only a location and a card citing nothing. The check must change nothing in the database. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const snap = () => JSON.stringify([...__db.docs].sort((a, b) => a[0] < b[0] ? -1 : 1));
  const badge = id => { const b = $(`.card[data-card="${id}"] .qc-badge`); return b ? b.className.replace('qc-badge ', '') + ' ' + b.textContent : ''; };
  const run = async () => {
    await wait(500);
    ui.tab = 'build'; ui.side = 'library'; ui.lib = true; ui.libSrc = false; render();
    const before = snap(), writes = __db.writes.length;
    ok('the check runs by itself once the cards and sources load', await until(() => qc.ran && qc.byCard.size === 6), qc.byCard.size);
    render(); await tick();
    ok('a verified card shows Verified', /qc-verified Verified/.test(badge('V-01')), badge('V-01'));
    ok('a quote on another page shows Found elsewhere, naming the page', /qc-elsewhere Found elsewhere · p\. 3/.test(badge('E-01')), badge('E-01'));
    ok('a quote not in the source shows Not found', /qc-not-found Not found/.test(badge('N-01')), badge('N-01'));
    ok('a card with several cites, all verified, shows Verified', /qc-verified/.test(badge('M-01')) && qc.byCard.get('M-01').entries.length === 3, JSON.stringify(qc.byCard.get('M-01')));
    ok('a card citing a source with no text shows No source text', /qc-no-text/.test(badge('T-01')), badge('T-01'));
    ok('a card citing only a marked location shows no badge', badge('L-01') === '' && qc.byCard.get('L-01').status === 'located', JSON.stringify(qc.byCard.get('L-01')));
    ok('a card citing no source shows no badge', badge('Z-01') === '' && !qc.byCard.has('Z-01'));
    // a card's status is its worst entry's
    __db.set('cards/W-01', {type: 'finding', title: 'One bad entry', ord: 8, cites: [{key: 'acme-report-2026', loc: 'p. 2', quote: 'reached 40 hosts'}, {key: 'acme-report-2026', loc: 'p. 3', quote: 'reached 40 hosts'}]});
    ok('one entry found elsewhere among verified ones makes the card Found elsewhere', await until(() => qc.byCard.get('W-01') && qc.byCard.get('W-01').status === 'elsewhere'), JSON.stringify(qc.byCard.get('W-01')));
    __db.del('cards/W-01');
    ok('a card taken away leaves the check', await until(() => !qc.byCard.has('W-01')));
    // the details panel lists every entry
    $('[data-act="open"][data-id="M-01"]').click(); await tick();
    const rows = $$('#fwPanel .qc-row');
    ok('the details panel lists every source entry with its status', rows.length === 3 && rows.every(r => /Verified/.test(r.textContent)) && /contradicts/.test(rows.map(r => r.textContent).join(' ')), rows.map(r => r.textContent).join(' | '));
    $('[data-act="close"]').click(); await tick();
    $('[data-act="open"][data-id="E-01"]').click(); await tick();
    ok('the details panel names where a misplaced quote is', /Found at p\. 3/.test(($('#fwPanel .qc-list') || {}).textContent || ''), $('#fwPanel').textContent.slice(0, 300));
    $('[data-act="close"]').click(); await tick();
    // Check quotes: every entry that is not verified, each with a jump to its card
    $('[data-act="qc-all"]').click();
    ok('Check quotes opens the list', await until(() => $('.qc-box') && !qc.busy && /checked in/.test($('.qc-box').textContent)), $('#layer').textContent.slice(0, 300));
    const ids = $$('.qc-box [data-act="qc-jump"]').map(b => b.dataset.id);
    ok('the list holds exactly the problem cards: elsewhere, not found, and the source with no text', JSON.stringify([...new Set(ids)].sort()) === '["E-01","N-01","T-01"]', ids.join());
    ok('the list says how many were checked, by status', /8 quotes and locations checked in 6 cards: 1 not found, 1 found elsewhere, 1 no source text, 4 verified, 1 location found/.test($('.qc-box').textContent), $('.qc-box [role="status"]').textContent);
    $('.qc-box [data-act="qc-jump"][data-id="N-01"]').click(); await tick();
    ok('a jump closes the list and opens the card', !$('.qc-box') && ui.open === 'N-01' && !!$('#fwPanel .qc-list'), ui.open);
    $('[data-act="close"]').click(); await tick();
    // the Sources view counts each source's results
    $('[data-act="lib-view"][data-v="sources"]').click(); await tick();
    ok('the Sources view shows each source’s results', /Quote check: 1 not found, 1 found elsewhere, 4 verified, 1 location found/.test($('[data-src="acme-report-2026"]').textContent), $('[data-src="acme-report-2026"]').textContent);
    ok('the Sources view has a Check quotes button too', !!$('.src-list') && !!$('[data-act="qc-all"]'));
    { const el = state.sections[0].elements[0], pc0 = precheck().filter(r => r.kind === 'quote'); el.details = true; const pc = precheck().filter(r => r.kind === 'quote'); el.details = false;
      ok('the pre-export check lists a placed card\'s quote that was not found, and not a supporting card\'s (#46)', pc0.length === 0 && pc.length === 1 && pc[0].cite === '[acme-report-2026, p. 2]' && /Not found/i.test(pc[0].label) && /Not in the source/.test(pc[0].where), JSON.stringify(pc)); }
    ok('the Sources view has no sideways scroll', document.documentElement.scrollWidth <= innerWidth + 1 && $('#fwPanel').scrollWidth <= $('#fwPanel').clientWidth + 1, document.documentElement.scrollWidth + ' / ' + innerWidth);
    $('[data-act="lib-view"][data-v="cards"]').click(); await tick();
    // nothing the check did wrote anything (the test's own W-01 card is the only change, and it is gone again)
    ok('nothing in the database changed: no card, quote, source or draft written by the check', snap() === before && __db.writes.length === writes, __db.writes.slice(writes).join());
    ok('no card carries a check result', [...__db.docs].filter(([k]) => k.startsWith('cards/')).every(([, d]) => !('quoteCheck' in d) && !('qc' in d)));
    // a source text fixed in the database: Check quotes reads it again
    __db.set('sourcetext/acme-report-2026', {v: 1, text: __db.docs.get('sourcetext/acme-report-2026').text + '\n<!-- page: 4 -->\nThe actor deployed a wiper.\n', chunk: 1, of: 1});
    $('[data-act="qc-all"]').click();
    ok('Check quotes reads the text again', await until(() => qc.byCard.get('N-01') && qc.byCard.get('N-01').status === 'elsewhere'), JSON.stringify(qc.byCard.get('N-01')));
  };
  run().catch(e => ok('FATAL ' + e.message, false, e.stack)).finally(() => { const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre); });
})();
