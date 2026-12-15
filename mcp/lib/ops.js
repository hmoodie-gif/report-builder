// App-only host ops: the one place they are registered. Each op here becomes a tool that only the page can call
// (_meta.ui.visibility ["app"]: the host never lists it to the model), named by toolName(op): 'db.get' -> 'rb_db_get'.
// Every call names the report it is for (`report`, the id the open_report tool gave the page), and the server resolves
// that id against its own list of reports before anything touches the disk, so a call can never reach another folder.
// The page reaches these through the bridge (bridge/bridge.js): window.__rbHost.invoke(op, args).
//
// To add an op: add an entry {describe, input: {zod shape of args}, run(ctx, args)}. ctx = {report, reports, server (the McpServer), store()}.
// run returns the value invoke() resolves to; throw an Error with a .code to reject it.
import fs from 'node:fs';
import {z} from 'zod';
import {LIVE_OPS} from './live.js';
import {EXPORT_OPS} from './ops-export.js'; // exports, images, coach and ATT&CK (ticket #36)
import {SOURCE_OPS} from './source-ops.js'; // a web page fetched for the Sources view's Add from a URL
import {VIEW_OPS} from './card-view.js'; // the inline card view's fallback read (F70, ticket #37)

export const toolName = op => 'rb_' + op.replace(/\./g, '_');

const PAGE_CHUNK = 256 * 1024; // characters per page.read call: under 1 MB even as UTF-8 and JSON-escaped (hosts may cap tool results)
const pages = new Map(); // report id -> {tag, html}: one read of the page file serves all its chunks

const docPath = z.string().max(400).describe('document path, e.g. drafts/main');

export const OPS = {
  // the report's built page, in chunks; the bridge writes it into its frame (not an engine op)
  'page.read': {
    describe: 'Read the open report\'s builder page, in chunks.',
    input: {offset: z.number().int().min(0).default(0), tag: z.string().max(80).optional()},
    run(ctx, {offset = 0, tag}){
      const r = ctx.report;
      if (!r.built) { const e = new Error(`${r.title} is not built yet (python build.py ${r.pack})`); e.code = 'not_built'; throw e; }
      let hit = pages.get(r.id);
      const st = fs.statSync(r.page), now = `${st.mtimeMs}-${st.size}`;
      if (offset === 0 || !hit || hit.tag !== now){
        if (offset > 0 && tag && tag !== now){ const e = new Error('the page was rebuilt while it loaded'); e.code = 'page_changed'; throw e; }
        hit = {tag: now, html: fs.readFileSync(r.page, 'utf8')}; pages.set(r.id, hit);
      }
      const chunk = hit.html.slice(offset, offset + PAGE_CHUNK), next = offset + chunk.length;
      return {chunk, next, total: hit.html.length, done: next >= hit.html.length, tag: hit.tag, report: {id: r.id, title: r.title, kind: r.kind, pack: r.pack}, ops: Object.keys(OPS),
        ...(ctx.reports.cfg && ctx.reports.cfg.host === 'openai' ? {assistant: 'ChatGPT'} : {})}; // the page's words name the assistant (#147)
    }
  },
  'db.get': {describe: 'Read one document of the open report\'s store.', input: {path: docPath}, run: (ctx, a) => ctx.store().get(a.path)},
  'db.set': {describe: 'Write one document.', input: {path: docPath, data: z.any()}, run: (ctx, a) => ctx.store().set(a.path, a.data)},
  'db.update': {describe: 'Merge fields into one document.', input: {path: docPath, data: z.record(z.string(), z.any())}, run: (ctx, a) => ctx.store().update(a.path, a.data)},
  'db.delete': {describe: 'Delete one document.', input: {path: docPath}, run: (ctx, a) => ctx.store().delete(a.path)},
  'db.list': {describe: 'List a collection\'s documents.', input: {collection: z.string().max(400), limit: z.number().int().min(1).max(5000).optional()},
    run: (ctx, a) => ctx.store().list(a.collection, a.limit || 1000)},
  ...EXPORT_OPS
};

// live changes (db.changes) and crash-recovery copies (recover.*): ticket #34, lib/live.js
Object.assign(OPS, LIVE_OPS);
// the inline card and section view (view.item): F70, ticket #37, lib/card-view.js
Object.assign(OPS, VIEW_OPS);
// the Sources view's Add from a URL (sources.fetchUrl, sources.fetchText): lib/source-ops.js
Object.assign(OPS, SOURCE_OPS);
