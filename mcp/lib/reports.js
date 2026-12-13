// What the MCP App can open, and where each report keeps its files. Two sources, either or both:
//  - a Research folder: every builder workspace in builder-packs/workspaces.json (read with
//    lib/workspaces.js), served as its built page, its drafts in <research item>/builder/store/
//  - a reports folder: standalone reports on the base template, one subfolder per report, drafts in <report>/builder/store/
//  - bundled examples (ChatGPT plugin only, #142): <builder>/examples/<id>/ holds example.json ({title, blurb}), a built
//    page (report-builder.html, its cards baked in) and seed-store/ (the plan and draft). Kept in the reports folder like
//    a standalone report, <reports>/<id>/builder/store/, seeded once from seed-store/ when that store is first opened.
//    The repo and the .mcpb have no examples/ folder, so Claude lists none.
// A report's drafts are the same files in every host (lib/store.js).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const W = require('../../lib/workspaces.js');
const {Store} = require('../../lib/store.js');

export const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export class ReportError extends Error { constructor(code, message){ super(message || code); this.code = code; } }

// The base template's built page (python build.py base): the page every standalone report opens on.
export function basePage(builderDir){
  const dist = path.join(builderDir, 'packs', 'base', 'dist');
  const stable = path.join(dist, 'stable.html');
  return fs.existsSync(stable) ? stable : path.join(dist, 'report-builder.html');
}

// the bundled examples under <builder>/examples/, each with its example.json, built page and seed store
export function examples(builderDir){
  const root = path.join(builderDir, 'examples');
  let names = [];
  try { names = fs.readdirSync(root, {withFileTypes: true}).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch (e) { return []; }
  const out = [];
  for (const id of names){
    if (!ID.test(id)) continue;
    const dir = path.join(root, id);
    let meta;
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'example.json'), 'utf8')); } catch (e) { continue; }
    out.push({id, title: String(meta.title || id), blurb: String(meta.blurb || ''), pack: String(meta.pack || id),
      page: path.join(dir, 'report-builder.html'), seedDir: path.join(dir, 'seed-store')});
  }
  return out;
}

// an example's first open: copy its plan and draft into its own store; a store that holds anything is never touched
function seed(r){
  const has = fs.existsSync(r.storeDir) && fs.readdirSync(r.storeDir, {recursive: true}).some(f => String(f).endsWith('.json'));
  if (has || !fs.existsSync(r.seedDir)) return;
  fs.mkdirSync(r.storeDir, {recursive: true});
  fs.cpSync(r.seedDir, r.storeDir, {recursive: true, force: false, errorOnExist: false, filter: src => fs.statSync(src).isDirectory() || src.endsWith('.json')});
}

export class Reports {
  // cfg: {research, reports, builder} as resolved by config.js (absolute paths or null)
  constructor(cfg){ this.cfg = cfg; this.stores = new Map(); }

  list(){
    const out = [], seen = new Set();
    if (this.cfg.research){
      let ws = [];
      try { ws = W.load(this.cfg.research); } catch (e) { ws = []; }
      for (const w of ws){
        if (w.kind !== 'builder' || !ID.test(w.id)) continue; // plain page workspaces are desktop-only for now
        seen.add(w.id);
        out.push({id: w.id, title: String(w.title || w.id), kind: 'workspace', pack: w.pack, blurb: String(w.blurb || ''),
          page: W.pageFile(this.cfg.research, w), storeDir: W.storeDir(w),
          assetDir: W.assetDir(w), exportDir: path.join(w.abs, 'exports')});
      }
    }
    if (this.cfg.reports) for (const ex of examples(this.cfg.builder)){
      if (seen.has(ex.id)) continue;
      seen.add(ex.id);
      out.push({id: ex.id, title: ex.title, kind: 'example', pack: ex.pack, blurb: ex.blurb, page: ex.page, seedDir: ex.seedDir,
        storeDir: path.join(this.cfg.reports, ex.id, 'builder', 'store'),
        assetDir: path.join(this.cfg.reports, ex.id, 'builder', 'assets'), exportDir: path.join(this.cfg.reports, ex.id, 'exports')});
    }
    if (this.cfg.reports){
      let names = [];
      try { names = fs.readdirSync(this.cfg.reports, {withFileTypes: true}).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch (e) { names = []; }
      for (const id of names){
        if (!ID.test(id) || seen.has(id)) continue; // a workspace keeps its id; a clashing report folder is left out
        out.push({id, title: id, kind: 'standalone', pack: 'base', blurb: 'Standalone report on the base template.',
          page: basePage(this.cfg.builder), storeDir: path.join(this.cfg.reports, id, 'builder', 'store'),
          assetDir: path.join(this.cfg.reports, id, 'builder', 'assets'), exportDir: path.join(this.cfg.reports, id, 'exports')});
      }
    }
    for (const r of out) r.built = fs.existsSync(r.page);
    return out;
  }

  get(id){
    if (typeof id !== 'string' || !ID.test(id)) throw new ReportError('invalid_report', `not a report id: ${String(id).slice(0, 60)}`);
    const r = this.list().find(x => x.id === id);
    if (!r) throw new ReportError('unknown_report', `no report called ${id}`);
    return r;
  }

  // a new standalone report: an empty folder in the reports folder
  create(id){
    if (!this.cfg.reports) throw new ReportError('no_reports_folder', 'no reports folder is set, so a new report cannot be made');
    if (typeof id !== 'string' || !ID.test(id)) throw new ReportError('invalid_report', 'a report id is 1 to 40 lowercase letters, digits or hyphens');
    if (this.list().some(x => x.id === id)) return this.get(id);
    fs.mkdirSync(path.join(this.cfg.reports, id, 'builder', 'store'), {recursive: true});
    return this.get(id);
  }

  store(id){
    const r = this.get(id);
    let s = this.stores.get(r.storeDir);
    if (!s){ if (r.kind === 'example') seed(r); s = new Store(r.storeDir); this.stores.set(r.storeDir, s); }
    return s;
  }

  close(){ for (const s of this.stores.values()) s.close(); this.stores.clear(); }
}
