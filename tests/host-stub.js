/* A stand-in host frame for the page: window.__rbHost {invoke(op, args), on(event, cb)}, as the MCP App bridge gives it.
   The page turns it into window.claude.use(name) (engine/template.html, rbHostClaude). Run by run_runtime.py with tests/host.js.
   window.__HOST__ picks what this host offers: {display: {mode, available, theme}, links: true, context: true, recover: {<key>: data} | true, has: true}.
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
