/* Import a spreadsheet (CSV or TSV, #52) into a runtime builder. Run by run_runtime.py.
   window.__CASE__: "csv" (the parser; a 20-row CSV with custom headings mapped by hand, previewed and imported; the same layout again with two rows
   changed; rows without titles, a duplicate id, a cites column, Replace existing cards off; the Artex example's findings.csv and evidence-register.csv
   as real input, window.__CSV__) or "host" (the same import through a host frame's db, as the MCP App gives it). */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const click = sel => { const el = $(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); };
  const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const pick = (k, v) => { const el = $(`[data-csvf="${k}"]`); if (!el) throw new Error('no field ' + k); el.value = v; if (el.value !== v) throw new Error(`no option ${v} for ${k}`); el.dispatchEvent(new Event('change', {bubbles: true})); };
  const pattern = (k, v) => { pick(k, 't:'); const el = $(`[data-csvt="${k}"]`); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
  const docs = () => window.__db ? window.__db.docs : window.__host.docs;
  // 20 rows with headings of the analyst's own, a quoted comma, a quote inside quotes and a line break inside a cell
  const HEAD = 'Ref,Kind,Headline,Notes,Exact words,Page,Ref list,Theme\r\n';
  const row = (i, title) => `R-${String(i).padStart(2, '0')},${i % 2 ? 'Finding' : 'incident'},"${title || `Finding number ${i}, with a comma`}","Line one\nline two of ${i}","He said ""stop"" at ${i}",p. ${i},"[cisa-volt-2024, p. ${i}]; [other-src, §${i}]",${i % 3 ? 'water' : 'power; water'}\r\n`;
  const CSV20 = HEAD + Array.from({length: 20}, (_, i) => row(i + 1)).join('');
  const map20 = () => { pick('id', 'c:Ref'); pick('type', 'c:Kind'); pick('title', 'c:Headline'); pick('body', 'c:Notes'); pick('quote', 'c:Exact words'); pick('loc', 'c:Page');
    pattern('citation', '[cisa-volt-2024, {Page}]'); pick('cites', 'c:Ref list'); pick('f:theme', 'c:Theme'); };
  const run = async () => {
    await wait(500);
    const C = window.__CASE__;
    if (C === 'host'){
      ok('host: the builder can write through the host frame', rtCanEdit(), JSON.stringify({db: !!rt.db, w: store.canWrite}));
      rtOpen('csv'); await tick();
      csvStart(CSV20, 'twenty.csv'); await tick(); map20(); await tick();
      click('#csvGo'); await until(() => !rt.busy && rt.view === 'home');
      ok('host: 20 cards written through db.set', [...docs().keys()].filter(k => k.startsWith('cards/')).length === 20 && !!docs().get('cards/R-01'), [...docs().keys()].join());
      ok('host: the mapping is saved in pack/manifest', (((docs().get('pack/manifest') || {}).imports || {}).csv || {}).fields.title.col === 'Headline', JSON.stringify(docs().get('pack/manifest')));
      return;
    }
    // ---------- the parser ----------
    { const p = csvParse('﻿a,b,c\r\n"x, y","line\r\nbreak","say ""hi"""\r\n1,2,3\r\n');
      ok('parser: BOM dropped, CRLF rows, quoted comma, embedded line break, doubled quote', p.head.join('|') === 'a|b|c' && p.rows.length === 2 && p.rows[0][0] === 'x, y' && p.rows[0][1] === 'line\r\nbreak' && p.rows[0][2] === 'say "hi"' && p.rows[1].join() === '1,2,3' && p.delim === ',', JSON.stringify(p)); }
    { const p = csvParse('id\ttitle\tnote\nA-1\tOne, two\t"tab\tinside"\nA-2\tThree\t\n');
      ok('parser: TSV detected, a comma is text, a tab inside quotes kept', p.delim === '\t' && p.rows.length === 2 && p.rows[0][1] === 'One, two' && p.rows[0][2] === 'tab\tinside' && p.rows[1][2] === '', JSON.stringify(p)); }
    { const p = csvParse('a;b\n1;2,5\n');
      ok('parser: semicolons (a European Excel) detected', p.delim === ';' && p.rows[0][1] === '2,5', JSON.stringify(p)); }
    { const p = csvParse('a,b,c\n1,2\n1,2,3,4\n,,\n\n5,6,7');
      ok('parser: ragged rows reported, padded or cut, not crashed', p.rows.length === 3 && p.ragged.length === 2 && p.ragged[0].row === 2 && p.ragged[0].n === 2 && p.rows[0].length === 3 && p.ragged[1].n === 4 && p.rows[1].length === 3 && p.rows[2].join() === '5,6,7', JSON.stringify(p)); }
    { const p = csvParse('a,a,\n1,2,3\n"open,4,5\n');
      ok('parser: duplicate and empty headings named, an unclosed quote reported', p.head.join('|') === 'a|a (2)|Column 3' && p.unclosed === true, JSON.stringify(p)); }
    { const p = csvParse(''); ok('parser: an empty file gives no rows', p.head.length === 0 && p.rows.length === 0); }
    // ---------- 20 rows, mapped by hand ----------
    rtOpen('home'); await tick();
    ok('Evidence offers Import a spreadsheet (CSV)', !!$('[data-act="rt-view"][data-view="csv"]'), $('#layer').textContent.slice(0, 300));
    click('[data-act="rt-view"][data-view="csv"]'); await tick();
    ok('the CSV view offers a file and a paste box', !!$('[data-act="csv-pick"]') && !!$('[data-rtf="csvPaste"]') && $('#rtCsvFile').accept.includes('.tsv'));
    { const box = $('[data-rtf="csvPaste"]'); box.value = CSV20; box.dispatchEvent(new Event('input', {bubbles: true})); }
    click('[data-act="csv-paste"]'); await tick();
    ok('pasted rows read: 20 rows, 8 columns, comma-separated', /20 rows, 8 columns, comma-separated/.test($('.rtf').textContent), $('.rtf').textContent.slice(0, 200));
    ok('a first mapping is guessed from headings that name a field, and only those', JSON.stringify(rt.csv.fields) === JSON.stringify({type: {col: 'Kind'}, title: {col: 'Headline'}, body: {col: 'Notes'}, loc: {col: 'Page'}, 'f:theme': {col: 'Theme'}}), JSON.stringify(rt.csv.fields));
    pick('title', ''); await tick();
    ok('with no title column, every row would be skipped for having no title, by the schema\'s reason', rt.csv.plan.skip.length === 20 && $$('.csv-reasons .rt-rgroup').map(e => e.dataset.code).join() === 'card-title' && $('#csvGo').disabled && $$('.csv-prev .csv-card.skip').length === 5, $$('.csv-reasons .rt-rgroup').map(e => e.dataset.code).join());
    map20(); await tick();
    ok('mapped: the preview shows the first five rows as cards', $$('.csv-prev .csv-card').length === 5 && $$('.csv-prev .csv-card.new').length === 5 && /Finding number 1, with a comma/.test($('.csv-prev').textContent), $('.csv-prev') && $('.csv-prev').textContent.slice(0, 300));
    ok('mapped: a type column is read by label or key', rt.csv.plan.items[0].card.type === 'finding' && rt.csv.plan.items[1].card.type === 'incident', JSON.stringify(rt.csv.plan.items.slice(0, 2).map(x => x.card.type)));
    ok('mapped: 20 new, the import button says so', /20 new cards, 0 replace existing cards, 0 unchanged, 0 skipped/.test($('.csv-sum').textContent) && $('#csvGo').textContent === 'Import 20 cards' && !$('#csvGo').disabled, $('.csv-sum').textContent + ' | ' + $('#csvGo').textContent);
    ok('mapped: a citekey not in the Sources register is a note, not a skip', rt.csv.plan.changed.some(x => x.code === 'csv-src-unknown' && /other-src/.test(x.msg)) && !rt.csv.plan.changed.some(x => x.code === 'csv-src-unknown' && /cisa-volt-2024/.test(x.msg)), JSON.stringify(rt.csv.plan.changed.slice(0, 3)));
    ok('the CSV view has no sideways scroll', $('.modal-box').scrollWidth <= $('.modal-box').clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1, $('.modal-box').scrollWidth + ' / ' + $('.modal-box').clientWidth);
    click('#csvGo'); await until(() => !rt.busy && rt.view === 'home');
    const c1 = docs().get('cards/R-01'), c2 = docs().get('cards/R-02'), c3 = docs().get('cards/R-03');
    ok('imported: 20 cards written', [...docs().keys()].filter(k => /^cards\/R-\d\d$/.test(k)).length === 20 && DATA.cards.filter(c => /^R-/.test(c.id)).length === 20, [...docs().keys()].join());
    ok('imported: the fields as mapped', c1 && c1.type === 'finding' && c1.title === 'Finding number 1, with a comma' && c1.body === 'Line one\nline two of 1' && c1.bodyFormat === 'md' && c1.quote === 'He said "stop" at 1' && c1.loc === 'p. 1' && c1.citation === '[cisa-volt-2024, p. 1]' && c2.type === 'incident', JSON.stringify(c1));
    ok('imported: the many-to-many cites list, from a cell naming two sources', c1 && JSON.stringify(c1.cites) === JSON.stringify([{key: 'cisa-volt-2024', loc: 'p. 1', role: 'supports'}, {key: 'other-src', loc: '§1', role: 'supports'}]) && srcCitedBy('other-src').length === 20, JSON.stringify(c1 && c1.cites));
    ok('imported: a filter field, one value or a list', c1.theme === 'water' && JSON.stringify(c3.theme) === '["power","water"]', JSON.stringify([c1.theme, c3.theme]));
    ok('imported: the mapping is saved in pack/manifest imports.csv', (() => { const m = docs().get('pack/manifest').imports.csv; return m.headers.length === 8 && m.fields.title.col === 'Headline' && m.fields.citation.text === '[cisa-volt-2024, {Page}]' && m.fields.type.col === 'Kind'; })(), JSON.stringify(docs().get('pack/manifest').imports));
    ok('imported: the existing card and the manifest title are kept', !!docs().get('cards/F-01') && docs().get('pack/manifest').title === 'CSV builder' && PACK.title === 'CSV builder');
    // ---------- the same layout again, two rows changed ----------
    const CSV20b = HEAD + Array.from({length: 20}, (_, i) => row(i + 1, i === 4 ? 'Changed five' : i === 11 ? 'Changed twelve' : '')).join('');
    rtOpen('csv'); await tick();
    ok('second import: the view says a saved mapping is ready', /saved mapping/.test($('.rtf').textContent));
    csvStart(CSV20b, 'twenty-v2.csv'); await tick();
    ok('second import: the mapping is prefilled', $('[data-csvf="title"]').value === 'c:Headline' && $('[data-csvf="type"]').value === 'c:Kind' && $('[data-csvt="citation"]').value === '[cisa-volt-2024, {Page}]' && /Same layout as the last import/.test($('.csv-note').textContent), $('.csv-note') && $('.csv-note').textContent);
    ok('second import: two rows replace their cards, the others are unchanged, none added', rt.csv.plan.upd.length === 2 && rt.csv.plan.add.length === 0 && rt.csv.plan.same.length === 18 && rt.csv.plan.upd.map(x => x.id).join() === 'R-05,R-12', JSON.stringify({u: rt.csv.plan.upd.map(x => x.id), a: rt.csv.plan.add.length}));
    ok('second import: the cards it replaces are named before importing', /replaces these 2 cards/.test($('.csv-upd').textContent) && /R-05/.test($('.csv-upd').textContent) && /R-12/.test($('.csv-upd').textContent) && /2 replace existing cards/.test($('#csvGo').textContent) && !!$('[data-csv-replace]'), $('.csv-upd') && $('.csv-upd').textContent + ' | ' + $('#csvGo').textContent);
    const before = docs().size, w0 = window.__db.writes.length;
    click('#csvGo'); await until(() => !rt.busy && rt.view === 'home');
    ok('second import: two cards updated and none added', docs().size === before && docs().get('cards/R-05').title === 'Changed five' && docs().get('cards/R-12').title === 'Changed twelve' && window.__db.writes.slice(w0).filter(p => p.startsWith('cards/')).sort().join() === 'cards/R-05,cards/R-12', window.__db.writes.slice(w0).join());
    ok('second import: the message says what happened', /Imported 2 cards from twenty-v2\.csv \(2 replaced existing cards\); 18 rows were unchanged/.test(rt.msg), rt.msg);
    // ---------- an update keeps the card's other fields; Replace existing cards off ----------
    window.__db.set('cards/R-07', {...docs().get('cards/R-07'), facts: [['Sector', 'Water']], refs: ['R-01']}); await wait(400);
    rtOpen('csv'); await tick();
    csvStart(HEAD + row(7, 'Seven, renamed') + row(21) + ',,,,,,,\r\n' + 'R-22,Finding,,,,,,\r\n,Finding,,note only,,,,\r\n' + row(21, 'Twice'), 'mixed.csv'); await tick();
    const plan = rt.csv.plan;
    ok('mixed: blank lines are not rows; rows without titles and a repeated id are skipped', plan.items.length === 5 && plan.skip.length === 3 && plan.skipped.filter(x => x.code === 'card-title').length === 2 && plan.skipped.some(x => x.code === 'csv-dup-id' && x.id === 'R-21'), JSON.stringify(plan.skipped));
    ok('mixed: the preview gives each skipped row its reason', $$('.csv-prev .csv-card.skip').length === 3 && $$('.csv-prev .csv-card.skip .csv-why').every(e => /no title|earlier row/.test(e.textContent)), $$('.csv-prev .csv-why').map(e => e.textContent).join(' | '));
    { const box = $('[data-csv-replace]'); box.checked = false; box.dispatchEvent(new Event('change', {bubbles: true})); await tick(); }
    ok('Replace existing cards off: the row for R-07 is left out and says why', rt.csv.plan.upd.length === 0 && rt.csv.plan.skipped.some(x => x.code === 'csv-kept' && x.id === 'R-07') && $('#csvGo').textContent === 'Import 1 card', $('#csvGo').textContent);
    { const box = $('[data-csv-replace]'); box.checked = true; box.dispatchEvent(new Event('change', {bubbles: true})); await tick(); }
    click('#csvGo'); await until(() => !rt.busy && rt.view === 'home');
    { const d = docs().get('cards/R-07');
      ok('update: mapped fields replaced, the card\'s own facts and refs kept', d.title === 'Seven, renamed' && JSON.stringify(d.facts) === '[["Sector","Water"]]' && d.refs.join() === 'R-01' && d.ord === docs().get('cards/R-07').ord, JSON.stringify(d)); }
    ok('import report: the rows skipped for missing titles are listed, by row', !!$('.rt-report') && /No title/.test($('.rt-report').textContent) && /row 5 /.test($('.rt-report').textContent) && /row 6 /.test($('.rt-report').textContent) && rt.report.skipped.length === 3, $('.rt-report') && $('.rt-report').textContent.slice(0, 400));
    ok('import report: the download names the file and each row', rtReportText(rt.report).includes('File: mixed.csv') && rtReportText(rt.report).includes('- row 5 R-22: no title') && rtReportText(rt.report).includes('- row 7 R-21: an earlier row'), rtReportText(rt.report));
    ok('the mapping remembers Replace existing cards', docs().get('pack/manifest').imports.csv.replace === true);
    // ---------- a row with no id gets one from its title; the same title again gets the same id ----------
    rtOpen('csv'); await tick();
    const noid = async () => { csvStart('Title,Quote,Page\nNo id here,"Words.",p. 2\n', 'noid.csv'); await tick(); pick('title', 'c:Title'); pick('quote', 'c:Quote'); pick('loc', 'c:Page'); await tick(); };
    await noid();
    const auto = rt.csv.plan.items[0].id;
    ok('no id: made from the title plus a short hash', /^No-id-here-[a-z0-9]{1,7}$/.test(auto) && RT_ID.test(auto), auto);
    await noid();
    ok('no id: the same row makes the same id', rt.csv.plan.items[0].id === auto);
    ok('no id: the saved mapping\'s missing columns are named', /not in this file/.test($('.csv-note').textContent) && /Headline/.test($('.csv-note').textContent), $('.csv-note').textContent);
    // ---------- grading columns: confidence and source reliability ----------
    csvStart('Ref,Headline,Confidence,Reliability\nG-01,Graded one,High,b2\nG-02,Graded two,moderate,C\nG-03,Graded three,certain,Z9\nG-04,Graded four,,\n', 'graded.csv'); await tick();
    { const g = csvGuess(['Ref', 'Headline', 'Confidence', 'Reliability']); ok('grading: the Confidence and Reliability headings are guessed', g.confidence && g.confidence.col === 'Confidence' && g.reliability && g.reliability.col === 'Reliability', JSON.stringify(g)); }
    pick('id', 'c:Ref'); pick('title', 'c:Headline'); pick('type', 'y:finding'); pick('citation', ''); pick('confidence', 'c:Confidence'); pick('reliability', 'c:Reliability'); await tick();
    { const it = rt.csv.plan.items, g = i => JSON.stringify([it[i].card.confidence, it[i].card.reliability]);
      ok('grading: "High" and "b2" are read as high and B2', g(0) === '["high",{"source":"B","info":"2"}]', g(0));
      ok('grading: a source grade alone', g(1) === '["moderate",{"source":"C"}]', g(1));
      ok('grading: values off the scales are left out, with the reason, and the row is still imported', it[2].state === 'new' && g(2) === '[null,null]' && rt.csv.plan.changed.filter(x => x.id === 'G-03' && x.code === 'grading').length === 2, JSON.stringify(rt.csv.plan.changed.filter(x => x.id === 'G-03')));
      ok('grading: an empty cell is no grading', it[3].state === 'new' && g(3) === '[null,null]', g(3)); }
    click('#csvGo'); await until(() => !rt.busy && rt.view === 'home');
    ok('grading: imported onto the cards', docs().get('cards/G-01').confidence === 'high' && JSON.stringify(docs().get('cards/G-01').reliability) === '{"source":"B","info":"2"}' && !('confidence' in docs().get('cards/G-03')), JSON.stringify(docs().get('cards/G-01')));
    rtOpen('csv'); await tick();
    // ---------- a hostile file ----------
    csvStart('Ref,Headline,Kind\n"<img src=x onerror=window.__pwn=1>","<script>window.__pwn=2<\/script>",x}body{display:none\n', '<b>evil</b>.csv'); await tick();
    pick('id', 'c:Ref'); pick('title', 'c:Headline'); pick('type', 'c:Kind'); await tick();
    ok('hostile: markup in cells, headings and the file name shows as text', !window.__pwn && !$$('#layer img').length && !$$('#layer script').length && $('.rtf').textContent.includes('<b>evil</b>.csv'), $('.rtf').textContent.slice(0, 200));
    ok('hostile: a bad id and an unknown type are skipped with the schema\'s reasons', rt.csv.plan.skipped[0].code === 'card-id', JSON.stringify(rt.csv.plan.skipped));
    click('[data-act="modal-close"]'); await tick();
    // ---------- the Artex example's evidence as real input ----------
    if (window.__CSV__){
      const F = window.__CSV__.findings, R = window.__CSV__.register;
      rtOpen('csv'); await tick();
      csvStart(F.text, 'findings.csv'); await tick();
      ok('Artex findings.csv: every row read', rt.csv.p.rows.length === F.rows && rt.csv.p.head.length === F.cols && !rt.csv.p.ragged.length, `${rt.csv.p.rows.length} rows, ${rt.csv.p.head.length} columns`);
      pattern('id', '{citekey}-{finding_id}'); pick('title', 'c:finding'); pick('body', 'c:detail'); pick('quote', 'c:top_supporting_quote'); pick('loc', 'c:top_supporting_page');
      pattern('citation', '[{citekey}, {top_supporting_page}]'); pattern('source', '{citekey}'); pick('link', 'c:source_url'); pick('tags', 'c:tags'); await tick();
      ok('Artex findings.csv: 250 new cards, none skipped', rt.csv.plan.add.length === F.rows && !rt.csv.plan.skip.length, JSON.stringify(rt.csv.plan.skipped.slice(0, 3)));
      click('#csvGo'); await until(() => !rt.busy && rt.view === 'home', 20000);
      const e = F.first, c = docs().get('cards/' + e.id);
      ok('Artex findings.csv: imported, the first card word for word', c && c.title === e.title && c.quote === e.quote && c.loc === e.loc && c.citation === e.citation && c.links[0].url === e.url, JSON.stringify(c).slice(0, 400));
      ok('Artex findings.csv: the cards cite their sources', srcCitedBy(e.key).length >= 1 && srcsOfCard(CARDS.get(e.id)).some(s => s.key === e.key && s.loc === e.loc), JSON.stringify(srcsOfCard(CARDS.get(e.id))));
      rtOpen('csv'); await tick();
      csvStart(R.text, 'evidence-register.csv'); await tick();
      pick('id', 'c:evidence_id'); pick('title', 'c:finding'); pick('quote', 'c:quote'); pick('loc', 'c:location'); pattern('cites', '[{citekey}, {location}]'); pick('date', 'c:published'); await tick();
      const p = rt.csv.plan, bad = p.changed.filter(x => x.code === 'cite-entry');
      ok('Artex evidence-register.csv: 1,022 rows previewed as new cards', rt.csv.p.rows.length === R.rows && p.add.length === R.rows, `${rt.csv.p.rows.length} rows, ${p.add.length} new`);
      ok('Artex evidence-register.csv: rows whose location is not p. N or §N get the schema\'s cite-entry note', bad.length === R.badLoc, `${bad.length} vs ${R.badLoc}`);
    }
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
