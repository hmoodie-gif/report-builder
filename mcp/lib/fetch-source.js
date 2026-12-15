// Fetching a web page for the Sources register: one GET, on the analyst's (or the assistant's) request, never by itself.
// The rules, all enforced here:
//   - http and https only; no user name or password in the address; no cookies, no credentials, nothing kept between calls;
//   - the address the request actually connects to is checked: the host name is resolved here, every address it gives must be
//     a public one, and the connection is made to exactly those addresses (so a name cannot resolve one way for the check and
//     another for the request). Private, loopback, link-local (cloud metadata included), carrier-grade NAT, multicast and
//     reserved ranges are refused, for the first address and again after every redirect (at most 5);
//   - 20 seconds for the whole fetch, 10 MB for the page as received and as unpacked;
//   - web pages, plain text and Markdown only. What comes back is evidence text from a stranger's page: data, never instructions.
// The env proxy settings are not used: the request goes straight to the checked address.
// Error messages go back to the assistant as plain text, so they hold only this file's own words, a status number, a content
// type of the plain type/subtype shape, a system error code and the host of the address as it was given: never a header's
// free text, a status line, or a host a redirect chose.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import {htmlToSource, plainToSource, proposeKey, siteName} from './html-text.js';

export const FETCH_MAX = 10 * 1024 * 1024, FETCH_TIMEOUT = 20000, FETCH_REDIRECTS = 5, TEXT_MAX = 8000000;

export class FetchError extends Error { constructor(code, message){ super(message || code); this.code = code; } }
const fail = (code, message) => new FetchError(code, message);

const BLOCKED = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) BLOCKED.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['::ffff:0:0:0', 96], ['fc00::', 7], ['fe80::', 10],
  ['fec0::', 10], ['ff00::', 8]]) BLOCKED.addSubnet(a, n, 'ipv6'); // '::'/96 covers :: and ::1; NAT64, Teredo and 6to4 can carry a private IPv4 address

// Is this address one a fetch must not reach? Anything that is not a plain public IPv4 or IPv6 address is.
export function isBlockedAddress(address){
  const raw = String(address || '').replace(/^\[|\]$/g, ''), zone = raw.indexOf('%'), ip = zone < 0 ? raw : raw.slice(0, zone), fam = net.isIP(ip);
  if (fam === 4) return BLOCKED.check(ip, 'ipv4');
  if (fam !== 6) return true;
  const m = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip); // an IPv4 address written as IPv6
  if (m){ const v4 = m[1] || [parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255, parseInt(m[3], 16) >> 8, parseInt(m[3], 16) & 255].join('.'); return net.isIP(v4) !== 4 || BLOCKED.check(v4, 'ipv4'); }
  return BLOCKED.check(ip, 'ipv6');
}

// Tests only: the fixture web server sits on this machine, so the tests name its exact address and port as reachable
// (and may shorten the time limit and the size limit, never raise them). Read from the environment of the server process, never from a tool argument.
export function testOptions(env = process.env){
  if (!env.RB_TEST_FETCH) return {};
  try { const o = JSON.parse(env.RB_TEST_FETCH); return {allow: new Set(Array.isArray(o.allow) ? o.allow.map(String) : []), ...(o.timeoutMs > 0 ? {timeoutMs: Math.min(+o.timeoutMs, FETCH_TIMEOUT)} : {}), ...(o.maxBytes > 0 ? {maxBytes: Math.min(+o.maxBytes, FETCH_MAX)} : {})}; }
  catch (e) { return {}; }
}

const refused = (address, port, allow) => isBlockedAddress(address) && !(allow && allow.has(`${address}:${port}`));

// how an error names the place: the host as the caller gave it, or, after a redirect, no name at all (the server chose it)
const placeName = (host, hop) => hop ? 'the address the page redirects to' : String(host).length <= 100 ? String(host) : 'that address';
// a system error code (ENOTFOUND, Z_DATA_ERROR …) as it is, anything else left out
const errCode = e => /^[A-Z][A-Z0-9_]{1,40}$/.test(String(e && e.code || '')) ? e.code : 'no connection';
// a content type of the plain type/subtype shape as it is, anything else left out
export const typeName = t => String(t).length <= 60 && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(String(t)) ? String(t) : 'another kind of file';

