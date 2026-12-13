// The MCP App bridge: the builder page's third host. The engine (engine/template.html, rbHostClaude) turns
// any window.__rbHost {invoke(op, args), on(event, cb)} into the window.claude.use(name) API the page uses; the desktop
// this file gives one inside an MCP Apps host (Claude Desktop, claude.ai).
//
// How it runs. The server's UI resource is a small shell with this script in it (server.js, shellHtml). The script:
//  1. defines window.__rbHost at once (invoke waits until the report is known and its page is loaded);
//  2. connects to the host with the SDK's App class and learns which report is open from the tool call
//     (ui/notifications/tool-input arguments.report, else the open_report result's structuredContent.report);
//  3. reads that report's built page through the app-only tool rb_page_read, in chunks, and writes it into this same
//     frame with document.open/write/close. The window (and this script's state, the App and window.__rbHost) stays;
//     document.open drops window listeners, so the postMessage listener is put back straight away.
// One fixed UI resource serves every report this way: a tool's resourceUri is fixed when the server lists its tools,
// hosts may fetch and cache the resource before the tool runs, and the pages are large (the OT page is about 7 MB),
// so they travel as app-only tool results in 256 K-character chunks rather than as one resource.
//
// Ops: LOCAL_OPS run here against the host (links, display, context); every other op is an app-only server tool
// (mcp/lib/ops.js) named rb_<op with dots as underscores>, called with {report, ...args}. An op neither offers
// rejects with code 'unsupported_op'.
// Live changes: while the page is visible the bridge polls the app-only db.changes and fires db.change (ticket #34).
import {App, PostMessageTransport, McpUiOpenLinkResultSchema as EmptyResultSchema} from '@modelcontextprotocol/ext-apps'; // {isError?}: the empty result openai/files/open gives too
import {localOps, showImages} from './host-extras.js'; // coach, chat and images (ticket #36)

