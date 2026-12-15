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
    const inGroup = g => BP.blueprints.filter(b => b.group === g), CTI = inGroup('cti'), STARTERS = inGroup('audience'), SUBJECT = inGroup('subject'), labels = bpGroups().map(g => g.label);
    ok('the built-in blueprints come in three groups: CTI Blueprints, By audience, then By subject', labels.join('|') === 'CTI Blueprints|By audience|By subject' && CTI.length + STARTERS.length + SUBJECT.length === BP.blueprints.length
      && bpGroups().map(g => g.list.map(b => b.id).join()).join('|') === [CTI, STARTERS, SUBJECT].map(l => l.map(b => b.id).join()).join('|'), JSON.stringify(bpGroups().map(g => [g.label, g.list.length])));
    ok('the CTI Blueprints, each with use cases, questions and sections', CTI.map(b => b.id).join() === 'executive,campaign,intrusion,threat-actor'
      && BP.blueprints.every(b => b.uses.length && b.pirs.length && b.sections.length >= 6 && b.sections.some(s => s.required)), BP.blueprints.map(b => b.id).join());
    ok('the starters by audience: Strategic, Operational, Tactical and Technical, each for one audience of the Framework\'s list', STARTERS.map(b => b.audience.split(' ')[0]).join() === 'Strategic,Operational,Tactical,Technical'
      && STARTERS.every(b => PL_AUDIENCE.includes(b.audience) && PL_FORMATS.includes(b.format)), STARTERS.map(b => b.audience).join());
    ok('each starter has three to five questions and the four authoring rules', STARTERS.every(b => b.pirs.length >= 3 && b.pirs.length <= 5 && ['length', 'include', 'exclude', 'actions'].every(k => b.rules && b.rules[k])), JSON.stringify(STARTERS.map(b => [b.id, b.pirs.length, Object.keys(b.rules || {})])));
    ok('How to use names the starter set: every starter by audience, in the Sections chapter', STARTERS.length > 0 && STARTERS.every(b => (HX_CHAPTERS.find(c => c.id === 'sections') || {body: ''}).body.includes(`<dt>${b.name}</dt>`)) && /By audience/.test(HX_CHAPTERS.find(c => c.id === 'sections').body));
    ok('the credit to MITRE is on the CTI Blueprints group only', /MITRE/.test(BP.about) && /cti-blueprints/.test(bpGroups()[0].source) && /MITRE/.test(bpGroups()[0].from) && !/MITRE|CTI Blueprints/.test(bpGroups()[1].from + bpGroups()[1].credit), JSON.stringify(BP.groups));
    ok('By subject: Vulnerability exploitation, crediting the standards it follows and the CTI Blueprints tables it reuses, with no claim to be from MITRE', SUBJECT.map(b => b.id).join() === 'vulnerability'
      && ['CSAF', 'VEX', 'SSVC', 'KEV', '800-40'].every(w => bpGroups()[2].credit.includes(w) && bpGroups()[2].from.includes(w)) && /CTI Blueprints/.test(bpGroups()[2].credit) && !/MITRE/.test(bpGroups()[2].from + bpGroups()[2].credit) && /^https:\/\//.test(bpGroups()[2].source), JSON.stringify(BP.groups[2]));
    const vb = bpGet('vulnerability');
    ok('the vulnerability blueprint: exposure, remediation and detection sections, the VEX status table, the shared IOC tables, and each question linked to its sections',
      ['Exposure', 'Remediation and Verification', 'Detection and Hunting', 'Affected Products', 'Network', 'System Artifacts', 'Signatures'].every(h => vb.sections.some(x => x.heading === h))
      && /Not affected/.test(vb.sections.find(x => x.heading === 'Affected Products').guide) && vb.pirs.length === 8 && vb.pirSections.length === 8 && vb.sections.some(s => s.required), JSON.stringify(vb.sections.map(x => x.heading)));
    { // a built-in blueprint that names no known group is never hidden: it is listed last, under "Other" (or "Built-in" when there are no groups at all)
      const a = {id: 'a', group: 'g1'}, b = {id: 'b', group: 'nowhere'}, c = {id: 'c'}, g1 = {id: 'g1', label: 'One', source: 'javascript:alert(1)'};
      const some = bpGroupsOf([b, a, c], [g1, {id: 'empty', label: 'Empty'}, {label: 'no id'}, null]), none = bpGroupsOf([a, b], 'not a list');
      ok('a blueprint with no known group is listed last under "Other"; an empty group is left out', some.map(g => `${g.label}:${g.list.map(x => x.id).join('+')}`).join('|') === 'One:a|Other:b+c' && some[1].id === '' && some[0].source === '', JSON.stringify(some));
      ok('with no groups at all, every blueprint is under "Built-in"', none.length === 1 && none[0].label === 'Built-in' && none[0].list.length === 2, JSON.stringify(none));
    }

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

    // the This draft panel lists the built-in blueprints in their two groups
    const og = [...$('[data-do="blueprint"]').querySelectorAll('optgroup')];
    ok('This draft: the blueprint list has the three groups, every built-in in its group', og.map(g => g.label).join('|') === 'CTI Blueprints|By audience|By subject'
      && og.map(g => [...g.querySelectorAll('option')].map(o => o.value).join()).join('|') === [CTI, STARTERS, SUBJECT].map(l => l.map(b => b.id).join()).join('|'), og.map(g => g.label + ':' + g.querySelectorAll('option').length).join());
    ok('This draft: the credit names MITRE for the CTI Blueprints group and says the By audience ones are the builder\'s own', /CTI Blueprints.*MITRE/.test($('.do-credit').textContent) && /By audience/.test($('.do-credit').textContent) && /By subject.*CSAF/.test($('.do-credit').textContent) && $$('.do-credit a').length === 2, $('.do-credit').textContent);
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
    ok('the New draft menu lists every built-in blueprint, under its group', $$('.pop [data-act="draft-new-bp"]').length === BP.blueprints.length
      && $$('.pop .pop-sub').map(p => p.textContent).join('|') === 'From a blueprint (CTI Blueprints)|From a blueprint (By audience)|From a blueprint (By subject)'
      && $$('.pop .pop-sub, .pop [data-act="draft-new-bp"]').map(e => e.dataset.bp || '#').join() === ['#', ...CTI.map(b => b.id), '#', ...STARTERS.map(b => b.id), '#', ...SUBJECT.map(b => b.id)].join(), $$('.pop .pop-sub').map(p => p.textContent).join('|'));
    $('.pop [data-act="draft-new-bp"][data-bp="campaign"]').click();
    await until(() => drafts.active !== 'main' && doFor().blueprint === 'campaign');
    ok('a new draft from the Campaign blueprint: its sections, following it, the IOC tables in place', doFor().blueprint === 'campaign' && state.sections.length === bpGet('campaign').sections.length
      && state.sections.every((s, i) => s.fw === `bp.campaign.${i + 1}`) && state.sections.find(s => s.title === 'Network').elements[0].md.startsWith('| Attribution | Network Artifact'), JSON.stringify(state.sections.map(s => s.title)));
    ok('the new draft has its own audience; the first keeps its settings', draftAudience() === 'Tactical (SOC, detection engineers)' && doFor('main').blueprint === 'executive' && doFor('main').pub.marking === 'TLP:CLEAR');
    await until(() => (__db.docs.get('drafts/' + drafts.active) || {}).sections);
    ok('the draft is saved with its sections', ((__db.docs.get('drafts/' + drafts.active) || {}).sections || []).length === bpGet('campaign').sections.length);

    // a draft started from each starter by audience: its sections in order, each following the starter, with its guidance and the authoring rules in Build
    for (const b of STARTERS){
      const was = drafts.active;
      ui.tab = 'build'; render(); await until(() => !!$('[data-act="draft-new"]'));
      $('[data-act="draft-new"]').click(); await until(() => !!$(`.pop [data-act="draft-new-bp"][data-bp="${b.id}"]`));
      $(`.pop [data-act="draft-new-bp"][data-bp="${b.id}"]`).click();
      await until(() => drafts.active !== was && doFor().blueprint === b.id);
      ok(`a new draft from the ${b.name} starter: its sections in order, following it, its audience and format`, doFor().blueprint === b.id && state.sections.map(s => s.title).join('|') === b.sections.map(x => x.heading).join('|')
        && state.sections.every((s, i) => s.fw === `bp.${b.id}.${i + 1}`) && draftAudience() === b.audience && draftFormat() === b.format, JSON.stringify([doFor(), state.sections.map(s => [s.title, s.fw])]));
      ui.tab = 'build'; render(); await until(() => $$('.bp-guide').length === b.sections.length);
      const gs = $$('.bp-guide'), flat = t => t.replace(/[^a-z0-9]+/gi, ' ').trim(), first = x => flat(x.guide.split('\n')[0]);
      ok(`${b.name}: every section shows its guidance, and the required ones say so`, gs.length === b.sections.length && b.sections.every((x, i) => flat(gs[i].textContent).includes(first(x)) && gs[i].textContent.includes(`${b.name}: ${x.heading}`) && !!gs[i].querySelector('.cov-pill') === !!x.required),
        gs.length + ' ' + (gs[0] ? gs[0].textContent.slice(0, 200) : ''));
      ok(`${b.name}: the authoring rules show with the guidance, and nothing credits MITRE`, gs.length > 0 && gs.every(g => g.querySelector('.bp-rules') && /Length/.test(g.querySelector('.bp-rules').textContent) && g.querySelector('.bp-rules').textContent.includes(b.rules.length) && /Reader actions/.test(g.querySelector('.bp-rules').textContent)
        && !/MITRE|CTI Blueprints/.test(g.textContent)), gs[0] ? gs[0].textContent.slice(-300) : '');
      ok(`${b.name}: a section with a table starts with it; the guidance is never in the export`, b.sections.every((x, i) => !x.table || ((state.sections[i] || {elements: []}).elements[0] || {}).kind === 'table') && !toMarkdown(exportModel({pub: true})).includes(b.rules.length), toMarkdown().slice(0, 200));
      ui.tab = 'plan'; ui.doOpen = true; render(); await until(() => $$('[data-do-pir]').length === b.pirs.length);
      ok(`${b.name}: This draft shows its questions and its rules`, $$('[data-do-pir]').length === b.pirs.length && $('[data-do="blueprint"]').value === b.id && ($('.do-panel .ubp-rules') || {textContent: ''}).textContent.includes(b.rules.actions), ($('.do-panel .ubp-rules') || {textContent: 'no rules'}).textContent.slice(0, 200));
    }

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
