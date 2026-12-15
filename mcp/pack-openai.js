// npm run pack:openai: writes the ChatGPT desktop app plugin, ../openai-plugin/ (ticket #142, spec #141).
// The plugin installs from GitHub (.agents/plugins/marketplace.json, a local source in the cloned repo), so the folder is committed and
// must run as it is: no npm install, no build step on the user's PC. The server is bundled with its npm packages into
// one file by esbuild; the files it reads at run time sit beside it in the layout the server expects (the same layout
// as the .mcpb bundle, pack.js):
//   plugin.json, mcp.json, assets/icon.png          the plugin (portable root manifest, local stdio server)
//   mcp/lib/server.mjs                               server.js + lib/*.js + npm packages (lib/ so MCP_DIR and the
//                                                    ../../lib requires resolve exactly as in the repo)
//   mcp/lib/pdf-worker.mjs, mcp/pdfjs/cmaps/        the PDF reader's own thread (lib/pdf-worker.js bundled with pdf.js) and
//                                                    pdf.js's character maps, which it reads by name
//   mcp/package.json, mcp/dist/bridge.js, mcp/dist/card-view.html
//   lib/*.js                                         the store code the server requires (CommonJS, copied)
//   packs/base/dist/report-builder.html              the base page: the plugin's tested copy (plugin_build.py)
//   examples/ai-attack-frameworks/                   the AI Attack Framework report (python build.py artex): its
//                                                    built page, example.json and seed-store/ (plan and draft)
//   skills/<name>/                                   the skills (#145): report-writing* copied from plugin/skills (one copy
//                                                    for both apps), the rest from plugin-src/openai-skills (they work
//                                                    through this server's tools, not a Claude artifact's database)
//   LICENSE, NOTICE, THIRD-PARTY-LICENSES.txt  licence texts of the bundled npm packages
//   node pack-openai.js           write the folder
//   node pack-openai.js --check   write nothing; exit 1 and name each file that differs from what a build would write
// Nothing Claude uses changes: the Claude plugin, .mcpb and server code are untouched by this script.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const MCP = path.dirname(fileURLToPath(import.meta.url));
const BUILDER = path.dirname(MCP);
const OUT = path.join(BUILDER, 'openai-plugin');
const PKG = JSON.parse(fs.readFileSync(path.join(MCP, 'package.json'), 'utf8'));
const check = process.argv.includes('--check');
const die = m => { process.stderr.write('pack-openai: ' + m + '\n'); process.exit(1); };

// 1. the bridge and card view (dist/)
if (spawnSync(process.execPath, [path.join(MCP, 'build.js')], {stdio: 'inherit'}).status !== 0) die('building dist/ failed');

// 2. the server, one ESM file. The entry sets the default reports folder (Documents\Report Builder, made on the first
// new report) the way the .mcpb manifest does, since a plugin's mcp.json has no install-time settings, and the host
// (RB_HOST=openai: the sidebar settings page, ChatGPT wording, no artifact links; lib/config.js).
const entry = `if (process.env.RB_REPORTS_DEFAULT === undefined) process.env.RB_REPORTS_DEFAULT = '';\nif (process.env.RB_HOST === undefined) process.env.RB_HOST = 'openai';\nawait import(${JSON.stringify(path.join(MCP, 'server.js'))});\n`;
const server = await build({
  stdin: {contents: entry, resolveDir: MCP, sourcefile: 'openai-entry.js', loader: 'js'},
  absWorkingDir: MCP, // comment paths in the output are relative to this, so the build is the same from any folder
  write: false, bundle: true, format: 'esm', platform: 'node', target: 'node20',
  minify: false, legalComments: 'none', logLevel: 'warning', metafile: true,
  // some packages are CommonJS: give the bundle a real require
  banner: {js: "import {createRequire as __rbCreateRequire} from 'node:module'; const require = __rbCreateRequire(import.meta.url);"}
});
let serverJs = server.outputFiles[0].text;
// esbuild names the stdin file and source paths in comments; keep the output free of this machine's paths
serverJs = serverJs.replace(/^\/\/ .*$/gm, line => line.includes(BUILDER) || line.includes(MCP) ? '' : line).replace(/\n{3,}/g, '\n\n');
if (serverJs.includes(BUILDER)) die('the server bundle holds a path from this machine');

