"""No sideways scroll: load a built page at desktop widths, put cards on a draft, and check that nothing in the
library, the panel's other tabs or the board is wider than its box. Exits 1 on any overflow.

Usage: python -I tests/run_overflow.py <built.html> [<built.html> ...]
"""
import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import os


def find_chrome():
    """The shared lookup in tests/browser.py: RB_CHROME, then Playwright's Chromium, then Google Chrome."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("rb_browser", Path(__file__).resolve().parent / "browser.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.find_chrome()

SCRIPT = r"""
(function(){
  const out = [], tick = () => new Promise(r => setTimeout(r, 30));
  const over = sel => [...document.querySelectorAll(sel)].filter(n => n.offsetParent !== null && n.scrollWidth > n.clientWidth + 1)
    .map(n => (n.id || n.className.split(' ')[0]) + ' ' + n.scrollWidth + '>' + n.clientWidth);
  const wide = () => [...document.querySelectorAll('.lib-list .card, #fwBody .element, #board .element, #board .sec')].filter(n => {
    const p = n.parentElement.getBoundingClientRect(), r = n.getBoundingClientRect(); return n.offsetParent !== null && r.right > p.right + 1; })
    .map(n => (n.dataset.card || n.dataset.element || n.dataset.sec || n.className) + ' sticks out');
  async function run(){
    // a draft with the longest-id cards of every type, so long names are on the board and in the Elements tab
    const byType = {}; DATA.cards.forEach(c => { if (!byType[c.type] || c.id.length > byType[c.type].id.length) byType[c.type] = c; });
    const longest = Object.values(byType);
    state.sections = [{id: 'ov1', title: 'A long section title that goes on for a while to test wrapping in the header row', elements: longest.map((c, i) => ({uid: 'o' + i, kind: 'card', ref: c.id, text: '', details: i % 2 === 0}))}];
    ui.lastSec = 'ov1'; render(); await tick();
    for (const pw of ['normal', 'wide', 360]){
      for (const side of ['library', 'elements', 'framework']){
        ui.lib = true; ui.pw = pw; ui.side = side; render(); await tick();
        const bad = [...over('.lib-list, #fwBody, #board, .lp, .build, body'), ...wide()];
        out.push(`${innerWidth}px panel ${pw} ${side}: ${bad.length ? 'OVERFLOW ' + bad.slice(0, 6).join('; ') : 'ok'}`);
      }
    }
    // #124: a card's details in the left panel on every other tab (the first clickable row, else the first card)
    for (const t of TABS.map(x => x.id).filter(x => x !== 'build')){
      ui.tab = t; ui.open = null; render(); await tick();
      const row = document.querySelector('#main tr.click'); ui.open = row ? row.dataset.id : (longest[0] || {}).id; if (!ui.open) continue; ui.pw = 'normal'; ui.dRail = false; render(); await tick();
      const bad = over('#dBody, .dsplit-main, .build, body');
      out.push(`${innerWidth}px tab ${t} with details: ${bad.length ? 'OVERFLOW ' + bad.slice(0, 6).join('; ') : 'ok'}`);
    }
    // the blueprint editor in the left panel of the Framework tab, on a copy of the blueprint with the most sections (drawn directly: a page with no database has no editor)
    if (BP.blueprints.length){
      const big = BP.blueprints.slice().sort((a, b) => b.sections.length - a.sections.length)[0];
      for (const pw of ['normal', 'wide', 360]){
        ui.tab = 'plan'; ui.open = null; ui.doOpen = true; ui.pw = pw; render(); bpeLoad('', big.id); bpe.d.pirs.push({k: -1, text: 'A-question-with-no-spaces-'.repeat(12), secs: bpe.d.sections.map(x => x.k)}); bpe.open.add(-1); bpe.d.sections[0].heading = 'Long heading '.repeat(14); bpe.d.sections[1].heading = 'A-heading-with-no-spaces-'.repeat(7); // the long question is linked to every section, its picker open
        document.getElementById('main').innerHTML = bpeSplitHTML(renderPlan()); await tick();
        const bad = over('#bpeBody, #bpePanel, .bpe-foot, .dsplit-main, .build, body');
        out.push(`${innerWidth}px blueprint editor ${pw}: ${!document.getElementById('bpePanel') ? 'OVERFLOW no editor' : bad.length ? 'OVERFLOW ' + bad.slice(0, 6).join('; ') : 'ok'}`);
      }
      bpe.d = null; ui.pw = 'normal';
      // the This draft panel with the question check: a draft that follows that blueprint, long section titles, every question's section picker open
      const was = {sections: state.sections, opts: dopts};
      state.sections = bpSections(big).map((s, i) => ({...s, title: i % 2 ? s.title : 'A-section-title-with-no-spaces-'.repeat(6)})).slice(1);
      dopts = doSanitize({drafts: {[drafts.active]: {blueprint: big.id, pirs: [0], links: {1: [state.sections[0].id, 'gone-section']}}}});
      big.pirs.forEach((_, i) => doQOpen.add(i));
      ui.tab = 'plan'; ui.open = null; ui.doOpen = true; document.getElementById('main').innerHTML = renderPlan(); await tick();
      const badQ = over('.do-panel, .do-body, .do-col, .do-pirs, .do-q, .do-q-pick fieldset, .build, body');
      out.push(`${innerWidth}px this draft panel, question check: ${!document.querySelector('.do-q-pick[open] input') ? 'OVERFLOW no question check' : badQ.length ? 'OVERFLOW ' + badQ.slice(0, 6).join('; ') : 'ok'}`);
      state.sections = was.sections; dopts = was.opts; doQOpen.clear();
    }
    ui.tab = 'build'; ui.open = null;
    ui.lib = false; render(); await tick();
    // the New draft menu in a short window: every item can be reached (the menu stays inside the window and scrolls), by mouse and by keyboard focus
    const nb = document.querySelector('[data-act="draft-new"]');
    if (nb && BP.blueprints.length){
      openNewPop(nb); await tick();
      const m = document.querySelector('.pop'), last = [...document.querySelectorAll('.pop [data-act="draft-new-bp"]')].pop(), inView = () => { const r = last.getBoundingClientRect(), b = m.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= Math.min(b.bottom, innerHeight) + 1; };
      let why = !m || !last ? 'no menu' : m.getBoundingClientRect().bottom > innerHeight + 1 ? 'the menu runs below the window' : '';
      if (!why){ m.scrollTop = m.scrollHeight; await tick(); if (!inView()) why = 'the last blueprint cannot be scrolled to'; }
      if (!why){ m.scrollTop = 0; await tick(); last.focus(); await tick(); if (!inView()) why = 'focus does not bring the last blueprint into view'; }
      out.push(`${innerWidth}x${innerHeight}px New draft menu: ${why ? 'OVERFLOW ' + why : 'ok'}`);
      pop = null; renderLayer();
    }
    const bad = [...over('#board, .build, body'), ...wide()];
    out.push(`${innerWidth}px panel rail: ${bad.length ? 'OVERFLOW ' + bad.slice(0, 6).join('; ') : 'ok'}`);
    const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n'); document.body.appendChild(o);
  }
  window.addEventListener('load', () => setTimeout(() => run().catch(e => { const o = document.createElement('pre'); o.id = '__out'; o.textContent = out.join('\n') + '\nFATAL ' + e.stack; document.body.appendChild(o); }), 500));
})();
"""

failed = False
for built in sys.argv[1:]:
    page = Path(built).read_text(encoding="utf-8") + "\n<script>\n" + SCRIPT + "\n</script>\n"
    for w, h in ((1366, 900), (1920, 900), (1366, 600)):  # 600 high: a short window, for the menus that must scroll
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            test = Path(d) / "test.html"
            test.write_text(page, encoding="utf-8")
            r = subprocess.run([find_chrome(), "--headless=new", "--disable-gpu", "--no-sandbox", f"--user-data-dir={d}/profile", f"--window-size={w},{h}",
                                "--virtual-time-budget=30000", "--dump-dom", test.as_uri()], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=480)
        m = re.search(r'<pre id="__out">(.*?)</pre>', r.stdout, re.S)
        text = html.unescape(m.group(1)) if m else "no output from the page"
        bad = "OVERFLOW" in text or "FATAL" in text or not m
        failed |= bad
        print(f"{Path(built).parent.parent.name} at {w}x{h}px: {'FAIL' if bad else 'ok'}")
        if bad:
            print("  " + text.replace("\n", "\n  "))
sys.exit(1 if failed else 0)
