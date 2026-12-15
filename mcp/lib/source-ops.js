// App-only ops for the page's "Add from a URL" and "Add from a PDF" buttons in the Sources view. Imported into OPS by ops.js; same shape:
// {describe, input, run(ctx, args)}.
//
//  sources.fetchUrl   fetches one web page (lib/fetch-source.js holds the rules: public http(s) addresses only, no cookies,
//                     10 MB, 20 seconds) and gives the page what it found: {meta: {key, title, publisher, date, url, accessed,
//                     kind}, sections, chars, text, next, done, token}. meta.key is a proposed citekey. Nothing is written:
//                     the page shows the form, the analyst checks it and saves through the page's own Sources code.
//  sources.fetchText  the rest of a long text, {token, offset} -> {text, next, done}: hosts may cap a tool result, so the
//                     text travels in pieces, as the page itself does. A reader of another kind of source can hand its
//                     text over the same way (handOver).
//  sources.pdfBegin   the page is about to send a PDF the analyst picked: {name, size} -> {upload, piece}. Nothing is read yet.
//  sources.pdfPart    one piece of it, in order: {upload, offset, data (base64, at most `piece` bytes)} -> {next}.
//  sources.pdfRead    every piece is here: {upload} -> what sources.fetchUrl gives, with meta.kind "pdf", pages, noText
//                     (the numbers of the pages with no text layer) and unreadable (those the parser could not read).
//                     lib/pdf-source.js holds the rules (50 MB, a thread of its own, time, page and memory limits).
//  sources.pdfCancel  the analyst closed the form while the file was going over: {upload} -> {ok}. The bytes are let go.
//                     The bytes are held in memory only until they are read, cancelled, or ten minutes have passed with
//                     no piece arriving; one upload for a report (a new one replaces it) and two in all (a third is
//                     refused as busy, never at the cost of one under way). The file is never written to disk and its
//                     name is used only as the title when the PDF gives none.
//                     The four PDF ops are offered only where this Node.js can read a PDF (22.13 or later): on an older
//                     one the page finds no sources.pdfBegin and draws no Add from a PDF button.
// The page fetches only when the analyst presses the button. The text is evidence from a stranger's page: the page shows
// it as text and never as markup.
import crypto from 'node:crypto';
import {z} from 'zod';
import {fetchSource, testOptions} from './fetch-source.js';
import {pdfToSource, hasSignature, canReadPdf, pdfBusy, BUSY_WORDS, testOptions as pdfTestOptions, PDF_MAX} from './pdf-source.js';

const CHUNK = 200000, KEEP = 4, KEEP_MS = 10 * 60 * 1000;
const held = new Map(); // token -> {text, at}: texts still being handed over
const fail = (code, message) => { const e = new Error(message || code); e.code = code; return e; };

// {meta, text, sections} from a reader -> the first piece, and a token for the rest when there is more
export function handOver(got){
  const text = got.text, first = text.slice(0, CHUNK), done = first.length >= text.length;
  const out = {meta: got.meta, sections: got.sections.slice(0, 500), chars: text.length, text: first, next: first.length, done,
    ...(Number.isInteger(got.pages) ? {pages: got.pages, noText: got.noText.slice(0, 2000), unreadable: (got.unreadable || []).slice(0, 2000)} : {})};
  if (done) return out;
  const now = Date.now();
  for (const [k, v] of held) if (now - v.at > KEEP_MS) held.delete(k);
  while (held.size >= KEEP) held.delete(held.keys().next().value);
  const token = crypto.randomBytes(12).toString('hex');
  held.set(token, {text, at: now});
  return {...out, token};
}
function more(token, offset){
  const h = held.get(String(token));
  if (!h || Date.now() - h.at > KEEP_MS){ held.delete(String(token)); throw fail('expired', 'that text is no longer held: fetch the page again'); }
  const text = h.text.slice(offset, offset + CHUNK), next = offset + text.length, done = next >= h.text.length;
  if (done) held.delete(String(token));
  return {text, next, done};
}

