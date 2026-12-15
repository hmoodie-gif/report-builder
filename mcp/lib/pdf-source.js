// A PDF's text for the Sources register: its words page by page, with <!-- page: N --> on a line of its own where each
// page starts, N being the page number a PDF viewer shows (the first page is 1), so a quote is cited as [citekey, p. N].
// No OCR: a page with no text layer (an image, a scan) is marked <!-- page: N | no text --> and the result names those pages;
// a page the parser could not read is marked <!-- page: N | unreadable --> and named apart from them.
//
// A PDF is hostile input, and the path of one comes from the assistant. The rules, all enforced here:
//   - a path (readPdfFile): an absolute path (or ~/…) on this machine to a regular file whose name ends in .pdf, after
//     links are followed; network (UNC) and device paths, folders and anything else are refused; 50 MB at most; the file
//     must begin with the %PDF signature, and the file that was opened must still be the one the checked name leads to.
//     Nothing but the extracted text ever leaves the file, and the path is not kept;
//   - parsing (pdfToSource) runs pdf.js on a thread of its own (lib/pdf-worker.js), with no fonts handed to a renderer,
//     no fetching and no network, and two clocks kept on this thread: 20 seconds without a page arriving, 45 seconds
//     for the whole file (inside the minute a host allows a tool call). When either runs out the thread is stopped,
//     whatever the parser is doing. The server's own thread never parses, so it keeps answering;
//   - memory: the thread's JavaScript heap is capped (resourceLimits), but a packed stream inflates into buffers outside
//     that heap, which the cap does not count. So while a PDF is being read this thread samples the whole process's
//     memory (resident set size) five times a second against what it was when reading began, and past about 1 GB more
//     (shared by the PDFs being read) every read is stopped with out_of_memory. A sample can be up to 200 ms late, so
//     the peak can pass the budget by what a parser allocates in that time;
//   - 2,000 pages and 8,000,000 characters of text at most; two PDFs at a time;
//   - the title, author and date come from the PDF's own details when it has them: a stranger's words, cleaned to one
//     line and clipped like every source field. Error messages hold only this file's own words.
// pdf.js (pdfjs-dist) is loaded by the worker on the first PDF, never at server start. It needs Node.js 22.13 or later.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import {noMarker, oneLine, proposeKey, isoDate} from './html-text.js';

export const PDF_MAX = 50 * 1024 * 1024, PDF_PAGES_MAX = 2000, PDF_TEXT_MAX = 8000000, PDF_PAGE_MS = 20000, PDF_JOB_MS = 45000, PDF_AT_ONCE = 2;
export const PDF_MEM_MB = 1024, PDF_MEM_TICK_MS = 200;
const NODE_MIN = [22, 13];

export class PdfError extends Error { constructor(code, message){ super(message || code); this.code = code; } }
const fail = (code, message) => new PdfError(code, message);
const mb = n => Math.round(n / 1048576) || 1;

// Tests only: shorter limits (never longer), a parser that never comes back, and a server that behaves as it does on a
// Node.js too old to read PDFs, read from the environment of the server process, never from a tool argument
export function testOptions(env = process.env){
  if (!env.RB_TEST_PDF) return {};
  try {
    const o = JSON.parse(env.RB_TEST_PDF), cut = (v, max) => v > 0 ? Math.min(+v, max) : undefined;
    const out = {jobMs: cut(o.jobMs, PDF_JOB_MS), pageMs: cut(o.pageMs, PDF_PAGE_MS), maxBytes: cut(o.maxBytes, PDF_MAX), maxPages: cut(o.maxPages, PDF_PAGES_MAX), maxChars: cut(o.maxChars, PDF_TEXT_MAX), memMb: cut(o.memMb, PDF_MEM_MB), spin: o.spin === true || undefined, oldNode: o.oldNode === true || undefined};
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
  } catch (e) { return {}; }
}

// pdf.js needs Node.js 22.13 or later. On an older one the server still runs: add_source_from_pdf refuses in plain words
// and the page's Add from a PDF ops are not offered (lib/source-ops.js), so the page draws no button.
export function canReadPdf(opts = {}){
  const [maj, min] = process.versions.node.split('.').map(Number);
  return !opts.oldNode && (maj > NODE_MIN[0] || (maj === NODE_MIN[0] && min >= NODE_MIN[1]));
}

