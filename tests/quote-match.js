// The quote matcher (#45) against the shared vectors (tests/quote-vectors.json), under Node, no browser.
// node tests/quote-match.js  -> exit 0 when every vector passes. check_all.py runs it; plugin-src/check_quotes.py is held to
// the same vectors by tests/test_plugin.py.
'use strict';
const path = require('path');
const Q = require(path.join(__dirname, '..', 'lib', 'quote-match.js'));
const V = require(path.join(__dirname, 'quote-vectors.json'));
let ok = 0, bad = 0;
const check = (good, what) => { if (good) ok++; else { bad++; console.log('FAIL ' + what); } };
for (const n of V.normalise) check(Q.normalise(n.text) === n.expect, `normalise ${JSON.stringify(n.text)} -> ${JSON.stringify(Q.normalise(n.text))}, want ${JSON.stringify(n.expect)}`);
for (const s of V.split) check(JSON.stringify(Object.keys(Q.splitLocations(s.text))) === JSON.stringify(s.expect), `splitLocations ${JSON.stringify(Object.keys(Q.splitLocations(s.text)))}`);
for (const c of V.cases){
  const r = Q.checkQuote({quote: c.quote, location: c.location}, c.source);
  check(r.status === c.status && JSON.stringify(r.foundAt) === JSON.stringify(c.foundAt), `${c.name}: got ${r.status} ${JSON.stringify(r.foundAt)}, want ${c.status} ${JSON.stringify(c.foundAt)}`);
}
// the same text prepared once gives the same answers (the page and the server check many quotes against one source)
const S = V.cases[0].source, P = Q.prepare(S);
check(V.cases.filter(c => c.source === S).every(c => Q.checkQuote({quote: c.quote, location: c.location}, P).status === c.status), 'prepare(): the same statuses');
check(Q.worst(['verified', 'elsewhere', 'no-text']) === 'elsewhere' && Q.worst(['located', 'verified']) === 'verified' && Q.worst([]) === '', 'worst(): the worst status wins');
check(Q.inText('THE plant … restored', 'The plant stopped until systems were restored.') && !Q.inText('the plant started', 'The plant stopped.'), 'inText(): a quote against a card quote');
console.log(`quote matcher: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
