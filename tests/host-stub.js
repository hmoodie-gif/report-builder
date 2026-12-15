/* A stand-in host frame for the page: window.__rbHost {invoke(op, args), on(event, cb)}, as the MCP App bridge gives it.
   The page turns it into window.claude.use(name) (engine/template.html, rbHostClaude). Run by run_runtime.py with tests/host.js.
   window.__HOST__ picks what this host offers: {display: {mode, available, theme}, links: true, context: true, recover: {<key>: data} | true, has: true, fetch: {meta, text, chunk}, pdf: {meta, text, chunk, piece, pages, noText}}.
   Anything it does not offer rejects with code 'unsupported_op', like the bridge. window.__host records calls and lets a test fire events. */
(function(){
  const cfg = window.__HOST__ || {}, docs = new Map(Object.entries(window.__SEED__ || {})), subs = {}, calls = [];
  const rec = new Map(cfg.recover && typeof cfg.recover === 'object' ? Object.entries(cfg.recover) : []);
  const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const emit = (ev, payload) => (subs[ev] || []).forEach(cb => setTimeout(() => cb(payload), 0));
  let display = cfg.display ? {...cfg.display} : null;
  const ops = {
    'db.get': a => docs.has(a.path) ? {exists: true, data: copy(docs.get(a.path))} : {exists: false},
    'db.set': a => { docs.set(a.path, copy(a.data)); emit('db.change', {path: a.path}); return true; },
    'db.update': a => { docs.set(a.path, {...(docs.get(a.path) || {}), ...copy(a.data)}); emit('db.change', {path: a.path}); return true; },
    'db.delete': a => { docs.delete(a.path); emit('db.change', {path: a.path}); return true; },
    'db.list': a => [...docs.keys()].filter(k => k.startsWith(a.collection + '/') && !k.slice(a.collection.length + 1).includes('/')).sort().slice(0, a.limit || 1000).map(k => ({id: k.split('/').pop(), data: copy(docs.get(k))})),
    'sample.available': () => false
  };
  if (cfg.links) ops['links.open'] = a => true;
  if (cfg.context) ops['context.update'] = a => true;
  if (display){
    ops['display.get'] = () => copy(display);
    ops['display.request'] = a => { if (cfg.refuseFull) return {mode: display.mode}; display = {...display, mode: a.mode}; emit('display.change', {mode: a.mode}); return {mode: a.mode}; };
  }
  if (cfg.recover){
    ops['recover.get'] = a => rec.has(a.key) ? copy(rec.get(a.key)) : null;
    ops['recover.set'] = a => { rec.set(a.key, copy(a.data)); return true; };
    ops['recover.clear'] = a => { rec.delete(a.key); return true; };
  }
  if (cfg.fetch){ // a source from a URL: {meta, text, chunk} as the MCP App's server would answer, a long text in pieces; an address holding "fail" is refused
    let held = null;
    ops['sources.fetchUrl'] = a => { if (/fail/.test(a.url)){ const e = new Error('the server answered 404 (page not found)'); e.code = 'http_error'; throw e; }
      const t = cfg.fetch.text, n = cfg.fetch.chunk || t.length, first = t.slice(0, n), done = first.length >= t.length; held = done ? null : t;
      return {meta: copy(cfg.fetch.meta), sections: [], chars: t.length, text: first, next: first.length, done, ...(done ? {} : {token: 'tok1'})}; };
    ops['sources.fetchText'] = a => { if (a.token !== 'tok1' || held === null){ const e = new Error('expired'); e.code = 'expired'; throw e; }
      const n = cfg.fetch.chunk, text = held.slice(a.offset, a.offset + n), next = a.offset + text.length; return {text, next, done: next >= held.length}; };
  }
  if (cfg.pdf){ // a source from a PDF: the file arrives as base64 pieces, in order; then {meta, text, pages, noText} as the server's pdf.js reader would answer
    let up = null, held = null;
    ops['sources.pdfBegin'] = a => { up = {name: a.name, size: a.size, got: 0, head: ''}; return {upload: 'up1', piece: cfg.pdf.piece || 196608}; };
    ops['sources.pdfPart'] = a => { if (!up || a.upload !== 'up1' || a.offset !== up.got){ const e = new Error('the pieces of the PDF did not arrive in order'); e.code = 'out_of_order'; throw e; }
      const bin = atob(a.data); if (!up.got) up.head = bin.slice(0, 8); up.got += bin.length; return {next: up.got}; };
    ops['sources.pdfCancel'] = a => { const mine = !!up && a.upload === 'up1'; if (mine) up = null; return {ok: mine}; };
    ops['sources.pdfRead'] = a => { const u = up; up = null;
      if (!u || a.upload !== 'up1' || u.got !== u.size){ const e = new Error('the PDF did not arrive whole'); e.code = 'invalid'; throw e; }
      if (/locked/.test(u.name)){ const e = new Error('the PDF is locked with a password: this cannot open it'); e.code = 'needs_password'; throw e; }
      window.__host.pdf = u;
      const t = cfg.pdf.text, n = cfg.pdf.chunk || t.length, first = t.slice(0, n), done = first.length >= t.length; held = done ? null : t;
      ops['sources.fetchText'] = b => { if (b.token !== 'pdf1' || held === null){ const e = new Error('expired'); e.code = 'expired'; throw e; }
        const text = held.slice(b.offset, b.offset + n), next = b.offset + text.length; return {text, next, done: next >= held.length}; };
      return {meta: copy(cfg.pdf.meta), sections: [], chars: t.length, text: first, next: first.length, done, pages: cfg.pdf.pages, noText: cfg.pdf.noText, ...(done ? {} : {token: 'pdf1'})}; };
  }
  const host = {
    invoke: (op, args = {}) => { calls.push([op, copy(args)]);
      if (!ops[op]){ const e = new Error('unsupported op ' + op); e.code = 'unsupported_op'; return Promise.reject(e); }
      try { return Promise.resolve(ops[op](args)); } catch (e) { return Promise.reject(e); } },
    on: (ev, cb) => { (subs[ev] = subs[ev] || []).push(cb); }
  };
  if (cfg.has) host.has = op => !!ops[op];
  window.__rbHost = host;
  window.__host = {docs, rec, calls, emit, get display(){ return display; }, opened: () => calls.filter(c => c[0] === 'links.open').map(c => c[1].url)};
})();
