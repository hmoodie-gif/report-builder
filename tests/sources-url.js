/* A source from a URL, and the passage picker. Run by run_runtime.py.
   window.__CASE__: "fetch" (a host that offers sources.fetchUrl, as the MCP App's server does: nothing fetched on load, Add from a URL fills the form,
   hostile fields are cleaned, the proposed citekey can be changed, the source is saved, a passage is picked and the card form is filled in),
   "nofetch" (a host without the op: no button, the picker still works) or "artifact" (no host at all: no button, pasting text stays). */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const type = (sel, v) => { const el = $(sel); if (!el) throw new Error('no field ' + sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const click = sel => { const el = $(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const until = async (fn, ms = 3000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const openSources = async () => { ui.tab = 'build'; ui.side = 'library'; ui.lib = true; render(); await tick(); click('[data-act="lib-view"][data-v="sources"]'); await tick(); };
  const docs = () => window.__host ? window.__host.docs : window.__db.docs;
  const fetches = () => window.__host ? window.__host.calls.filter(c => c[0].startsWith('sources.')) : [];
  const status = () => ($('.src-box [role="status"]') || {}).textContent || '';
  // select from the first `from` to the end of the last `to` inside the reader, as a drag would
  const select = (from, to) => {
    const find = (words, end) => { for (const el of $$('#srcReader [data-srcloc]')) for (const n of el.childNodes){ const i = n.nodeType === 3 ? n.data.indexOf(words) : -1; if (i >= 0) return [n, end ? i + words.length : i]; } throw new Error('not in the reader: ' + words); };
    const r = document.createRange(), a = find(from, false), b = find(to, true); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));
  };
  const run = async () => {
    await wait(500);
    const C = window.__CASE__;
    await openSources();
    { // a held text is split under its markers in time in proportion to its length, whatever it holds
      const sp = ' '.repeat(1 << 20), t0 = performance.now();
      const parts = srcReadParts('\n\nlead' + sp + 'x  \n<!-- page: 2 -->\n\n\nwords' + sp + '\n' + sp + '<!-- section: 3 | Head -->' + sp + 'x' + sp), ms = performance.now() - t0;
      ok('a long run of white space in a source\'s text is read in linear time', ms < 2000 && parts.length === 3 && parts[0].loc === '' && parts[0].text === 'lead' + sp + 'x' && parts[1].loc === 'p. 2' && parts[1].text === 'words'
        && parts[2].loc === '§3' && parts[2].heading === 'Head' && parts[2].text === 'x', Math.round(ms) + ' ms, ' + parts.length + ' parts');
    }
    ok('the Sources view lists the seeded sources', !!$('[data-src="paged-2025"]'), $('.src-list') && $('.src-list').textContent.slice(0, 200));
    if (C === 'artifact' || C === 'nofetch'){
      ok('no Add from a URL button where the host cannot fetch', !$('[data-act="src-add-url"]') && !!$('[data-act="src-add"]'));
      ok('no Add from a PDF button where the host cannot read one', !$('[data-act="src-add-pdf"]'));
      click('[data-act="src-add"]'); await tick();
      ok('Add a source still takes pasted text, with no fetch row', !!$('[data-srcf="text"]') && !$('[data-srcf="fetchUrl"]') && !$('[data-act="src-fetch"]'));
      click('[data-act="src-close"]'); await tick();
    }
    if (C === 'fetch'){
      ok('nothing is fetched on load', fetches().length === 0, JSON.stringify(fetches()));
      ok('the host offers the op, so Add from a URL is there', !!$('[data-act="src-add-url"]'));
      ok('a host that fetches pages but reads no PDFs has no Add from a PDF', !$('[data-act="src-add-pdf"]'));
      click('[data-act="src-add-url"]'); await tick();
      ok('the form opens with the address row', !!$('[data-srcf="fetchUrl"]') && !!$('[data-act="src-fetch"]') && fetches().length === 0);
      click('[data-act="src-fetch"]'); await tick();
      ok('no address: a message, and no fetch', /address/.test(status()) && fetches().length === 0, status());
      type('[data-srcf="fetchUrl"]', 'javascript:alert(1)'); click('[data-act="src-fetch"]'); await tick();
      ok('only http(s) addresses are sent to the host', /https:\/\//.test(status()) && fetches().length === 0, status());
      type('[data-srcf="fetchUrl"]', 'https://acme.test/fail'); click('[data-act="src-fetch"]'); await until(() => /could not be fetched/.test(status()));
      ok('a failed fetch says why, in the host\'s words', /could not be fetched: the server answered 404 \(page not found\)/.test(status()) && $('[data-srcf="text"]').value === '', status());
      const before = fetches().length;
      type('[data-srcf="fetchUrl"]', 'https://acme.test/volt'); click('[data-act="src-fetch"]'); await until(() => /Fetched/.test(status()));
      const calls = fetches().slice(before);
      ok('one fetch on the click, then the rest of the text in pieces', calls[0][0] === 'sources.fetchUrl' && calls[0][1].url === 'https://acme.test/volt' && calls.filter(c => c[0] === 'sources.fetchUrl').length === 1 && calls.filter(c => c[0] === 'sources.fetchText').length >= 2, JSON.stringify(calls).slice(0, 300));
      ok('the form is filled: title, publisher, date, link, accessed, kind', $('[data-srcf="title"]').value === 'Volt Typhoon <img src=x onerror=window.__pwned=1>' && $('[data-srcf="publisher"]').value === 'ACME CERT' && $('[data-srcf="date"]').value === '2026-11-04'
        && $('[data-srcf="url"]').value === 'https://acme.test/volt' && $('[data-srcf="accessed"]').value === '2026-12-15' && $('[data-srcf="kind"]').value === 'web', $('[data-srcf="title"]').value + ' | ' + $('[data-srcf="kind"]').value);
      ok('the whole text arrived, with its section markers', $('[data-srcf="text"]').value === window.__HOST__.fetch.text && /Fetched .* in 3 sections/.test(status()), status());
      ok('a citekey is proposed, moved on from one already in the register', $('[data-srcf="key"]').value === 'acme-volt-typhoon-2026-2', $('[data-srcf="key"]').value);
      ok('hostile fields from the page never run', window.__pwned === undefined && !$('.src-box img') && !$('.src-box script'));
      ok('nothing is saved until the analyst adds it', !docs().has('sources/acme-volt-typhoon-2026-2'));
      type('[data-srcf="key"]', 'acme-volt-2026'); type('[data-srcf="title"]', 'Volt Typhoon: living off the land');
      click('[data-act="src-save"]'); await until(() => !$('.src-box'));
      const meta = docs().get('sources/acme-volt-2026'), head = docs().get('sourcetext/acme-volt-2026');
      ok('saved under the citekey the analyst chose, as any source is', meta && meta.v === 1 && meta.kind === 'web' && meta.url === 'https://acme.test/volt' && meta.publisher === 'ACME CERT' && meta.title === 'Volt Typhoon: living off the land'
        && head && head.text === window.__HOST__.fetch.text, JSON.stringify(meta));
      // the passage picker
      ok('a source with text has Read', await until(() => !!$('[data-act="src-read"][data-src="acme-volt-2026"]')), $('.src-list').textContent.slice(0, 300));
      click('[data-act="src-read"][data-src="acme-volt-2026"]'); await until(() => $$('#srcReader [data-srcloc]').length === 3);
      const heads = $$('#srcReader .src-loc-h').map(h => h.textContent);
      ok('the reader shows the text under its location headings', heads.join(' / ') === '§1 · Volt Typhoon: living off the land / §2 · Initial access / §3 · Detection', heads.join(' / '));
      ok('the text is shown as text, never as markup', !$('#srcReader img') && /<img src=x onerror=window.__pwned=3>/.test($('#srcReader').textContent) && window.__pwned === undefined);
      ok('the reader sits in the left panel, with no sideways scroll', !!$('#fwPanel #srcReader') && !$('#layer .modal') && document.documentElement.scrollWidth <= innerWidth + 1 && $('#fwPanel').scrollWidth <= $('#fwPanel').clientWidth + 1);
      ok('no passage yet: the button waits', $('#srcQuoteBtn').disabled === true);
      select('The actor’s loader', 'reached 40 hosts.'); await tick();
      ok('a selection names its location and frees the button', $('#srcQuoteBtn').disabled === false && /at §2/.test($('#srcPick').textContent), $('#srcPick').textContent);
      click('#srcQuoteBtn'); await tick();
      const f = k => ($(`[data-rtf="${k}"]`) || {}).value;
      ok('the card form opens with the quote, word for word', f('quote') === 'The actor’s loader — “built in Go” — reached 40 hosts.', f('quote'));
      ok('… the location and the citation', f('loc') === '§2' && f('citation') === '[acme-volt-2026, §2]', f('loc') + ' | ' + f('citation'));
      ok('… the source line and the link', f('source') === 'ACME CERT, Volt Typhoon: living off the land, 2026-11-04' && f('url') === 'https://acme.test/volt', f('source') + ' | ' + f('url'));
      ok('… a quote type and the next free id', f('type') === 'quote' && f('id') === 'Q-01', f('type') + ' ' + f('id'));
      type('[data-rtf="title"]', 'The loader reached 40 hosts'); click('[data-act="rt-save-card"]'); await until(() => docs().has('cards/Q-01'));
      const card = docs().get('cards/Q-01');
      ok('the card is saved with its quote and citation', card && card.quote === 'The actor’s loader — “built in Go” — reached 40 hosts.' && card.citation === '[acme-volt-2026, §2]' && card.loc === '§2', JSON.stringify(card));
      await until(() => CARDS.has('Q-01') && srcCitedBy('acme-volt-2026').includes('Q-01'));
      await qcRun(); const st = qc.byCard.get('Q-01');
      ok('the quote check verifies it against the fetched text', st && st.status === 'verified', JSON.stringify(st));
      ok('the host fetched only on each press of Fetch', fetches().filter(c => c[0] === 'sources.fetchUrl').length === 2, JSON.stringify(fetches().map(c => c[0])));
      click('[data-act="modal-close"]'); await tick();
      click('[data-act="src-read-close"]'); await tick();
      ok('Sources goes back to the list', !!$('.src-list') && !$('#srcReader'));
    }
    if (C === 'nofetch'){ // the picker works on any source: a pasted, paged one here
      click('[data-act="src-read"][data-src="paged-2025"]'); await until(() => $$('#srcReader [data-srcloc]').length === 3);
      ok('pages are headed p. N', $$('#srcReader .src-loc-h').map(h => h.textContent).join() === 'p. 1,p. 2,p. 3');
      select('Second page', 'third begins.'); await tick();
      ok('a passage across a page break is cited pp. N-M, without the heading between', /at pp\. 2-3/.test($('#srcPick').textContent) && src.read.pick.quote === 'Second page ends here and the third begins.', JSON.stringify(src.read.pick));
      click('#srcQuoteBtn'); await tick();
      ok('the card form is filled for a paged source', $('[data-rtf="loc"]').value === 'pp. 2-3' && $('[data-rtf="citation"]').value === '[paged-2025, pp. 2-3]' && $('[data-rtf="source"]').value === 'Beta Labs, A paged report, 2025');
      ok('the host was never asked to fetch', fetches().length === 0);
    }
    if (C === 'artifact'){
      ok('a source with no text has no Read', !$('[data-act="src-read"][data-src="acme-volt-typhoon-2026"]') && !!$('[data-act="src-read"][data-src="paged-2025"]'));
      click('[data-act="src-read"][data-src="paged-2025"]'); await until(() => $$('#srcReader [data-srcloc]').length === 3);
      select('Cover', 'words.'); await tick();
      ok('the picker works in an artifact too', $('#srcQuoteBtn').disabled === false && src.read.pick.loc === 'p. 1' && src.read.pick.quote === 'Cover words.', JSON.stringify(src.read.pick));
    }
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
