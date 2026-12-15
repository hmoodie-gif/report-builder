// The PDF reader's own thread (lib/pdf-source.js starts it; nothing else imports this file). A PDF is hostile input and
// parsing one is CPU-bound, so pdf.js runs here, where the server's own thread is never held up and where the whole job
// can be stopped from outside (worker.terminate) however the parser is spinning. This thread only parses bytes it was
// handed and posts text back: the one kind of file it opens is pdf.js's own character maps, by name, from the folder the
// server names (Cmaps below), and it opens no network address. pdf.js is loaded here, on the first PDF, never at server start.
//
// workerData: {data: Uint8Array (the PDF), maxPages, maxChars, cmaps: folder path or '', spin (tests only)}
// messages:   {t: 'open', pages, info: {Title, Author, CreationDate, ModDate}} once the file is open,
//             {t: 'page', n, text} for each page in order (text '' when the page has no text layer; bad: true with
//             text '' when the page could not be read at all),
//             {t: 'done'} or {t: 'fail', code} last. The words of an error stay here: only a code leaves.
import fs from 'node:fs';
import path from 'node:path';
import {parentPort, workerData} from 'node:worker_threads';
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'; // sets globalThis.pdfjsWorker: pdf.js then parses on this thread and loads no second file
import {getDocument, VerbosityLevel} from 'pdfjs-dist/legacy/build/pdf.min.mjs';

const {data, maxPages, maxChars, cmaps} = workerData;
const post = m => parentPort.postMessage(m);
const str = v => typeof v === 'string' ? v.slice(0, 2000) : '';
const codeOf = e => { const n = String(e && e.name || ''); return n === 'PasswordException' ? 'needs_password' : n === 'InvalidPDFException' || n === 'FormatError' ? 'not_a_pdf' : 'unreadable'; };

// The only data pdf.js may ask for beyond the PDF itself: a packed character map, by its plain name, from the one folder.
// Fonts and decoders for drawing are not needed for text and are never handed over.
class Cmaps {
  async fetch({kind, filename}){
    if (kind !== 'cMapUrl' || !cmaps || !/^[A-Za-z0-9-]{1,60}\.bcmap$/.test(String(filename))) throw new Error('not available');
    return new Uint8Array(await fs.promises.readFile(path.join(cmaps, filename)));
  }
}

let task = null;
try {
  task = getDocument({
    data,
    verbosity: VerbosityLevel.ERRORS,
    BinaryDataFactory: Cmaps,
    cMapPacked: true,                // character maps for older Chinese, Japanese and Korean PDFs: local files only
    disableFontFace: true,           // no font is handed to a rendering engine
    useSystemFonts: false,
    useWorkerFetch: false,           // pdf.js fetches nothing itself
    useWasm: false,                  // image decoders are not needed for text
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    disableWorkerRendering: true,
    enableXfa: false,
    stopAtErrors: false
  });
  const doc = await task.promise;
  const pages = doc.numPages;
  let info = {};
  try { const m = await doc.getMetadata(); const i = m && m.info || {}; info = {Title: str(i.Title), Author: str(i.Author), CreationDate: str(i.CreationDate), ModDate: str(i.ModDate)}; } catch (e) {}
  post({t: 'open', pages, info});
  if (workerData.spin) for (;;); // tests only: a parser that never comes back
  if (!(pages >= 1)) post({t: 'fail', code: 'no_pages'});
  else if (pages > maxPages) post({t: 'fail', code: 'too_many_pages'});
  else {
    let chars = 0, failed = null;
    for (let n = 1; n <= pages && !failed; n++){
      let text = '', bad = false;
      try {
        const page = await doc.getPage(n);
        const tc = await page.getTextContent({includeMarkedContent: false, disableNormalization: false});
        const parts = [];
        for (const it of tc.items){ if (typeof it.str !== 'string') continue; parts.push(it.str); if (it.hasEOL) parts.push('\n'); }
        text = parts.join('');
        page.cleanup();
      } catch (e) { text = ''; bad = true; } // a page that cannot be read is not a page with no text layer: it is named as unreadable
      chars += text.length;
      if (chars > maxChars) failed = 'too_long'; else post(bad ? {t: 'page', n, text, bad} : {t: 'page', n, text});
    }
    post(failed ? {t: 'fail', code: failed} : {t: 'done'});
  }
} catch (e) {
  post({t: 'fail', code: codeOf(e)});
}
try { if (task) await task.destroy(); } catch (e) {}
