// npm run pack: builds the Claude Desktop install bundle, dist/tia-report-builder-<version>.mcpb (ticket #37, mcp/INSTALL.md).
// The bundle is self-contained: the server, the built bridge, the production node_modules, the lib/ files the
// server requires, and a freshly built base template page, laid out as in this repo (mcp/, lib/,
// packs/base/dist/) so the server's relative paths hold. Workspace pages are not in it: with the Research folder set,
// they are read from the pack's own folder (<Research>/builder-packs/<pack>/dist/) on the user's disk.
//   node pack.js                   build everything, validate with the official mcpb tooling, pack
//   node pack.js --no-base-build   use packs/base/dist/report-builder.html as it is (no Python needed)
// Plain Node and the mcpb package's own CLI: no shell, so it runs the same on Windows.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const MCP = path.dirname(fileURLToPath(import.meta.url));
const BUILDER = path.dirname(MCP);
const PKG = JSON.parse(fs.readFileSync(path.join(MCP, 'package.json'), 'utf8'));
const STAGE = path.join(MCP, 'dist', 'bundle');
const OUT = path.join(MCP, 'dist', `tia-report-builder-${PKG.version}.mcpb`);
const MCPB_CLI = path.join(MCP, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js');
const argv = process.argv.slice(2);

const say = m => process.stdout.write(m + '\n');
const die = m => { process.stderr.write('pack: ' + m + '\n'); process.exit(1); };
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, {stdio: 'inherit', ...opts});
  if (r.error) return {ok: false, missing: r.error.code === 'ENOENT', error: r.error};
  return {ok: r.status === 0, status: r.status};
};

// 1. the bridge (dist/bridge.js)
if (!run(process.execPath, [path.join(MCP, 'build.js')]).ok) die('building dist/bridge.js failed');

// 2. the base template page (python build.py base), the page standalone reports open on
const basePage = path.join(BUILDER, 'packs', 'base', 'dist', 'report-builder.html');
if (!argv.includes('--no-base-build')){
  const pythons = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  let built = false, tried = [];
  for (const py of pythons){
    const r = run(py, ['-I', 'build.py', 'base', ''], {cwd: BUILDER, env: {...process.env, PYTHONUTF8: '1'}});
    if (r.ok){ built = true; break; }
    tried.push(py);
    if (!r.missing) die(`${py} build.py base failed (exit ${r.status})`);
  }
  if (!built) die(`no Python found (tried ${tried.join(', ')}). Install Python, or run with --no-base-build to use the page already in packs/base/dist/`);
}
if (!fs.existsSync(basePage)) die(`${basePage} is missing: run python build.py base "" in ${BUILDER}`);

// 3. stage the bundle folder
fs.rmSync(STAGE, {recursive: true, force: true});
const stageMcp = path.join(STAGE, 'mcp');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), {recursive: true}); fs.cpSync(from, to, {recursive: true}); };
copy(path.join(MCP, 'server.js'), path.join(stageMcp, 'server.js'));
copy(path.join(MCP, 'lib'), path.join(stageMcp, 'lib'));
copy(path.join(MCP, 'dist', 'bridge.js'), path.join(stageMcp, 'dist', 'bridge.js'));
copy(path.join(MCP, 'dist', 'card-view.html'), path.join(stageMcp, 'dist', 'card-view.html')); // the inline card view (F70)
const {devDependencies: _dev, scripts: _scripts, ...runtimePkg} = PKG;
fs.writeFileSync(path.join(stageMcp, 'package.json'), JSON.stringify(runtimePkg, null, 2) + '\n');

// production dependencies: the closure of package.json dependencies, resolved the way Node does (nested first)
const nm = path.join(MCP, 'node_modules');
const resolveDep = (name, fromDir) => {
  for (let d = fromDir; ; d = path.dirname(d)){
    const p = path.join(d, 'node_modules', name);
    if (fs.existsSync(path.join(p, 'package.json'))) return p;
    if (d === MCP || path.dirname(d) === d) return null;
  }
};
const prod = new Set();
const walk = (deps, fromDir, optional) => {
  for (const name of Object.keys(deps || {})){
    const dir = resolveDep(name, fromDir);
    if (!dir){ if (optional) continue; die(`dependency ${name} is not installed: run npm ci in ${MCP}`); }
    if (prod.has(dir)) continue;
    prod.add(dir);
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    walk(p.dependencies, dir, false);
    walk(p.optionalDependencies, dir, true);
    walk(Object.fromEntries(Object.keys(p.peerDependencies || {}).map(k => [k, ''])), dir, true);
  }
};
walk(PKG.dependencies, MCP, false);
// pdf.js (the PDF reader, lib/pdf-worker.js) is used for text only: its optional canvas package (a native binary for
// drawing pages) is left out, and of pdf.js itself only the two files the reader imports, the character maps and the licence go in
for (const dir of [...prod]) if (/[\\/]@napi-rs[\\/]/.test(path.relative(MCP, dir))) prod.delete(dir);
const PDFJS_KEEP = /^(?:package\.json|LICENSE|legacy|legacy[\\/]build|legacy[\\/]build[\\/]pdf(?:\.worker)?\.min\.mjs|cmaps(?:[\\/].*)?)$/;
// copy each package's own files; its nested node_modules only where they hold production dependencies
const tops = [...prod].sort();
for (const dir of tops){
  const rel = path.relative(MCP, dir);
  fs.cpSync(dir, path.join(stageMcp, rel), {recursive: true, filter: src => {
    const r = path.relative(dir, src);
    if (path.basename(dir) === 'pdfjs-dist' && r && !PDFJS_KEEP.test(r)) return false;
    if (!r.startsWith('node_modules')) return true;
    if (r === 'node_modules' || /^node_modules[\\/](@[^\\/]+)$/.test(r)) return true;
    const pkgDir = r.match(/^node_modules[\\/](@[^\\/]+[\\/][^\\/]+|[^@\\/][^\\/]*)/);
    return !!pkgDir && prod.has(path.join(dir, pkgDir[0]));
  }});
}
say(`pack: ${prod.size} production packages`);