// the PDF reader's thread, one ESM file with pdf.js inside: the server starts it as a worker, so it cannot be part of server.mjs
// pdf.js asks Node for its optional drawing package (@napi-rs/canvas, a native binary) by name when it loads. The reader
// takes text only and the plugin carries no node_modules, but Node would still look in every folder above the plugin. So
// the name is swapped for one Node refuses without looking anywhere; pdf.js already carries on without the package.
const NO_CANVAS = 'node:report-builder-no-canvas';
const noCanvas = {name: 'no-canvas', setup(b){
  b.onLoad({filter: /[\\/]pdfjs-dist[\\/].*\.mjs$/}, async a => ({contents: (await fs.promises.readFile(a.path, 'utf8')).replaceAll('@napi-rs/canvas', NO_CANVAS), loader: 'js'}));
}};
const pdfWorker = await build({
  entryPoints: [path.join(MCP, 'lib', 'pdf-worker.js')], absWorkingDir: MCP,
  write: false, bundle: true, format: 'esm', platform: 'node', target: 'node22',
  minify: true, legalComments: 'none', logLevel: 'warning', metafile: true, plugins: [noCanvas]
});
let pdfWorkerJs = pdfWorker.outputFiles[0].text.replace(/^\/\/ .*$/gm, line => line.includes(BUILDER) || line.includes(MCP) ? '' : line);
if (pdfWorkerJs.includes(BUILDER)) die('the PDF reader bundle holds a path from this machine');
if (pdfWorkerJs.includes('@napi-rs/canvas') || !pdfWorkerJs.includes(NO_CANVAS)) die('the PDF reader bundle could still load the native drawing package');

// 3. what goes in the folder: {relative path: Buffer}
const files = {};
const put = (rel, data) => { files[rel] = Buffer.isBuffer(data) ? data : Buffer.from(data); };
const json = v => JSON.stringify(v, null, 2) + '\n';
put('mcp/lib/server.mjs', serverJs);
put('mcp/lib/pdf-worker.mjs', pdfWorkerJs);
const CMAPS = path.join(MCP, 'node_modules', 'pdfjs-dist', 'cmaps');
for (const f of fs.readdirSync(CMAPS).sort()) put('mcp/pdfjs/cmaps/' + f, fs.readFileSync(path.join(CMAPS, f)));
put('mcp/package.json', json({name: PKG.name, version: PKG.version, private: true, type: 'module', engines: PKG.engines}));
put('mcp/dist/bridge.js', fs.readFileSync(path.join(MCP, 'dist', 'bridge.js')));
put('mcp/dist/card-view.html', fs.readFileSync(path.join(MCP, 'dist', 'card-view.html')));

// lib/ files the server requires, following their relative requires (as pack.js does)
const SHARED_LIB = path.join(BUILDER, 'lib');
const needed = new Set();
const addShared = name => {
  const f = path.join(SHARED_LIB, name.endsWith('.js') ? name : name + '.js');
  if (needed.has(f)) return;
  if (!fs.existsSync(f)) die(`the server requires ${f}, which is missing`);
  needed.add(f);
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)) addShared(m[1]);
};
for (const f of ['server.js', ...fs.readdirSync(path.join(MCP, 'lib')).filter(f => f.endsWith('.js')).map(f => path.join('lib', f))])
  for (const m of fs.readFileSync(path.join(MCP, f), 'utf8').matchAll(/['"](?:\.\.\/)+lib\/([^'"]+)['"]/g)) addShared(m[1]);
for (const f of [...needed].sort()) put('lib/' + path.basename(f), fs.readFileSync(f));
put('lib/package.json', json({private: true, type: 'commonjs'}));

