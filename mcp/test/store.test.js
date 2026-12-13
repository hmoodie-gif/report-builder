// The document store the MCP App writes to (lib/store.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {Store} = createRequire(import.meta.url)('../../lib/store.js');

test('a Snapshot path with ~ (snapshots/<draft>~<n>) saves, reads back and lists', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-store-'));
  const s = new Store(dir);
  s.set('snapshots/main~3', {name: 'Before Claude\'s edit'});
  assert.deepEqual(s.get('snapshots/main~3'), {exists: true, data: {name: 'Before Claude\'s edit'}});
  assert.deepEqual(s.list('snapshots').map(d => d.id), ['main~3']);
});

test('paths that leave the store are still refused', () => {
  const s = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-store-')));
  for (const p of ['drafts/..', '../x/y', 'drafts/a/b', 'drafts/a b', 'drafts/~/..']) assert.throws(() => s.set(p, {}), /not a document path/, p);
});

// #50: the store keeps every document's format version as written: v (and a manifest's formatVersion) is never added, changed or dropped
test('format versions pass through unchanged: the committed fixtures, a newer document and one without v', () => {
  const fx = path.join(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), 'tests', 'fixtures', 'formats', 'store');
  const s = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-store-')));
  const docs = {'drafts/newer': {v: 99, sections: [], future: {x: 1}}, 'pack/manifest': {formatVersion: 3, title: 'T'}, 'drafts/old': {sections: []}};
  for (const f of fs.readdirSync(fx, {recursive: true}).filter(f => f.endsWith('.json'))) docs[f.replace(/\\/g, '/').slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(fx, f), 'utf8'));
  for (const [p, d] of Object.entries(docs)) s.set(p, d);
  for (const [p, d] of Object.entries(docs)) assert.deepEqual(s.get(p).data, d, p);
  assert.equal('v' in s.get('drafts/old').data, false, 'no version is added');
});
