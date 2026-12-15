// The indicator recogniser and the defang rule: one copy, for the page and for Node. It finds indicators in text (an IP
// address, a domain, a URL, an email address, a file hash), says which are written live, and gives the defanged form, so
// nothing in a card or an export can be clicked or resolved by accident. Shared like quote-match.js: build.py inlines this
// file into engine/template.html (the /*__DEFANG__*/ placeholder) and mcp/ requires it from here. Plain JavaScript, no DOM,
// no I/O. It never edits a card, a quote or a draft: every function returns new text or a list of findings.
//
// INTERFACE
//   find(text)              -> [{type, value, live, defanged, key, index}]  every indicator, in order, live or defanged
//   scan(text)              -> [{kind, value, defanged, index}]             only what needs fixing: the live ones, and defangs gone wrong
//   defangText(text, keep)  -> text with every live indicator written defanged; keep(finding) true leaves one as written
//   defang(value, type)     -> the defanged form of one live value
//   refang(value)           -> the live form of a defanged value (hxxp -> http, [.] -> ., [@] -> @, [:] -> :)
//   has(text)               -> false when the text cannot hold an indicator (a cheap test before find)
//   TYPES                   the type names with their labels: {url: 'URL', ipv4: 'IPv4 address', ...}
//
// What is recognised (type), written live or defanged:
//   url      any scheme and "://" and a host (http, https, ftp, ldap, tcp, wss, smb, sftp ...; a scheme is 2 to 16 characters);
//            defanged: hxxp://, hxxps://, fxp://, "[://]", or a host with [.]. A bracket that closes one opened inside the
//            address is part of it (https://example.org/wiki/A_(b)); one that closes a bracket round it is not.
//   email    name@host.tld; defanged: name[@]host[.]tld ("[at]" is read too)
//   ipv4     four numbers 0-255 joined by dots; live when every dot is live (198.51.100.7), defanged when any is [.]
//   ipv6     a full address (eight groups), a short form with one "::" and at least one digit (2001:db8::1, fe80::1, ::1), or
//            one ending in an IPv4 address (::ffff:192.0.2.1); defanged with [:]
//   domain   labels joined by dots ending in a known top-level domain (example.com, nip.io); live when its last dot is live.
//            A label may hold Latin, Greek and Cyrillic letters outside ASCII (an IDN name is read whole).
//   md5, sha1, sha256   32, 40 or 64 hexadecimal characters, exactly, with at least one digit and one letter. A hash cannot
//            be followed or resolved, so it is never live and is never changed. A stored image's id (/_blob/<id>) is not one.
// "[dot]" and "(.)" are read as defanged dots. key is the live form in lower case (a URL keeps the case of its path): the
// same indicator written live and defanged has one key. An underscore at the edge of an indicator (_evil.example.com_,
// c2_198.51.100.7) is a boundary, as is a star after a URL; an underscore inside a name (my_host.example.com) is not.
//
// WHAT IS A DOMAIN, AND WHAT IS NOT. The rule is cautious on purpose: in running prose a name that might be a file, a class
// or the end of a sentence is left alone, because a mangled word in a published report is worse than an indicator the
// analyst has to defang by hand.
//   The top-level domains: the generic ones in GTLD below (those seen in reporting, and .onion), a punycode ending (xn--...)
//   and the country codes in CCTLD: the two-letter codes of ISO 3166-1 that are delegated as top-level domains, with the
//   four that are not ISO codes (ac, eu, su, uk). Any other two letters are not a country: key4.db, backup.tar.gz,
//   jquery.min.js and index.d.ts are file names. A name ending in anything else (report.pdf, payload.exe) is not a domain.
//   FILE_TLD: endings that are far more often a file than a host, some of them country codes too (so, cc, py, rs, md, sh, ps,
//   pl, do, ml, pm, mk, tf, with gz, db, js, ts, ko, go, rb, cs, vb, hs listed for the record). A name ending in one is a file
//   however many parts it has (lib.so, main.cc, run.do, my.backup.sh), unless it starts with "www." or its second-level label
//   is one of SLD (evil.com.pl, bad.co.rs).
//   FILE2_TLD: zip, mov, ai, app, page, link. A two-part name ending in one is a file or an app (payload.zip, notes.ai,
//   setup.app) unless a path or a port follows it (evil.ai/gate.php); three parts or more is a host (cdn.evil.ai).
//   A class or a package is not a host: an ending written with a capital while the name has lower-case letters (System.IO,
//   System.Net), a name that starts like a package (java.net, javax.*, android.*, system.*, or com., org., net., io. with
//   three parts or more: com.example.app, org.apache.commons.io), and the product names in ALLOW.
//   Two sentences with no space are not a host: the same capital rule ("the PLC.It then", "Ukraine.In 2015"), and a two-part
//   name of plain letters whose ending is one of the two-letter words in WORD2 with a space and a lower-case word after it
//   ("shut down.it was"). "srv01.it was" and "bad.it." are still hosts.
//   Whatever the rule above says, a name is an indicator when someone has defanged it (evil[.]pl), and inside a URL or an
//   email address any host counts (https://evil.pl/a).
// Not recognised either: a dotted number after a section, table or figure word or a version word (§4.2.1.3, section 1.2.3.4,
// Table 3.1.2.1, Fig. 2.1.1.1, v1.2.3.4, "version 1.2.3.4", "build 10.0.0.1", "kernel 5.10.0.1") or with a part over 255;
// three parts like 4.8.1; abbreviations (e.g., i.e., U.S.); times and ratios (12:30:45); a MAC address; hex words round a
// "::" with no digit (add::, a::b).
// scan also reports kind 'malformed': a defang that went wrong, a bracket holding a dot and a digit, as in
// 38[.]33[.1]37[.]165. find leaves those out until they are fixed.
// A half-defanged name is reported for its live part: 179.43.175.22.nip[.]io gives the live address 179.43.175.22.
// The defanged form defangs the last dot (198.51.100[.]7, example[.]com), the scheme (hxxps://example[.]com/path; a scheme
// other than http, https and ftp keeps its name and its "://" is written "[://]": ldap[://]evil.example[.]com), the @ of an
// address (name[@]example[.]com) and every colon of an IPv6 address (2001[:]db8[:][:]1).
//
// Every pattern here does a bounded amount of work at each place it can start, so the time taken grows in a straight
// line with the text, whatever the text holds (tests/indicators.js holds each to a time limit on hostile input). Keep it so:
// no unbounded repeat inside another repeat, and no pattern anchored only at its end run over long text.
'use strict';
const RB_DEFANG = (() => {
  // generic top-level domains seen in reporting
  const GTLD = new Set(('com net org info biz gov edu mil int arpa onion app dev xyz top online site club shop store tech cloud live ' +
    'pro space website fun icu vip work link click today world life news blog email host press win bid loan date men racing review ' +
    'stream download trade party science cricket faith accountant webcam zip mov page support services network digital systems ' +
    'solutions company group agency center media tools software one global run monster rest buzz best cyou lol wtf ink').split(' '));
  // country-code top-level domains: the ISO 3166-1 two-letter codes that are delegated, and ac, eu, su and uk
  const CCTLD = new Set(('ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz ' +
    'de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ' +
    'ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om ' +
    'pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ' +
    'ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw').split(' '));
  // endings that are far more often a file than a host: a name ending in one is a file at any depth, but for "www." or a second-level label (SLD)
  const FILE_TLD = new Set('gz db so js ts cc ko py rs go md sh ps pl rb cs vb hs ml pm mk tf do'.split(' '));
  // a two-part name ending in one of these is a file or an app, unless a path or a port follows; three parts or more is a host
  const FILE2_TLD = new Set('zip mov ai app page link'.split(' '));
  const SLD = new Set('co com net org gov edu ac mil'.split(' '));
  // two-letter endings that are also common words: "shut down.it was" is two sentences
  const WORD2 = new Set('it in no is to so as at be by do us me my am'.split(' '));
  // how a class or a package starts: always (java.net), or when the name has three parts or more (com.example.app)
  const PKG_HEAD = new Set('java javax android system'.split(' ')), PKG_HEAD3 = new Set('com org net io'.split(' '));
  // product and framework names that look like domains
  const ALLOW = new Set(['asp.net', 'vb.net', 'microsoft.net', 'ado.net', 'dotnet.net', 'node.js', 'next.js', 'vue.js', 'react.js', 'nuxt.js',
    'express.js', 'three.js', 'd3.js', 'chart.js', 'socket.io', 'ethers.js', 'web3.js', 'deno.land', 'k8s.io', 'cert.pl']);
  const TYPES = {url: 'URL', ipv4: 'IPv4 address', ipv6: 'IPv6 address', domain: 'Domain', email: 'Email address', md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256'};
  const MAX = 2000000; // text past this length is not read

  // L: what a label is made of: ASCII letters and digits, and the Latin, Greek and Cyrillic letters of an IDN name. An underscore is not in it:
  // at the edge of an indicator it is a boundary (EDGE: an underscore run that a label character does not lead into).
  const L = 'a-z0-9\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u024f\\u0370-\\u03ff\\u0400-\\u04ff', END = `_{1,8}[${L}]`;
  const OCT = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)', DOT = '(?:\\.|\\[\\.\\]|\\(\\.\\)|\\[dot\\])', LABEL = `[${L}](?:[${L}-]{0,61}[${L}])?`;
  const URL_RE = /(?<![a-z0-9])[a-z][a-z0-9+\-]{1,15}(?::\/\/|\[:\/\/\]|\[:\]\/\/)[^\s<>"'`]+/gi; // any scheme; where the address ends is settled after the match
  const EMAIL = new RegExp(`(?<![${L}.%+\\-])[a-z0-9][a-z0-9._%+\\-]{0,63}(?:@|\\[@\\]|\\[at\\])(?:${LABEL}${DOT}){1,40}[a-z]{2,24}(?![${L}\\-]|${END}|\\.[${L}])`, 'gi');
  const IPV4 = new RegExp(`(?<![${L}.\\[])(?:${OCT}${DOT}){3}${OCT}(?![${L}]|${END}|\\.\\d)`, 'gi');
  const IPV6 = /(?<![a-z0-9:.])[0-9a-f:]{2,45}(?![a-z0-9:]|_[a-z0-9]|\.\d)/gi;               // a run of hex digits and colons: isV6 decides
  const IPV6_DEF = /(?<![a-z0-9:.\[\]])[0-9a-f:\[\]]{4,140}(?![a-z0-9:\[\]]|_[a-z0-9]|\.\d)/gi; // the same with [:] in it
  const IPV6_V4 = new RegExp(`(?<![a-z0-9:.\\[\\]])(?:[0-9a-f]{0,4}(?::|\\[:\\])){2,7}(?:${OCT}${DOT}){3}${OCT}(?![${L}]|${END}|\\.\\d)`, 'gi'); // ::ffff:192.0.2.1
  const DOMAIN = new RegExp(`(?<![${L}.\\-\\/\\[])(?<![${L}]_{1,8})(?:${LABEL}${DOT}){1,40}[a-z][a-z0-9-]{1,23}(?![${L}\\-]|${END}|\\.[${L}])`, 'gi');
  const HASH = /(?<![a-z0-9]|\/_blob\/)(?:[0-9a-f]{64}|[0-9a-f]{40}|[0-9a-f]{32})(?![a-z0-9]|_[a-z0-9])/gi;
  const BAD_BRACKET = /\[[^\]\s]{0,6}\]/g, TOKEN_CH = /[\w\-.\[\]]/;
  // a dotted number after one of these is a section, a table, a figure or a version, not an address
  const NUMBER_BEFORE = /(?:§|\b(?:sections?|sect?\.|tables?|tab\.|figures?|fig\.|chapters?|clauses?|paragraphs?|para\.?|annex|appendix|v|ver\.?|version|release|build|firmware|rev\.?|revision|patch|kernel))[ \u00a0:]{0,2}$/i;
  const SCHEME = /^[a-z][a-z0-9+\-]*/i, SAFE_SCHEME = /^(?:hxxps?|fxp)$/i;

  const isTld = t => { t = t.toLowerCase(); return GTLD.has(t) || CCTLD.has(t) || /^xn--[a-z0-9-]{2,}$/.test(t); };
  const has = text => typeof text === 'string' && /[.:@]|[0-9a-f]{32}/i.test(text);
  function refang(value){
    return String(value == null ? '' : value).replace(/^hxxp(?=s?(?::|\[:))/i, 'http').replace(/^fxp(?=:|\[:)/i, 'ftp').replace('[://]', '://').replace('[:]//', '://')
      .replace(/\[\.\]|\(\.\)|\[dot\]/gi, '.').replace(/\[@\]|\[at\]/gi, '@').replace(/\[:\]/g, ':');
  }
  const lastDot = h => { const i = h.lastIndexOf('.'); return i < 0 ? h : h.slice(0, i) + '[.]' + h.slice(i + 1); };
  // the host with its last dot defanged, unless it is defanged already
  const defangHost = h => /^(?:\[\.\]|\(\.\)|\[dot\])/i.test(h.slice(Math.max(h.lastIndexOf('.'), h.lastIndexOf('[')))) && h.lastIndexOf('[') > h.lastIndexOf('.') ? h : lastDot(h);
  function defang(value, kind){
    const v = String(value || '');
    if (kind === 'url'){
      const m = /^([a-z][a-z0-9+\-]*):\/\/([^\/?#:]+)(.*)$/i.exec(v); if (!m) return v;
      const sc = m[1].toLowerCase(), head = sc === 'ftp' ? 'fxp://' : sc === 'http' || sc === 'https' ? m[1].replace(/t/gi, 'x') + '://' : m[1] + '[://]'; // a scheme with no defanged name keeps its name
      return `${head}${lastDot(m[2])}${m[3]}`;
    }
    if (kind === 'email'){ const i = v.indexOf('@'); return i < 0 ? lastDot(v) : v.slice(0, i) + '[@]' + lastDot(v.slice(i + 1)); }
    if (kind === 'ipv6') return (v.includes('.') ? lastDot(v) : v).replace(/:/g, '[:]'); // one ending in an IPv4 address: its last dot too
    if (kind === 'md5' || kind === 'sha1' || kind === 'sha256') return v;
    if (kind === 'malformed'){ const live = v.replace(/\[([^\]]*)\]|\(([.])\)|\{([.])\}/g, (_, a, b, c) => (a ?? b ?? c ?? '').replace(/dot/i, '.')); return live.replace(/\./g, '[.]'); } // the source defanged every dot: keep that style, done right
    return lastDot(v); // ipv4, domain
  }
  function isV6(v){ // a full address, or a short form with one "::"
    if (v.includes(':::') || v.indexOf('::') !== v.lastIndexOf('::')) return false;
    const short = v.includes('::');
    if ((!short && (v[0] === ':' || v[v.length - 1] === ':')) || (v[0] === ':' && v[1] !== ':') || (v[v.length - 1] === ':' && v[v.length - 2] !== ':')) return false;
    const groups = v.split(':').filter(Boolean);
    return groups.every(g => g.length <= 4) && (short ? groups.length >= 1 && groups.length <= 7 : groups.length === 8);
  }
  const lastSepLive = v => v.lastIndexOf('.') > Math.max(v.lastIndexOf(']'), v.lastIndexOf(')')); // the last dot of a name is a plain one
  // The name as matched (live or defanged) in s, ending at `end`: a known top-level domain, and not a product, a file, a class, a number or
  // the end of a sentence (the rules are at the top of this file)
  function isDomain(v, s, end){
    const low = refang(v).toLowerCase(), parts = low.split('.'), n = parts.length, tld = parts[n - 1];
    if (!isTld(tld) || ALLOW.has(low)) return false;
    if (/^\d+(\.\d+)*$/.test(parts.slice(0, -1).join('.')) && /^\d/.test(low)) return false; // a number followed by letters
    if (parts.every(p => /^\d+$/.test(p) || p === tld) && n > 2) return false;
    if (/[\[(]/.test(v)) return true; // someone defanged it: an indicator, whatever it looks like
    const written = v.slice(v.length - tld.length), before = v.slice(0, v.length - tld.length);
    if (/[A-Z]/.test(written) && (/[a-z]/.test(written) || /[a-z]/.test(before))) return false; // System.IO, "the PLC.It then": a class, or two sentences
    if (PKG_HEAD.has(parts[0]) || (n > 2 && PKG_HEAD3.has(parts[0]))) return false; // java.net, com.example.app
    if (FILE_TLD.has(tld)) return n > 2 && (parts[0] === 'www' || SLD.has(parts[n - 2])); // lib.so, my.backup.sh; www.evil.pl and evil.com.pl are hosts
    const after = s.slice(end, end + 24);
    if (n === 2 && FILE2_TLD.has(tld)) return /^(?::\d{1,5})?\/[\w~%?=&#.\-]/.test(after) || /^:\d{2,5}(?![\w.])/.test(after); // notes.ai is a file; evil.ai/gate.php is a host
    if (n === 2 && WORD2.has(tld) && /^[a-z]+$/.test(parts[0]) && /^ [a-z]/.test(after)) return false; // "shut down.it was": two sentences
    return true;
  }
  // Everything found in the text, in order: indicators ({type, value, live, defanged, key, index}) and, with type 'malformed', defangs gone
  // wrong. Where two overlap the first kind below keeps the place (a URL's host is not reported again).
  function all(text){
    const s = (typeof text === 'string' ? text : String(text == null ? '' : text)).slice(0, MAX), out = [];
    if (!has(s) && !s.includes('[')) return out;
    const taken = new Uint8Array(s.length);
    const add = (type, value, index, live, key) => {
      const end = index + value.length;
      for (let i = index; i < end; i++) if (taken[i]) return;
      taken.fill(1, index, end);
      out.push({type, value, live, defanged: live ? defang(value, type) : value, key: key === undefined ? refang(value).toLowerCase() : key, index});
    };
    for (const m of s.matchAll(URL_RE)){
      let v = m[0], n = v.length, open = 0, close = 0;
      for (let i = 0; i < n; i++){ const c = v.charCodeAt(i); if (c === 40) open++; else if (c === 41) close++; }
      const sq = v.includes('['), em = m.index > 0 && s[m.index - 1] === '_';
      for (;;){ // where the address ends: not the full stop of the sentence, a bracket that closes one opened before it, or an emphasis mark
        const c = v[n - 1];
        if (n && '.,;:!?*'.includes(c)) n--;
        else if (c === ')' && close > open){ n--; close--; }
        else if ((c === ']' && !sq) || (c === '_' && em)) n--;
        else break;
      }
      v = v.slice(0, n);
      const r = refang(v), x = /^([a-z][a-z0-9+\-]*):\/\/([^\/?#]*)(.*)$/i.exec(r); if (!x || !x[2]) continue;
      const sc = SCHEME.exec(v)[0], sep = v.slice(sc.length, sc.length + 3) === '://', hostAt = v.indexOf('//') + (sep ? 2 : 3);
      const hostEnd = v.slice(hostAt).search(/[\/?#]/), host = hostEnd < 0 ? v.slice(hostAt) : v.slice(hostAt, hostAt + hostEnd);
      if (!/[a-z0-9]/i.test(host)) continue; // "file:///etc/passwd": no host
      const live = sep && !SAFE_SCHEME.test(sc) && !/\[\.\]|\[:\]|\(\.\)|\[dot\]/i.test(host); // a defanged host cannot resolve, whatever the scheme
      add('url', v, m.index, live, x[1].toLowerCase() + '://' + x[2].toLowerCase() + x[3]);
    }
    for (const m of s.matchAll(EMAIL)){
      const v = m[0], r = refang(v);
      if (!isTld(r.slice(r.lastIndexOf('.') + 1))) continue;
      add('email', v, m.index, lastSepLive(v));
    }
    for (const m of s.matchAll(IPV6_V4)){ // before the plain IPv4 rule, so the address is one indicator and is defanged whole
      const v = m[0], r = v.split('[:]').join(':'), cut = r.lastIndexOf(':'), live = !/[\[(]/.test(v);
      if (/\[|\]/.test(r.slice(0, cut)) || !isV6(r.slice(0, cut + 1) + '0:0')) continue;
      add('ipv6', v, m.index, live);
    }
    for (const m of s.matchAll(IPV4)){
      if (NUMBER_BEFORE.test(s.slice(Math.max(0, m.index - 14), m.index))) continue; // §4.2.1.3, Table 3.1.2.1, version 1.2.3.4, build 10.0.0.1
      add('ipv4', m[0], m.index, !/[\[(]/.test(m[0]));
    }
    for (const m of s.matchAll(IPV6)){
      let v = m[0]; if (v.endsWith(':') && !v.endsWith('::')) v = v.slice(0, -1); // "at 2001:db8::1: the ..."
      if (!isV6(v) || !(v.includes('::') || /[a-f]/i.test(v) || v.split(':').length === 8)) continue; // a time (12:30:45), a ratio, a MAC address
      if (v.includes('::') && !/\d/.test(v)) continue; // add::, a::b, be::ed: hex words, not an address
      add('ipv6', v, m.index, true);
    }
    for (const m of s.matchAll(IPV6_DEF)){
      const v = m[0]; if (!v.includes('[:]')) continue;
      const r = v.split('[:]').join(':'); if (/[\[\]]/.test(r) || !isV6(r)) continue;
      add('ipv6', v, m.index, false);
    }
    for (const m of s.matchAll(DOMAIN)) if (isDomain(m[0], s, m.index + m[0].length)) add('domain', m[0], m.index, lastSepLive(m[0]));
    for (const m of s.matchAll(HASH)){
      const v = m[0]; if (!/\d/.test(v) || !/[a-f]/i.test(v)) continue; // a long number, or a run of letters
      add(v.length === 32 ? 'md5' : v.length === 40 ? 'sha1' : 'sha256', v, m.index, false);
    }
    let read = 0; // the end of the last token read: a bracket inside it is not read again, so a megabyte of them is read once
    for (const m of s.matchAll(BAD_BRACKET)){
      if (m.index < read || m[0] === '[.]' || !/\./.test(m[0]) || !/\d/.test(m[0])) continue; // [.] alone is the right form
      let a = m.index, b = m.index + m[0].length;
      while (a > read && m.index - a < 100 && TOKEN_CH.test(s[a - 1])) a--; // the whole token the bracket sits in
      while (b < s.length && b - m.index < 100 && TOKEN_CH.test(s[b])) b++;
      while (a < m.index && (s[a] === '.' || s[a] === '-' || s[a] === ']')) a++;
      while (b > m.index + m[0].length && (s[b - 1] === '.' || s[b - 1] === '-' || s[b - 1] === '[')) b--;
      const v = s.slice(a, b), end = a + v.length; read = b;
      let free = true; for (let i = a; i < end; i++) if (taken[i]){ free = false; break; }
      if (!free) continue;
      taken.fill(1, a, end); out.push({type: 'malformed', value: v, live: false, defanged: defang(v, 'malformed'), key: '', index: a});
    }
    return out.sort((x, y) => x.index - y.index);
  }
  const find = text => all(text).filter(f => f.type !== 'malformed');
  // what needs fixing: the live indicators and the defangs gone wrong; each {kind, value, defanged, index}
  const scan = text => all(text).filter(f => f.live || f.type === 'malformed').map(f => ({kind: f.type, value: f.value, defanged: f.defanged, index: f.index}));
  function defangText(text, keep){
    const s = typeof text === 'string' ? text : String(text == null ? '' : text);
    if (!has(s)) return s;
    let out = '', at = 0;
    for (const f of all(s)){
      if (!f.live || (keep && keep(f))) continue;
      out += s.slice(at, f.index) + f.defanged; at = f.index + f.value.length;
    }
    return at ? out + s.slice(at) : s;
  }
  return {find, scan, defang, refang, defangText, has, TYPES, ALLOW};
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_DEFANG;