// the base page: the copy the Claude plugin ships, which plugin_build.py takes from the last passing base build
const basePage = path.join(BUILDER, 'plugin', 'skills', 'make-builder', 'assets', 'report-builder.html');
if (!fs.existsSync(basePage)) die(`${basePage} is missing: run python -I plugin_build.py`);
put('packs/base/dist/report-builder.html', fs.readFileSync(basePage));
for (const f of ['LICENSE', 'NOTICE']) put(f, fs.readFileSync(path.join(BUILDER, f)));

// THIRD-PARTY-LICENSES.txt: the licence text of every npm package bundled into mcp/lib/server.mjs, mcp/lib/pdf-worker.mjs and mcp/dist/bridge.js
// (and card-view.html, which bundles the same packages as the bridge). esbuild drops the packages' own licence files,
// and their MIT, ISC and Apache-2.0 licences ask for the notice to travel with the code. The package list comes from
// esbuild's metafile, so a new dependency is picked up without editing this file.
const pkgOf = f => { const s = f.split('node_modules/').pop().split('/'); return s[0].startsWith('@') ? s[0] + '/' + s[1] : s[0]; };
const bundled = new Set([...Object.keys(server.metafile.inputs), ...Object.keys(pdfWorker.metafile.inputs)].filter(f => f.includes('node_modules/')).map(pkgOf));
for (const entry of [path.join(MCP, 'bridge', 'bridge.js'), path.join(MCP, 'view', 'card.js')]){
  const r = await build({entryPoints: [entry], bundle: true, write: false, metafile: true, format: 'iife', platform: 'browser', logLevel: 'silent'});
  for (const f of Object.keys(r.metafile.inputs)) if (f.includes('node_modules/')) bundled.add(pkgOf(f));
}
const licenceText = [];
for (const name of [...bundled].sort()){
  const dir = path.join(MCP, 'node_modules', ...name.split('/'));
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lic = fs.readdirSync(dir).filter(f => /^licen[cs]e/i.test(f)).sort()[0];
  if (!lic) die(`${name} has no licence file in node_modules: add its licence text by hand before shipping`);
  licenceText.push(`${'='.repeat(78)}\n${name} ${meta.version} (${meta.license})\n${'='.repeat(78)}\n\n${fs.readFileSync(path.join(dir, lic), 'utf8').replace(/\r\n/g, '\n').trim()}\n`);
}
put('THIRD-PARTY-LICENSES.txt', `Third-party code in this plugin

mcp/lib/server.mjs, mcp/lib/pdf-worker.mjs, mcp/dist/bridge.js and mcp/dist/card-view.html bundle the npm packages below (written by
npm run pack:openai in the Report Builder repository's mcp/ folder). Each package's licence text follows, as it
ships in the package. See also NOTICE.

${licenceText.join('\n')}`);

// the bundled example: the AI Attack Framework report (packs/artex), its built page with every card baked in and its
// plan and draft (packs/artex/example/store) to seed the report's own store on first open (lib/reports.js, examples)
const EXAMPLE = 'ai-attack-frameworks', EXAMPLE_TITLE = 'AI Attack Framework report';
const py = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
let builtArtex = false;
for (const cmd of py){
  const r = spawnSync(cmd, ['-I', 'build.py', 'artex', ''], {cwd: BUILDER, env: {...process.env, PYTHONUTF8: '1'}, encoding: 'utf8'});
  if (r.error && r.error.code === 'ENOENT') continue;
  if (r.status !== 0) die(`${cmd} build.py artex failed:\n${r.stderr || r.stdout}`);
  builtArtex = true; break;
}
if (!builtArtex) die('no Python found to build the AI Attack Framework page (python build.py artex)');
const artexPage = fs.readFileSync(path.join(BUILDER, 'packs', 'artex', 'dist', 'report-builder.html'), 'utf8');
if (!/<title>.*?<\/title>/s.test(artexPage)) die('the AI Attack Framework page has no <title>');
const titled = artexPage.replace(/<title>.*?<\/title>/s, `<title>${EXAMPLE_TITLE}</title>`);
put(`examples/${EXAMPLE}/report-builder.html`, titled);
put(`examples/${EXAMPLE}/example.json`, json({title: EXAMPLE_TITLE, pack: 'artex',
  blurb: 'Worked example: the rise of AI attack frameworks (ARTEX, Cairn, CyberStrikeAI and others), 341 evidence cards from 40 sources, with its plan and full draft.'}));
