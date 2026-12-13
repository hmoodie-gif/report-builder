// The workspace registry (<Research>/builder-packs/workspaces.json, else the older <Research>/tools/report-builder/workspaces.json)
// and what Home shows about each one.
'use strict';
const fs = require('fs');
const path = require('path');
const {spawn} = require('child_process');

const BUILDER = repo => path.join(repo, 'tools', 'report-builder');
// The registry moved to the Research folder's builder-packs/ with the private packs (#74); the old place is read until
// the linked-folder settings land (#63).
function registryFile(repo){
  const now = path.join(repo, 'builder-packs', 'workspaces.json');
  return fs.existsSync(now) ? now : path.join(BUILDER(repo), 'workspaces.json');
}
const hasRegistry = repo => !!repo && fs.existsSync(registryFile(repo));
// A pack's folder, searched as packpaths.py searches: the builder's own packs/, then RB_PACK_DIRS, then <Research>/builder-packs/.
function packDir(repo, pack){
  const roots = [path.join(BUILDER(repo), 'packs'), ...String(process.env.RB_PACK_DIRS || '').split(path.delimiter).map(s => s.trim()).filter(Boolean), path.join(repo, 'builder-packs')];
  for (const r of roots) if (fs.existsSync(path.join(r, pack, 'pack.json'))) return path.join(r, pack);
  return path.join(repo, 'builder-packs', pack);
}

function load(repo){
  const reg = JSON.parse(fs.readFileSync(registryFile(repo), 'utf8'));
  return (reg.workspaces || []).filter(w => w && /^[a-z0-9-]{1,40}$/.test(w.id)).map(w => ({...w, abs: path.join(repo, ...String(w.folder).split('/'))}));
}
// RB_STORE_ROOT (tests only) keeps every workspace's store in a scratch folder instead of the research item
const base = w => process.env.RB_STORE_ROOT ? path.join(process.env.RB_STORE_ROOT, w.id) : path.join(w.abs, 'builder');
const storeDir = w => path.join(base(w), 'store');
const assetDir = w => path.join(base(w), 'assets');
function pageFile(repo, w){
  if (w.kind === 'page') return path.join(w.abs, ...String(w.page).split('/'));
  // a workspace opens the last build that passed its tests (check_all.py) or that Rebuild made; a build in progress never reaches it
  const dist = path.join(packDir(repo, w.pack), 'dist');
  return fs.existsSync(path.join(dist, 'stable.html')) ? path.join(dist, 'stable.html') : path.join(dist, 'report-builder.html');
}
function promote(repo, w){ const dist = path.join(packDir(repo, w.pack), 'dist'); fs.copyFileSync(path.join(dist, 'report-builder.html'), path.join(dist, 'stable.html')); }
function newest(dir, depth = 0){ // newest mtime of the research files (not builder/ itself)
  let t = 0; let names = [];
  try { names = fs.readdirSync(dir, {withFileTypes: true}); } catch (e) { return 0; }
  for (const d of names){
    if (d.name === 'builder' || d.name.startsWith('.') || d.name === 'node_modules') continue;
    const f = path.join(dir, d.name);
    if (d.isDirectory()){ if (depth < 3) t = Math.max(t, newest(f, depth + 1)); }
    else try { t = Math.max(t, fs.statSync(f).mtimeMs); } catch (e) {}
  }
  return t;
}
function info(repo, w){
  const page = pageFile(repo, w);
  let built = null; try { built = fs.statSync(page).mtimeMs; } catch (e) {}
  const out = {id: w.id, title: w.title, folder: w.folder, kind: w.kind, pack: w.pack || null, blurb: w.blurb || '', built: built ? new Date(built).toISOString() : null};
  if (w.kind === 'builder'){
    let drafts = []; try { drafts = JSON.parse(fs.readFileSync(path.join(storeDir(w), 'meta', 'drafts.json'), 'utf8')).drafts || []; } catch (e) {}
    out.drafts = drafts.filter(d => !d.archived).map(d => d.name).slice(0, 6);
    out.archived = drafts.filter(d => d.archived).length;
    let cards = null; try { cards = JSON.parse(fs.readFileSync(path.join(packDir(repo, w.pack), 'dist', 'pack-data.json'), 'utf8')).cards.length; } catch (e) {}
    out.cards = cards;
    let edited = 0; try { edited = newest(storeDir(w)); } catch (e) {}
    out.edited = edited ? new Date(edited).toISOString() : null;
    out.stale = !!(built && newest(w.abs) > built);
    out.packExists = fs.existsSync(path.join(packDir(repo, w.pack), 'pack.json'));
  }
  out.status = !built ? 'not built' : out.stale ? 'stale' : 'ready';
  return out;
}
function rebuild(repo, w, fontsDir, onLine){
  return new Promise(resolve => {
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const p = spawn(py, ['-I', path.join(BUILDER(repo), 'build.py'), w.pack, fontsDir || ''], {cwd: repo, windowsHide: true, env: {...process.env, PYTHONUTF8: '1', RB_RESEARCH: repo}});
    let log = '';
    const take = d => { const s = d.toString('utf8'); log += s; if (onLine) onLine(s); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('error', e => resolve({ok: false, log: e.message}));
    p.on('close', code => resolve({ok: code === 0, log: log.slice(-4000)}));
  });
}

module.exports = {load, info, rebuild, promote, storeDir, assetDir, pageFile, packDir, registryFile, hasRegistry, BUILDER};
