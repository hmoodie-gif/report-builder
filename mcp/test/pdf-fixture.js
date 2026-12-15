// Fixture PDFs for the tests, written by hand (no PDF library): makePdf(pages, opts) -> Buffer.
//   pages: one entry per page: an array of lines of text, a string (one line), null (a page that holds only an image: no
//          text layer), {stream: Buffer|string} for a page whose content stream is given as it is, {packed: Buffer} for
//          one whose content stream is already deflated (bomb() below makes a small one that inflates to a great deal),
//          or {object: string} for a page object written as given (a broken page).
//   opts:  {title, author, created ('D:YYYYMMDD…'), count (the page count the file declares, whatever it holds), deflate (pack the content streams)}
// Text is Helvetica, in WinAnsi: keep fixture words to plain ASCII.
import zlib from 'node:zlib';

const esc = s => String(s).replace(/[\\()]/g, c => '\\' + c);
export function makePdf(pages, opts = {}){
  const objs = []; // objs[i] is object i + 1
  const add = body => { objs.push(body); return objs.length; };
  const stream = (dict, data) => { const b = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'latin1'); const d = opts.deflate ? zlib.deflateSync(b) : b;
    return Buffer.concat([Buffer.from(`<< ${dict}${opts.deflate ? ' /Filter /FlateDecode' : ''} /Length ${d.length} >>\nstream\n`, 'latin1'), d, Buffer.from('\nendstream', 'latin1')]); };
  const catalog = add(null), pagesId = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const image = add(Buffer.concat([Buffer.from('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n', 'latin1'), Buffer.from([0x80]), Buffer.from('\nendstream', 'latin1')]));
  const kids = [];
  for (const p of pages){
    let content;
    if (p && p.object !== undefined){ kids.push(add(String(p.object))); continue; }
    if (p && Buffer.isBuffer(p.packed)){
      const c = add(Buffer.concat([Buffer.from(`<< /Filter /FlateDecode /Length ${p.packed.length} >>\nstream\n`, 'latin1'), p.packed, Buffer.from('\nendstream', 'latin1')]));
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`));
      continue;
    }
    if (p && typeof p === 'object' && !Array.isArray(p)) content = p.stream;
    else if (p == null) content = 'q 200 0 0 200 100 500 cm /Im1 Do Q';
    else content = 'BT /F1 12 Tf 72 720 Td 14 TL ' + [].concat(p).map(l => `(${esc(l)}) Tj T*`).join(' ') + ' ET';
    const c = add(stream('', content));
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> /XObject << /Im1 ${image} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${opts.count ?? kids.length} >>`;
  const meta = [['Title', opts.title], ['Author', opts.author], ['CreationDate', opts.created]].filter(([, v]) => v !== undefined);
  const info = meta.length ? add(`<< ${meta.map(([k, v]) => `/${k} (${esc(v)})`).join(' ')} >>`) : 0;
  const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')], offs = [];
  let at = parts[0].length;
  objs.forEach((body, i) => {
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'), Buffer.from('\nendobj\n', 'latin1')]);
    offs.push(at); at += b.length; parts.push(b);
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R${info ? ` /Info ${info} 0 R` : ''} >>\nstartxref\n${at}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

// a deflated stream of `mb` megabytes of spaces (about a thousandth of that packed), made a megabyte at a time
export function bomb(mb){
  return new Promise((resolve, reject) => {
    const z = zlib.createDeflate({level: 1}), out = [], piece = Buffer.alloc(1 << 20, 0x20);
    let left = mb;
    z.on('data', c => out.push(c)); z.on('error', reject); z.on('end', () => resolve(Buffer.concat(out)));
    const more = () => { while (left > 0){ left--; if (!z.write(piece)){ z.once('drain', more); return; } } z.end(); };
    more();
  });
}
