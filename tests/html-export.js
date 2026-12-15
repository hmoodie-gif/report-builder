/* The HTML export and Print. Run by run_runtime.py on the "html export" seed: a report with a card that has a quote, a draft with a paragraph,
   a card, a wide table and two images (one the page can read, one it cannot), and a second section.
   The HTML export says what the Markdown export says; the dialog offers Download .html and Print for the plain and the For publication export;
   Print lays the report out in a hidden frame and prints the frame; where a frame may not print, the report opens in a tab or is saved; Ctrl+P
   prints the report; the browser's own Print gets the report in #rbPrint, and the print rules hide the builder. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90', GONE = 'ffffffffffffffffffffffffffffffff';
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  // the stored image, as the artifact serves it; anything else is not there
  const realFetch = window.fetch;
  window.fetch = async (u, ...a) => { const m = /^\/_blob\/([0-9a-f]{32})$/.exec(String(u)); if (!m) return realFetch(u, ...a);
    return m[1] === HEX ? new Response(Uint8Array.from(atob(PNG), c => c.charCodeAt(0)), {status: 200, headers: {'content-type': 'image/png'}}) : new Response('', {status: 404}); };
  // a print dialog that opens: the frame's print() is replaced as the frame loads (before the page calls it), and says what it would have printed
  const printed = []; let canPrint = true;
  document.addEventListener('load', e => { const f = e.target; if (!f || f.id !== 'rbPrintFrame') return;
    f.contentWindow.print = function(){ if (!canPrint) return; this.dispatchEvent(new Event('beforeprint')); printed.push(f.contentDocument.documentElement.outerHTML); this.dispatchEvent(new Event('afterprint')); }; }, true);
  const words = s => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const read = html => { const d = new DOMParser().parseFromString(html, 'text/html'); return {doc: d, heads: [...d.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h => h.tagName.toLowerCase() + ' ' + h.textContent.trim()), text: (function all(n){ return n.nodeType === 3 ? n.nodeValue : [...n.childNodes].map(all).join(' '); })(d.body)}; }; // every run of text, apart
  const mdHeads = md => [...md.matchAll(/^(#{1,6}) (.*)$/gm)].map(m => 'h' + m[1].length + ' ' + m[2].trim());
  const mdWords = md => words(md.split('\n').filter(l => l.trim() !== RB_EXPORT.TABLE_WIDE_MARK && !(RB_EXPORT.TBL_SEP_RE.test(l) && l.includes('-'))).join(' ')
    .replace(/!\[([^\]]*)\]\(\/_blob\/([0-9a-f]{32})\)/g, (m, alt, id) => id === GONE ? 'Image not included ' + alt : '').replace(/\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '$1'));
  const run = async () => {
    await wait(500);
    const saved = []; store.downloads = {save: async ({filename, data}) => { saved.push({filename, data}); return {}; }};

    // the renderer, in the page: the HTML export says what the Markdown export says
    for (const pub of [false, true]){
      const md = toMarkdown(exportModel({pub})), {html, left} = await expHtml(pub), h = read(html);
      ok(`${pub ? 'For publication' : 'plain'}: the HTML export has the headings of the Markdown export`, JSON.stringify(h.heads) === JSON.stringify(mdHeads(md)) && h.heads.length >= (pub ? 5 : 4), JSON.stringify(h.heads) + ' / ' + JSON.stringify(mdHeads(md)));
      ok(`${pub ? 'For publication' : 'plain'}: and its paragraph text, word for word`, words(h.text) === mdWords(md), words(h.text).slice(0, 300) + ' /// ' + mdWords(md).slice(0, 300));
      ok(`${pub ? 'For publication' : 'plain'}: one file, no script, nothing loaded`, html.startsWith('<!DOCTYPE html>') && !h.doc.querySelector('script,link,iframe,object,embed,form,base') && !/@import|url\(/.test(html)
        && [...h.doc.querySelectorAll('[src]')].every(e => e.getAttribute('src').startsWith('data:image/')) && [...h.doc.querySelectorAll('[href]')].every(e => /^https?:/.test(e.getAttribute('href'))));
      ok(`${pub ? 'For publication' : 'plain'}: the image the page can read is inside the file; the one it cannot is left out with a note`,
        h.doc.querySelectorAll('figure.rb-fig img').length === 1 && h.doc.querySelector('figure.rb-fig img').getAttribute('src') === 'data:image/png;base64,' + PNG && left === 1 && /\[Image not included: Lost picture\]/.test(h.text), left);
      if (pub) ok('For publication: the title heads the file and names it', h.heads[0] === 'h1 HTML report' && h.doc.title === 'HTML report' && !!h.doc.querySelector('header.rb-front'));
    }
    const one = read((await expHtml(false)).html).doc;
    ok('a quote is a styled block, word for word; a table is a table, the wide one marked', one.querySelector('blockquote.rb-quote p').textContent === '"Gamma saw it <b>here</b>."' && !!one.querySelector('figure.rb-table.rb-wide .tbl-wide table thead th')
      && one.querySelectorAll('figure.rb-table tbody tr').length === 2 && one.querySelector('figure.rb-table figcaption').textContent === 'Counts');
    ok('hostile text in the draft is text in the file', !one.querySelector('b,i:not([class])') && /<b>here<\/b>/.test(one.querySelector('p').textContent) && !one.querySelector('[onerror],[onclick]'));

    // the Export dialog: HTML and Print beside Markdown, for both kinds of export
    openExport(true); await tick();
    ok('the Export dialog offers Download .html and Print', !!$('.modal [data-act="dl-html"]') && !!$('.modal [data-act="exp-print"]') && !!$('.modal [data-act="dl-md"]') && /Save as PDF/.test($('.modal [data-act="exp-print"]').title), $('.modal footer').textContent);
    $('.modal [data-act="dl-html"]').click();
    await until(() => saved.length === 1);
    ok('Download .html saves the plain export as an .html file', saved.length === 1 && /^[a-z0-9-]+-draft-1-\d{4}-\d\d-\d\d\.html$/.test(saved[0].filename) && saved[0].data.startsWith('<!DOCTYPE html>') && !/<h1>/.test(saved[0].data), saved[0] && saved[0].filename);
    await until(() => /^Saved\./.test($('#exportMsg').textContent));
    ok('and says so, with the image it had to leave out', /^Saved\. One image could not be read here and is left out\.$/.test($('#exportMsg').textContent), $('#exportMsg').textContent);
    $('.modal [data-act="exp-mode"][data-v="pub"]').click(); await tick();
    ok('For publication keeps both buttons', !!$('.modal [data-act="dl-html"]') && !!$('.modal [data-act="exp-print"]'));
    $('.modal [data-act="dl-html"]').click();
    await until(() => saved.length === 2);
    ok('Download .html follows the kind of export: For publication has the title', saved.length === 2 && /<h1>HTML report<\/h1>/.test(saved[1].data));

    // Print: the report in a hidden frame, and the frame is what prints
    $('.modal [data-act="exp-print"]').click();
    await until(() => printed.length === 1);
    const p1 = printed[0] ? read(printed[0]) : null;
    ok('Print prints the For publication export from a frame of its own', !!p1 && p1.heads[0] === 'h1 HTML report' && p1.heads.includes('h2 Second part') && !/Export draft|Framework|Build/.test(p1.text), p1 && p1.heads.join(' | '));
    const fr = $('#rbPrintFrame');
    ok('the frame is hidden, runs no script and shows nothing of the builder', !!fr && fr.getAttribute('aria-hidden') === 'true' && !/allow-scripts/.test(fr.getAttribute('sandbox')) && getComputedStyle(fr).visibility === 'hidden' && fr.getBoundingClientRect().width === 0);
    ok('no sideways scroll from the print frame', document.documentElement.scrollWidth <= window.innerWidth);
    $('.modal [data-act="exp-mode"][data-v="plain"]').click(); await tick();
    $('.modal [data-act="exp-print"]').click();
    await until(() => printed.length === 2);
    ok('Print follows the kind of export: plain has no title', printed.length === 2 && !/<h1>/.test(printed[1]) && /<h2>First part<\/h2>/.test(printed[1]));
    await until(() => !$('#rbPrintFrame'), 3000);
    ok('the frame is taken away after printing', !$('#rbPrintFrame'));

    // a frame that may not print (a sandboxed host frame): the report opens in a tab; with no tab, it is saved; with neither, the page says so
    canPrint = false; const opened = [], realOpen = window.open; let tab = {};
    window.open = (u, t) => { opened.push([u, t]); return tab; };
    $('.modal [data-act="exp-print"]').click();
    await until(() => /new tab/.test($('#exportMsg').textContent));
    ok('print blocked: the report opens in a new tab, and the page says so', opened.length === 1 && /^blob:/.test(opened[0][0]) && opened[0][1] === '_blank' && /^Printing is not allowed in this frame, so the report opened in a new tab\. Print it from there\./.test($('#exportMsg').textContent), $('#exportMsg').textContent);
    ok('the tab holds the HTML export', (await (await realFetch(opened[0][0])).text()).startsWith('<!DOCTYPE html>'));
    tab = null; saved.length = 0;
    $('.modal [data-act="exp-print"]').click();
    await until(() => saved.length === 1 && /Open that file/.test($('#exportMsg').textContent));
    ok('print and tabs blocked: the report is saved as .html instead', saved.length === 1 && /\.html$/.test(saved[0].filename) && /^Printing is not allowed in this frame\. Saved\. Open that file in a browser and print it from there\./.test($('#exportMsg').textContent), $('#exportMsg').textContent);
    store.downloads = null;
    $('.modal [data-act="exp-print"]').click();
    await until(() => /Open the builder/.test($('#exportMsg').textContent));
    ok('nothing allowed: the page says how to print', /^Printing is not allowed in this frame\. Open the builder in a browser tab to print\.$/.test($('#exportMsg').textContent), $('#exportMsg').textContent);
    modal = null; renderLayer(); await tick();
    openExport(true); await tick();
    ok('with no downloads the dialog still offers Print, and not Download', !$('.modal [data-act="dl-html"]') && !$('.modal [data-act="dl-md"]') && !!$('.modal [data-act="exp-print"]'));
    modal = null; renderLayer(); window.open = realOpen; canPrint = true;

    // Ctrl+P: the report, not the interface
    const n = printed.length, ev = new KeyboardEvent('keydown', {key: 'p', ctrlKey: true, bubbles: true, cancelable: true});
    document.dispatchEvent(ev);
    await until(() => printed.length === n + 1);
    ok('Ctrl+P prints the report from its frame, and the browser\'s own print of the page is stopped', printed.length === n + 1 && ev.defaultPrevented && /<h2>First part<\/h2>/.test(printed[n]));
    const typed = new KeyboardEvent('keydown', {key: 'p', bubbles: true, cancelable: true}); document.dispatchEvent(typed);
    ok('a plain "p" is left alone', !typed.defaultPrevented);
    const key = o => ({key: 'p', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...o});
    ok('the print key is Ctrl+P off a Mac and Cmd+P on one', expPrintKey(key({ctrlKey: true}), false) && !expPrintKey(key({metaKey: true}), false) && expPrintKey(key({metaKey: true}), true) && expPrintKey(key({metaKey: true, key: 'P'}), true));
    ok('on a Mac Ctrl+P is left to the text box (it moves up a line)', !expPrintKey(key({ctrlKey: true}), true) && !expPrintKey(key({ctrlKey: true, metaKey: true}), true));
    ok('a held key prints once, and Alt or Shift with it is another key', !expPrintKey(key({ctrlKey: true, repeat: true}), false) && !expPrintKey(key({metaKey: true, repeat: true}), true) && !expPrintKey(key({ctrlKey: true, altKey: true}), false) && !expPrintKey(key({ctrlKey: true, shiftKey: true}), false));
    const held = new KeyboardEvent('keydown', {key: 'p', ctrlKey: true, repeat: true, bubbles: true, cancelable: true}); document.dispatchEvent(held);
    await wait(200);
    ok('a repeat of the key starts no second print', printed.length === n + 1 && !held.defaultPrevented);

    // a frame that loads after the wait for it ran out: the report went another way, so the late frame prints nothing
    const realST = window.setTimeout; let lateFns = [];
    window.setTimeout = (fn, ms, ...a) => ms === 6000 ? (lateFns.push(fn), 0) : realST(fn, ms, ...a);
    const before = printed.length, pf = printFrame('<!DOCTYPE html><p>late</p>');
    window.setTimeout = realST; lateFns.forEach(fn => fn()); // the wait runs out before the frame has loaded
    const went = await pf; await wait(600);
    ok('a frame that loads too late does not print, and is taken away', went === false && printed.length === before && !$('#rbPrintFrame'), went + ' ' + (printed.length - before));

    // the browser's own Print (its menu): the report is put in #rbPrint, and the print rules show only that
    window.dispatchEvent(new Event('beforeprint'));
    const host = $('#rbPrint'), root = host && (host.shadowRoot || host);
    ok('before the page prints, #rbPrint holds the report', !!root && !!root.querySelector('main.rb-doc') && [...root.querySelectorAll('h2')].map(h => h.textContent).join('|').startsWith('First part|Second part') && !!root.querySelector('style'), root && root.innerHTML.slice(0, 200));
    ok('with the image read earlier inside it', !!root && root.querySelectorAll('img[src^="data:image/png"]').length === 1);
    ok('on screen #rbPrint shows nothing', getComputedStyle(host).display === 'none');
    const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch (e) { return []; } }).filter(r => r.media && /print/.test(r.media.mediaText)).map(r => r.cssText).join('\n');
    ok('the print rules hide everything of the builder and show #rbPrint', /body\s*>\s*:not\(#rbPrint\)\s*\{\s*display:\s*none\s*!important/.test(rules) && /#rbPrint\s*\{\s*display:\s*block\s*!important/.test(rules), rules.slice(0, 300));
    ok('the page rules (margins, page number) are set for the print', /@page/.test(($('#rbPrintPage') || {}).textContent || '') && $('#rbPrintPage').media === 'print');
    window.dispatchEvent(new Event('afterprint'));
    ok('after printing, #rbPrint is emptied', !(host.shadowRoot || host).innerHTML);

    // the page never parses report HTML itself: whatever a converter slip let through is dropped before it reaches the builder's document
    const S = 'scr' + 'ipt', bad = `<main class="rb-doc"><p><a href="http://e.test/a" style="content-visibility:auto" oncontentvisibilityautostatechange="window.__pwn=1" onclick="window.__pwn=1" class="rb-same">t</a>`
      + `<img src="/nowhere.png" onerror="window.__pwn=2" alt="kept"><img src="data:image/png;base64,${PNG}" onload="window.__pwn=3"><${S}>window.__pwn=4</${S}><svg onload="window.__pwn=5"><a href="http://e.test/"></a></svg>`
      + `<iframe srcdoc="<${S}>parent.__pwn=6</${S}>"></iframe><a href="javascript:window.__pwn=7">j</a><style>*{display:none}</style><form><input autofocus onfocus="window.__pwn=8"></form><details open ontoggle="window.__pwn=9">d</details></p>`
      + `<table><tbody><tr><td style="text-align:right" onmouseover="window.__pwn=10">cell</td><td style="background:url(http://e.test/x)">c2</td></tr></tbody></table></main>`;
    const frag = expInert(bad); root.replaceChildren(frag); host.style.setProperty('display', 'block', 'important');
    root.querySelectorAll('a').forEach(a => a.addEventListener('click', e => e.preventDefault())); root.querySelectorAll('a').forEach(a => a.click());
    await wait(400);
    const all = [...root.querySelectorAll('*')], attrs = all.flatMap(e => [...e.attributes].map(a => `${e.localName}.${a.name}`)).sort().join(' ');
    ok('report HTML reaches the page as known tags and attributes only, and nothing in it runs', window.__pwn === undefined && all.map(e => e.localName).join(' ') === 'main p a img img a p table tbody tr td td'
      && attrs === 'a.class a.href img.alt img.src main.class td.style' && root.querySelector('td').getAttribute('style') === 'text-align:right' && !root.querySelectorAll('a')[1].hasAttribute('href'), `${window.__pwn} / ${all.map(e => e.localName).join(' ')} / ${attrs}`);
    host.style.removeProperty('display'); root.replaceChildren();
  };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