const here = name => fileURLToPath(new URL(name, import.meta.url));
// the worker file: beside this one in the repo and the .mcpb bundle; pdf-worker.mjs beside the one-file server of the ChatGPT plugin
const workerFile = () => [here('./pdf-worker.js'), here('./pdf-worker.mjs')].find(f => fs.existsSync(f));
// pdf.js's character maps: in the package, or carried beside the one-file server
const cmapDir = () => [here('../node_modules/pdfjs-dist/cmaps'), here('../pdfjs/cmaps')].find(f => fs.existsSync(f)) || '';

export const hasSignature = bytes => Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 1024)).includes('%PDF-');

// ---------- a path the assistant gave -> the file's bytes ----------
const isPdfName = p => /\.pdf$/i.test(p);
const isNetworkOrDevice = p => /^[\\/]{2}/.test(p) || /^[\\/](?:dev|proc|sys)(?:[\\/]|$)/i.test(p) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(path.basename(p));
export async function readPdfFile(given, opts = {}){
  const max = opts.maxBytes || PDF_MAX;
  let p = String(given == null ? '' : given).trim();
  if (!p || p.length > 4096 || p.includes('\0')) throw fail('invalid_path', 'give the full path of a PDF file on this computer');
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(p) || /^file:/i.test(p)) throw fail('invalid_path', 'give the file\'s path on this computer, not an address');
  if (p === '~' || /^~[\\/]/.test(p)) p = path.join(os.homedir(), p.slice(1));
  if (isNetworkOrDevice(p)) throw fail('refused_path', 'network and device paths are not read: copy the PDF to this computer first');
  if (!path.isAbsolute(p)) throw fail('invalid_path', 'give the full path of the PDF (from the drive or the root folder), not a relative one');
  if (!isPdfName(p)) throw fail('not_a_pdf', 'only a file whose name ends in .pdf is read');
  let real;
  try { real = await fs.promises.realpath(p); } catch (e) { throw fail('not_found', 'there is no file at that path (or it cannot be reached)'); }
  if (isNetworkOrDevice(real)) throw fail('refused_path', 'network and device paths are not read: copy the PDF to this computer first');
  if (!isPdfName(real)) throw fail('not_a_pdf', 'that path leads to a file whose name does not end in .pdf');
  let fh;
  try {
    fh = await fs.promises.open(real, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0) | (fs.constants.O_NOFOLLOW || 0)); // never waits on a pipe, never follows a link put there since
    const st = await fh.stat({bigint: true}); // the file that was opened, not the name that was checked
    if (!st.isFile()) throw fail('refused_path', 'that path is not a regular file');
    // the name was checked before the file was opened: the opened file must still be the one that name leads to
    const now = await fs.promises.realpath(real).then(r => r === real ? fs.promises.stat(real, {bigint: true}) : null, () => null);
    if (!now || now.ino !== st.ino || now.dev !== st.dev) throw fail('refused_path', 'that file changed while it was being opened: try again');
    const size = Number(st.size);
    if (size > max) throw fail('too_large', `the PDF is over ${mb(max)} MB`);
    if (size < 8) throw fail('not_a_pdf', 'that file is not a PDF (it is nearly empty)');
    const buf = Buffer.alloc(size);
    let got = 0;
    while (got < buf.length){
      const {bytesRead} = await fh.read(buf, got, buf.length - got, got); if (!bytesRead) break; got += bytesRead;
      if (got >= 1024 || got === buf.length){ if (!hasSignature(buf.subarray(0, got))) throw fail('not_a_pdf', 'that file is not a PDF (it does not start with the PDF signature)'); }
    }
    return {bytes: buf.subarray(0, got), name: path.basename(real)};
  } catch (e) {
    if (e instanceof PdfError) throw e;
    throw fail('not_found', e && e.code === 'ENOENT' ? 'there is no file at that path (or it cannot be reached)' : 'that file could not be read');
  } finally { if (fh) await fh.close().catch(() => {}); }
}

