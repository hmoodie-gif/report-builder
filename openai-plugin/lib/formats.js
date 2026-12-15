// Format versions of every stored document (#50, spec #49): one registry, shared by the page and the folder-store tools.
// build.py inlines this file into engine/template.html (the /*__FORMATS__*/ placeholder); mcp/ requires it from here.
// validate_pack.py keeps the pack format number too (PACK_FORMAT); tests/test_formats.py fails when the two differ.
//
// Each document kind has a current version and an ordered list of migrations. migrations[0] turns a version 1 document into
// version 2, migrations[1] turns 2 into 3, and so on, so `current` is always migrations.length + 1. A document with no
// version is version 1, the shape every document had before versions (8 December 2026).
// Loading runs the steps a document needs, in memory: nothing is written on load. A save writes the current version.
// A document whose version is above `current` was saved by a newer builder: it is read as it is, never migrated, and
// never written over (the page opens it read-only). How to change a shape: DATA-MODEL.md, "Format versions".
'use strict';
const RB_FORMATS = (() => {
  // kind: where the documents live, the field that holds the version, the current version and the migrations (doc) => doc
  const KINDS = {
    'meta/drafts': {path: /^meta\/drafts$/, current: 1, migrations: []},
    'drafts/*': {path: /^drafts\/[^/]+$/, current: 1, migrations: []},
    'canvases/*': {path: /^canvases\/[^/]+$/, current: 1, migrations: []},
    'meta/framework': {path: /^meta\/framework$/, current: 1, migrations: []},
    'meta/plan': {path: /^meta\/plan$/, current: 1, migrations: []},
    'meta/flow': {path: /^meta\/flow$/, current: 1, migrations: []},
    'meta/cardedits': {path: /^meta\/cardedits$/, current: 1, migrations: []},
    'meta/settings': {path: /^meta\/settings$/, current: 1, migrations: []},
    'meta/seeded': {path: /^meta\/seeded$/, current: 1, migrations: []},
    'meta/artifact': {path: /^meta\/artifact$/, current: 1, migrations: []},
    'meta/draftopts': {path: /^meta\/draftopts$/, current: 1, migrations: []},  // each draft's blueprint, audience, format, questions and publication settings
    'suggestions/*': {path: /^suggestions\/[^/]+$/, current: 1, migrations: []},
    'claudeEdits/*': {path: /^claudeEdits\/[^/]+$/, current: 1, migrations: []},
    'snapshots/*': {path: /^snapshots\/[^/]+$/, current: 1, migrations: []},
    'snapshotIndex/*': {path: /^snapshotIndex\/[^/]+$/, current: 1, migrations: []},
    'focus': {path: /^(?:data\/users\/[^/]+\/focus|focus\/local)$/, current: 1, migrations: []},
    // the pack manifest: pack.json in a folder pack, pack/manifest in a runtime builder's database. Its version is `formatVersion`
    'pack/manifest': {path: /^pack\/manifest$/, current: 1, migrations: [], field: 'formatVersion'},
    'cards/*': {path: /^cards\/[^/]+$/, current: 1, migrations: []},
    'deletedCards/*': {path: /^deletedCards\/[^/]+$/, current: 1, migrations: []},  // a card delete_card took out, kept for restore_card (public #5)
    'tables/*': {path: /^tables\/[^/]+$/, current: 1, migrations: []},
    'sources/*': {path: /^sources\/[^/]+$/, current: 1, migrations: []},  // the Sources register (#44)
    'sourcetext/*': {path: /^sourcetext\/[^/]+$/, current: 1, migrations: []},
    'blueprints/*': {path: /^blueprints\/[^/]+$/, current: 1, migrations: []},  // the report's own blueprints
  };

  const isDoc = d => !!d && typeof d === 'object' && !Array.isArray(d);

  // extra: {kind: [migration, ...]} appended to the registry's own (tests only: a test-only 1 -> 2 step)
  function create(extra){
    const kinds = {};
    for (const [k, def] of Object.entries(KINDS)){
      const more = extra && Array.isArray(extra[k]) ? extra[k].filter(f => typeof f === 'function') : [];
      const migrations = [...def.migrations, ...more];
      kinds[k] = {path: def.path, field: def.field || 'v', migrations, current: migrations.length + 1};
    }
    const def = kind => { const d = kinds[kind]; if (!d) throw new Error('unknown document kind: ' + kind); return d; };
    // the kind a document path belongs to, or null (a path no kind claims is not versioned)
    const kindOf = path => { for (const [k, d] of Object.entries(kinds)) if (d.path.test(String(path || ''))) return k; return null; };
    const current = kind => def(kind).current;
    const field = kind => def(kind).field;
    // the version a document says it is: a whole number of 1 or more, else 1 (missing, or something else: today's shape)
    const versionOf = (kind, doc) => { const v = isDoc(doc) ? doc[def(kind).field] : undefined; return Number.isInteger(v) && v >= 1 ? v : 1; };
    // -> {doc, from, newer}: `doc` upgraded in memory to the current version (a copy; the input is never changed), or, when the
    // document is newer than this registry knows (`newer` is its version), the document itself, unchanged. Not a document: doc null.
    function upgrade(kind, doc){
      const d = def(kind);
      if (!isDoc(doc)) return {doc: null, from: 1, newer: 0};
      const from = versionOf(kind, doc);
      if (from > d.current) return {doc, from, newer: from};
      if (from === d.current) return {doc, from, newer: 0};
      let out = JSON.parse(JSON.stringify(doc));
      for (let v = from; v < d.current; v++){
        const next = d.migrations[v - 1](out);
        if (!isDoc(next)) throw new Error(`${kind}: the migration from version ${v} returned no document`);
        out = next;
      }
      out[d.field] = d.current;
      return {doc: out, from, newer: 0};
    }
    // a document about to be saved, marked with the current version (a copy). Only for a document already in the current shape.
    const stamp = (kind, doc) => ({...doc, [def(kind).field]: def(kind).current});
    // is this document from a newer builder? -> its version, or 0
    const newer = (kind, doc) => { const v = versionOf(kind, doc); return v > def(kind).current ? v : 0; };
    return {create, kinds: Object.keys(kinds), kindOf, current, field, versionOf, upgrade, stamp, newer};
  }
  return create(null);
})();
if (typeof module === 'object' && module && module.exports) module.exports = RB_FORMATS;