const seedRoot = path.join(BUILDER, 'packs', 'artex', 'example', 'store');
for (const f of fs.readdirSync(seedRoot, {recursive: true}).map(String).filter(f => f.endsWith('.json')).sort())
  put(`examples/${EXAMPLE}/seed-store/${f.split(path.sep).join('/')}`, fs.readFileSync(path.join(seedRoot, f)));
put('assets/icon.png', fs.readFileSync(path.join(BUILDER, 'assets', 'icon', 'book-512.png')));

// the skills (#145): every file under each skill folder, Markdown and Python only
const SHARED_SKILLS = ['report-writing', 'report-writing-orchestrator', 'report-writing-review'];
const OPENAI_SKILLS = path.join(BUILDER, 'plugin-src', 'openai-skills');
const putSkill = (name, dir) => {
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) die(`${dir} has no SKILL.md`);
  for (const f of fs.readdirSync(dir, {recursive: true}).map(String).filter(f => /\.(md|py)$/.test(f) && f !== 'evals.md').sort())
    put(`skills/${name}/${f.split(path.sep).join('/')}`, fs.readFileSync(path.join(dir, f)));
};
for (const name of SHARED_SKILLS) putSkill(name, path.join(BUILDER, 'plugin', 'skills', name));
for (const name of fs.readdirSync(OPENAI_SKILLS, {withFileTypes: true}).filter(d => d.isDirectory()).map(d => d.name).sort()){
  if (SHARED_SKILLS.includes(name)) die(`${name} is a shared skill: keep one copy, in plugin/skills`);
  putSkill(name, path.join(OPENAI_SKILLS, name));
}