// ---------- the PDF's own details, cleaned ----------
const CTRL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g;
const field = (v, n) => oneLine(String(v || '').slice(0, 4000).replace(CTRL, ' ')).replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// D:20261104093000+10'00' -> 2026-11-04
export function pdfDate(v){
  const m = /^\s*(?:D:)?(\d{4})(\d{2})?(\d{2})?/.exec(String(v || '')); if (!m) return '';
  const y = +m[1], mo = m[2] ? +m[2] : 0, d = m[3] ? +m[3] : 0;
  if (y < 1900 || y > 2200) return '';
  if (!(mo >= 1 && mo <= 12)) return String(y);
  return isoDate(d >= 1 && d <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`) || String(y);
}
// one page's words as stored: no control characters, nothing that reads as a location marker, lines trimmed, blank lines single
export function pageText(raw){
  const lines = noMarker(String(raw).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')).split('\n'), out = [];
  for (const l of lines){ const t = l.trimEnd(); if (t.trim() ? true : out.length && out[out.length - 1]) out.push(t.trim() ? t : ''); }
  while (out.length && !out[out.length - 1]) out.pop();
  return out.join('\n');
}
// the stored text of a PDF: every page under its marker, in order; a page with no words is marked as having none, and a
// page the parser could not read (bad: its numbers) is marked unreadable, which is not the same thing
export function pagesToText(pages, bad = []){
  const noText = [], unreadable = [], parts = [];
  pages.forEach((raw, i) => {
    const n = i + 1, t = bad.includes(n) ? '' : pageText(raw || '');
    if (t) parts.push(`<!-- page: ${n} -->\n\n${t}\n`);
    else if (bad.includes(n)){ unreadable.push(n); parts.push(`<!-- page: ${n} | unreadable -->\n`); }
    else { noText.push(n); parts.push(`<!-- page: ${n} | no text -->\n`); }
  });
  return {text: parts.join('\n'), noText, unreadable};
}

let running = 0;
export const pdfBusy = () => running >= PDF_AT_ONCE;
export const BUSY_WORDS = 'two PDFs are being read already: try again when one has finished';

// ---------- memory: the whole process's, watched while any PDF is being read ----------
const jobs = new Set(); // the reads under way: {budget (bytes), stop(code)}
let memBase = 0, memTimer = null;
function memCheck(){
  if (!jobs.size) return;
  let budget = Infinity; for (const j of jobs) budget = Math.min(budget, j.budget);
  if (process.memoryUsage.rss() - memBase > budget) for (const j of [...jobs]) j.stop('out_of_memory'); // which read took it cannot be told apart: all are stopped
}
function memWatch(job){
  if (!jobs.size) memBase = process.memoryUsage.rss();
  jobs.add(job);
  if (!memTimer){ memTimer = setInterval(memCheck, PDF_MEM_TICK_MS); memTimer.unref(); }
}
function memUnwatch(job){
  jobs.delete(job);
  if (!jobs.size && memTimer){ clearInterval(memTimer); memTimer = null; }
}

// bytes of a PDF -> {meta: {key, title, publisher, date, url: '', accessed, kind: 'pdf'}, text, sections: [], pages,
// noText: [page numbers], unreadable: [page numbers]}.
// name: the file's name, used as the title when the PDF gives none. opts {jobMs, pageMs, maxBytes, maxPages, maxChars, memMb, spin, oldNode} are for tests (testOptions).
export async function pdfToSource(bytes, {name = '', ...opts} = {}){
  if (!canReadPdf(opts)) throw fail('needs_newer_node', `reading a PDF needs Node.js ${NODE_MIN.join('.')} or later (this is ${process.versions.node}); paste the text instead, or update Node.js`);
  const maxBytes = opts.maxBytes || PDF_MAX, maxPages = opts.maxPages || PDF_PAGES_MAX, maxChars = opts.maxChars || PDF_TEXT_MAX;
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) throw fail('not_a_pdf', 'that is not a PDF');
  if (bytes.length > maxBytes) throw fail('too_large', `the PDF is over ${mb(maxBytes)} MB`);
  if (!hasSignature(bytes)) throw fail('not_a_pdf', 'that file is not a PDF (it does not start with the PDF signature)');
  const file = workerFile(); if (!file) throw fail('unavailable', 'the PDF reader is missing from this install');
  if (pdfBusy()) throw fail('busy', BUSY_WORDS);
  running++;
  try {
    const got = await extract(file, new Uint8Array(bytes), {maxPages, maxChars, jobMs: opts.jobMs || PDF_JOB_MS, pageMs: opts.pageMs || PDF_PAGE_MS, memMb: opts.memMb || PDF_MEM_MB, spin: opts.spin === true});
    const {text, noText, unreadable} = pagesToText(Array.from({length: got.pages}, (_, i) => got.text[i + 1] || ''), got.bad);
    if (unreadable.length && noText.length + unreadable.length === got.pages) throw fail('unreadable', unreadable.length === got.pages ? 'none of the PDF\'s pages could be read (it may be damaged)' : 'the PDF\'s pages either could not be read or have no text layer, so there is no text to keep');
    if (noText.length === got.pages) throw fail('no_text', `none of the PDF's ${got.pages} page${got.pages === 1 ? ' has' : 's have'} a text layer (a scan or images): there is no OCR here, so there is no text to keep`);
    if (text.length > maxChars) throw fail('too_long', 'the PDF\'s text is too long to store as one source');
    const title = field(got.info.Title, 400) || field(String(name).replace(/\.pdf$/i, '').replace(/[_]+/g, ' '), 400) || 'Untitled PDF';
    const publisher = field(got.info.Author, 200), date = pdfDate(got.info.CreationDate) || pdfDate(got.info.ModDate);
    return {meta: {key: proposeKey({publisher, host: '', title, date}), title, publisher, date, url: '', accessed: new Date().toISOString().slice(0, 10), kind: 'pdf'},
      text, sections: [], pages: got.pages, noText, unreadable};
  } finally { running--; }
}

