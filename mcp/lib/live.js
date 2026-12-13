// Live changes (F55) and crash-recovery copies (F54) for the MCP App: ticket #34. Added to OPS in ops.js.
//
// Live changes. The open page must see store changes it did not make: a model-facing tool writing through this server,
// a Claude session editing the JSON files. A host cannot push to the view on its own, so the bridge
// polls the app-only op db.changes while the page is visible (bridge/bridge.js) and fires the page's db.change for each
// path. Here each report's store has a change feed: every change gets a sequence number, and the cursor the bridge holds
// is "<server run>.<seq>". A change made by a view's own call is tagged with that view's id (asView, set by app.js around
// each op), so the view that wrote it is not told about it again; another view on the same report is.
//
// Recovery copies. The page keeps unsaved edits in browser storage, which an MCP App frame may not have (an opaque
// origin) or may lose. Through recover.get/set/clear the host keeps one copy per key (the pack's storage prefix) in
// <item>/builder/recover/<key>.json: beside the report's store, never inside it, so it is not a document of the report.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {z} from 'zod';
import {createRequire} from 'node:module';
const {replaceFile} = createRequire(import.meta.url)('../../lib/store.js'); // rename that waits out a Windows lock

const RUN = crypto.randomBytes(4).toString('hex'); // a cursor from an earlier run of the server is not comparable
const MAX_LOG = 2000;                              // changes kept per report; a cursor older than that gets every path
const MAX_RECOVER = 4 * 1024 * 1024;               // bytes per recovery copy (the page's bundle is usually a few hundred KB)
const KEY = /^[A-Za-z0-9_.-]{1,128}$/;
const SEG = /^[A-Za-z0-9_.~-]{1,128}$/; // ~ for snapshots/<draft>~<n> and sourcetext/<citekey>~<n>

const err = (code, message) => { const e = new Error(message || code); e.code = code; return e; };

/* ---------- whose call is running: set by app.js around each op (the store calls are synchronous) ---------- */
let currentView = null;
export function asView(view, fn){
  const prev = currentView;
  currentView = typeof view === 'string' && view ? view : null;
  try { return fn(); } finally { currentView = prev; }
}

/* ---------- the change feed of one report's store ---------- */
class Feed {
  constructor(store){
    this.store = store; this.seq = 0; this.log = []; this.known = new Map(); this.stamps = null;
    store.onChange(p => this.note(p, currentView));
    store.watch(); // changes from outside this server (a file edit) as they happen; scan() on each poll as well
  }
  text(p){ try { return fs.readFileSync(this.store.file(p), 'utf8'); } catch (e) { return null; } }
  note(p, by){
    const text = this.text(p);
    if (this.known.has(p) && this.known.get(p) === text) return; // the document is as last logged: an echo (the watcher seeing a write already logged)
    this.known.set(p, text);
    this.log.push({seq: ++this.seq, path: p, by});
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
  }
  // every document path in the store: collection/doc, two levels (the store's documents)
  paths(){
    const out = [];
    const walk = (dir, segs) => {
      let ents = []; try { ents = fs.readdirSync(dir, {withFileTypes: true}); } catch (e) { return; }
      for (const d of ents){
        if (d.isDirectory() && SEG.test(d.name) && segs.length < 3) walk(path.join(dir, d.name), [...segs, d.name]);
        else if (d.isFile() && d.name.endsWith('.json') && segs.length % 2 === 1 && SEG.test(d.name.slice(0, -5))) out.push([...segs, d.name.slice(0, -5)].join('/'));
      }
    };
    walk(this.store.dir, []);
    return out.sort();
  }
  // compare each document's modified time and size with the last poll. The watcher alone is not enough: Node's recursive
  // fs.watch on Linux misses a collection folder made after it started, and a network or synced folder may give no events
  scan(){
    const now = new Map();
    for (const p of this.paths()){ try { const s = fs.statSync(this.store.file(p)); now.set(p, `${s.mtimeMs}-${s.size}`); } catch (e) {} }
    if (this.stamps) for (const p of new Set([...now.keys(), ...this.stamps.keys()])) if (now.get(p) !== this.stamps.get(p)) this.note(p, null);
    this.stamps = now;
  }
  since(cursor, view){
    this.scan(); // what the watcher missed; anything it already logged is the same text again and is not logged twice
    const now = `${RUN}.${this.seq}`;
    const m = /^([0-9a-f]{8})\.(\d{1,15})$/.exec(String(cursor || ''));
    if (!m) return {cursor: now, changes: []}; // the first call: changes start from here
    const n = Number(m[2]);
    const gap = m[1] !== RUN || n > this.seq || (n < this.seq && (!this.log.length || this.log[0].seq > n + 1));
    if (gap) return {cursor: now, changes: this.paths(), gap: true}; // cannot say what changed: every document, the page re-reads the ones it shows
    const out = new Set();
    for (const c of this.log) if (c.seq > n && (!view || c.by !== view)) out.add(c.path);
    return {cursor: now, changes: [...out]};
  }
}
const feeds = new WeakMap(); // store -> Feed
const feedFor = store => { let f = feeds.get(store); if (!f){ f = new Feed(store); feeds.set(store, f); } return f; };

/* ---------- recovery copies ---------- */
function recoverFile(report, key){
  if (typeof key !== 'string' || !KEY.test(key) || key === '.' || key === '..') throw err('invalid_key', 'not a recovery key: ' + String(key).slice(0, 60));
  return path.join(path.dirname(report.storeDir), 'recover', key + '.json'); // <item>/builder/recover/, beside store/
}

const recKey = z.string().max(128).describe('The page\'s storage prefix.');

export const LIVE_OPS = {
  'db.changes': {
    describe: 'Store changes since a cursor, made by anything but this view (the bridge polls it; not an engine op).',
    input: {since: z.string().max(40).optional()},
    run: (ctx, a) => feedFor(ctx.store()).since(a.since, ctx.view)
  },
  'recover.get': {
    describe: 'Read the open report\'s crash-recovery copy under a key (null when there is none).',
    input: {key: recKey},
    run(ctx, {key}){
      const f = recoverFile(ctx.report, key);
      try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
    }
  },
  'recover.set': {
    describe: 'Keep a crash-recovery copy under a key, beside the report\'s store.',
    input: {key: recKey, data: z.any()},
    run(ctx, {key, data}){
      const f = recoverFile(ctx.report, key);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw err('invalid_data', 'a recovery copy is an object');
      const text = JSON.stringify(data);
      if (Buffer.byteLength(text) > MAX_RECOVER) throw err('too_large', `the recovery copy is over ${MAX_RECOVER / 1048576} MiB`);
      fs.mkdirSync(path.dirname(f), {recursive: true});
      const tmp = f + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, text, 'utf8'); replaceFile(tmp, f);
      return {ok: true};
    }
  },
  'recover.clear': {
    describe: 'Drop the crash-recovery copy under a key.',
    input: {key: recKey},
    run(ctx, {key}){
      const f = recoverFile(ctx.report, key);
      try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      return {ok: true};
    }
  }
};
