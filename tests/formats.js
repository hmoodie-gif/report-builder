/* Headless test of format versions (#50), run on the base build against runtime-stub.js by run_runtime.py.
   window.__CASE__: 'fixtures' (tests/fixtures/formats/store: one document of every kind, as the builder saved them before versions;
   each loads and saves back with its version set and nothing else changed), 'newer' (documents from a newer builder open read-only,
   the rest stay editable) or 'migrate' (a test-only drafts/* migration 1 -> 2 runs once on load and is written only on the next save).
   Each check is "ok ..." or "FAIL ...". */
(function(){
  const out = [], $ = s => document.querySelector(s);
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
  const strip = (d, ...ks) => { const o = JSON.parse(JSON.stringify(d || {})); for (const k of ks) delete o[k]; return o; };
  const db = p => __db.docs.get(p);
  const F = window.__SEED__ || {};
  // a saved document equals the fixture plus its version, ignoring the fields a save always renews
  const savedBack = (name, path, field, ...renewed) => {
    const want = strip({...F[path], [field || 'v']: 1}, ...renewed), got = strip(db(path), ...renewed);
    ok(`${name}: saved back with ${field || 'v'} set, otherwise unchanged`, canon(got) === canon(want), canon(got) + '  vs  ' + canon(want));
  };
  const run = async () => {
    await wait(1500);
    if (window.__CASE__ === 'fixtures'){
      const kinds = new Set(Object.keys(F).map(p => FMT.kindOf(p)));
      ok('every fixture is a known document kind', Object.keys(F).every(p => FMT.kindOf(p)), Object.keys(F).filter(p => !FMT.kindOf(p)).join());
      ok('every document kind has a fixture', FMT.kinds.every(k => kinds.has(k)), FMT.kinds.filter(k => !kinds.has(k)).join());
      ok('loading writes nothing', __db.writes.filter(p => !/focus/.test(p)).length === 0, __db.writes.join());
      ok('the fixture draft loads', canon(state.sections) === canon(F['drafts/main'].sections), canon(state.sections));
      // drafts/*: the page's own save
      scheduleSave(); await wait(1200);
      savedBack('drafts/*', 'drafts/main', 'v', 'updatedAt', 'page');
      // canvases/*
      ok('the fixture canvas loads', canon(canvasState) === canon(strip(F['canvases/main'], 'updatedAt')), canon(canvasState));
      scheduleCvSave(); await wait(1000);
      savedBack('canvases/*', 'canvases/main', 'v', 'updatedAt');
      // meta/drafts
      await writeIndex(drafts.list); await wait(100);
      savedBack('meta/drafts', 'meta/drafts', 'v', 'updatedAt');
      // meta/plan (written with v: 1 before #50 too) and meta/flow
      plSync.schedule(); flSync.schedule(); await wait(1200);
      savedBack('meta/plan', 'meta/plan');
      savedBack('meta/flow', 'meta/flow');
      // meta/framework (no longer edited in the page; an unfinished save is still written)
      fwStore.pending = true; await flushFw(); await wait(100);
      savedBack('meta/framework', 'meta/framework');
      // meta/settings, the edit record, Snapshots
      await ckSetSetting(F['meta/settings'].claudeEdits); await wait(100);
      savedBack('meta/settings', 'meta/settings');
      const e = ck.list.find(x => x.id === 'ce-00000000a1');
      ok('the edit record entry loads', !!e);
      if (e){ await ckPut(e); await wait(100); savedBack('claudeEdits/*', 'claudeEdits/ce-00000000a1'); }
      await snapTake('main', 'Named', {name: 'Draft 1', sections: []}); await wait(100);
      const idx = db('snapshotIndex/main');
      ok('snapshotIndex/*: saved back with v set, the old entry unchanged', idx.v === 1 && canon(idx.list[0]) === canon(F['snapshotIndex/main'].list[0]) && idx.list.length === 2, canon(idx));
      const sn = db('snapshots/main~2');
      ok('snapshots/*: a new Snapshot carries v, and its draft carries its own', sn && sn.v === 1 && sn.draft.v === 1, canon(sn));
      const old = fmtLoad('snapshots/*', F['snapshots/main~1']);
      ok('snapshots/*: the fixture loads unchanged', !old.newer && canon(old.doc) === canon(F['snapshots/main~1']));
      // suggestions/* (the page only reads them)
      ok('suggestions/*: the fixture loads', sg.list.some(x => x.id === 'sg-aaaa000001'), canon(sg.list));
      // runtime evidence: the Evidence dialog's own write path
      await rtPut('pack/manifest', rt.manifest); savedBack('pack/manifest', 'pack/manifest', 'formatVersion');
      for (const id of ['F-01', 'INC-1', 'S-02']){ await rtPut('cards/' + id, rtRaw(id)); savedBack('cards/' + id, 'cards/' + id); }
      ok('cards/*: the fixture cards are in the library', ['F-01', 'INC-1', 'S-02'].every(id => CARDS.has(id) && !CARDS.get(id).gone));
      await rtPut('tables/incidents', rt.tables.incidents); savedBack('tables/*', 'tables/incidents');
      // blueprints/*: the report's own blueprint, read and saved through the one reader and writer
      ok('blueprints/*: the fixture is offered', !!bpGet('u-weekly-note') && bpGet('u-weekly-note').sections.length === 2, canon(ubp.skipped));
      if (bpGet('u-weekly-note')){ await bpSave(bpGet('u-weekly-note'), {replace: true}); savedBack('blueprints/*', 'blueprints/u-weekly-note', 'v', 'updatedAt'); }
      // meta/cardedits (built packs only): the reader and the writer the page uses
      const ce = fmtSave('meta/cardedits', JSON.parse(JSON.stringify(ceSanitize(fmtLoad('meta/cardedits', F['meta/cardedits']).doc))));
      ok('meta/cardedits: read and written back with v set, otherwise unchanged', canon(strip(ce, 'updatedAt')) === canon(strip({...F['meta/cardedits'], v: 1}, 'updatedAt')), canon(ce));
      // documents the page only writes (focus, meta/seeded) or never reads (meta/artifact, the MCP App's): read through the registry unchanged
      for (const p of ['focus/local', 'meta/seeded', 'meta/artifact']){ const r = fmtLoad(FMT.kindOf(p), F[p]); ok(`${p}: loads unchanged`, !r.newer && canon(r.doc) === canon(F[p])); }
      return;
    }
    if (window.__CASE__ === 'newer'){
      const before = canon(db('drafts/main')), msg = 'Saved by a newer Report Builder (format 99). Update the builder to edit it.';
      ok('newer draft: opens read-only', store.mode === 'readonly' && store.newer === 99 && document.body.classList.contains('ro'), store.mode + ' ' + store.newer);
      ok('newer draft: shows what it can', state.sections.length === 1 && state.sections[0].title === 'From the future', canon(state.sections));
      ok('newer draft: the banner says why', !$('#saveNote').hidden && $('#saveNote').textContent.includes(msg), $('#saveNote').textContent);
      ok('newer draft: the status says view only', /newer format/.test($('#status').textContent), $('#status').textContent);
      state.sections[0].title = 'Changed here'; scheduleSave(); await flush(); await wait(900);
      ok('newer draft: never written', canon(db('drafts/main')) === before && !__db.writes.includes('drafts/main'), __db.writes.join());
      ok('newer list: read, never written: New draft waits', canEditDrafts() === false && await createDraft(false) === false && !__db.writes.includes('meta/drafts'));
      ok('newer list: the banner says so', /list of drafts was saved by a newer Report Builder \(format 7\)/.test($('#saveNote').textContent), $('#saveNote').textContent);
      await switchDraft('d-exec'); await wait(600);
      ok('other draft: editable', store.mode === 'saved' && !document.body.classList.contains('ro') && !$('#saveNote').textContent.includes(msg), store.mode);
      addPoint(state.sections[0] ? state.sections[0].id : null, 0, 'Still editable'); await wait(1200);
      const ex = db('drafts/d-exec');
      ok('other draft: saved with v 1', ex.v === 1 && JSON.stringify(ex).includes('Still editable'), canon(ex));
      await switchDraft('d-three'); await wait(600);
      ok('newer canvas: its draft is read-only', store.mode === 'readonly' && cvStore.newer === 5 && $('#saveNote').textContent.includes('canvas was saved by a newer Report Builder (format 5)'), store.mode + ' ' + $('#saveNote').textContent);
      scheduleSave(); scheduleCvSave(); await wait(1200);
      ok('newer canvas: neither document written', !__db.writes.includes('drafts/d-three') && !__db.writes.includes('canvases/d-three'), __db.writes.join());
      await switchDraft('d-exec'); await wait(600);
      ok('back on the other draft: editable again', store.mode === 'saved', store.mode);
      ok('newer plan: read-only, with the banner', plSync.newer === 3 && (plEdit(d => { d.why.kj = 'x'; }), !__db.writes.includes('meta/plan')));
      document.querySelector('.tab[data-tab="plan"]')?.click(); await wait(300);
      ok('newer plan: the Framework tab says so', /report plan was saved by a newer Report Builder \(format 3\)/.test(($('#plan') || {}).textContent || ''), ($('#plan') || {}).textContent);
      ok('newer card: not shown, listed with the reason', !CARDS.has('N-9') && rt.skipped.some(x => x.id === 'N-9' && x.code === 'card-newer' && /saved by a newer Report Builder \(format 4\)/.test(x.msg)), JSON.stringify(rt.skipped));
      let refused = ''; try { await rtPut('cards/N-9', rtRaw('N-9')); } catch (err) { refused = err.code; }
      ok('newer card: never written over', refused === 'newer_format' && db('cards/N-9').v === 4);
      ok('other cards: still shown', CARDS.has('F-01'));
      return;
    }
    if (window.__CASE__ === 'migrate'){
      ok('test migration: drafts/* is at version 2 in this page', FMT.current('drafts/*') === 2);
      ok('test migration: ran on load, in memory', state.sections[0].title === 'One (v2)' && window.__MIGRATED__ === 1, state.sections[0].title + ' ' + window.__MIGRATED__);
      ok('test migration: nothing written on load', !__db.writes.includes('drafts/main') && db('drafts/main').v === undefined && db('drafts/main').sections[0].title === 'One', __db.writes.join());
      addPoint(state.sections[0].id, 0, 'An edit'); await wait(1200);
      const m = db('drafts/main');
      ok('test migration: written with the next save, once', m.v === 2 && m.sections[0].title === 'One (v2)', canon(m));
      setActive('main'); await wait(600); // what a reload does: this browser's copy, then the store's
      ok('test migration: a version 2 draft is not migrated again', state.sections[0].title === 'One (v2)' && window.__MIGRATED__ === 1, state.sections[0].title + ' ' + window.__MIGRATED__);
      await switchDraft('d-two'); await wait(600);
      ok('test migration: a draft already at version 2 opens as it is', state.sections[0].title === 'Two' && window.__MIGRATED__ === 1, state.sections[0].title);
      return;
    }
    ok('known case', false, window.__CASE__);
  };
  const done = extra => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + (extra || ''); document.body.appendChild(o); };
  window.addEventListener('load', () => setTimeout(() => run().then(() => done(), e => done('\nFATAL ' + e.stack)), 100));
})();
