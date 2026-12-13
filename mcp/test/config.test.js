// Settings as the install bundle passes them: Claude Desktop leaves ${user_config.x} unsubstituted when an optional
// setting is empty, the reports folder falls back to Documents/Report Builder, and a near-miss Research folder is fixed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {resolveConfig} from '../lib/config.js';
import {makeFixture} from './fixture.js';

test('empty or unsubstituted settings count as unset; the default reports folder is used but not created', () => {
  const dflt = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cfg ')), 'Report Builder');
  const cfg = resolveConfig(['--builder', '/b'], {RB_RESEARCH: '${user_config.research_folder}', RB_REPORTS: '  ', RB_REPORTS_DEFAULT: dflt});
  assert.equal(cfg.research, null);
  assert.equal(cfg.reports, dflt);
  assert.ok(!fs.existsSync(dflt), 'not made until a report is');
  assert.equal(cfg.builder, path.resolve('/b'));
});

test('an unsubstituted default falls back to the home Documents folder', () => {
  const cfg = resolveConfig([], {RB_REPORTS_DEFAULT: '${DOCUMENTS}/Report Builder'});
  assert.equal(cfg.reports, path.join(os.homedir(), 'Documents', 'Report Builder'));
});

test('a set reports folder wins over the default; no default without RB_REPORTS_DEFAULT', () => {
  const fx = makeFixture();
  try {
    assert.equal(resolveConfig([], {RB_REPORTS: fx.reports, RB_REPORTS_DEFAULT: '/elsewhere'}).reports, fx.reports);
    assert.equal(resolveConfig(['--research', fx.research], {}).reports, null);
  } finally { fx.cleanup(); }
});

test('the Research folder is found when the report-builder folder is given instead', () => {
  const fx = makeFixture();
  try {
    const cfg = resolveConfig([], {RB_RESEARCH: fx.builder});
    assert.equal(cfg.research, fx.research);
    assert.deepEqual(cfg.problems, []);
    assert.ok(resolveConfig([], {RB_RESEARCH: fx.root}).problems.length, 'a folder with no workspaces.json is reported');
  } finally { fx.cleanup(); }
});

test('the older layout still works: workspaces.json and packs inside <Research>/tools/report-builder (until #63)', async () => {
  const fx = makeFixture();
  try {
    const W = (await import('../../lib/workspaces.js')).default;
    fs.renameSync(path.join(fx.packs, 'workspaces.json'), path.join(fx.builder, 'workspaces.json'));
    fs.renameSync(fx.demoDir, path.join(fx.builder, 'packs', 'demo'));
    const cfg = resolveConfig(['--research', fx.research], {});
    assert.equal(cfg.research, fx.research);
    assert.deepEqual(cfg.problems, []);
    const demo = W.load(fx.research).find(w => w.id === 'demo');
    assert.equal(W.pageFile(fx.research, demo), path.join(fx.builder, 'packs', 'demo', 'dist', 'stable.html'));
  } finally { fx.cleanup(); }
});

test('a pack in the builder wins over one of the same name in builder-packs, as packpaths.py has it', async () => {
  const fx = makeFixture();
  try {
    const W = (await import('../../lib/workspaces.js')).default;
    assert.equal(W.packDir(fx.research, 'demo'), fx.demoDir);
    fs.mkdirSync(path.join(fx.builder, 'packs', 'demo'), {recursive: true});
    fs.writeFileSync(path.join(fx.builder, 'packs', 'demo', 'pack.json'), '{}');
    assert.equal(W.packDir(fx.research, 'demo'), path.join(fx.builder, 'packs', 'demo'));
  } finally { fx.cleanup(); }
});
