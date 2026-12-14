// The defang check (public issues #6 and #8): finds indicators written live in text, so an IP address, domain or URL in a card
// or an export can't be clicked or resolved by accident. Shared like quote-match.js: build.py inlines this file into
// engine/template.html (the /*__DEFANG__*/ placeholder) and mcp/ requires it from here. Plain JavaScript, no DOM, no I/O.
// It only reports: it never edits a card, a quote or a draft. Each finding carries the defanged form to suggest.
//
// What counts as live:
//   url        http://, https:// or ftp:// followed by a host (hxxp, hXXps and fxp are defanged already)
//   ipv4       four dot-separated numbers 0-255 with every dot live (198.51.100.7)
//   ipv6       hex groups with colons, at least three groups or a "::", and at least one hex letter or "::" (2001:db8::1)
//   domain     labels joined by live dots ending in a known top-level domain (example.com, nip.io)
//   malformed  a defang that went wrong: a bracket holding a dot and a digit, as in 38[.]33[.1]37[.]165
// A half-defanged name is still reported for its live part: 179.43.175.22.nip[.]io gives the live address 179.43.175.22.
// Not reported: product names on the allowlist (ASP.NET, VB.NET, Microsoft.NET, .NET, Node.js and the like), version numbers
// (v1.2.3.4, or three parts like 4.8.1), and file names whose last part is a common file extension (readme.md, setup.py).
// The suggested form defangs the last dot (198.51.100[.]7, example[.]com) and the scheme (hxxps://example[.]com/path).
'use strict';
const RB_DEFANG = (() => {
  // generic top-level domains seen in reporting; every two-letter country code counts as well (CC below)
  const GTLD = new Set(('com net org info biz gov edu mil int arpa io co ai app dev xyz top online site club shop store tech cloud live ' +
    'pro space website fun icu vip work link click today world life news blog email host press win bid loan date men racing review ' +
    'stream download trade party science cricket faith accountant webcam zip mov page support services network digital systems ' +
    'solutions company group agency center media tools software one global run monster rest buzz best cyou lol wtf ink').split(' '));
  const CC = /^[a-z]{2}$/;
  // a name whose last part is one of these reads as a file, not a host, when it has only two parts
  const FILE_EXT = new Set('md py sh js ts ps rs pl rb cs go vb hs ml'.split(' '));
  // product and framework names that look like domains
  const ALLOW = new Set(['asp.net', 'vb.net', 'microsoft.net', 'ado.net', 'dotnet.net', 'node.js', 'next.js', 'vue.js', 'react.js', 'nuxt.js',
    'express.js', 'three.js', 'd3.js', 'chart.js', 'socket.io', 'ethers.js', 'web3.js', 'deno.land', 'k8s.io', 'cert.pl']);

  const IPV4 = /(?<![\w.\[])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\w]|\.\d)/g;
  const IPV6 = /(?<![\w:.])(?:[0-9a-f]{1,4}:){2,7}(?::|[0-9a-f]{1,4})(?:[0-9a-f]{0,4}:?)*(?:[0-9a-f]{1,4})?(?![\w:])/gi;
  const URL_RE = /\b(?:https?|ftp):\/\/[^\s<>"'`)]+/gi;
  const DOMAIN = /(?<![\w.\-\/\[])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,23}(?![\w\-]|\.[a-z0-9])/gi;
  const MALFORMED = /(?<![\w\[])[\w-]*(?:\[[^\]\s]{0,6}\]|\([.]\)|\{[.]\})[\w-]*(?:(?:\[[^\]\s]{0,6}\]|\.|\([.]\))[\w-]+)*/g;

  const isTld = t => { t = t.toLowerCase(); return GTLD.has(t) || CC.test(t); };
  const defangHost = h => { const i = h.lastIndexOf('.'); return i < 0 ? h : h.slice(0, i) + '[.]' + h.slice(i + 1); };
  function defang(value, kind){
    const v = String(value || '');
    if (kind === 'url'){
      const m = /^([a-z]+):\/\/([^\/?#:]+)(.*)$/i.exec(v); if (!m) return v;
      const scheme = m[1].toLowerCase() === 'ftp' ? 'fxp' : m[1].replace(/t/gi, 'x');
      const host = m[2].includes(':') ? m[2] : defangHost(m[2]);
      return `${scheme}://${host}${m[3]}`;
    }
    if (kind === 'ipv6') return v.replace(/:/g, '[:]');
    if (kind === 'malformed'){ const live = v.replace(/\[([^\]]*)\]|\(([.])\)|\{([.])\}/g, (_, a, b, c) => (a ?? b ?? c ?? '').replace(/dot/i, '.')); return live.replace(/\./g, '[.]'); } // the source defanged every dot: keep that style, done right
    return defangHost(v); // ipv4, domain
  }
  // the findings in text, in order; each {kind, value, defanged, index}. Overlaps keep the first (a URL's host is not reported again).
  function scan(text){
    const s = String(text == null ? '' : text).slice(0, 2000000), out = [], taken = [];
    const free = (a, b) => !taken.some(([x, y]) => a < y && b > x);
    const add = (kind, value, index) => { const end = index + value.length; if (!free(index, end)) return; taken.push([index, end]); out.push({kind, value, defanged: defang(value, kind), index}); };
    for (const m of s.matchAll(URL_RE)){
      let v = m[0].replace(/[.,;:!?]+$/, ''); if (!v.includes('[')) v = v.replace(/\]+$/, ''); const host = (/^[a-z]+:\/\/([^\/?#]+)/i.exec(v) || [])[1] || '';
      if (/\[\.\]|\[:\]/.test(host)) continue; // the host is defanged; only the scheme is live, so the link cannot resolve
      add('url', v, m.index);
    }
    for (const m of s.matchAll(IPV4)){
      if (/v(?:ersion)?\s?$/i.test(s.slice(Math.max(0, m.index - 8), m.index))) continue; // v1.2.3.4, version 1.2.3.4
      add('ipv4', m[0], m.index);
    }
    for (const m of s.matchAll(IPV6)){
      const v = m[0];
      if ((v.match(/:/g) || []).length < 2 || !(/::/.test(v) || /[a-f]/i.test(v))) continue; // a time (12:30:45) or a ratio
      if (v.split(':').some(g => g.length > 4)) continue;
      add('ipv6', v, m.index);
    }
    for (const m of s.matchAll(DOMAIN)){
      const v = m[0], low = v.toLowerCase(), parts = low.split('.'), tld = parts[parts.length - 1];
      if (!isTld(tld) || ALLOW.has(low)) continue;
      if (/^\d+(\.\d+)*$/.test(parts.slice(0, -1).join('.')) && /^\d/.test(low)) continue; // a number followed by letters
      if (parts.length === 2 && FILE_EXT.has(tld)) continue; // readme.md, setup.py
      if (parts.every(p => /^\d+$/.test(p) || p === tld) && parts.length > 2) continue;
      add('domain', v, m.index);
    }
    for (const m of s.matchAll(MALFORMED)){
      const v = m[0], brackets = v.match(/\[[^\]]*\]/g) || [];
      if (!brackets.some(b => /\./.test(b) && /\d/.test(b) && b !== '[.]')) continue; // [.] alone is the right form
      add('malformed', v, m.index);
    }
    return out.sort((a, b) => a.index - b.index);
  }
  return {scan, defang, ALLOW};
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_DEFANG;