// lib/ files the server requires (relative requires followed), so ../../lib resolves inside the bundle
const SHARED_LIB = path.join(BUILDER, 'lib');
const needed = new Set();
const requiresIn = (file, re) => [...fs.readFileSync(file, 'utf8').matchAll(re)].map(m => m[1]);
const addShared = name => {
  const f = path.join(SHARED_LIB, name.endsWith('.js') ? name : name + '.js');
  if (needed.has(f)) return;
  if (!fs.existsSync(f)) die(`the server requires ${f}, which is missing`);
  needed.add(f);
  for (const n of requiresIn(f, /require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)) addShared(n);
};
const serverFiles = [path.join(MCP, 'server.js'), ...fs.readdirSync(path.join(MCP, 'lib')).filter(f => f.endsWith('.js')).map(f => path.join(MCP, 'lib', f))];
for (const f of serverFiles) for (const n of requiresIn(f, /['"](?:\.\.\/)+lib\/([^'"]+)['"]/g)) addShared(n);
for (const f of needed) copy(f, path.join(STAGE, 'lib', path.basename(f)));
fs.writeFileSync(path.join(STAGE, 'lib', 'package.json'), JSON.stringify({private: true, type: 'commonjs'}, null, 2) + '\n');
say(`pack: lib: ${[...needed].map(f => path.basename(f)).join(', ')}`);

copy(basePage, path.join(STAGE, 'packs', 'base', 'dist', 'report-builder.html'));
for (const f of ['LICENSE', 'NOTICE']) copy(path.join(BUILDER, f), path.join(STAGE, f));
copy(path.join(BUILDER, 'assets', 'icon', 'book-512.png'), path.join(STAGE, 'icon.png'));   // the release icon: a simple book

// 4. the manifest (MCPB manifest 0.3, the version the MCPB spec calls current; see INSTALL.md)
const manifest = {
  manifest_version: '0.3',
  name: 'tia-report-builder',
  display_name: 'TIA Report Builder',
  version: PKG.version,
  description: 'Opens a TIA report\'s builder inside Claude: drafts, evidence cards and framework, saved in the report\'s own folder.',
  long_description: 'The TIA report builder as an MCP App. With your Research folder set, every builder workspace in builder-packs/workspaces.json opens from its built page, with its drafts in <item>/builder/store/. Standalone reports on the base template are kept in the reports folder. Ask Claude to open a report.',
  author: {name: 'Threat Informed Advisory (TIA)'},
  license: 'Apache-2.0',
  icon: 'icon.png',
  homepage: 'https://github.com/hmoodie-gif/report-builder',
  privacy_policies: ['https://github.com/hmoodie-gif/report-builder/blob/main/PRIVACY.md'],
  server: {
    type: 'node',
    entry_point: 'mcp/server.js',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/mcp/server.js', '--builder', '${__dirname}'],
      env: {
        RB_RESEARCH: '${user_config.research_folder}',
        RB_REPORTS: '${user_config.reports_folder}',
        RB_REPORTS_DEFAULT: '${DOCUMENTS}/Report Builder'
      }
    }
  },
  tools: [{name: 'open_report', description: 'Open a TIA report in the report builder, beside the chat, or list the reports that can be opened.'},
    {name: 'list_drafts', description: 'List the reports and their drafts.'}, {name: 'read_draft', description: 'Read a draft: sections, claims, paragraphs and cited cards.'},
    {name: 'find_evidence', description: 'Search or read a report\'s evidence cards.'}, {name: 'check_quote', description: 'Check a citation against its card, word for word.'},
    {name: 'suggest_edit', description: 'Suggest a card or a paragraph for a draft section; the analyst accepts or dismisses it in the builder.'},
    {name: 'link_artifact', description: 'Link a report to its Claude artifact, its master copy, so opening the report gives that link.'},
    {name: 'show_card', description: 'Show one evidence card inline in the chat.'}, {name: 'show_section', description: 'Show one draft section inline in the chat, with the cards it cites.'}],
  keywords: ['report', 'threat intelligence', 'mcp-app'],
  compatibility: {runtimes: {node: '>=20.0.0'}},
  user_config: {
    research_folder: {
      type: 'directory',
      title: 'Research folder',
      description: 'Optional. The Research folder that holds builder-packs/workspaces.json. Its builder workspaces open from their built pages (python build.py <pack> first). Leave empty to use standalone reports only.',
      required: false
    },
    reports_folder: {
      type: 'directory',
      title: 'Reports folder',
      description: 'Optional. Where standalone reports on the base template are kept, one subfolder each. Empty means Documents\\Report Builder, made when the first report is.',
      required: false
    }
  }
};
fs.writeFileSync(path.join(STAGE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// 5. validate and pack with the official tooling
if (!fs.existsSync(MCPB_CLI)) die('the mcpb tooling is missing: run npm ci in ' + MCP);
if (!run(process.execPath, [MCPB_CLI, 'validate', path.join(STAGE, 'manifest.json')]).ok) die('the manifest does not validate');
fs.rmSync(OUT, {force: true});
if (!run(process.execPath, [MCPB_CLI, 'pack', STAGE, OUT]).ok) die('mcpb pack failed');
const buf = fs.readFileSync(OUT);
say(`pack: ${OUT}`);
say(`pack: ${buf.length} bytes, sha256 ${createHash('sha256').update(buf).digest('hex')}`);
