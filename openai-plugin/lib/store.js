// A workspace's document store on disk: the same documents the claude.ai artifact database holds
// (meta/drafts, drafts/<id>, meta/framework, canvases/<id>, and for a runtime pack pack/manifest, cards/*, tables/*),
// one JSON file per document under <research item>/builder/store/. Writes are atomic (temp file, then rename).
'use strict';
const fs = require('fs');
const path = require('path');

const SEG = /^[A-Za-z0-9_.~-]{1,128}$/; // ~ for snapshots/<draft>~<n> (engine snapTake)
const MAX_DOC = 256 * 1024; // the same limit as the artifact database

// Windows refuses to replace a file for a moment while something else has it open (a reader, the indexer, antivirus):
// rename then fails with EPERM, EACCES or EBUSY. Try again for up to about a second before giving up, as graceful-fs does.
function replaceFile(tmp, f){
  for (let i = 0; ; i++){
    try { fs.renameSync(tmp, f); return; }
    catch (e){
      if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)){ try { fs.unlinkSync(tmp); } catch (x) {} throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

class StoreError extends Error { constructor(code, message){ super(message || code); this.code = code; } }

function checkPath(p, even = true){
  const segs = String(p || '').split('/');
  if (!segs.length || segs.some(s => !SEG.test(s) || s === '.' || s === '..') || (even && segs.length % 2)) throw new StoreError('invalid_path', `not a document path: ${p}`);
  return segs;
}

class Store {
  constructor(dir){ this.dir = dir; this.listeners = new Set(); this.ownWrites = new Map(); this.watcher = null; }
  file(p){ return path.join(this.dir, ...checkPath(p)) + '.json'; }
  get(p){
    const f = this.file(p);
    try { return {exists: true, data: JSON.parse(fs.readFileSync(f, 'utf8'))}; }
    catch (e) { if (e.code === 'ENOENT') return {exists: false}; throw new StoreError('read_failed', `${p}: ${e.message}`); }
  }
  set(p, data){
    const f = this.file(p), text = JSON.stringify(data, null, 1);
    if (Buffer.byteLength(text) > MAX_DOC) throw new StoreError('too_large', `${p} is over 256 KiB`);
    fs.mkdirSync(path.dirname(f), {recursive: true});
    const tmp = f + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, text, 'utf8'); replaceFile(tmp, f);
    this.ownWrites.set(f, text); this.emit(p);
    return {ok: true};
  }
  update(p, data){ const cur = this.get(p); return this.set(p, {...(cur.exists && cur.data && typeof cur.data === 'object' ? cur.data : {}), ...data}); }
  delete(p){ const f = this.file(p); try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') throw e; } this.ownWrites.delete(f); this.emit(p); return {ok: true}; }
  list(collection, limit = 1000){
    const dir = path.join(this.dir, ...checkPath(collection, false));
    let names = []; try { names = fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort(); } catch (e) { return []; }
    return names.slice(0, limit).map(n => { const id = n.slice(0, -5); try { return {id, data: JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'))}; } catch (e) { return null; } }).filter(Boolean);
  }
  emit(p){ for (const f of this.listeners) try { f(p); } catch (e) {} }
  onChange(f){ this.listeners.add(f); return () => this.listeners.delete(f); }
  // edits made outside the app (a Claude session writing a draft, a git checkout) reach the open page too
  watch(){
    if (this.watcher) return;
    fs.mkdirSync(this.dir, {recursive: true});
    const timers = new Map();
    try {
      this.watcher = fs.watch(this.dir, {recursive: true}, (ev, name) => {
        if (!name || !name.endsWith('.json')) return;
        const f = path.join(this.dir, name), docPath = name.replace(/\\/g, '/').slice(0, -5);
        clearTimeout(timers.get(f));
        timers.set(f, setTimeout(() => {
          let text = null; try { text = fs.readFileSync(f, 'utf8'); } catch (e) {}
          if (text !== null && this.ownWrites.get(f) === text) return; // our own write, already announced
          this.ownWrites.delete(f);
          try { checkPath(docPath); this.emit(docPath); } catch (e) {}
        }, 120));
      });
    } catch (e) { this.watcher = null; }
  }
  close(){ if (this.watcher) this.watcher.close(); this.watcher = null; }
}

module.exports = {replaceFile, Store, StoreError, checkPath, MAX_DOC};