const WORDS = {
  needs_password: 'the PDF is locked with a password: this cannot open it',
  not_a_pdf: 'that file could not be read as a PDF (it may be damaged or cut short)',
  unreadable: 'the PDF could not be read (it may be damaged)',
  no_pages: 'the PDF has no pages',
  too_long: 'the PDF\'s text is too long to store as one source',
  out_of_memory: 'reading the PDF took more memory than is allowed, so reading was stopped',
  timeout: 'the PDF took too long to read, so reading was stopped'
};

// the worker, and the two clocks; settles once, and the worker is always stopped before the answer goes back
function extract(file, data, {maxPages, maxChars, jobMs, pageMs, memMb, spin}){
  return new Promise((resolve, reject) => {
    const out = {pages: 0, info: {}, text: [], bad: []};
    let done = false, pageTimer = null;
    const job = {budget: memMb * 1048576, stop: code => failed(code)};
    const worker = new Worker(file, {workerData: {data, maxPages, maxChars, cmaps: cmapDir(), spin}, transferList: [data.buffer], stdout: true, stderr: true, // what pdf.js prints never reaches the server's own output
      resourceLimits: {maxOldGenerationSizeMb: 1024, maxYoungGenerationSizeMb: 64, stackSizeMb: 4}, env: {}, execArgv: []});
    worker.stdout.resume(); worker.stderr.resume();
    memWatch(job); // the thread has not run yet: what it takes counts from here
    const end = (err, value) => {
      if (done) return; done = true; clearTimeout(jobTimer); clearTimeout(pageTimer); memUnwatch(job);
      worker.terminate().catch(() => {}).then(() => err ? reject(err) : resolve(value));
    };
    const failed = code => end(fail(code, code === 'too_many_pages' ? `the PDF has more than ${maxPages.toLocaleString('en')} pages` : WORDS[code] || WORDS.unreadable));
    const jobTimer = setTimeout(() => failed('timeout'), jobMs);
    const tick = () => { clearTimeout(pageTimer); pageTimer = setTimeout(() => failed('timeout'), pageMs); };
    tick();
    worker.on('message', m => {
      if (done || !m || typeof m !== 'object') return;
      tick();
      if (m.t === 'open'){ out.pages = Number.isInteger(m.pages) && m.pages > 0 ? m.pages : 0; out.info = m.info && typeof m.info === 'object' ? m.info : {}; }
      else if (m.t === 'page'){ if (Number.isInteger(m.n) && m.n >= 1 && m.n <= maxPages && typeof m.text === 'string'){ out.text[m.n] = m.text; if (m.bad === true) out.bad.push(m.n); } }
      else if (m.t === 'fail') failed(/^[a-z_]{1,40}$/.test(String(m.code)) ? String(m.code) : 'unreadable');
      else if (m.t === 'done') out.pages ? end(null, out) : failed('no_pages');
    });
    worker.on('error', e => failed(e && e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'out_of_memory' : 'unreadable'));
    worker.on('exit', () => failed('unreadable'));
  });
}
