/* Indicators: recognised, never live links, defanged in exports, with an indicator appendix. Run by run_runtime.py on the "indicators" seed: a
   report with one source (its URL is also a card's link), a card that names an address and a domain, and a draft whose paragraph holds a link to a
   malicious URL, a link to the source, an address, an email address and things that are not indicators. The recogniser itself is held to the
   shared vectors (tests/indicator-vectors.json, window.__IOC_VECTORS__), the same ones tests/indicators.js runs under Node. */
(function(){
  const out = [], $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const ok = (name, cond, detail) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : ' :: ' + String(detail).slice(0, 500)));
  const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => wait(60);
  const until = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 50){ if (fn()) return true; await wait(50); } return false; };
  const change = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const EVIL = 'https://evil.example.com/gate.php?id=1&x=2', SRC = 'https://vendor-a.test/adv';
  const run = async () => {
    await until(() => typeof CARDS !== 'undefined' && CARDS.has('F-01') && state.sections.length === 2 && srcList().length === 1);

    // the recogniser in the page is the shared file: every shared vector
    const V = window.__IOC_VECTORS__, bad = [];
    for (const c of V.find){ const got = RB_DEFANG.find(c.text).map(f => [f.type, f.value, f.live, f.defanged]); if (!same(got, c.expect)) bad.push(c.name + ' ' + JSON.stringify(got)); }
    for (const c of V.keys) if ((RB_DEFANG.find(c.text)[0] || {}).key !== c.key) bad.push('key ' + c.text);
    for (const c of V.scan) if (!same(RB_DEFANG.scan(c.text).map(f => [f.kind, f.defanged]), c.expect)) bad.push('scan ' + c.text);
    for (const c of V.defangText) if (RB_DEFANG.defangText(c.text) !== c.expect) bad.push('defangText ' + c.text);
    ok(`the shared vectors pass in the page (${V.find.length} texts, positives and negatives)`, V.find.length > 30 && !bad.length, bad.join(' | '));

    // Report output, rendered: indicators are plain monospaced text; only the link to a Source is a link
    const stored0 = JSON.stringify(__db.docs.get('drafts/main')), state0 = JSON.stringify(state.sections);
    ui.out = 'read'; render(); await tick();
    const ro = $('.report-out'), links = [...ro.querySelectorAll('a[href]')].map(a => a.getAttribute('href')), iocs = [...ro.querySelectorAll('.ioc')].map(e => e.textContent);
    ok('Report output: no link for the malicious URL, an address, a domain or an email address', !links.some(h => /evil|203\.0\.113|198\.51\.100|bad\.ru|mailto/.test(h)), links.join(' '));
    ok('Report output: the link to a Source is still a link', same(links, [SRC]) && ro.querySelector('a[href]').textContent === 'the advisory', links.join(' '));
    ok('Report output: the link to an indicator shows its text and the address, as plain text', ro.textContent.includes(`the gate (${EVIL})`), ro.textContent.slice(0, 300));
    ok('Report output: each indicator is monospaced text', [EVIL, '198.51.100.7', 'admin@bad.ru', 'http://203.0.113.9/panel', 'evil.example.com', 'evil[.]example[.]com'].every(v => iocs.includes(v))
      && [...ro.querySelectorAll('.ioc')].every(e => getComputedStyle(e).fontFamily.includes('Mono') && !e.closest('a')), iocs.join(' | '));
    ok('Report output: a file name, a version number and a source address are not marked', !iocs.some(v => /report\.pdf|1\.2\.3\.4|vendor-a/.test(v)), iocs.join(' | '));
    ok('Report output: a card id in the text is still a chip, and none is made inside an address', !!ro.querySelector('button.ref[data-id="F-01"]') && !ro.querySelector('.ioc button'));
    ok('Report output: a section number in a citation and a file name are not marked', !iocs.some(v => /4\.2\.1|key4/.test(v)) && ro.textContent.includes('[vendora-adv-2026, §4.2.1.3], not in key4.db'), iocs.join(' | '));
    ui.out = 'edit'; render(); await tick();
    // the shared converter, with the page's hooks: an escaped character ends an address where it ends in the text, and nothing is wrapped inside a tag
    ok('an address that ends in "&" or stands in quotes is wrapped whole, with no half entity', inl('"http://evil.example.com/c&" and http://evil.example.com/d&.') === '&quot;<span class="ioc">http://evil.example.com/c&amp;</span>&quot; and <span class="ioc">http://evil.example.com/d&amp;</span>.', inl('"http://evil.example.com/c&" and http://evil.example.com/d&.'));
    ok('other schemes and underscore emphasis are indicators too; a file or a class name is not', inl('ldap://evil.example.com:1389/Exploit _evil.example.com_ key4.db System.IO') === '<span class="ioc">ldap://evil.example.com:1389/Exploit</span> _<span class="ioc">evil.example.com</span>_ key4.db System.IO', inl('ldap://evil.example.com:1389/Exploit _evil.example.com_ key4.db System.IO'));
    ok('a stored image keeps its address and its alt text: nothing is wrapped inside the tag', inl('![at evil.example.com](/_blob/0123456789abcdef0123456789abcdef)') === '<img src="/_blob/0123456789abcdef0123456789abcdef" alt="at evil.example.com" loading="lazy">');
    ok('a link with a title is no link, and its address is an indicator', !/<a /.test(inl('[t](https://evil.example.com/x "title")')) && inl('[t](https://evil.example.com/x "title")').includes('<span class="ioc">https://evil.example.com/x</span>'));

    // the HTML export shares the rule: a link only to a Source, indicators as plain monospaced text
    const hx = (await expHtml(false)).html, hxBody = hx.slice(hx.indexOf('<body>')), hrefs = [...hxBody.matchAll(/href="([^"]*)"/g)].map(m => m[1]);
    ok('HTML export: the only link is the one to a Source', same(hrefs, [SRC]), hrefs.join(' '));
    ok('HTML export: indicators are plain monospaced text, the link to one is its text and its address', hxBody.includes('the gate (<span class="rb-ioc">https://evil.example.com/gate.php?id=1&amp;x=2</span>)') && hxBody.includes('<span class="rb-ioc">198.51.100.7</span>') && /\.rb-ioc\{font:[^}]*Mono/.test(hx), hxBody.slice(0, 600));
    const hxPub = (await expHtml(true)).html;
    ok('HTML export, For publication: defanged, with the appendix, and still no link but the Source', hxPub.includes('<span class="rb-ioc">hxxps://evil.example[.]com/gate.php?id=1&amp;x=2</span>') && hxPub.includes('<h2>Indicators</h2>') && same([...hxPub.matchAll(/href="([^"]*)"/g)].map(m => m[1]), [SRC]) && !hxPub.includes('198.51.100.7'));

    // a card's own text: monospaced, and its links stay live
    ui.open = 'F-01'; ui.side = 'detail'; ui.lib = true; render(); await until(() => $$('a[href]').length > 0);
    const det = document.body, dIoc = $$('.ioc').map(e => e.textContent), dLinks = $$('a[href]').map(a => a.getAttribute('href'));
    ok('card details: the address and the domain in the body, the quote and a fact are monospaced text, not links', !!det && ['http://203.0.113.9/panel', 'evil.example.com', '198.51.100.7'].every(v => dIoc.includes(v))
      && !dLinks.some(h => /evil|203\.0\.113|198\.51\.100/.test(h)), dIoc.join(' | ') + ' // ' + dLinks.join(' '));
    ok('card details: the card\'s link stays live', dLinks.includes(SRC), dLinks.join(' '));
    closeDetail(); await tick();

    // the export: plain as written; For publication defanged, with the appendix; References left alone
    const plain = toMarkdown(), pub = toMarkdown(exportModel({pub: true}));
    ok('plain export: as written (the settings are on for publication only)', plain.includes(`[the gate](${EVIL})`) && plain.includes('198.51.100.7') && !/hxxp|## Indicators/.test(plain), plain);
    ok('For publication: the malicious URL is in its defanged form, not linked', pub.includes('the gate (hxxps://evil.example[.]com/gate.php?id=1&x=2)') && !pub.includes(EVIL) && !pub.includes('](hxxp'), pub);
    ok('For publication: addresses, the email address and the card\'s own text are defanged', ['198.51.100[.]7', 'admin[@]bad[.]ru', 'hxxp://203.0.113[.]9/panel', '"beacon to evil.example[.]com every hour"'].every(v => pub.includes(v))
      && !/198\.51\.100\.7|admin@bad\.ru/.test(pub), pub);
    ok('For publication: the Source link and the References list stay live', pub.includes(`[the advisory](${SRC})`) && /## References\n\n- \*\*vendora-adv-2026\*\*: .*https:\/\/vendor-a\.test\/adv/.test(pub), pub.split('## References')[1]);
    const app = (pub.split('## Indicators\n')[1] || '').split('\n## ')[0], rows = app.split('\n').filter(l => /^\| `/.test(l));
    ok('indicator appendix: each indicator once, with its type', rows.length === 6 && ['`hxxps://evil.example[.]com/gate.php?id=1&x=2` | URL', '`198.51.100[.]7` | IPv4 address', '`admin[@]bad[.]ru` | Email address', '`hxxp://203.0.113[.]9/panel` | URL',
      '`d41d8cd98f00b204e9800998ecf8427e` | MD5'].every(v => rows.filter(r => r.includes(v)).length === 1), app);
    ok('indicator appendix: the sections an indicator appears in and the card it came from', rows.some(r => r === '| `evil.example[.]com` | Domain | Infrastructure; Later | F-01 |'), rows.join('\n'));
    ok('indicator appendix: sources, file names, version numbers and a citation\'s section number are not listed', !/vendor-a|report\.pdf|1\.2\.3|4\.2\.1|key4/.test(app), app);
    ok('For publication: a citation is as written, and its source is in References', pub.includes('See [vendora-adv-2026, §4.2.1.3], not in key4.db.') && /## References\n\n- \*\*vendora-adv-2026\*\*/.test(pub), pub.split('## Later')[1]);
    ok('the stored draft is unchanged after export', JSON.stringify(__db.docs.get('drafts/main')) === stored0 && JSON.stringify(state.sections) === state0 && CARDS.get('F-01').body.includes('http://203.0.113.9/panel'));

    // the Export dialog gives the same text
    openExport(true); await tick();
    $('.modal [data-act="exp-mode"][data-v="pub"]').click(); await tick();
    ok('Export, For publication: the dialog holds the defanged form and the appendix', $('#mdOut').value === pub && /hxxps:\/\/evil\.example\[\.\]com/.test($('#mdOut').value) && /## Indicators/.test($('#mdOut').value));
    $('.modal [data-act="exp-mode"][data-v="plain"]').click(); await tick();
    ok('Export, Plain: as written', $('#mdOut').value === plain);
    modal = null; renderLayer(); ui.expPub = false;

    // the pre-export check lists what is live, never a Source
    const pc = precheck().filter(r => r.kind === 'live'), pcCites0 = JSON.stringify(precheck().filter(x => x.kind !== 'live' && x.kind !== 'quote').map(x => [x.sec, x.kind, x.cite]));
    ok('pre-export check: a section number in a citation is not a live address', !pc.some(r => /4\.2\.1/.test(r.cite)), JSON.stringify(pc.map(r => r.cite)));
    ok('pre-export check: the live indicators are listed with their defanged form, the email address by name', pc.some(r => r.cite === EVIL) && pc.some(r => r.cite === 'admin@bad.ru' && /^Live email address: write admin\[@\]bad\[\.\]ru$/.test(r.label)), JSON.stringify(pc));
    ok('pre-export check: a URL that resolves to a Source is not listed', !pc.some(r => /vendor-a/.test(r.cite)), JSON.stringify(pc.map(r => r.cite)));

    // the This draft panel: two settings, saved per draft in meta/draftopts
    ui.tab = 'plan'; ui.doOpen = true; render(); await tick();
    const df = () => $('[data-do-pub="defang"]'), ix = () => $('[data-do-pub="indicators"]'), savedPub = () => (((__db.docs.get('meta/draftopts') || {}).drafts || {}).main || {}).pub || {};
    ok('This draft: Defang indicators and Indicator appendix, both "For publication only" to start', !!df() && !!ix() && df().value === '' && ix().value === '' && same([...df().options].map(o => o.textContent), ['For publication only', 'Every export', 'Never']));
    change(df(), 'off'); await until(() => savedPub().defang === false);
    ok('Defang indicators set to Never is saved', savedPub().defang === false && df().value === 'off', JSON.stringify(savedPub()));
    const off = toMarkdown(exportModel({pub: true}));
    ok('with defang off the export holds the original', off.includes(`[the gate](${EVIL})`) && off.includes('198.51.100.7') && !off.split('## Indicators')[0].includes('hxxp'), off);
    ok('with defang off the appendix is still there, in the defanged form', /## Indicators\n[^]*`198\.51\.100\[\.\]7`/.test(off), off.split('## Indicators')[1]);
    ok('with defang off the appendix itself holds nothing live', !RB_DEFANG.scan((off.split('## Indicators\n')[1] || '').split('\n## ')[0]).length);
    change(ix(), 'off'); await until(() => savedPub().indicators === false);
    ok('Indicator appendix set to Never takes it out', !/## Indicators/.test(toMarkdown(exportModel({pub: true}))));
    change(df(), 'on'); change(ix(), 'on'); await until(() => savedPub().defang === true && savedPub().indicators === true);
    const every = toMarkdown(), pcCites = r => JSON.stringify(precheck().filter(x => x.kind !== 'live' && x.kind !== 'quote').map(x => [x.sec, x.kind, x.cite]));
    ok('set to Every export, the citations are as written and References is the same list', every.includes('See [vendora-adv-2026, §4.2.1.3], not in key4.db.') && every.split('## References')[1] === plain.split('## References')[1], every.split('## Later')[1]);
    ok('set to Every export, the pre-export check reads the same citations and lists nothing live', pcCites() === pcCites0 && !precheck().some(r => r.kind === 'live'), pcCites() + ' // ' + pcCites0);
    ok('set to Every export, the plain export is defanged and has the appendix', every.includes('198.51.100[.]7') && !every.includes(EVIL) && /## Indicators/.test(every), every);
    change(df(), ''); change(ix(), ''); await until(() => !('defang' in savedPub()) && !('indicators' in savedPub()));
    ok('back to "For publication only": nothing is stored, and the plain export is as written again', !('defang' in savedPub()) && !('indicators' in savedPub()) && toMarkdown() === plain, JSON.stringify(savedPub()));
    ok('the stored draft is still unchanged', JSON.stringify(__db.docs.get('drafts/main')) === stored0);

    // untrusted settings are cleaned
    await until(() => !doSync.pending && !doSync.writing);
    __db.set('meta/draftopts', {v: 1, drafts: {main: {pub: {defang: 'yes', indicators: 0, status: 'Final'}}}});
    await until(() => doFor('main').pub && doFor('main').pub.status === 'Final');
    ok('meta/draftopts from elsewhere: a setting that is not true or false is not read', doFor('main').pub.status === 'Final' && !('defang' in doFor('main').pub) && !('indicators' in doFor('main').pub) && pubOpts().defang === null, JSON.stringify(doFor('main')));
  };
  run().catch(e => out.push('FATAL ' + (e && e.stack || e))).finally(() => {
    const pre = document.createElement('pre'); pre.id = '__out'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  });
})();