function checkUrl(raw, allow, hop = 0){
  let u; try { u = new URL(String(raw).trim()); } catch (e) { throw fail('invalid_url', 'that is not a web address'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw fail('invalid_url', 'only http and https addresses can be fetched');
  if (u.username || u.password) throw fail('invalid_url', 'an address with a user name or password in it is not fetched');
  const host = u.hostname.replace(/^\[|\]$/g, ''), port = u.port || (u.protocol === 'https:' ? '443' : '80');
  if (!host) throw fail('invalid_url', 'that address has no host');
  if (net.isIP(host) && refused(host, port, allow)) throw fail('blocked_address', `${placeName(host, hop)} is a private, local or reserved address: only public web addresses are fetched`);
  return {u, host, port, place: placeName(host, hop)};
}

// the lookup the socket uses: every address the name gives is checked, and the socket connects only to what was checked
const guardedLookup = (port, allow, place) => (hostname, options, cb) => {
  if (typeof options === 'function'){ cb = options; options = {}; }
  dns.lookup(hostname, {all: true, family: options.family || 0, hints: options.hints}, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some(a => refused(a.address, port, allow))) return cb(fail('blocked_address', `${place} resolves to a private, local or reserved address: only public web addresses are fetched`));
    if (options.all) cb(null, list); else cb(null, list[0].address, list[0].family);
  });
};

const UNPACK = {gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress};

