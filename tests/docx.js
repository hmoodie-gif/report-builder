/* Export draft as a Word document. Run by run_runtime.py on the "word export" seed: a draft with a paragraph of Markdown
   (bold, italic, code, a link, a bullet list with a nested item, a numbered list, a block quote), a card whose details and quote are in the
   report, and a table. The page writes the file; each one is handed to the Python side as a "DOCX <name> <base64>" line, which opens the zip
   and reads word/document.xml (tests/docx_check.py). */
(function(){
  const out = [], $ = s => document.querySelector(s);
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
  const HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90', GONE = 'ffffffffffffffffffffffffffffffff';
  const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  // the stored images, as the artifact serves them: `served` maps an id to {bytes, says: the Content-Length it gives}; anything else is not there
  const served = new Map([[HEX, {bytes: PNG}]]), asked = [], bodies = [];
  const realFetch = window.fetch;
  window.fetch = async (u, ...a) => {
    const m = /^\/_blob\/([0-9a-f]{32})$/.exec(String(u)); if (!m) return realFetch(u, ...a);
    asked.push(m[1]); const f = served.get(m[1]); if (!f) return new Response('', {status: 404});
    if (f.fails) throw new TypeError('network');
    const r = new Response(f.bytes, {status: 200, headers: {'content-type': 'image/png'}}), read = r.arrayBuffer.bind(r);
    Object.defineProperty(r, 'headers', {value: {get: k => k.toLowerCase() === 'content-length' ? (f.says === null ? null : String(f.says === undefined ? f.bytes.length : f.says)) : null}});
    r.arrayBuffer = () => { bodies.push(m[1]); return read(); };
    return r;
  };
  const LEFT1 = ' One image is not in the Word file (not read here, too large, or a kind Word does not show): it is named in the text.';
  const run = async () => {
    await wait(500);
    ok('the draft loads', await until(() => state.sections.length === 2 && CARDS.has('F-01')), JSON.stringify(state.sections).slice(0, 200));
    ok('the Word renderer is in the page', typeof RB_DOCX === 'object' && typeof RB_EXPORT.toDocx === 'function');

    // no downloads capability in a page with a runtime: nowhere to save a file, so no button
    store.downloads = null; ui.expPub = false; openExport(true);
    ok('no Word button without the downloads capability', !!$('.modal #mdOut') && !$('[data-act="dl-docx"]'));

    // with it: the file is saved as bytes, under the draft's name
    const saved = [];
    store.downloads = {save: async f => { saved.push(f); return {path: '/reports/x/exports/' + f.filename}; }};
    openExport(true);
    ok('Export draft offers Word (.docx) beside Markdown', !!$('[data-act="dl-docx"]') && /Word \(\.docx\)/.test($('[data-act="dl-docx"]').textContent) && !!$('[data-act="dl-md"]'));
    const labels = [...document.querySelectorAll('.modal footer button')].map(b => b.textContent.trim());
    ok('the dialog\'s buttons, in order', JSON.stringify(labels) === JSON.stringify(['Copy', 'Download .md', 'Download .html', 'Download Word (.docx)', 'Print or save as PDF']), JSON.stringify(labels));
    // Download .md takes its file name from the helper every export shares
    $('[data-act="dl-md"]').click();
    ok('Download .md: the shared file name', await until(() => saved.length === 1 && $('#exportMsg').textContent === 'Saved to /reports/x/exports/' + saved[0].filename) && saved[0].filename === expFile('md') && /^report-draft-1-\d{4}-\d\d-\d\d\.md$/.test(saved[0].filename) && typeof exportFileName === 'undefined', saved[0] && saved[0].filename);
    saved.length = 0;
    // while the file is written and saved the button is off, and a second press does nothing
    let release; const gate = new Promise(r => { release = r; });
    store.downloads = {save: async f => { await gate; saved.push(f); return {path: '/reports/x/exports/' + f.filename}; }};
    $('[data-act="dl-docx"]').click();
    ok('while saving: the Word button is off and the dialog says what is happening', await until(() => $('[data-act="dl-docx"]').disabled === true && $('[data-act="dl-docx"]').getAttribute('aria-busy') === 'true') && $('#exportMsg').textContent === 'Writing the Word file…', $('#exportMsg').textContent);
    $('[data-act="dl-docx"]').click(); $('[data-act="dl-docx"]').dispatchEvent(new MouseEvent('click', {bubbles: true}));
    openExport(true);
    ok('while saving: the dialog drawn again still has it off', $('[data-act="dl-docx"]').disabled === true);
    await wait(300); release();
    ok('plain: one file saved', await until(() => saved.length === 1) && await until(() => $('[data-act="dl-docx"]').disabled === false) && saved.length === 1, saved.length);
    store.downloads = {save: async f => { saved.push(f); return {path: '/reports/x/exports/' + f.filename}; }};
    const plain = saved[0] || {};
    ok('plain: a .docx file name and bytes that start as a zip', /^[a-z0-9-]+-\d{4}-\d\d-\d\d\.docx$/.test(plain.filename) && plain.data instanceof Uint8Array && plain.data[0] === 0x50 && plain.data[1] === 0x4B, plain.filename);
    ok('the dialog says where it was saved, and that one image is not in the file', await until(() => ($('#exportMsg') || {}).textContent === 'Saved to /reports/x/exports/' + plain.filename + LEFT1), ($('#exportMsg') || {}).textContent);
    ok('the stored images were asked for by their own address, each once', JSON.stringify(asked) === JSON.stringify([HEX, GONE]), JSON.stringify(asked));
    if (plain.data) out.push('DOCX plain ' + b64(plain.data));

    // For publication: the same button, the publication export
    $('[data-act="exp-mode"][data-v="pub"]').click();
    ok('For publication is chosen', await until(() => ui.expPub === true && !!$('[data-act="dl-docx"]')));
    $('[data-act="dl-docx"]').click();
    ok('For publication: one more file saved', await until(() => saved.length === 2), saved.length);
    if (saved[1] && saved[1].data) out.push('DOCX pub ' + b64(saved[1].data));
    ok('the two exports differ', saved.length === 2 && saved[0].data.length !== saved[1].data.length);
    ok('the Markdown export is as before', $('#mdOut').value === toMarkdown(exportModel({pub: true})) && /^# /.test($('#mdOut').value));

    // a viewer who says no, and a host that cannot save it
    store.downloads = {save: async () => { const e = new Error('no'); e.code = 'declined'; throw e; }};
    $('[data-act="dl-docx"]').click();
    ok('declined: the dialog says so', await until(() => $('#exportMsg').textContent === 'Download cancelled.'), $('#exportMsg').textContent);
    store.downloads = {save: async () => { const e = new Error('no'); e.code = 'rejected_extension'; throw e; }};
    $('[data-act="dl-docx"]').click();
    ok('refused: the dialog says a Word file cannot be saved here', await until(() => /^A Word file cannot be saved here/.test($('#exportMsg').textContent)), $('#exportMsg').textContent);
    store.downloads = {save: async () => { const e = new Error('big'); e.code = 'too_large'; throw e; }};
    $('[data-act="dl-docx"]').click();
    ok('too large: the dialog says so', await until(() => $('#exportMsg').textContent === 'The Word file is too large to save here. Use Download .md instead.'), $('#exportMsg').textContent);
    const realToDocx = RB_EXPORT.toDocx; RB_EXPORT.toDocx = () => { throw new RangeError('Invalid typed array length'); };
    store.downloads = {save: async f => { saved.push(f); return {}; }};
    $('[data-act="dl-docx"]').click();
    ok('the file could not be written: the dialog gives the reason, and nothing is saved', await until(() => $('#exportMsg').textContent === 'The Word file could not be written (Invalid typed array length). Use Download .md instead.') && saved.length === 2, $('#exportMsg').textContent);
    RB_EXPORT.toDocx = realToDocx;
    ok('after a failure the button is on again', await until(() => $('[data-act="dl-docx"]').disabled === false));

    // the images of one file: each by what the answer says its size is first, then by its bytes; 50 MB in all
    const ids = n => Array.from({length: n}, (_, i) => (i + 1).toString(16).padStart(32, '0')), png = n => { const b = new Uint8Array(n); b.set(PNG.subarray(0, 24)); return b; };
    const imgs = async (files, limits = {}) => { const keep = {...DOCX_IMG}; Object.assign(DOCX_IMG, limits); served.clear(); files.forEach((f, i) => served.set(ids(files.length)[i], f)); asked.length = 0; bodies.length = 0;
      try { return await docxImages({sections: [{id: 's', title: 'S', blocks: files.map((f, i) => ({type: 'image', asset: ids(files.length)[i], alt: 'I' + i}))}], appendices: []}); } finally { Object.assign(DOCX_IMG, keep); } };
    ok('the limits: 40 images, 15 MB each, 50 MB in all', JSON.stringify(DOCX_IMG) === JSON.stringify({count: 40, each: 15 * 1024 * 1024, total: 50 * 1024 * 1024}), JSON.stringify(DOCX_IMG));
    let r1 = await imgs([{bytes: png(100)}, {bytes: png(100), says: 16 * 1024 * 1024}, {bytes: png(100)}]);
    ok('an image that says it is over 15 MB is left out and its bytes are never read', r1.images.size === 2 && r1.left === 1 && JSON.stringify(bodies) === JSON.stringify([ids(3)[0], ids(3)[2]]), JSON.stringify([r1.left, bodies]));
    r1 = await imgs([{bytes: png(400)}, {bytes: png(400)}, {bytes: png(400)}, {bytes: png(100)}], {total: 1000});
    ok('the total: the image that would pass it is left out by its Content-Length, a smaller one after it still fits', r1.images.size === 3 && r1.left === 1 && !r1.images.has(ids(4)[2]) && r1.images.has(ids(4)[3]) && !bodies.includes(ids(4)[2]), JSON.stringify([r1.left, bodies]));
    r1 = await imgs([{bytes: png(400), says: null}, {bytes: png(700), says: null}, {bytes: png(700), says: 10}], {total: 1000});
    ok('with no Content-Length, or a false one, the bytes read are what count', r1.images.size === 1 && r1.left === 2 && r1.images.has(ids(3)[0]), JSON.stringify([r1.left, [...r1.images.keys()]]));
    r1 = await imgs([{bytes: png(300)}, {bytes: png(300)}], {each: 200});
    ok('each image has its own limit', r1.images.size === 0 && r1.left === 2 && bodies.length === 0);
    r1 = await imgs([{bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')}, {fails: true}, {bytes: png(50)}]);
    ok('an image Word does not show, and one that cannot be fetched, are counted as left out', r1.images.size === 1 && r1.left === 2, r1.left);
    r1 = await imgs(Array.from({length: 42}, () => ({bytes: png(30)})));
    ok('no more than 40 images are asked for', r1.images.size === 40 && r1.left === 2 && asked.length === 40, asked.length);
    const md = await docxImages({sections: [{id: 's', title: 'S', blocks: [{type: 'markdown', md: `![a](/_blob/${ids(1)[0]}) ![b](https://evil.test/_blob/${HEX}) ![c](/_blob/${ids(1)[0]})`}]}], appendices: []});
    ok('an image written in Markdown is read once, by its stored address only', md.images.size === 1 && md.left === 0 && asked.slice(-1)[0] === ids(1)[0] && !asked.includes(HEX), JSON.stringify(asked.slice(-3)));
    served.clear(); served.set(HEX, {bytes: PNG});

    // a host frame (the MCP App): bytes go through downloads.save as base64 with a flag; text as before
    const calls = [], host = {invoke: async (op, args) => { calls.push([op, args]); return {saved: true, path: 'C:\\exports\\' + args.filename}; }, on(){}, has: op => op === 'downloads.save'};
    const dl = await rbHostClaude(host).use('downloads');
    const r = await dl.save({filename: 'a.docx', data: new Uint8Array([0x50, 0x4B, 3, 4, 255, 0])});
    await dl.save({filename: 'a.md', data: '# text'});
    ok('host frame: a file of bytes is sent as base64 with encoding: base64', JSON.stringify(calls[0]) === JSON.stringify(['downloads.save', {filename: 'a.docx', data: 'UEsDBP8A', encoding: 'base64'}]) && r.path === 'C:\\exports\\a.docx', JSON.stringify(calls[0]));
    ok('host frame: text is sent as text, with no flag', JSON.stringify(calls[1]) === JSON.stringify(['downloads.save', {filename: 'a.md', data: '# text'}]), JSON.stringify(calls[1]));
    const big = await dl.save({filename: 'big.docx', data: new Uint8Array(HOST_BYTES_MAX + 1)}).then(() => 'saved', e => e.code);
    ok('host frame: a file too large for one message is not sent', big === 'too_large' && calls.length === 2, big);
    // bytes in any shape are the same bytes: part of a larger buffer, a DataView, an ArrayBuffer
    const whole = new Uint8Array([9, 9, 0x50, 0x4B, 3, 4, 255, 0, 9]);
    await dl.save({filename: 'b.docx', data: whole.subarray(2, 8)}); await dl.save({filename: 'c.docx', data: new DataView(whole.buffer, 2, 6)}); await dl.save({filename: 'd.docx', data: whole.buffer.slice(2, 8)});
    ok('host frame: a view of part of a buffer, a DataView and an ArrayBuffer are sent as their own bytes', calls.slice(2).every(c => c[1].data === 'UEsDBP8A' && c[1].encoding === 'base64') && calls.length === 5, JSON.stringify(calls.slice(2)));
    const bigView = await dl.save({filename: 'big.docx', data: new DataView(new ArrayBuffer(HOST_BYTES_MAX + 1))}).then(() => 'saved', e => e.code);
    ok('host frame: the size limit is on the bytes, whatever holds them', bigView === 'too_large' && calls.length === 5, bigView);
    const realHost = window.__rbHost; window.__rbHost = {}; const inHost = await docxImages(exportModel({pub: false})); window.__rbHost = realHost;
    ok('host frame: no image can be read, and the export says how many are left out', inHost.images.size === 0 && inHost.left === 2, inHost.left);

    // a plain browser page (no runtime): a Blob download
    const realUse = window.claude.use; let clicked = null;
    const realClick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ clicked = {download: this.download, href: this.href}; };
    try {
      window.claude.use = undefined; store.downloads = null; ui.expPub = false; openExport(true);
      ok('plain browser page: the Word button is offered', !!$('[data-act="dl-docx"]') && !$('[data-act="dl-md"]'));
      $('[data-act="dl-docx"]').click();
      ok('plain browser page: a Blob download of the .docx', await until(() => clicked && /\.docx$/.test(clicked.download) && /^blob:/.test(clicked.href)), JSON.stringify(clicked));
      ok('plain browser page: the dialog says what was downloaded, and the image left out', await until(() => $('#exportMsg').textContent === 'Downloaded ' + clicked.download + '.' + LEFT1), $('#exportMsg').textContent);
      if (clicked){ const bytes = new Uint8Array(await (await fetch(clicked.href)).arrayBuffer()); ok('plain browser page: the same file', bytes.length === plain.data.length && bytes[0] === 0x50, bytes.length); }
    } finally { window.claude.use = realUse; HTMLAnchorElement.prototype.click = realClick; }
    ok('no script ran from the draft', !window.__pwned);
  };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => { const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre); });
})();
