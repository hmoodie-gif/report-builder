/* A source from a PDF. Run by run_runtime.py with a host that offers sources.pdfBegin, sources.pdfPart, sources.pdfRead and sources.pdfCancel, as the MCP App's server
   does (tests/host-stub.js): Add from a PDF is there, the chosen file is sent in base64 pieces and nothing before it is chosen, the form is filled
   (kind PDF, no link, hostile fields cleaned), the pages with no text are named, the source is saved as any source is, the reader heads the text
   p. N, and a quote card made from page 3 has location p. 3 and verifies under the quote check. The file and its name are never stored. Closing the
   form while the file is going over stops the sending and tells the host to let the bytes go. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 300)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const type = (sel, v) => { const el = $(sel); if (!el) throw new Error('no field ' + sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const click = sel => { const el = $(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const docs = () => window.__host.docs, calls = () => window.__host.calls.filter(c => c[0].startsWith('sources.'));
  const status = () => ($('.src-box [role="status"]') || {}).textContent || '';
  const pick = (name, bytes, mime = 'application/pdf') => { const el = $('#srcPdfFile'); if (!el) throw new Error('no file field'); const dt = new DataTransfer(); dt.items.add(new File([bytes], name, {type: mime})); el.files = dt.files; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const select = (from, to) => {
    const find = (words, end) => { for (const el of $$('#srcReader [data-srcloc]')) for (const n of el.childNodes){ const i = n.nodeType === 3 ? n.data.indexOf(words) : -1; if (i >= 0) return [n, end ? i + words.length : i]; } throw new Error('not in the reader: ' + words); };
    const r = document.createRange(), a = find(from, false), b = find(to, true); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));
  };
  const PDF = new Uint8Array(1000); PDF.set(new TextEncoder().encode('%PDF-1.7\n')); for (let i = 9; i < PDF.length; i++) PDF[i] = i % 251;
  const run = async () => {
    await wait(500);
    ui.tab = 'build'; ui.side = 'library'; ui.lib = true; render(); await tick(); click('[data-act="lib-view"][data-v="sources"]'); await tick();
    ok('the host reads PDFs, so Add from a PDF is there, beside Add a source', !!$('.src-acts [data-act="src-add-pdf"]') && !!$('.src-acts [data-act="src-add"]') && !$('[data-act="src-add-url"]'));
    ok('nothing is sent on load', calls().length === 0, JSON.stringify(calls()));
    click('[data-act="src-add-pdf"]'); await until(() => !!$('#srcPdfFile'));
    ok('the form opens with a file field that takes PDFs, and says the file is not kept', $('#srcPdfFile').type === 'file' && /pdf/.test($('#srcPdfFile').accept) && /never the file/.test($('.src-box').textContent) && /no OCR/.test($('.src-box').textContent) && calls().length === 0);
    pick('notes.txt', new TextEncoder().encode('just words, no PDF here'), 'text/plain'); await until(() => /could not be read/.test(status()));
    ok('a file that is not a PDF is refused in the page, and nothing is sent', /could not be read: that file is not a PDF/.test(status()) && calls().length === 0, status());
    pick('locked.pdf', PDF); await until(() => /could not be read/.test(status()));
    ok('a PDF the host cannot read says why, in the host\'s words', /could not be read: the PDF is locked with a password/.test(status()) && $('[data-srcf="text"]').value === '' && !$('#srcPdfFile').disabled, status());
    const before = calls().length;
    pick('C:\\Users\\analyst\\secret-folder\\acme report.pdf', PDF); await until(() => /^Read /.test(status()));
    const sent = calls().slice(before), parts = sent.filter(c => c[0] === 'sources.pdfPart');
    ok('the file goes to the host in order: begin, base64 pieces, read, then the rest of the text', sent[0][0] === 'sources.pdfBegin' && sent[0][1].size === 1000 && parts.length === 4 && parts.every((c, i) => c[1].offset === i * 300 && c[1].upload === 'up1' && /^[A-Za-z0-9+/]+=*$/.test(c[1].data))
      && sent.filter(c => c[0] === 'sources.pdfRead').length === 1 && sent.filter(c => c[0] === 'sources.fetchText').length >= 2, JSON.stringify(sent.map(c => [c[0], c[1].offset])));
    ok('every byte arrived as it was', window.__host.pdf && window.__host.pdf.got === 1000 && window.__host.pdf.head === '%PDF-1.7', JSON.stringify(window.__host.pdf));
    ok('the form is filled: title, publisher, date, accessed, kind PDF, and no link', $('[data-srcf="title"]').value === 'Volt Typhoon <img src=x onerror=window.__pwned=1>' && $('[data-srcf="publisher"]').value === 'ACME CERT' && $('[data-srcf="date"]').value === '2026-11-04'
      && $('[data-srcf="url"]').value === '' && $('[data-srcf="accessed"]').value === '2026-12-15' && $('[data-srcf="kind"]').value === 'pdf', $('[data-srcf="url"]').value + ' | ' + $('[data-srcf="kind"]').value);
    ok('the whole text arrived, with its page markers', $('[data-srcf="text"]').value === window.__HOST__.pdf.text, $('[data-srcf="text"]').value.slice(0, 200));
    ok('the message gives the page count and the pages with no text', /^Read 4 pages, .*1 page has no text layer .*no OCR/.test(status()), status());
    ok('a citekey is proposed, moved on from one already in the register', $('[data-srcf="key"]').value === 'acme-volt-typhoon-2026-2', $('[data-srcf="key"]').value);
    ok('hostile fields from the PDF never run', window.__pwned === undefined && !$('.src-box img') && !$('.src-box script'));
    ok('nothing is saved until the analyst adds it', !docs().has('sources/acme-volt-typhoon-2026-2'));
    type('[data-srcf="key"]', 'acme-volt-2026'); type('[data-srcf="title"]', 'Volt Typhoon: living off the land');
    click('[data-act="src-save"]'); await until(() => !$('.src-box'));
    const meta = docs().get('sources/acme-volt-2026'), head = docs().get('sourcetext/acme-volt-2026');
    ok('saved as any source is: the record and its text', meta && meta.v === 1 && meta.kind === 'pdf' && meta.url === '' && meta.publisher === 'ACME CERT' && meta.title === 'Volt Typhoon: living off the land'
      && head && head.text === window.__HOST__.pdf.text, JSON.stringify(meta));
    const all = JSON.stringify([...docs().entries()]);
    ok('neither the file, its name nor its path is stored', !/secret-folder|acme report|analyst|%PDF/.test(all));
    ok('a source with text has Read', await until(() => !!$('[data-act="src-read"][data-src="acme-volt-2026"]')), $('.src-list').textContent.slice(0, 300));
    click('[data-act="src-read"][data-src="acme-volt-2026"]'); await until(() => $$('#srcReader [data-srcloc]').length === 4);
    const heads = $$('#srcReader .src-loc-h').map(h => h.textContent);
    ok('the reader heads the text by page, and names the page with no text', heads.join(' / ') === 'p. 1 / p. 2 · no text / p. 3 / p. 4', heads.join(' / '));
    ok('no marker shows as text, and the text is never markup', !/<!--/.test($('#srcReader').textContent) && !$('#srcReader img') && window.__pwned === undefined, $('#srcReader').textContent.slice(0, 200));
    select('The actor’s loader', 'reached 40 hosts.'); await tick();
    ok('a selection on page 3 fills the page number', $('#srcQuoteBtn').disabled === false && /at p\. 3/.test($('#srcPick').textContent), $('#srcPick').textContent);
    click('#srcQuoteBtn'); await until(() => !!$('[data-rtf="quote"]'));
    const f = k => ($(`[data-rtf="${k}"]`) || {}).value;
    ok('the card form opens with the quote, location p. 3 and the citation', f('quote') === 'The actor’s loader — “built in Go” — reached 40 hosts.' && f('loc') === 'p. 3' && f('citation') === '[acme-volt-2026, p. 3]', f('quote') + ' | ' + f('loc') + ' | ' + f('citation'));
    type('[data-rtf="title"]', 'The loader reached 40 hosts'); click('[data-act="rt-save-card"]'); await until(() => docs().has('cards/Q-01'));
    const card = docs().get('cards/Q-01');
    ok('the quote card from page 3 is saved with location p. 3', card && card.loc === 'p. 3' && card.citation === '[acme-volt-2026, p. 3]' && card.quote === 'The actor’s loader — “built in Go” — reached 40 hosts.', JSON.stringify(card));
    await until(() => CARDS.has('Q-01') && srcCitedBy('acme-volt-2026').includes('Q-01'));
    await qcRun(); const st = qc.byCard.get('Q-01');
    ok('the quote check verifies it against the PDF\'s text', st && st.status === 'verified', JSON.stringify(st));
    const loc = RB_QUOTES.checkQuote({quote: '', location: 'p. 2'}, head.text);
    ok('a page with no text still has its place: citing it finds the marker, and a quote is never found there', loc.status === 'located' && RB_QUOTES.checkQuote({quote: 'reached 40 hosts', location: 'p. 2'}, head.text).status === 'elsewhere', JSON.stringify(loc));
    ok('the host read one PDF for each file chosen', calls().filter(c => c[0] === 'sources.pdfRead').length === 2);
    // closing the form while the pieces are going over: no more pieces, and the host is told to let the file go
    ui.tab = 'build'; ui.side = 'library'; ui.lib = true; src.read = null; render(); await tick();
    if (!$('[data-act="src-add-pdf"]')){ click('[data-act="lib-view"][data-v="sources"]'); await until(() => !!$('[data-act="src-add-pdf"]')); }
    click('[data-act="src-add-pdf"]'); await until(() => !!$('#srcPdfFile'));
    const mark = calls().length, h = window.__rbHost, invoke = h.invoke;
    h.invoke = function(op, a){ if (op === 'sources.pdfPart' && a.offset === 300) click('[data-act="src-close"]'); return invoke.apply(h, arguments); };
    pick('half.pdf', PDF); await until(() => calls().slice(mark).some(c => c[0] === 'sources.pdfCancel'));
    h.invoke = invoke; await wait(300);
    const late = calls().slice(mark);
    ok('closing the form mid-way stops the sending and cancels the upload at the host', !$('.src-box') && late.filter(c => c[0] === 'sources.pdfPart').length === 2 && late.filter(c => c[0] === 'sources.pdfCancel').length === 1
      && late.find(c => c[0] === 'sources.pdfCancel')[1].upload === 'up1' && !late.some(c => c[0] === 'sources.pdfRead'), JSON.stringify(late.map(c => [c[0], c[1].offset])));
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