// 4. the manifests: portable root plugin.json (Agent Plugins 1.0.0 + extensions.com.openai) and mcp.json (local stdio).
// developers.openai.com/codex/plugins/build, /plugins/build/plugins and /plugins/deploy/desktop-only (read 2026-12-08).
const REPO = 'https://github.com/hmoodie-gif/report-builder';
put('plugin.json', json({
  $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
  name: 'tia-report-builder',
  version: PKG.version,
  description: 'An evidence-first report builder for CTI analysts: open a report\'s builder in the ChatGPT desktop app, with drafts, evidence cards and framework saved in the report\'s own folder.',
  author: {name: 'Report Builder contributors', url: REPO},
  homepage: REPO,
  repository: REPO,
  license: 'Apache-2.0',
  keywords: ['cti', 'threat-intelligence', 'report', 'writing', 'evidence', 'mcp-app'],
  skills: './skills/',
  extensions: {
    'com.openai': {
      onboardingSkill: './skills/setup/SKILL.md',
      interface: {
        displayName: 'Report Builder',
        shortDescription: 'Build evidence-first CTI reports from your own folder.',
        longDescription: 'Open your reports from the Report Builder icon in the sidebar, full screen: Build, Framework, Canvas and Output, saved in each report\'s folder on your PC. ChatGPT can list and read drafts, load sources as evidence cards with every quote checked word for word, sharpen the plan, coach a section, and suggest edits you accept or dismiss in the builder (or make them directly, with a Snapshot first, once you switch a report to Edit directly on this settings page). Includes a worked example, the AI Attack Framework report. Desktop only: the server runs on your Windows PC with Node.js 20 or later.',
        developerName: 'Report Builder contributors',
        category: 'Productivity',
        capabilities: ['Interactive', 'Read', 'Write'],
        websiteURL: REPO,
        privacyPolicyURL: REPO + '/blob/main/PRIVACY.md',
        defaultPrompt: 'Open my reports in the report builder',
        composerIcon: './assets/icon.png',
        logo: './assets/icon.png'
      }
    }
  }
}));
put('mcp.json', json({
  $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
  mcpServers: {
    'tia-report-builder': {
      type: 'stdio',
      command: 'node',
      args: ['${PLUGIN_ROOT}/mcp/lib/server.mjs', '--builder', '${PLUGIN_ROOT}'],
      cwd: '${PLUGIN_ROOT}'
    }
  }
}));
put('README.md', `# Report Builder for the ChatGPT desktop app

An evidence-first report builder for CTI analysts, in the ChatGPT desktop app. It opens a report's builder beside the
chat (evidence cards with word-for-word quotes, a plan, and the draft) and saves everything in the report's own folder
on your computer. ChatGPT can read your drafts, search your cards, check a quote word for word and suggest edits that
you accept or dismiss. It can register a source from a link or a PDF on your disk, and export a draft as Markdown,
HTML or a Word document. The AI Attack Framework report comes with it as a worked example.

- **Needs:** the ChatGPT desktop app and Node.js 20 or later (22.13 or later to read a PDF as a source). The server
  runs on your computer; nothing is sent anywhere except what ChatGPT reads to help you, and it fetches a web page
  only when you ask for one as a source.
- **Install:** ${REPO}/blob/main/mcp/INSTALL.md, "ChatGPT desktop app".
- **Problems:** report them at ${REPO}/issues.
- **Licence:** Apache License 2.0 (\`LICENSE\`). Third-party code: \`NOTICE\` and \`THIRD-PARTY-LICENSES.txt\`.

This folder is generated by \`mcp/pack-openai.js\` (\`npm run pack:openai\` in \`mcp/\`). Do not edit it: change the
source and run that again.
`);

// 5. write, or compare
const existing = new Set();
const walk = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, {withFileTypes: true})){ const p = path.join(d, e.name); e.isDirectory() ? walk(p) : existing.add(path.relative(OUT, p).split(path.sep).join('/')); } };
walk(OUT);
// the example page carries its build date ("built": "YYYY-MM-DD"); a page that differs only there is current
const undated = b => b.toString('utf8').replace(/"built": *"[0-9-]*"/g, '"built": ""');
const same = (rel, buf) => { const have = fs.readFileSync(path.join(OUT, rel)); return have.equals(buf) || (rel.endsWith('/report-builder.html') && rel.startsWith('examples/') && undated(have) === undated(buf)); };
if (check){
  const bad = [];
  for (const [rel, buf] of Object.entries(files)) if (!existing.has(rel) || !same(rel, buf)) bad.push(rel);
  for (const rel of existing) if (!(rel in files)) bad.push(rel + ' (not written by a build)');
  if (bad.length){ process.stderr.write('pack-openai: openai-plugin/ is out of date (npm run pack:openai in mcp/):\n  ' + bad.join('\n  ') + '\n'); process.exit(1); }
  process.stdout.write('pack-openai: openai-plugin/ is current\n');
} else {
  // a file that is already current is left as it is, so a rebuild on another day does not change the example's date
  // and check_all.py (then CI's git status on openai-plugin/) sees no change where nothing changed
  const keep = new Set([...existing].filter(rel => rel in files && same(rel, files[rel])));
  for (const rel of existing) if (!keep.has(rel)) fs.rmSync(path.join(OUT, rel), {force: true});
  for (const [rel, buf] of Object.entries(files)){ if (keep.has(rel)) continue; const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), {recursive: true}); fs.writeFileSync(p, buf); }
  const size = Object.values(files).reduce((n, b) => n + b.length, 0);
  process.stdout.write(`pack-openai: ${OUT} (${Object.keys(files).length} files, ${(size / 1048576).toFixed(1)} MB)\n`);
}