// ---------- a PDF sent by the page, in pieces ----------
export const PDF_PIECE = 192 * 1024; // bytes per piece: about 256 KB as base64, under what hosts allow a tool call to carry
const UPLOADS = 2;
const uploads = new Map(); // upload -> {report, name, size, parts: [Buffer], got, at}
let sweeper = null; // runs only while an upload is held, and never keeps the server alive
const forget = id => { uploads.delete(String(id)); if (!uploads.size && sweeper){ clearInterval(sweeper); sweeper = null; } };
export function sweep(keepMs = KEEP_MS){ const now = Date.now(); for (const [k, v] of [...uploads]) if (now - v.at > keepMs) forget(k); }
export const heldUploads = () => uploads.size;
function pdfBegin(ctx, {name, size}){
  const max = pdfTestOptions().maxBytes || PDF_MAX;
  if (size > max) throw fail('too_large', `the PDF is over ${Math.round(max / 1048576) || 1} MB`);
  if (size < 8) throw fail('not_a_pdf', 'that file is not a PDF (it is nearly empty)');
  sweep();
  for (const [k, v] of [...uploads]) if (v.report === ctx.report.id) forget(k); // one at a time for a report: the page has let the earlier one go
  if (uploads.size >= UPLOADS) throw fail('busy', 'two PDFs are being sent already: try again when one has finished');
  const upload = crypto.randomBytes(12).toString('hex');
  uploads.set(upload, {report: ctx.report.id, name: String(name || ''), size, parts: [], got: 0, at: Date.now()});
  if (!sweeper){ sweeper = setInterval(sweep, 60 * 1000); sweeper.unref(); }
  return {upload, piece: PDF_PIECE};
}
function uploadOf(ctx, id){
  sweep();
  const u = uploads.get(String(id));
  if (!u || u.report !== ctx.report.id) throw fail('expired', 'that PDF is no longer held: choose the file again');
  return u;
}
function pdfPart(ctx, {upload, offset, data}){
  const u = uploadOf(ctx, upload), drop = (code, message) => { forget(upload); return fail(code, message); };
  if (offset !== u.got) throw drop('out_of_order', 'the pieces of the PDF did not arrive in order: choose the file again');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4) throw drop('invalid', 'a piece of the PDF did not arrive whole: choose the file again');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > PDF_PIECE || u.got + bytes.length > u.size) throw drop('invalid', 'the PDF is not the size the page said: choose the file again');
  if (!u.got && !hasSignature(bytes)) throw drop('not_a_pdf', 'that file is not a PDF (it does not start with the PDF signature)');
  u.parts.push(bytes); u.got += bytes.length; u.at = Date.now();
  return {next: u.got};
}
async function pdfRead(ctx, {upload}){
  const u = uploadOf(ctx, upload);
  if (u.got === u.size && pdfBusy()){ u.at = Date.now(); throw fail('busy', BUSY_WORDS); } // kept: the page can ask again without sending the file again
  forget(upload); // read once; from here the bytes are let go whatever happens
  if (u.got !== u.size) throw fail('invalid', 'the PDF did not arrive whole: choose the file again');
  return handOver(await pdfToSource(new Uint8Array(Buffer.concat(u.parts)), {name: u.name, ...pdfTestOptions()}));
}
function pdfCancel(ctx, {upload}){
  const u = uploads.get(String(upload)), mine = !!u && u.report === ctx.report.id;
  if (mine) forget(upload);
  return {ok: mine};
}

const PDF_OPS = {
  'sources.pdfBegin': {
    describe: 'Start sending a PDF the analyst picked in the Sources view (Add from a PDF). Reads nothing yet.',
    input: {name: z.string().max(300).optional(), size: z.number().int().min(0)},
    run: (ctx, a) => pdfBegin(ctx, a)
  },
  'sources.pdfPart': {
    describe: 'The next piece of the PDF that sources.pdfBegin began, as base64.',
    input: {upload: z.string().max(64), offset: z.number().int().min(0), data: z.string().max(Math.ceil(PDF_PIECE / 3) * 4)},
    run: (ctx, a) => pdfPart(ctx, a)
  },
  'sources.pdfRead': {
    describe: 'Read the PDF that was sent as a source\'s text, page by page. Writes nothing; the file is not kept.',
    input: {upload: z.string().max(64)},
    run: (ctx, a) => pdfRead(ctx, a)
  },
  'sources.pdfCancel': {
    describe: 'Let go of a PDF that sources.pdfBegin began: the analyst closed the form.',
    input: {upload: z.string().max(64)},
    run: (ctx, a) => pdfCancel(ctx, a)
  }
};

export const SOURCE_OPS = {
  ...(canReadPdf(pdfTestOptions()) ? PDF_OPS : {}),
  'sources.fetchUrl': {
    describe: 'Fetch one public web page as a source\'s text, for the Sources view\'s Add from a URL. Writes nothing.',
    input: {url: z.string().max(2000)},
    run: async (ctx, a) => handOver(await fetchSource(a.url, testOptions()))
  },
  'sources.fetchText': {
    describe: 'The next piece of a long source text that sources.fetchUrl or sources.pdfRead began.',
    input: {token: z.string().max(64), offset: z.number().int().min(0)},
    run: (ctx, a) => more(a.token, a.offset)
  }
};