(() => {
  const app = new App({name: 'Report Builder', version: '0.1.0'}, {availableDisplayModes: ['inline', 'fullscreen']}, {autoResize: true});
  const transport = new PostMessageTransport(window.parent, window.parent);
  const toolName = op => 'rb_' + op.replace(/\./g, '_');
  const listeners = new Map(); // event -> Set(cb)
  const emit = (event, payload) => { for (const cb of [...(listeners.get(event) || [])]) try { cb(payload); } catch (e) { console.error(e); } };
  let report = null, serverOps = new Set(), loading = null, assistant = null;
  // this view's id: the server tags the changes this view makes, so they are not reported back to it (live changes, #34)
  const view = 'v' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const BRIDGE_ONLY = new Set(['page.read', 'db.changes', 'assets.read', 'sampling.available', 'sampling.create']); // server ops the bridge uses itself; the page cannot call them
  let markReady; const ready = new Promise(r => { markReady = r; });

  const err = (code, message) => { const e = new Error(message || code); e.code = code; return e; };
  async function callTool(name, args, options){
    const r = await app.callServerTool({name, arguments: args}, options);
    const sc = r && r.structuredContent;
    if (r && r.isError){ const e = sc && sc.error; throw err(e && e.code || 'tool_error', e && e.message || (r.content && r.content[0] && r.content[0].text) || name + ' failed'); }
    return sc ? sc.value : undefined;
  }

  const ctx = () => app.getHostContext() || {};
  const displayInfo = () => { const c = ctx(); return {mode: c.displayMode || 'inline', available: c.availableDisplayModes || [c.displayMode || 'inline'], theme: c.theme === 'light' ? 'light' : 'dark'}; };
  const LOCAL_OPS = {
    'links.open': async ({url} = {}) => {
      if (!/^https?:\/\//i.test(String(url || ''))) throw err('invalid_url', 'only http(s) links open');
      if (!(app.getHostCapabilities() || {}).openLinks) throw err('unsupported_op', 'this host does not open links');
      const r = await app.openLink({url: String(url)}); if (r && r.isError) throw err('declined', 'the host did not open the link'); return {ok: true};
    },
    'display.get': async () => displayInfo(),
    'display.request': async ({mode} = {}) => { const r = await app.requestDisplayMode({mode}); return {mode: r && r.mode || displayInfo().mode}; },
    'context.update': async ({text} = {}) => {
      if (!(app.getHostCapabilities() || {}).updateModelContext) throw err('unsupported_op', 'this host takes no context updates');
      await app.updateModelContext({content: [{type: 'text', text: String(text || '')}]}); return {ok: true};
    }
  };

  // An export saved in the report's exports/ folder opens for the analyst where the host can open local files (OpenAI MCP
  // Extensions "Opening local files": hostCapabilities.experimental["openai/files"], request openai/files/open, #147).
  // Elsewhere, or if the host declines, the page still says where it was saved.
  async function openSaved(r){
    const files = ((hostCaps().experimental || {})['openai/files']);
    if (!files || !r || typeof r.path !== 'string' || !r.path) return r;
    try { await app.request({method: 'openai/files/open', params: {path: r.path}}, EmptyResultSchema); return {...r, opened: true}; }
    catch (e) { return r; }
  }

  // a host-side op the host may not support: has(op) says no, so the page's use(name) gives null and it does without
  const hostCaps = () => app.getHostCapabilities() || {};
  const LOCAL_NEEDS = {'links.open': () => !!hostCaps().openLinks, 'context.update': () => !!hostCaps().updateModelContext};

  // ticket #36: sample.* (the coach, where the host or the client can sample) and chat.send (ui/message)
  Object.assign(LOCAL_OPS, localOps({app, err, serverOps: () => serverOps, callServer: (op, args, options) => callTool(toolName(op), {...args, report: report.id}, options)}));

  window.__rbHost = {
    async invoke(op, args = {}){
      op = String(op);
      await ready;
      if (LOCAL_OPS[op]) return LOCAL_OPS[op](args || {});
      if (op === 'downloads.save' && serverOps.has(op)) return openSaved(await callTool(toolName(op), {...(args || {}), report: report.id, view}));
      if (!BRIDGE_ONLY.has(op) && serverOps.has(op)) return callTool(toolName(op), {...(args || {}), report: report.id, view});
      throw err('unsupported_op', 'not offered here: ' + op);
    },
    on(event, cb){ if (typeof cb !== 'function') return; if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(cb); },
    has: op => !!report && ((!!LOCAL_OPS[op] && (!LOCAL_NEEDS[op] || LOCAL_NEEDS[op]())) || (!BRIDGE_ONLY.has(op) && serverOps.has(op))),
    get report(){ return report ? {...report} : null; },
    get assistant(){ return assistant; }, // the assistant's name for the page's words (engine AI): ChatGPT in the ChatGPT plugin (#147)
    _emit: emit // events to the page: display.change (host context), db.change (live changes)
  };

  /* ---------- the shell's own screens: a list of reports, or a message ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const shell = html => { const el = document.getElementById('rb-shell'); if (el) el.innerHTML = html; };
  // The report list: shown for report_library (the ChatGPT sidebar, #143) and for open_report without a report. A new
  // standalone report can be started from it when the server has a reports folder (open_report with create).
  function picker(list, note){
    const items = (Array.isArray(list) ? list : []).filter(r => r && typeof r.id === 'string');
    shell(`<h1>Report Builder</h1>${note ? `<p class="err">${esc(note)}</p>` : ''}
      ${items.length ? `<p>Choose a report to open.</p><ul>${items.map(r => `<li><button type="button" data-id="${esc(r.id)}"><span class="t">${esc(r.title || r.id)}</span><span class="b">${esc(r.id)}${r.built === false ? ' · not built yet' : ''}${r.blurb ? ' · ' + esc(r.blurb) : ''}</span></button></li>`).join('')}</ul>`
        : '<p>No reports yet.</p>'}
      <div id="rb-new" class="new" role="group" aria-labelledby="rb-new-l"><label id="rb-new-l" for="rb-new-id">New report</label><input id="rb-new-id" maxlength="40" placeholder="a short id, e.g. ransomware-2026" autocomplete="off" spellcheck="false"><button type="button" class="go">Create and open</button><span class="b">Lowercase letters, digits and hyphens. Saved in your reports folder.</span></div>`);
    for (const b of document.querySelectorAll('#rb-shell button[data-id]')) b.addEventListener('click', () => open(b.getAttribute('data-id')));
    // no <form>: a sandboxed view frame without allow-forms never submits one
    const input = document.getElementById('rb-new-id'), go = document.querySelector('#rb-new .go');
    const make = async () => {
      const id = String(input.value || '').trim();
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)){ picker(list, 'A report id is 1 to 40 lowercase letters, digits or hyphens.'); return; }
      try {
        const r = await app.callServerTool({name: 'open_report', arguments: {report: id, create: true, in_chat: true}});
        const sc = r && r.structuredContent || {};
        if (r && r.isError) throw err(sc.error && sc.error.code || 'create', sc.error && sc.error.message || 'could not make the report');
        lastList = sc.reports || lastList;
        open(id, lastList);
      } catch (e) { picker(list, `Could not make ${id}: ${e && e.message || e}`); }
    };
    if (go) go.addEventListener('click', make);
    if (input) input.addEventListener('keydown', ev => { if (ev.key === 'Enter'){ ev.preventDefault(); make(); } });
  }

  /* ---------- browser storage, per report ----------
     Every standalone report opens on the same base page, so with one storage prefix their local copies would meet in
     a host whose frame keeps localStorage: the page seeds an empty store from its local copy, which would put one
     report's draft into another's folder. The page gets a localStorage that only sees this report's keys. Where the
     frame has no storage at all, nothing changes (the page copes with that itself). */
  function scopeStorage(id){
    let real; try { real = window.localStorage; real.getItem('rb-probe'); } catch (e) { return; }
    const P = 'rb-mcp:' + id + ':';
    const keys = () => { const out = []; for (let i = 0; i < real.length; i++){ const k = real.key(i); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } return out; };
    const scoped = {
      getItem: k => real.getItem(P + k), setItem: (k, v) => real.setItem(P + k, String(v)), removeItem: k => real.removeItem(P + k),
      clear(){ for (const k of keys()) real.removeItem(P + k); }, key: i => keys()[i] ?? null, get length(){ return keys().length; }
    };
    try { Object.defineProperty(window, 'localStorage', {configurable: true, enumerable: true, get: () => scoped}); } catch (e) { console.warn('Report Builder: browser storage is not scoped to the report', e); }
  }

  /* ---------- live changes (F55, ticket #34) ----------
     A host gives the view no way to hear from the server unasked, so while the page is visible the bridge asks the
     app-only op db.changes what changed in the report's store since its cursor (anything but this view's own writes:
     a model-facing tool, a file edit) and fires the page's db.change for each path. It stops while the
     page is hidden (catching up when it shows again) and for good on teardown. */
  const POLL_MS = 1500;
  let cursor = null, pollTimer = null, polling = false, stopped = false;
  const hidden = () => document.visibilityState === 'hidden';
  async function changes(){
    const r = await callTool('rb_db_changes', {report: report.id, view, ...(cursor ? {since: cursor} : {})});
    if (!r || typeof r.cursor !== 'string') return;
    const first = cursor === null; cursor = r.cursor;
    if (!first && Array.isArray(r.changes)) for (const p of r.changes) if (typeof p === 'string') emit('db.change', {path: p});
  }
  function schedule(ms = POLL_MS){
    clearTimeout(pollTimer); pollTimer = null;
    if (!stopped && report && serverOps.has('db.changes') && !hidden()) pollTimer = setTimeout(poll, ms);
  }
  async function poll(){
    pollTimer = null;
    if (stopped || polling || hidden()) return;
    polling = true;
    try { await changes(); } catch (e) { /* the next poll tries again */ }
    finally { polling = false; schedule(); }
  }
  function stopLive(){ stopped = true; clearTimeout(pollTimer); pollTimer = null; }

  /* ---------- loading a report's page ---------- */
  async function load(id){
    shell('<p>Opening the report builder…</p>');
    let html = '', offset = 0, tag, r;
    for (let i = 0; i < 400; i++){
      r = await callTool('rb_page_read', {report: id, offset, ...(tag ? {tag} : {})});
      html += r.chunk; offset = r.next; tag = r.tag;
      if (r.done) break;
      if (r.chunk.length === 0) throw err('page_read', 'the page stopped short');
    }
    report = r.report; serverOps = new Set(r.ops || []); assistant = typeof r.assistant === 'string' ? r.assistant : null;
    if (serverOps.has('db.changes')) try { await changes(); } catch (e) {} // the cursor, before the page reads anything
    scopeStorage(report.id);
    markReady();
    document.open();
    transport.start(); // document.open removed the window's listeners: put the host's message listener back
    document.write(html);
    document.close();
    transport.start();
    try { showImages({doc: document, readAsset: (id, offset) => callTool('rb_assets_read', {report: report.id, id, offset})}); } catch (e) { console.warn('Report Builder: stored images will not show', e); }
    try { app.setupSizeChangedNotifications(); } catch (e) {}
    // document.open dropped any earlier listener, so this one goes on after the page is written
    document.addEventListener('visibilitychange', () => { if (hidden()) schedule(); else schedule(0); });
    schedule();
  }
  function open(id, list){
    if (report || loading) return loading;
    loading = load(id).catch(e => {
      loading = null;
      if (e && e.code === 'not_built') shell(`<h1>Not built yet</h1><p>${esc(e.message)}</p>`);
      else picker(list || lastList, `Could not open ${id}: ${e && e.message || e}`);
    });
    return loading;
  }

  let lastList = null;
  // Opened at once only when asked for in the chat (in_chat): otherwise the result says whether the report opens as its
  // Claude artifact, the master copy (#136), and then the shell shows a link to it instead of a second builder.
  app.ontoolinput = p => { const a = p && p.arguments || {}, id = a.report; if (typeof id === 'string' && id && !a.create && a.in_chat === true) open(id); };
  const ART = /^https:\/\/claude\.ai\/(?:artifact|public\/artifacts)\/[A-Za-z0-9_-]{6,80}(?:[/?#][^\s"'<>`]{0,200})?$/;
  function artifactPanel(r, url){
    shell(`<h1>${esc(r.title || r.id)}</h1><p>This report opens as its Claude artifact, the master copy.</p><p><button type="button" id="rb-art">Open the report</button></p><p class="b">${esc(url)}</p><p id="rb-art-msg" role="status"></p>`);
    const b = document.getElementById('rb-art'), say = t => { const m = document.getElementById('rb-art-msg'); if (m) m.textContent = t; };
    if (b) b.addEventListener('click', async () => {
      try { const res = await app.openLink({url}); if (res && res.isError) say('The link was not opened. Copy it from above.'); }
      catch (e) { say('This host does not open links. Copy it from above.'); }
    });
  }
  app.ontoolresult = res => {
    const sc = res && res.structuredContent || {};
    lastList = sc.reports || lastList;
    if (report) return;
    const id = sc.report && sc.report.id;
    const art = sc.artifact && typeof sc.artifact.url === 'string' && ART.test(sc.artifact.url) ? sc.artifact.url : '';
    if (id && art && !loading){ artifactPanel(sc.report, art); return; }
    if (id){ if (!loading) open(id, lastList); return; }
    if (!loading) picker(lastList, sc.error ? sc.error.message : '');
  };
  app.onhostcontextchanged = c => {
    const out = {}; if (c.displayMode) out.mode = c.displayMode; if (c.theme) out.theme = c.theme === 'light' ? 'light' : 'dark'; if (c.availableDisplayModes) out.available = c.availableDisplayModes;
    if (Object.keys(out).length) emit('display.change', out);
  };
  app.onteardown = async () => { stopLive(); try { if (typeof window.__rbFlush === 'function') await window.__rbFlush(); } catch (e) {} return {}; };

  app.connect(transport).catch(e => {
    console.error('Report Builder: could not connect to the host', e);
    shell('<h1>Report Builder</h1><p class="err">This page runs inside an app that shows MCP Apps, such as Claude or the ChatGPT desktop app. It could not reach the app.</p>');
  });
})();