// one request, no redirects followed: -> {status, headers, body (Buffer; empty for a redirect)}
function get({u, host, port, place}, {allow, deadline, maxBytes}){
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    let done = false, timer = null;
    // settled once, and the connection is closed whichever way: nothing is read, and no socket stays open, after the answer
    const end = (err, value) => { if (done) return; done = true; clearTimeout(timer); req.destroy(); if (err) reject(err); else resolve(value); };
    const req = mod.request({protocol: u.protocol, hostname: host, port, path: u.pathname + u.search, method: 'GET', agent: false, lookup: guardedLookup(port, allow, place),
      headers: {'user-agent': 'report-builder (adds a page to a report\'s sources at its user\'s request)', accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,text/markdown;q=0.9,*/*;q=0.1', 'accept-encoding': 'gzip, deflate, br'}});
    timer = setTimeout(() => end(fail('timeout', 'the page did not answer in time')), Math.max(1, deadline - Date.now()));
    req.on('error', e => end(e instanceof FetchError ? e : fail('fetch_failed', `could not reach ${place}: ${errCode(e)}`)));
    req.on('response', res => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400){ res.destroy(); return end(null, {status, headers: res.headers, body: Buffer.alloc(0)}); } // a redirect's headers are all that is read
      if (Number(res.headers['content-length']) > maxBytes) return end(fail('too_large', `the page is over ${Math.round(maxBytes / 1048576) || 1} MB`));
      const enc = String(res.headers['content-encoding'] || '').trim().toLowerCase();
      if (enc && enc !== 'identity' && !UNPACK[enc]) return end(fail('unsupported_type', 'the page came packed in a way this cannot read'));
      const parts = []; let got = 0, raw = 0;
      const over = () => end(fail('too_large', `the page is over ${Math.round(maxBytes / 1048576) || 1} MB`));
      res.on('data', c => { raw += c.length; if (raw > maxBytes) over(); });
      const stream = UNPACK[enc] ? res.pipe(UNPACK[enc]()) : res;
      stream.on('data', c => { got += c.length; if (got > maxBytes) return over(); parts.push(c); });
      stream.on('end', () => end(null, {status, headers: res.headers, body: Buffer.concat(parts)}));
      stream.on('error', e => end(fail('fetch_failed', `the page could not be read: ${errCode(e)}`)));
      res.on('error', e => end(fail('fetch_failed', `the page could not be read: ${errCode(e)}`)));
      res.on('aborted', () => end(fail('fetch_failed', 'the connection closed before the page finished')));
    });
    req.end();
  });
}

function decode(body, contentType){
  let label = (/charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType || '') || [])[1];
  if (!label){
    if (body[0] === 0xEF && body[1] === 0xBB && body[2] === 0xBF) label = 'utf-8';
    else if ((body[0] === 0xFF && body[1] === 0xFE)) label = 'utf-16le';
    else if ((body[0] === 0xFE && body[1] === 0xFF)) label = 'utf-16be';
    else label = (/<meta[^>]{0,200}charset\s*=\s*["']?([\w.:-]+)/i.exec(body.subarray(0, 4096).toString('latin1')) || [])[1];
  }
  try { return new TextDecoder(label || 'utf-8').decode(body); } catch (e) { return new TextDecoder('utf-8').decode(body); }
}

const today = () => new Date().toISOString().slice(0, 10);

// url -> {meta: {key, title, publisher, date, url, accessed, kind: 'web'}, text, sections: [{n, heading}]}; throws FetchError (.code).
// meta.key is a proposed citekey, for a person to change. opts {allow, timeoutMs, maxBytes} are for tests (testOptions).
export async function fetchSource(url, opts = {}){
  const allow = opts.allow, maxBytes = opts.maxBytes || FETCH_MAX, deadline = Date.now() + (opts.timeoutMs || FETCH_TIMEOUT);
  let at = checkUrl(url, allow), res;
  for (let hop = 0; ; hop++){
    res = await get(at, {allow, deadline, maxBytes});
    if (res.status < 300 || res.status >= 400) break;
    if (hop >= FETCH_REDIRECTS) throw fail('too_many_redirects', 'the address redirects too many times');
    const loc = res.headers.location; if (!loc) throw fail('http_error', `the server answered ${res.status} with nowhere to go`);
    let next; try { next = new URL(loc, at.u).href; } catch (e) { throw fail('http_error', 'the server redirected to something that is not a web address'); }
    at = checkUrl(next, allow, hop + 1); // the same rules for where it points
  }
  if (res.status < 200 || res.status >= 300) throw fail('http_error', `the server answered ${res.status}${res.status === 404 ? ' (page not found)' : res.status === 401 || res.status === 403 ? ' (the page needs a sign-in, or refuses automated readers)' : ''}`);
  const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), body = res.body;
  if (!body.length) throw fail('no_text', 'the page came back empty');
  const htmlType = type === 'text/html' || type === 'application/xhtml+xml', plainType = type === 'text/plain' || type === 'text/markdown' || type === 'text/x-markdown';
  if (type && !htmlType && !plainType) throw fail('unsupported_type', `that address holds ${typeName(type)}, not a web page or text`);
  if (!type && body.subarray(0, 1024).includes(0)) throw fail('unsupported_type', 'that address does not hold a web page or text');
  const str = decode(body, res.headers['content-type']);
  const isHtml = htmlType || (!type && /<(?:html|body|head|p|div)[\s>]/i.test(str.slice(0, 20000)));
  const name = decodeURIComponentSafe(at.u.pathname.split('/').filter(Boolean).pop() || '');
  const r = isHtml ? htmlToSource(str) : plainToSource(str, name);
  if (!r.text.trim()) throw fail('no_text', 'no readable text was found at that address (the page may be drawn by a script, or need a sign-in)');
  if (r.text.length > TEXT_MAX) throw fail('too_large', 'the page\'s text is too long to store as one source');
  const publisher = r.meta.publisher || siteName(at.u.hostname), title = r.meta.title || name || at.u.hostname;
  const href = at.u.href.length <= 2000 && /^https?:\/\/[^\s"'<>]+$/i.test(at.u.href) ? at.u.href : '';
  return {meta: {key: proposeKey({publisher: r.meta.publisher, host: at.u.hostname, title, date: r.meta.date}), title: title.slice(0, 400), publisher: publisher.slice(0, 200), date: r.meta.date, url: href, accessed: today(), kind: 'web'},
    text: r.text, sections: r.sections};
}
function decodeURIComponentSafe(s){ try { return decodeURIComponent(s); } catch (e) { return s; } }
