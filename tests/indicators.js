// The indicator recogniser and the defang rule (lib/defang.js) against the shared vectors (tests/indicator-vectors.json),
// under Node, no browser. node tests/indicators.js -> exit 0 when every vector passes. check_all.py runs it; the page runs
// the same vectors in tests/indicators-page.js.
// Then the time bound: about 1 MB of each hostile shape must be read in well under LIMIT_MS, and twice the text must not
// take much more than twice the time (a pattern that backtracks takes four times as long, or never ends).
'use strict';
const path = require('path');
const D = require(path.join(__dirname, '..', 'lib', 'defang.js'));
const V = require(path.join(__dirname, 'indicator-vectors.json'));
let ok = 0, bad = 0;
const check = (good, what) => { if (good) ok++; else { bad++; console.log('FAIL ' + what); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const c of V.find){
  const got = D.find(c.text).map(f => [f.type, f.value, f.live, f.defanged]);
  check(same(got, c.expect), `find, ${c.name}: got ${JSON.stringify(got)}, want ${JSON.stringify(c.expect)}`);
  check(D.find(c.text).every(f => c.text.slice(f.index, f.index + f.value.length) === f.value), `find, ${c.name}: every index points at its value`);
}
for (const c of V.keys) check((D.find(c.text)[0] || {}).key === c.key, `key of ${c.text}: got ${(D.find(c.text)[0] || {}).key}, want ${c.key}`);
for (const c of V.scan){ const got = D.scan(c.text).map(f => [f.kind, f.defanged]); check(same(got, c.expect), `scan ${JSON.stringify(c.text)}: got ${JSON.stringify(got)}`); }
for (const c of V.defangText){
  check(D.defangText(c.text) === c.expect, `defangText ${JSON.stringify(c.text)}: got ${JSON.stringify(D.defangText(c.text))}`);
  check(D.defangText(c.expect) === c.expect, `defangText twice changes nothing: ${JSON.stringify(c.expect)}`);
  check(D.scan(c.expect).length === 0, `nothing live is left in ${JSON.stringify(c.expect)}`);
}
// a live value and its defanged form are one indicator: the same key, and refang gives the live form back
for (const c of V.find) for (const f of D.find(c.text)) if (f.live){
  const again = D.find(f.defanged)[0];
  check(again && !again.live && again.type === f.type && again.key === f.key, `${f.value}: its defanged form ${f.defanged} reads as the same ${f.type}, not live`);
}
check(D.defangText('at 198.51.100.7 and 203.0.113.9', f => f.value === '203.0.113.9') === 'at 198.51.100[.]7 and 203.0.113.9', 'defangText: keep() leaves one as written');
check(D.find(null).length === 0 && D.find(42).length === 0 && D.defangText(undefined) === '' && D.has('plain words') === false, 'anything that is not text holds no indicator');
check(Object.keys(D.TYPES).join() === 'url,ipv4,ipv6,domain,email,md5,sha1,sha256', 'TYPES names every type');

/* ---------- time bound on hostile input ---------- */
const MB = 1 << 20, LIMIT_MS = 4000;
const rep = (s, n = MB) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
const HOSTILE = {
  'dots': rep('a.'), 'labels with no end': '.com ' + rep('a-') + '.com', 'long labels': rep('a'.repeat(63) + '.'), 'octets': rep('1.'), 'addresses run together': rep('1.2.3.4.'),
  'colons': rep(':'), 'hex and colons': rep('a:'), 'hex digits': rep('a1'), 'at signs': rep('a@'), 'addresses': rep('a@b.'), 'schemes': rep('http://'), 'one long URL': 'http://a.com/' + rep('a/'),
  'open brackets': rep('['), 'bracketed dots': rep('[.'), 'defanged dots': rep('1[.]'), 'defanged colons': rep('a[:]'), 'dashes': '. ' + rep('-'), 'spaces': '. ' + rep(' '),
  'malformed brackets': rep('[1.]'), 'malformed brackets apart': rep('1[.1] '), 'schemes of any kind': rep('ab://'), 'scheme letters': rep('a+'), 'underscores': rep('_'), 'underscore words': rep('a_'),
  'underscores round names': rep('__a.com__ '), 'brackets closing a URL': 'http://a.com/' + rep(')'), 'brackets in a URL': 'http://a.com/' + rep('()'), 'stars after a URL': 'http://a.com/' + rep('*'),
  'mapped addresses': rep('::1.2.3.4'), 'colons and octets': rep('a:1.'), 'letters outside ASCII': rep('\u00e9.'), 'image ids': rep('/_blob/0123456789abcdef0123456789abcdef '), 'section signs': rep('\u00a71.2.3.4 '),
  'real indicators': rep('198.51.100.7 evil.example.com https://evil.example.com/a admin@bad.ru 2001:db8::1 d41d8cd98f00b204e9800998ecf8427e ')
};
const time = s => { const t = process.hrtime.bigint(); D.find(s); D.scan(s); D.defangText(s); return Number(process.hrtime.bigint() - t) / 1e6; };
time(HOSTILE.dots.slice(0, 20000)); // warm up
for (const [name, s] of Object.entries(HOSTILE)){
  const half = Math.min(time(s.slice(0, s.length >> 1)), time(s.slice(0, s.length >> 1)));
  let full = time(s); if (full >= half * 3.2 + 150) full = Math.min(full, time(s)); // a busy machine: measure once more before failing
  check(full < LIMIT_MS, `1 MB of ${name}: ${Math.round(full)} ms, over the ${LIMIT_MS} ms limit`);
  check(full < half * 3.2 + 150, `1 MB of ${name} took ${Math.round(full)} ms, half of it ${Math.round(half)} ms: not linear`);
}
check(D.find(rep('198.51.100.7 ', 3 * MB)).length > 0, 'text past the length limit is read up to the limit, not refused');
console.log(`indicators: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
