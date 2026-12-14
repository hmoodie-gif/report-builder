/* Blueprints and the publication export (public #7, #8). Run by run_runtime.py on the "blueprints" seed: a report with no Sources register,
   three cards (one with a citekey and a link, one with only a source, one with neither), and a draft whose paragraph names a live address. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 400)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const change = (el, v) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const run = async () => {
    await wait(500);
    ok('four blueprints, each with use cases, questions and sections', BP.blueprints.map(b => b.id).join() === 'executive,campaign,intrusion,threat-actor'
      && BP.blueprints.every(b => b.uses.length && b.pirs.length && b.sections.length >= 6 && b.sections.some(s => s.required)), BP.blueprints.map(b => b.id).join());
    ok('the blueprints credit CTI Blueprints', /MITRE/.test(BP.about) && /cti-blueprints/.test(BP.source));

    // plain export is unchanged; For publication adds the front matter and the two appendices
    let md = toMarkdown();
    ok('plain export: no front matter, no publication appendices', !/^# /m.test(md) && !/## Evidence|## Sources/.test(md), md);
    let pm = toMarkdown(exportModel({pub: true}));
    ok('publication: the title first, then the header block', pm.startsWith('# Blueprint report\n') && /\*\*Status:\*\* Draft/.test(pm), pm.slice(0, 300));
    ok('publication: the Evidence appendix lists the cited cards in order of first use, with source or "analyst note"',
      /## Evidence\n\n- \*\*F-01\*\*: Edge first\. Vendor A advisory, p\. 2\.\n- \*\*F-02\*\*: Only a source\. Vendor B blog\.\n- \*\*A-01\*\*: Our view\. Analyst note\./.test(pm), pm.split('## Evidence')[1]);
    ok('publication: Sources built from the cards when there is no register', /## Sources\n\n- \*\*vendora-adv-2026\*\*: Vendor A advisory\. https:\/\/vendor-a\.test\/adv\n- \*\*Vendor B blog\*\*\./.test(pm), pm.split('## Sources')[1]);
    ok('pre-export check: the live address in the paragraph is listed with its defanged form', precheck().some(r => r.kind === 'live' && r.cite === '203.0.113.9' && /203\.0\.113\[\.\]9/.test(r.label)), JSON.stringify(precheck()));

    // the Export dialog: Plain and For publication side by side
    openExport(true); await tick();
    ok('export dialog offers Plain and For publication', !!$('.modal [data-act="exp-mode"][data-v="plain"]') && !!$('.modal [data-act="exp-mode"][data-v="pub"]'));
    $('.modal [data-act="exp-mode"][data-v="pub"]').click(); await tick();
    ok('For publication shows the front matter in the dialog', /^# Blueprint report/.test($('#mdOut').value) && $('.modal [data-v="pub"]').getAttribute('aria-pressed') === 'true', $('#mdOut').value.slice(0, 100));
    $('.modal [data-act="exp-mode"][data-v="plain"]').click(); await tick();
    ok('Plain goes back to the plain export', !/^# /.test($('#mdOut').value));
    modal = null; renderLayer(); ui.expPub = false;

    // the Framework tab's This draft panel: publication settings saved per draft in meta/draftopts
    ui.tab = 'plan'; ui.doOpen = true; render(); await tick();
    ok('Framework: the This draft panel shows', !!$('.do-panel') && /Draft 1/.test($('.do-panel summary').textContent), ($('#plan') || {innerHTML: ''}).innerHTML.slice(0, 200));
    change($('[data-do-pub="marking"]'), 'TLP:CLEAR'); change($('[data-do-pub="asOf"]'), '2026-12-14'); change($('[data-do-pub="suffix"]'), 'For the SOC');
    change($('[data-do-pub="evidence"]'), false);
    await until(() => (((__db.docs.get('meta/draftopts') || {}).drafts || {}).main || {}).pub && __db.docs.get('meta/draftopts').drafts.main.pub.evidence === false);
    const saved = ((__db.docs.get('meta/draftopts') || {}).drafts || {main: {}}).main.pub || {};
    ok('the settings are saved in meta/draftopts under the draft', saved.marking === 'TLP:CLEAR' && saved.asOf === '2026-12-14' && saved.evidence === false && __db.docs.get('meta/draftopts').v === 1, JSON.stringify(__db.docs.get('meta/draftopts')));
    pm = toMarkdown(exportModel({pub: true}));
    ok('publication follows the settings: suffix, mark, date; Evidence off', pm.startsWith('# Blueprint report: For the SOC') && /\*\*Handling:\*\* TLP:CLEAR/.test(pm) && /\*\*Information current as of:\*\* .*2026/.test(pm) && !/## Evidence/.test(pm) && /Sources as accessed on or before/.test(pm), pm.slice(0, 400));

    // pick a blueprint for this draft: audience and format follow, questions appear, its sections can be added
    change($('[data-do="blueprint"]'), 'executive'); await tick();
    ok('a blueprint on the draft: its audience and format, its questions', doFor().blueprint === 'executive' && draftAudience() === 'Strategic (board, executives)' && $$('[data-do-pir]').length === bpGet('executive').pirs.length, JSON.stringify(doFor()));
    change($$('[data-do-pir]')[1], true); await tick();
    ok('a question ticked as answered', JSON.stringify(doFor().pirs) === '[1]' && /1 of 3 questions answered/.test($('.do-panel summary').textContent), $('.do-panel summary').textContent);
    const before = state.sections.length;
    $('[data-act="bp-seed"]').click(); await tick();
    ok('Add the blueprint sections: one per blueprint section, following it, nothing already there changed', state.sections.length === before + bpGet('executive').sections.length && state.sections[0].title === 'Edge' && state.sections.slice(before).every((s, i) => s.fw === `bp.executive.${i + 1}`), JSON.stringify(state.sections.map(s => [s.title, s.fw])));
    ok('a reference section comes with its table', state.sections.find(s => s.title === 'Probability Matrix').elements[0].kind === 'table');
    ok('the button goes once every section is there', !$('[data-act="bp-seed"]'));

    // Build: the guidance shows on the section, never in the export
    ui.tab = 'build'; render(); await tick();
    const g = $('.bp-guide');
    ok('Build: a blueprint section shows its guidance', !!g && /Executive report: Executive Summary/.test(g.textContent) && /Bottom Line Up Front/.test(g.textContent), g && g.textContent.slice(0, 120));
    ok('the guidance is never in the export', !/Bottom Line Up Front/.test(toMarkdown()) && !/Bottom Line Up Front/.test(toMarkdown(exportModel({pub: true}))));
    const sid = g.dataset.guide; g.querySelector('[data-act="bp-unfollow"]').click(); await tick();
    ok('Stop following takes the guidance off that section', !findSec(sid).fw && !$(`.bp-guide[data-guide="${sid}"]`));

    // New draft, From a blueprint
    $('[data-act="draft-new"]').click(); await tick();
    ok('the New draft menu lists the four blueprints', $$('.pop [data-act="draft-new-bp"]').length === 4);
    $('.pop [data-act="draft-new-bp"][data-bp="campaign"]').click();
    await until(() => drafts.active !== 'main' && doFor().blueprint === 'campaign');
    ok('a new draft from the Campaign blueprint: its sections, following it, the IOC tables in place', doFor().blueprint === 'campaign' && state.sections.length === bpGet('campaign').sections.length
      && state.sections.every((s, i) => s.fw === `bp.campaign.${i + 1}`) && state.sections.find(s => s.title === 'Network').elements[0].md.startsWith('| Attribution | Network Artifact'), JSON.stringify(state.sections.map(s => s.title)));
    ok('the new draft has its own audience; the first keeps its settings', draftAudience() === 'Tactical (SOC, detection engineers)' && doFor('main').blueprint === 'executive' && doFor('main').pub.marking === 'TLP:CLEAR');
    await until(() => (__db.docs.get('drafts/' + drafts.active) || {}).sections);
    ok('the draft is saved with its sections', ((__db.docs.get('drafts/' + drafts.active) || {}).sections || []).length === bpGet('campaign').sections.length);

    // untrusted settings are cleaned
    await until(() => !doSync.pending && !doSync.writing);
    __db.set('meta/draftopts', {v: 1, drafts: {main: {blueprint: 'nope', audience: 7, pirs: [1, -3, 'x', 99], pub: {status: 'Leaked', marking: '<b>x</b>', asOf: 'yesterday', evidence: 'yes'}}, '../evil': {audience: 'x'}}});
    await until(() => !doFor('main').blueprint);
    ok('meta/draftopts from elsewhere is cleaned', !doFor('main').blueprint && !doFor('main').audience && JSON.stringify(doFor('main').pirs) === '[1]' && !doFor('main').pub.status && !doFor('main').pub.asOf && doFor('main').pub.marking === '<b>x</b>' && !dopts.drafts['../evil'], JSON.stringify(dopts));
  };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
