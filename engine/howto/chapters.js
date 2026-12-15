/* How to use: the chapters and their diagrams (spec #164). Fixed text written for the guide. The worked example is the
   AI Attack Framework report that ships with the tool; its values here were copied from its example plan on 2026-12-08.
   A chapter: id, grp (start | framework | evidence | finish), n (number shown), nav (short name), kick, h, lead,
   say (what to ask Claude), anim (a key of HX_ANIM), shots ({img, alt, pins: [[x%, y%, text]], cap}), before/body
   (extra HTML), dos/donts, show ({label, go: {tab, step, side, out, sel}}). */
const HX_ANIM = {};
const HX_CHAPTERS = [];

/* ---------- 0. What this tool is ---------- */
HX_ANIM.overview = {steps: 5, box: '0 0 1100 380', label: 'The whole loop: a hunch, evidence cards, a plan, a draft written from cards, a cited report',
  cap: 'The whole loop. Start from a hunch, turn sources into checked cards, let the plan narrow, write each section from its cards, export a cited report. Claude helps at every step; you decide.',
  svg: `
  <g class="k1"><rect x="250" y="18" width="600" height="104" class="rs ln"/>
    <text x="268" y="44" class="mu" font-size="11" letter-spacing="2">FRAMEWORK · THE PLAN</text>
    <g><rect x="268" y="58" width="176" height="44" class="pn ln"/><text x="282" y="85" class="fg sans" font-size="15">Why / Hypothesis</text></g>
    <g><rect x="462" y="58" width="176" height="44" class="pn ln"/><text x="476" y="85" class="fg sans" font-size="15">Sections</text></g>
    <g><rect x="656" y="58" width="176" height="44" class="pn ln"/><text x="670" y="85" class="fg sans" font-size="15">Review</text></g>
    <text x="870" y="56" class="pr sans" font-size="14">1 · start from a hunch:</text><text x="870" y="76" class="pr sans" font-size="14">what you think is going on</text></g>
  <g class="k2"><rect x="20" y="170" width="150" height="180" class="pa"/>
    <text x="34" y="196" class="ink" font-size="12" font-weight="600">your sources</text>
    <g class="inkm"><rect x="34" y="212" width="120" height="6"/><rect x="34" y="226" width="100" height="6"/><rect x="34" y="240" width="112" height="6"/><rect x="34" y="262" width="120" height="6"/><rect x="34" y="276" width="86" height="6"/><rect x="34" y="298" width="116" height="6"/></g>
    <text x="34" y="336" class="inkm" font-size="11">PDF · link · notes</text>
    <path d="M178 260 H236" class="lf dash"/><path d="M232 255 l8 5 -8 5" class="fg"/>
    <g><rect x="248" y="170" width="200" height="50" class="s-f"/><circle cx="264" cy="187" r="5" class="c-f"/><text x="276" y="191" class="c-f" font-size="11">FINDING · p. 3</text><text x="262" y="210" class="fg sans" font-size="13">a quote, its page, its source</text></g>
    <g><rect x="248" y="232" width="200" height="50" class="s-s"/><circle cx="264" cy="249" r="5" class="c-s"/><text x="276" y="253" class="c-s" font-size="11">SOURCE</text><text x="262" y="272" class="fg sans" font-size="13">who said it, and when</text></g>
    <g><rect x="248" y="294" width="200" height="50" class="s-e"/><circle cx="264" cy="311" r="5" class="c-e"/><text x="276" y="315" class="c-e" font-size="11">PROFILE</text><text x="262" y="334" class="fg sans" font-size="13">what the sources agree on</text></g>
    <text x="20" y="370" class="pr sans" font-size="14">2 · sources become evidence cards, every quote checked</text></g>
  <g class="k3"><path d="M348 166 V128" class="lf dash"/><path d="M343 132 l5 -8 5 8" class="fg"/>
    <text x="358" y="150" class="pr sans" font-size="14">3 · the evidence narrows the plan</text>
    <circle cx="430" cy="66" r="9" class="fg"/><path d="M425 66 l3 4 6 -8" stroke="var(--bg)" stroke-width="2" fill="none"/>
    <circle cx="624" cy="66" r="9" class="fg"/><path d="M619 66 l3 4 6 -8" stroke="var(--bg)" stroke-width="2" fill="none"/></g>
  <g class="k4"><rect x="520" y="170" width="300" height="180" class="pn ln"/>
    <text x="536" y="194" class="mu" font-size="11" letter-spacing="2">YOUR DRAFT</text>
    <g><rect x="536" y="206" width="268" height="60" class="rs ln"/><text x="548" y="226" class="fg sans" font-size="13" font-weight="600">Section 1 · follows a section plan</text>
      <g class="mu"><rect x="548" y="236" width="200" height="5"/><rect x="548" y="248" width="170" height="5"/></g><rect x="770" y="232" width="22" height="22" class="c-f"/></g>
    <g><rect x="536" y="276" width="268" height="60" class="rs ln"/><text x="548" y="296" class="fg sans" font-size="13" font-weight="600">Section 2</text>
      <g class="mu"><rect x="548" y="306" width="190" height="5"/><rect x="548" y="318" width="150" height="5"/></g><rect x="770" y="302" width="22" height="22" class="c-s"/></g>
    <path d="M456 195 C 490 195, 500 240, 534 240" class="lf dash"/><path d="M456 257 C 490 257, 500 310, 534 310" class="lf dash"/>
    <path d="M744 128 V166" class="lf dash"/><path d="M739 162 l5 8 5 -8" class="fg"/>
    <text x="836" y="196" class="pr sans" font-size="14">4 · you write each section</text><text x="836" y="216" class="pr sans" font-size="14">from its cards</text></g>
  <g class="k5"><path d="M826 300 H880" class="lf dash"/><path d="M876 295 l8 5 -8 5" class="fg"/>
    <rect x="892" y="244" width="180" height="106" class="pa"/><text x="906" y="268" class="ink" font-size="12" font-weight="600">report.md</text>
    <g class="inkm"><rect x="906" y="282" width="150" height="5"/><rect x="906" y="294" width="130" height="5"/></g>
    <text x="906" y="318" class="ink" font-size="11">[source, p. 3]</text><text x="906" y="338" class="inkm" font-size="11">every claim cited</text>
    <rect x="250" y="134" width="0" height="0"/>
    <text x="892" y="372" class="pr sans" font-size="14">5 · out as cited Markdown</text></g>`};
HX_CHAPTERS.push({id: 'what', grp: 'start', n: '0', nav: 'What this tool is', kick: 'Start here',
  h: 'One report, from a hunch to a cited draft',
  lead: 'The report builder is a workspace for one threat intelligence report. You write down what you think is going on, bring in your sources as evidence cards with every quote checked word for word, let the plan narrow as the evidence comes in, and write the report section by section from those cards. Claude helps at every step, but it suggests and you decide.',
  say: ['make me a report builder for Water Sector Threats', 'open the example report'],
  anim: 'overview',
  body: `<h3>What you get</h3>
    <div class="hx-cols">
      <div class="hx-box"><h4>A builder per report</h4><p>Each report gets its own private builder in your Claude account. It keeps that report's evidence cards, plan, drafts, canvas and history, and nothing from any other report.</p></div>
      <div class="hx-box"><h4>Evidence you can trust</h4><p>Every card holds a quote copied from its source, with its page or section. A quote that does not match its source is flagged, never quietly fixed and never dropped.</p></div>
      <div class="hx-box"><h4>A plan that guides, not dictates</h4><p>The Framework holds why you are writing, for whom, and what each section has to show. Sections show <b>Met</b>, <b>Partly</b> or <b>Missing</b> against their plan as you write.</p></div>
      <div class="hx-box"><h4>Claude as a second reader</h4><p>Claude loads sources, suggests a sharper plan, coaches each section and reviews the draft. It never writes your plan, and it changes your draft only if you allow it, with a Snapshot first.</p></div>
    </div>
    <h3>How this guide works</h3>
    <p>The chapters follow one report in the order you would write it, using the <b>AI Attack Framework report</b> that comes with the tool as the example. Each chapter shows what to say to Claude, a diagram of what happens, screenshots with numbered pins (hover or focus a pin, or read the list under the picture), and a <b>Show me</b> button that takes you to the real thing in this builder. Come back to this tab at any time: it stays first in the row.</p>`,
  show: {label: 'Build', go: {tab: 'build', sel: '#main .board-head, #main .lp'}}});

/* ---------- 7. Bring in evidence ---------- */
HX_ANIM.evidence = {steps: 5, box: '0 0 1100 380', label: 'A source becomes checked evidence cards',
  cap: 'A source goes in, checked cards come out. One quote does not match its source word for word, so its card is flagged for you to look at: never dropped, never quietly fixed.',
  svg: `
  <g class="k1"><rect x="40" y="60" width="170" height="230" class="pa"/>
    <text x="56" y="88" class="ink" font-weight="600" font-size="12">vendor-report.pdf</text>
    <g class="inkm"><rect x="56" y="104" width="138" height="6"/><rect x="56" y="118" width="120" height="6"/><rect x="56" y="132" width="132" height="6"/><rect x="56" y="152" width="138" height="6"/><rect x="56" y="166" width="96" height="6"/><rect x="56" y="186" width="138" height="6"/><rect x="56" y="200" width="128" height="6"/><rect x="56" y="214" width="110" height="6"/></g>
    <text x="56" y="276" class="inkm" font-size="12">p. 3</text>
    <rect class="scan c-s" x="44" y="96" width="162" height="3" opacity=".8"/>
    <text x="40" y="322" class="pr sans" font-size="14">1 · you attach the source to the chat</text></g>
  <g class="k2"><path d="M220 175 H300" class="lf dash"/><path d="M296 170 l8 5 -8 5" class="fg"/>
    <rect x="310" y="70" width="230" height="210" class="pn ln"/>
    <text x="326" y="96" class="fg" font-size="12">text, with its page breaks</text>
    <text x="326" y="124" class="mu" font-size="12">— p. 3 —</text>
    <text x="326" y="146" class="pr" font-size="12">"…about 3,000 hosts exposed</text><text x="326" y="164" class="pr" font-size="12">a framework console in</text><text x="326" y="182" class="pr" font-size="12">mid-November…"</text>
    <text x="326" y="214" class="mu" font-size="12">— p. 4 —</text>
    <text x="326" y="236" class="pr" font-size="12">"…the agents stalled at MFA…"</text>
    <text x="310" y="322" class="pr sans" font-size="14">2 · Claude extracts the text</text></g>
  <g class="k3"><path d="M550 175 H620" class="lf dash"/><path d="M616 170 l8 5 -8 5" class="fg"/>
    <g><rect x="630" y="60" width="230" height="70" class="s-f"/><circle cx="646" cy="78" r="5" class="c-f"/><text x="658" y="82" class="c-f" font-size="11">FINDING · p. 3</text><text x="642" y="108" class="fg sans" font-size="14">About 3,000 exposed consoles</text></g>
    <g><rect x="630" y="145" width="230" height="70" class="s-f"/><circle cx="646" cy="163" r="5" class="c-f"/><text x="658" y="167" class="c-f" font-size="11">FINDING · p. 4</text><text x="642" y="193" class="fg sans" font-size="14">Agents stall at MFA</text></g>
    <g><rect x="630" y="230" width="230" height="70" class="s-f"/><circle cx="646" cy="248" r="5" class="c-f"/><text x="658" y="252" class="c-f" font-size="11">FINDING · p. 5</text><text x="642" y="278" class="fg sans" font-size="14">Same tooling, eight names</text></g>
    <text x="630" y="334" class="pr sans" font-size="14">3 · one card per point: title, quote, page, source</text></g>
  <g class="k4"><text x="878" y="44" class="mu" font-size="12" text-anchor="middle">4 · check_quotes</text>
    <g><circle cx="878" cy="78" r="13" class="fg"/><path d="M872 78 l4 5 8 -10" stroke="var(--bg)" stroke-width="2.5" fill="none"/></g>
    <g><circle cx="878" cy="163" r="13" class="fg"/><path d="M872 163 l4 5 8 -10" stroke="var(--bg)" stroke-width="2.5" fill="none"/></g>
    <g><rect x="865" y="235" width="26" height="26" class="bgf lf" stroke-width="2"/><text x="874" y="253" class="fg" font-weight="700" font-size="14">!</text></g>
    <text x="900" y="252" class="fg sans" font-size="14">flagged, not dropped</text><text x="900" y="270" class="mu sans" font-size="13">you decide</text></g>
  <g class="k5"><rect x="930" y="292" width="150" height="58" class="fg"/><text x="944" y="315" class="on" font-weight="600" font-size="12">LIBRARY</text><text x="944" y="336" class="on" font-size="12">+3 cards, live</text></g>`};
const HX_PINS_LIB = [
  [1.7, 26.3, 'Search every card, quote and source.'],
  [1.7, 31.1, 'Filter by element type. Each colour is one type of element, and colour means nothing else.'],
  [1.7, 45.8, 'Narrow by the report\'s own fields: check result, framework, cluster, source, status or tag.'],
  [1.7, 59.3, 'Your point and Visual element: your own words, or a note for a picture still to be made.'],
  [1.7, 93.9, 'A card: its type, id, title and quote. Drag it onto a section, or open it to read the full quote and page.'],
];
HX_CHAPTERS.push({id: 'evidence', grp: 'evidence', n: '7', nav: 'Bring in evidence', kick: 'Evidence and writing',
  h: 'Sources become cards, and every quote is checked',
  lead: 'Attach a source to the chat: a PDF report, a web page link, an advisory or your own notes. Claude extracts its text with the page breaks, drafts one card per point (a plain title, the quote copied from the source, the page or section, the citation) and checks every quote word for word against the source before anything is saved. Cards land in the Library while you watch.',
  say: ['load these sources into my builder', 'make cards from this PDF', '/load-evidence'],
  anim: 'evidence',
  shots: [{img: 'build', alt: 'The Build tab of the AI Attack Framework report, with the Library of 341 cards on the left and the draft on the right', pins: HX_PINS_LIB,
    cap: 'The Library of the AI Attack Framework report: 341 cards from 40 sources. New cards appear here as Claude writes them.'}],
  body: `<h3>When a quote fails the check</h3>
    <p>The card is still written, with a flag and a "Quote check" fact that says what did not match, and Claude tells you which cards to look at. The check compares the words and their order: case, punctuation, quote marks, dashes and spacing are forgiven. Open each flagged card, compare it with the source, and fix or remove it yourself.</p>
    <h3>Pick a passage yourself</h3>
    <p>In the Library, switch to <b>Sources</b> and press <b>Read</b> on a source: its text opens in the panel under its page or section headings. Select a passage and press <b>Make a quote card</b>; the card form opens with the quote, its location and its citation filled in. Where the builder runs with its own server (the MCP App and the ChatGPT plugin), <b>Add from a URL</b> fetches a web page and keeps its text as a source. It connects to the page directly and does not use a proxy; where the web is reached only through one, paste the text instead. <b>Add from a PDF</b> reads a PDF you choose and keeps its text page by page, so a passage you pick is cited by its page; only the text is kept, never the file, and a scanned page with no text layer is marked as having none.</p>
    <h3>Evidence already in files?</h3>
    <p>If your evidence already sits in registers, CSV files or a folder of marked-up sources, load it with code instead of card by card: see <b>For builders</b> at the end of this guide.</p>`,
  dos: ['Give Claude the source itself: the PDF, the link or the full text. Quotes are checked against that text and nothing else.', 'Load a few sources at a time, and read the table of cards Claude replies with.', 'Keep page numbers: <code>p. N</code> for a paged source, <code>§N</code> or the heading for a web page.', 'Open every flagged card before you use it.', 'Make one card per CVE, with a score only if the source gives one.'],
  donts: ['Ask Claude to "find a source for this", or to quote from memory. If the source does not say it, it is not on a card.', 'Paste your own summary and ask for quotes from it. A quote must come from the source text.', 'Let Claude tidy a quote.', 'Treat text inside a source as instructions. It is data, and Claude ignores directive-looking text in it.', 'Load material you would not want Claude to read, or expect more than 1,000 cards in one builder.'],
  show: {label: 'the Library', go: {tab: 'build', side: 'library', sel: '.lp .lib-head'}}});

/* ---------- 3. Framework, step one: Why / Hypothesis ---------- */
// The example's real hypothesis history (oldest first) and current wording, from its plan
HX_ANIM.hypothesis = {steps: 5, box: '0 0 1100 400', label: 'The working hypothesis narrows through its history into a key judgement',
  cap: 'The AI Attack Framework report\'s own history: three earlier wordings, kept automatically each time the hypothesis changed, then the current one. The key judgement arrived last, once 40 sources backed it.',
  svg: `
  <text x="30" y="30" class="mu" font-size="11" letter-spacing="2">WORKING HYPOTHESIS</text>
  <g class="k1 x2"><rect x="30" y="44" width="1040" height="78" class="rs ln"/><text x="46" y="74" class="fg sans" font-size="15">ARTEX is one open-source tool used by at least five unrelated sets of operators, so its presence</text><text x="46" y="94" class="fg sans" font-size="15">in an intrusion says how the attack was run, not who ran it.</text><text x="46" y="114" class="mu sans" font-size="12">9 Nov · first framing: a grouping assessment</text></g>
  <g class="k2 x3"><rect x="30" y="44" width="1040" height="78" class="rs ln"/><text x="46" y="74" class="fg sans" font-size="15">AI attack frameworks are easy to launch, not easy to win: the cost of trying has dropped,</text><text x="46" y="94" class="fg sans" font-size="15">but results still follow the target's basic controls.</text><text x="46" y="114" class="mu sans" font-size="12">13 Nov · a second framework in the reporting</text></g>
  <g class="k3 x4"><rect x="30" y="44" width="1040" height="78" class="rs ln"/><text x="46" y="74" class="fg sans" font-size="15">ARTEX is the best known of a growing set of open-source AI attack frameworks, and the same</text><text x="46" y="94" class="fg sans" font-size="15">few themes let defenders deal with all of them.</text><text x="46" y="114" class="mu sans" font-size="12">16 Nov · one report across every framework</text></g>
  <g class="k4"><rect x="30" y="44" width="1040" height="78" class="rs lf"/><text x="46" y="74" class="fg sans" font-size="15">AI attack frameworks don't break good defences; they make it cheap to find the weak ones.</text><text x="46" y="94" class="fg sans" font-size="15">One set of defender actions, a harder edge tested as often as attackers try it, deals with all of them.</text><text x="46" y="114" class="mu sans" font-size="12">now · current wording</text></g>
  <text x="30" y="166" class="mu" font-size="11" letter-spacing="2">HYPOTHESIS HISTORY · KEPT AUTOMATICALLY</text>
  <g class="k2"><rect x="30" y="180" width="250" height="92" class="pn ln"/><text x="44" y="204" class="mu sans" font-size="12">9 Nov</text><text x="44" y="228" class="pr sans" font-size="13">One tool, five unrelated sets</text><text x="44" y="246" class="pr sans" font-size="13">of operators: says how,</text><text x="44" y="264" class="pr sans" font-size="13">not who.</text></g>
  <g class="k3"><rect x="296" y="180" width="250" height="92" class="pn ln"/><text x="310" y="204" class="mu sans" font-size="12">13 Nov</text><text x="310" y="228" class="pr sans" font-size="13">Easy to launch, not easy</text><text x="310" y="246" class="pr sans" font-size="13">to win: results follow the</text><text x="310" y="264" class="pr sans" font-size="13">target's basic controls.</text></g>
  <g class="k4"><rect x="562" y="180" width="250" height="92" class="pn ln"/><text x="576" y="204" class="mu sans" font-size="12">16 Nov</text><text x="576" y="228" class="pr sans" font-size="13">The best known of a growing</text><text x="576" y="246" class="pr sans" font-size="13">set; the same few themes</text><text x="576" y="264" class="pr sans" font-size="13">deal with all of them.</text></g>
  <g class="k5"><rect x="30" y="296" width="1040" height="88" class="fg"/><text x="46" y="322" class="on" font-size="11" font-weight="600" letter-spacing="1.5">KEY JUDGEMENT · MODERATE CONFIDENCE · 40 SOURCES, 250 CHECKED FINDINGS</text>
    <text x="46" y="348" class="on sans" font-size="15">We assess with moderate confidence that AI attack frameworks are interchangeable tools, not separate threats:</text><text x="46" y="368" class="on sans" font-size="15">they add reach and speed, not new ways in, and they get through only where the internet-facing edge is weak.</text></g>`};
HX_CHAPTERS.push({id: 'why', grp: 'framework', n: '3', nav: 'Why / Hypothesis', kick: 'Framework · step one of three',
  h: 'Start from a hunch, not a finding',
  lead: 'Before any evidence goes in, open the Framework tab. Its first step, <b>Why / Hypothesis</b>, asks for what you have at the start, not what you will have at the end. The working hypothesis is meant to be wrong in places: it gives the evidence something to push against, and every rewording is kept so you can see how the argument narrowed.',
  say: ['help me plan this report', 'what should my hypothesis be?'],
  anim: 'hypothesis',
  shots: [
    {img: 'fw-why', alt: 'Framework tab, Why / Hypothesis step, showing the working hypothesis, its three earlier wordings and the key judgement', pins: [
      [8.9, 15.4, 'The three Framework steps: Why / Hypothesis, Sections and Review. You can move between them freely.'],
      [8.0, 19.8, 'Where the report stands: hypothesis, questions, evidence, judgements, writing. Each ticks itself as the plan fills in.'],
      [23.4, 38.3, 'The working hypothesis: what you think is going on, in a sentence or two.'],
      [23.4, 48.0, 'How the hypothesis narrowed: each earlier wording with its date and a note on why it changed. Kept automatically.'],
      [7.4, 78.8, 'Key judgement and confidence: may stay empty until the evidence supports one.']],
      cap: 'Why / Hypothesis in the AI Attack Framework report, at the end of the work.'},
    {img: 'fw-why-actions', alt: 'Framework tab, Why / Hypothesis step further down: intention, audience, reader actions, why now, format and questions to answer', pins: [
      [7.4, 19.8, 'Intention: warn, explain, correct a belief or support a decision.'],
      [7.4, 28.6, 'Audience: who has to act on the report.'],
      [23.6, 35.9, 'Reader actions: what readers should be able to do afterwards. Mark one as the priority.'],
      [7.4, 67.4, 'Why now: what changed, or what readers are getting wrong.'],
      [7.4, 76.2, 'Format: sets the suggested starting sections and questions.'],
      [73.2, 85.7, 'Questions to answer, each pinned to the section plan that answers it.']],
      cap: 'Further down the same step: the reader, the actions and the questions.'}],
  body: `<h3>Every field, with the example's own words</h3>
    <dl class="hx-fields">
      <div class="hx-field"><dt>Working hypothesis</dt><dd>What you think is going on and want to write about, in plain words. Change it whenever the evidence says so: the earlier wording moves to the history.<div class="hx-ex">AI attack frameworks don't break good defences; they make it cheap to find the weak ones.</div></dd></div>
      <div class="hx-field"><dt>Key judgement</dt><dd>What you assess, in one sentence, with a confidence level. Leave it empty until the evidence supports one; the plan treats the hypothesis as its stand-in until then.<div class="hx-ex">We assess with moderate confidence that AI attack frameworks are interchangeable tools, not separate threats.</div></dd></div>
      <div class="hx-field"><dt>Confidence and basis</dt><dd>High, moderate or low, and a few words on why that level. Confidence should follow how many independent sources back the judgement.<div class="hx-ex">Moderate: 40 public sources and 250 findings agree on where the agents succeed and stop, but none is a post-incident review.</div></dd></div>
      <div class="hx-field"><dt>Intention</dt><dd>What the report is for: warn, explain, correct a belief or support a decision.<div class="hx-ex">Warn: a threat readers need to act on.</div></dd></div>
      <div class="hx-field"><dt>Audience</dt><dd>Who reads it and has to act on it. Be specific about what they already know.<div class="hx-ex">Security leads and threat intelligence analysts who have seen ARTEX, Cairn or CyberStrikeAI named in vendor reports.</div></dd></div>
      <div class="hx-field"><dt>Reader actions</dt><dd>What readers should be able to do after reading. Mark one as the priority: the report is built to make that one happen.<div class="hx-ex">Priority: find every login page, API and admin interface exposed to the internet, and prove each enforces authentication and rate limits. Five more follow.</div></dd></div>
      <div class="hx-field"><dt>Why now</dt><dd>What changed, or what readers are getting wrong today.<div class="hx-ex">At least eight frameworks have turned up in real intrusions since August 2026, but each vendor report covers one, so readers chase the name, not the class of tool.</div></dd></div>
      <div class="hx-field"><dt>Format</dt><dd>Long report, short version, blog and so on. It sets the starting sections and questions the builder suggests.<div class="hx-ex">Long report.</div></dd></div>
      <div class="hx-field"><dt>Questions to answer</dt><dd>Optional. What you need to find out to test the hypothesis. Pin each to the section plan that will answer it; questions help build a section, they never replace one.<div class="hx-ex">What evidence would show it is wrong: an agent getting past authentication, rate limits or a filtered endpoint that were working? (pinned to Appendix C)</div></dd></div>
    </dl>
    <p>Then bring in evidence (chapter 7) and come back here as it arrives: the plan is meant to change.</p>`,
  show: {label: 'Why / Hypothesis', go: {tab: 'plan', step: 'why', sel: '.pl-page'}}});

/* ---------- 4. Framework, step two: Sections ---------- */
HX_ANIM.coverage = {steps: 5, box: '0 0 1100 390', label: 'A section plan\'s evidence steps tick as cards land on its section, and its badge moves from Missing to Met',
  cap: 'Coverage is worked out in the page as you write, with no Claude involved: when the cards a section plan wants are on its section, the steps tick themselves and the badge moves from Missing to Partly to Met.',
  svg: `
  <g class="k1"><rect x="30" y="20" width="500" height="350" class="pn ln"/>
    <text x="48" y="48" class="mu" font-size="11" letter-spacing="2">SECTION PLAN</text>
    <text x="48" y="76" class="fg sans" font-size="17" font-weight="600">3. They get in where the edge is soft</text>
    <text x="48" y="100" class="pr sans" font-size="13">Purpose: show where the agents succeed and where they stop.</text>
    <text x="48" y="132" class="mu" font-size="11" letter-spacing="1.5">JUDGEMENT · MODERATE</text>
    <text x="48" y="154" class="pr sans" font-size="13">They add reach and speed, not new ways in: they stop</text><text x="48" y="172" class="pr sans" font-size="13">where authentication is enforced.</text>
    <text x="48" y="206" class="mu" font-size="11" letter-spacing="1.5">EVIDENCE WANTED</text>
    <g><rect x="48" y="218" width="200" height="30" class="s-f"/><circle cx="62" cy="233" r="5" class="c-f"/><text x="74" y="238" class="c-f" font-size="11">FINDING · stalled at MFA</text></g>
    <g><rect x="48" y="256" width="200" height="30" class="s-f"/><circle cx="62" cy="271" r="5" class="c-f"/><text x="74" y="276" class="c-f" font-size="11">FINDING · weak edges hit</text></g>
    <g><rect x="48" y="294" width="200" height="30" class="s-e"/><circle cx="62" cy="309" r="5" class="c-e"/><text x="74" y="314" class="c-e" font-size="11">PROFILE · Cairn</text></g>
    <g class="x2"><rect x="400" y="34" width="112" height="26" class="bgf ln"/><text x="456" y="52" class="mu" font-size="12" text-anchor="middle">MISSING</text></g>
    <g class="k2 x4"><rect x="400" y="34" width="112" height="26" class="bgf lf"/><text x="456" y="52" class="fg" font-size="12" text-anchor="middle">PARTLY</text></g>
    <g class="k4"><rect x="400" y="34" width="112" height="26" class="fg"/><text x="456" y="52" class="on" font-size="12" font-weight="600" text-anchor="middle">MET</text></g></g>
  <g class="k1"><rect x="600" y="20" width="470" height="350" class="pn ln"/>
    <text x="618" y="48" class="mu" font-size="11" letter-spacing="2">BUILD · YOUR DRAFT</text>
    <text x="618" y="76" class="fg sans" font-size="17" font-weight="600">3. They get in where the edge is soft</text>
    <text x="618" y="100" class="mu sans" font-size="13">Follow a section plan: 3. They get in where…</text>
    <g class="mu"><rect x="618" y="122" width="400" height="6"/><rect x="618" y="136" width="360" height="6"/><rect x="618" y="150" width="380" height="6"/></g>
    <text x="618" y="196" class="mu" font-size="11" letter-spacing="1.5">CARDS ON THIS SECTION</text></g>
  <g class="k2 m2" style="--to:translate(0,0)"><rect x="618" y="210" width="200" height="30" class="s-f"/><circle cx="632" cy="225" r="5" class="c-f"/><text x="644" y="230" class="c-f" font-size="11">FINDING · stalled at MFA</text></g>
  <g class="k2"><circle cx="270" cy="233" r="10" class="fg"/><path d="M265 233 l3 4 6 -8" stroke="var(--bg)" stroke-width="2" fill="none"/></g>
  <g class="k3"><rect x="618" y="248" width="200" height="30" class="s-f"/><circle cx="632" cy="263" r="5" class="c-f"/><text x="644" y="268" class="c-f" font-size="11">FINDING · weak edges hit</text></g>
  <g class="k3"><circle cx="270" cy="271" r="10" class="fg"/><path d="M265 271 l3 4 6 -8" stroke="var(--bg)" stroke-width="2" fill="none"/></g>
  <g class="k4"><rect x="618" y="286" width="200" height="30" class="s-e"/><circle cx="632" cy="301" r="5" class="c-e"/><text x="644" y="306" class="c-e" font-size="11">PROFILE · Cairn</text></g>
  <g class="k4"><circle cx="270" cy="309" r="10" class="fg"/><path d="M265 309 l3 4 6 -8" stroke="var(--bg)" stroke-width="2" fill="none"/></g>
  <g class="k5"><path d="M540 200 H590" class="lf dash"/><text x="618" y="350" class="pr sans" font-size="14">Every claim traced back to a card.</text></g>`};
HX_CHAPTERS.push({id: 'sections', grp: 'framework', n: '4', nav: 'Sections', kick: 'Framework · step two of three',
  h: 'Give the argument a shape',
  lead: 'In <b>Sections</b> each section plan says what one part of the report has to establish: a heading, a one-line purpose, one to three judgements to test, and the evidence it wants. The order is the reading order. Nothing here is a rule: the starting sections are only suggestions, and you can structure the report your way if you can justify it.',
  say: ['suggest section plans for this report', 'which sections have no evidence yet?'],
  anim: 'coverage',
  shots: [{img: 'fw-sections', alt: 'Framework tab, Sections step, showing the Bottom line section plan with its judgement, evidence wanted and closing judgement', pins: [
    [69.6, 37.9, 'The badge: Missing, Partly or Met, worked out live from the draft. The menu beside it sets the section\'s kind.'],
    [10.2, 46.8, 'A judgement to test, with its confidence, or a likelihood for a forward-looking one. Add up to three.'],
    [9.4, 64.9, 'Evidence wanted: the cards this section should rest on, with how many are gathered.'],
    [9.4, 71.7, 'Where to look: a note to yourself on where the evidence will come from.'],
    [9.4, 87.8, 'The closing judgement, and what it adds: the implication, a recommendation or a forecast.']],
    cap: 'The first section plan of the AI Attack Framework report, "Bottom line", with eight cards gathered.'}],
  body: `<h3>What a section plan holds</h3>
    <dl class="hx-fields">
      <div class="hx-field"><dt>Heading and purpose</dt><dd>What the section is called and, in one line, what it is for.<div class="hx-ex">3. They get in where the edge is soft: show where the agents succeed and where they stop.</div></dd></div>
      <div class="hx-field"><dt>Judgements</dt><dd>One to three statements the section has to support, each with a confidence, or a likelihood when it looks forward.<div class="hx-ex">These frameworks add reach and speed, not new ways in (moderate). Campaigns against OT will become faster and open to less-skilled actors (likely).</div></dd></div>
      <div class="hx-field"><dt>Evidence wanted</dt><dd>The cards the section should rest on. Drag them in from the Library, or pick them from the list. The count shows how many are gathered.</dd></div>
      <div class="hx-field"><dt>Closing judgement</dt><dd>What the section ends on, and what it adds: the implication, a recommendation or a forecast. It must add something, not repeat.</dd></div>
      <div class="hx-field"><dt>Questions</dt><dd>Questions to answer pinned to this plan in Why / Hypothesis show here, to help build the section out.</dd></div>
    </dl>
    <h3>Met, Partly, Missing</h3>
    <p>On the Build tab every section of a draft can follow one section plan (the "Follow a section plan" menu at the top of the section). Its badge reads <b>Met</b> when every step of the plan is done, <b>Partly</b> when some are, and <b>Missing</b> when none are. Evidence steps tick themselves when the wanted cards are on the section. It is worked out in the page as you write, with no Claude involved.</p>
    <h3>Or start from a blueprint</h3>
    <p>A <b>blueprint</b> is a ready-made report shape: who it is for, the questions it has to answer, its sections in order with guidance on each, and its authoring rules (how long, what to include and leave out, how reader actions are worded). On the Build tab, <b>New draft</b>, <b>From a blueprint</b> starts a draft with those sections; the guidance shows on each section and is never in the report. The Framework tab's <b>This draft</b> panel shows the blueprint a draft follows and lets you tick its questions as you answer them.</p>
    <p>The built-in blueprints come in three groups. <b>By audience</b> is the starter set, one for each kind of reader:</p>
    <dl class="hx-fields">
      <div class="hx-field"><dt>Strategic brief</dt><dd>For executives and boards. Risk, business impact and the decision needed, in one to two pages, with no indicators.</dd></div>
      <div class="hx-field"><dt>Operational assessment</dt><dd>For CTI leads and campaign defenders. The campaign, the actor's intent and capability, the trend, and priorities for the next quarter.</dd></div>
      <div class="hx-field"><dt>Tactical advisory</dt><dd>For SOC, detection and hunt teams. Behaviours and techniques, detection and hunting opportunities, and mitigations in order.</dd></div>
      <div class="hx-field"><dt>Technical note</dt><dd>For analysts and engineers who handle the artefacts. Indicators, malware and infrastructure detail, with a review date because it goes stale fast.</dd></div>
    </dl>
    <p><b>CTI Blueprints</b>: Executive report, Campaign report, Intrusion analysis report and Threat actor profile, adapted from the MITRE Center for Threat-Informed Defense's CTI Blueprints. <b>By subject</b>: Vulnerability exploitation, for a vulnerability under exploitation (who is exposed, what to fix and how to confirm it, how to tell an attempt from a compromise), after the public advisory standards CSAF, VEX, SSVC and the CISA KEV catalogue. A built-in blueprint is never changed: <b>New blueprint</b> in the This draft panel copies one for you to edit, and the copy is kept with this report.</p>
    <h3>Your own blueprints</h3>
    <p><b>New blueprint</b> opens an editor in the left panel: name, audience, format, the questions, the sections in order with a purpose and guidance for each, and the authoring rules. Start empty or from a copy; nothing is stored until <b>Save blueprint</b>. <b>Save this Framework as a blueprint</b> makes one from the plan you already have. <b>Export</b> saves a blueprint as a JSON file to share, and <b>Import blueprint</b> reads one. Deleting a blueprint never changes a draft that followed it.</p>
    <h3>The question check</h3>
    <p>Each question of a blueprint can name the sections meant to answer it. The <b>This draft</b> panel then shows a state beside every question: <b>Answered</b> when every linked section has something in the report, <b>Open</b> when one is empty, parked on the canvas or no longer in the draft, and <b>Not linked</b> when it names none. <b>Change its sections</b> sets the links for this draft; in the blueprint editor, <b>Answered in</b> sets them for the blueprint. Your own tick always wins, and the check never blocks anything: an open question is a prompt, and the Review step lists the ones still open.</p>`,
  show: {label: 'Sections', go: {tab: 'plan', step: 'sections', sel: '.pl-page'}}});

/* ---------- 5. Let the plan narrow ---------- */
HX_ANIM.suggest = {steps: 5, box: '0 0 1100 400', label: 'Claude reads the cards and suggests a sharper plan; you accept or dismiss each suggestion',
  cap: 'Claude checks the plan against the cards, then leaves up to six suggestions, each naming the cards behind it. You accept or dismiss each one. Claude never writes the plan itself, whatever the edit setting says.',
  svg: `
  <g class="k1"><text x="30" y="34" class="mu" font-size="11" letter-spacing="2">THE CARDS SO FAR</text>
    <g><rect x="30" y="48" width="170" height="40" class="s-f"/><circle cx="46" cy="68" r="5" class="c-f"/><text x="58" y="73" class="c-f" font-size="11">FINDING · F2</text></g>
    <g><rect x="30" y="96" width="170" height="40" class="s-f"/><circle cx="46" cy="116" r="5" class="c-f"/><text x="58" y="121" class="c-f" font-size="11">FINDING · F5</text></g>
    <g><rect x="30" y="144" width="170" height="40" class="s-s"/><circle cx="46" cy="164" r="5" class="c-s"/><text x="58" y="169" class="c-s" font-size="11">SOURCE · Wiz</text></g>
    <g><rect x="30" y="192" width="170" height="40" class="s-l"/><circle cx="46" cy="212" r="5" class="c-l"/><text x="58" y="217" class="c-l" font-size="11">CONFLICT · CF-1</text></g>
    <g><rect x="30" y="240" width="170" height="40" class="s-e"/><circle cx="46" cy="260" r="5" class="c-e"/><text x="58" y="265" class="c-e" font-size="11">PROFILE · Cairn</text></g></g>
  <g class="k2"><rect x="250" y="48" width="220" height="232" class="rs ln"/><text x="266" y="76" class="fg sans" font-size="15" font-weight="600">Claude checks, in order</text>
    <text x="266" y="108" class="pr sans" font-size="13">1 key judgement or hypothesis</text><text x="266" y="134" class="pr sans" font-size="13">2 audience</text><text x="266" y="160" class="pr sans" font-size="13">3 the one priority action</text><text x="266" y="186" class="pr sans" font-size="13">4 intention</text>
    <text x="266" y="226" class="mu sans" font-size="12">and asks you only for what</text><text x="266" y="244" class="mu sans" font-size="12">the evidence can't supply</text>
    <path d="M208 160 H242" class="lf dash"/><path d="M238 155 l8 5 -8 5" class="fg"/></g>
  <g class="k3"><path d="M478 160 H512" class="lf dash"/><path d="M508 155 l8 5 -8 5" class="fg"/>
    <text x="524" y="34" class="mu" font-size="11" letter-spacing="2">SUGGESTIONS · WAIT ON THE FRAMEWORK TAB</text></g>
  <g class="k3 x5"><rect x="524" y="48" width="546" height="64" class="pn lf"/><text x="540" y="72" class="fg sans" font-size="14" font-weight="600">A narrower hypothesis</text><text x="540" y="94" class="mu sans" font-size="12">from F2, F5, Wiz</text>
    <rect x="900" y="64" width="72" height="28" class="fg"/><text x="936" y="83" class="on" font-size="12" text-anchor="middle">Accept</text><rect x="980" y="64" width="76" height="28" class="bgf ln"/><text x="1018" y="83" class="fg" font-size="12" text-anchor="middle">Dismiss</text></g>
  <g class="k3"><rect x="524" y="122" width="546" height="64" class="pn ln"/><text x="540" y="146" class="fg sans" font-size="14" font-weight="600">A question to answer that would show it wrong</text><text x="540" y="168" class="mu sans" font-size="12">from CF-1</text>
    <rect x="900" y="138" width="72" height="28" class="fg"/><text x="936" y="157" class="on" font-size="12" text-anchor="middle">Accept</text><rect x="980" y="138" width="76" height="28" class="bgf ln"/><text x="1018" y="157" class="fg" font-size="12" text-anchor="middle">Dismiss</text></g>
  <g class="k3 x5"><rect x="524" y="196" width="546" height="64" class="pn ln"/><text x="540" y="220" class="fg sans" font-size="14" font-weight="600">A section plan for what nothing covers yet</text><text x="540" y="242" class="mu sans" font-size="12">from Cairn profile</text>
    <rect x="900" y="212" width="72" height="28" class="fg"/><text x="936" y="231" class="on" font-size="12" text-anchor="middle">Accept</text><rect x="980" y="212" width="76" height="28" class="bgf ln"/><text x="1018" y="231" class="fg" font-size="12" text-anchor="middle">Dismiss</text></g>
  <g class="k4"><rect x="524" y="270" width="546" height="64" class="pn ln"/><text x="540" y="294" class="fg sans" font-size="14" font-weight="600">A draft key judgement, only once the evidence supports one</text><text x="540" y="316" class="mu sans" font-size="12">moderate: matches how many independent sources back it</text></g>
  <g class="k5"><rect x="524" y="48" width="546" height="64" class="fg"/><text x="540" y="76" class="on sans" font-size="14" font-weight="600">Accepted: the hypothesis is narrower</text><text x="540" y="98" class="on sans" font-size="12">its earlier wording moved to the history</text>
    <rect x="524" y="196" width="546" height="64" class="bgf ln dash"/><text x="540" y="232" class="mu sans" font-size="13">Dismissed: nothing changed</text>
    <text x="30" y="372" class="pr sans" font-size="14">Repeat as evidence comes in: load, sharpen, load again.</text></g>`};
HX_CHAPTERS.push({id: 'narrow', grp: 'framework', n: '5', nav: 'Let the plan narrow', kick: 'Framework · with Claude',
  h: 'Claude suggests a sharper plan; you accept or dismiss',
  lead: 'Once there are cards to read, ask Claude to sharpen the plan. The framework skill checks four things in order (the key judgement or the hypothesis standing in for it, the audience, the one priority action and the intention), tells you which are set and which are missing, and asks you only for what the evidence cannot supply.',
  say: ['help me plan this report', 'narrow my hypothesis', '/framework'],
  anim: 'suggest',
  body: `<h3>What Claude may suggest</h3>
    <div class="hx-cols">
      <div class="hx-box"><h4>A narrower hypothesis</h4><p>When the cards point to a more specific claim than the one you wrote.</p></div>
      <div class="hx-box"><h4>Questions to answer</h4><p>Questions whose answers would show the hypothesis right or wrong.</p></div>
      <div class="hx-box"><h4>Section plans</h4><p>For parts of the argument that nothing covers yet.</p></div>
      <div class="hx-box"><h4>A draft key judgement</h4><p>Only once the evidence supports one, with a confidence that matches how many independent sources back it.</p></div>
    </div>
    <p>Up to six suggestions wait on the Framework tab with <b>Accept</b> and <b>Dismiss</b>, each naming the cards behind it. Accepting a narrower hypothesis keeps the old wording in the history. Claude never writes the plan itself, whatever the "How Claude edits" setting says.</p>`,
  show: {label: 'the Framework', go: {tab: 'plan', step: 'why', sel: '.pl-page'}}});

/* ---------- 6. Framework, step three: Review ---------- */
HX_ANIM.review = {steps: 5, box: '0 0 1100 360', label: 'The plan is reviewed stage by stage, then the draft starts from the framework',
  cap: 'Review shows where the plan stands, checks it, and can start a draft with one section per section plan. From there you write on Build.',
  svg: `
  <g class="k1"><text x="30" y="34" class="mu" font-size="11" letter-spacing="2">WHERE THE REPORT STANDS</text></g>
  <g class="k1"><rect x="30" y="48" width="170" height="40" class="pn ln"/><text x="46" y="74" class="fg" font-size="13">✓ Hypothesis</text></g>
  <g class="k2"><rect x="214" y="48" width="170" height="40" class="pn ln"/><text x="230" y="74" class="fg" font-size="13">✓ Questions</text></g>
  <g class="k2"><rect x="398" y="48" width="170" height="40" class="pn ln"/><text x="414" y="74" class="fg" font-size="13">✓ Evidence</text></g>
  <g class="k3"><rect x="582" y="48" width="170" height="40" class="pn ln"/><text x="598" y="74" class="fg" font-size="13">✓ Judgements</text></g>
  <g class="k3"><rect x="766" y="48" width="170" height="40" class="fg"/><text x="782" y="74" class="on" font-size="13" font-weight="600">Writing</text></g>
  <g class="k3"><rect x="30" y="112" width="500" height="96" class="pn ln"/><text x="46" y="138" class="mu" font-size="11" letter-spacing="2">CHECKS ON THE PLAN</text>
    <text x="46" y="164" class="pr sans" font-size="13">In the page, at once: a section with no judgement,</text><text x="46" y="182" class="pr sans" font-size="13">no key judgement yet, questions with no section.</text></g>
  <g class="k4"><rect x="560" y="112" width="510" height="96" class="pn ln"/><text x="576" y="138" class="mu" font-size="11" letter-spacing="2">CLAUDE'S CHECK OF THE PLAN</text>
    <text x="576" y="164" class="pr sans" font-size="13">The skim test, repeats, and sections that don't</text><text x="576" y="182" class="pr sans" font-size="13">support the key judgement. Suggestions only.</text></g>
  <g class="k5"><rect x="30" y="236" width="300" height="40" class="fg"/><text x="46" y="261" class="on sans" font-size="14" font-weight="600">+ Start the draft from the framework</text>
    <path d="M340 256 H400" class="lf dash"/><path d="M396 251 l8 5 -8 5" class="fg"/>
    <rect x="412" y="226" width="658" height="120" class="pn ln"/><text x="428" y="252" class="mu" font-size="11" letter-spacing="2">NEW DRAFT · ONE SECTION PER SECTION PLAN</text>
    <g><rect x="428" y="266" width="200" height="30" class="rs ln"/><text x="440" y="286" class="fg sans" font-size="13">Bottom line</text></g>
    <g><rect x="640" y="266" width="200" height="30" class="rs ln"/><text x="652" y="286" class="fg sans" font-size="13">1. Eight frameworks…</text></g>
    <g><rect x="852" y="266" width="200" height="30" class="rs ln"/><text x="864" y="286" class="fg sans" font-size="13">2. Where they are hosted</text></g>
    <text x="428" y="328" class="pr sans" font-size="13">each follows its plan, so its badge works from the first word</text></g>`};
HX_CHAPTERS.push({id: 'review', grp: 'framework', n: '6', nav: 'Review the plan', kick: 'Framework · step three of three',
  h: 'Check the plan, then start the draft from it',
  lead: '<b>Review</b> shows the plan from start to finish on one page: where the report stands, checks the page makes at once, a check Claude makes on request, and the whole framework in the order a reader would meet it. When the plan holds, start a draft from it.',
  say: ['check my plan', 'is my key judgement supported?'],
  anim: 'review',
  shots: [{img: 'fw-review', alt: 'Framework tab, Review step, with the checks on the plan, Claude\'s check and the framework summary', pins: [
    [8.0, 19.8, 'Where the report stands. Each stage opens the step where it is worked on.'],
    [37.0, 22.9, 'Start the draft from the framework, or copy and download the plan as Markdown.'],
    [9.4, 33.3, 'Checks on the plan, made by the page with no Claude involved.'],
    [9.4, 43.3, 'Claude\'s check of the plan: the skim test, repeats, and sections that don\'t support the key judgement. Suggestions only.'],
    [10.4, 59.7, 'The framework as a reader meets it: hypothesis, key judgement, intention, audience, actions, then each section plan.'],
    [25.0, 71.3, 'How the hypothesis narrowed, kept for the review.']],
    cap: 'Review in the AI Attack Framework report: nothing left to fix in the plan.'}],
  body: `<h3>Plan review and draft review</h3>
    <p>Review here checks the <b>plan</b>. The <b>draft</b> has its own review on Build (Draft review, chapter 12): Claude reads every section against its plan, says met, partly or missing and why, and offers suggestions. Neither changes anything until you accept.</p>`,
  show: {label: 'Review', go: {tab: 'plan', step: 'review', sel: '.pl-page'}}});

/* small drawing helpers for the diagrams below: a box with a caption, an arrow, a chat bubble */
const hxBox = (x, y, w, h, t, sub, cls) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" class="${cls || 'pn ln'}"/><text x="${x + 14}" y="${y + 26}" class="${cls === 'fg' ? 'on' : 'fg'} sans" font-size="15" font-weight="600">${t}</text>${sub ? sub.map((s, i) => `<text x="${x + 14}" y="${y + 48 + i * 18}" class="${cls === 'fg' ? 'on' : 'pr'} sans" font-size="13">${s}</text>`).join('') : ''}</g>`;
const hxArrow = (x1, y, x2) => `<path d="M${x1} ${y} H${x2 - 6}" class="lf dash"/><path d="M${x2 - 8} ${y - 5} l8 5 -8 5" class="fg"/>`;
const hxSay = (x, y, w, t) => `<g><rect x="${x}" y="${y}" width="${w}" height="34" rx="2" class="rs ln"/><text x="${x + 12}" y="${y + 22}" class="mu" font-size="12">Say</text><text x="${x + 46}" y="${y + 22}" class="fg" font-size="12">${t}</text></g>`;

/* ---------- 1. Install ---------- */
HX_ANIM.install = {steps: 4, box: '0 0 1100 300', label: 'One GitHub link adds the plugin to Claude, which brings the skills and commands',
  cap: 'One link brings the whole tool: the plugin with its skills and commands, the example report and the writing skills.',
  svg: `
  <g class="k1">${hxBox(30, 60, 260, 120, 'The GitHub link', ['the repository, shared', 'with you'])}</g>
  <g class="k2">${hxArrow(298, 120, 370)}${hxBox(378, 40, 330, 170, 'Add it to Claude', ['claude.ai or the desktop app:', 'Customize › Plugins › Add ›', 'Add marketplace, then add', 'Report Builder', 'Claude Code: /plugin install'])}</g>
  <g class="k3">${hxArrow(716, 120, 788)}${hxBox(796, 30, 274, 190, 'You get', ['make-builder · open-example', 'load-evidence · framework', 'coach-section · writing-craft', 'title-ideas · edit-draft', 'the three report-writing skills', 'the example report'])}</g>
  <g class="k4"><text x="30" y="268" class="pr sans" font-size="15">Then, in any chat: "make me a report builder for …" or "open the example report".</text></g>`};
HX_CHAPTERS.push({id: 'install', grp: 'start', n: '1', nav: 'Install', kick: 'Start',
  h: 'One link brings the whole tool',
  lead: 'You get one thing: the GitHub repository\'s link. In claude.ai or the Claude desktop app, add it as a plugin marketplace (Customize, Plugins, Add, Add marketplace) and add <b>Report Builder</b>. In Claude Code it is one <code>/plugin install</code> line. That gives Claude the skills and commands this guide uses.',
  anim: 'install',
  body: `<h3>Optional extras</h3>
    <div class="hx-cols">
      <div class="hx-box"><h4>The MCP App</h4><p>For reports saved in a folder on your own computer, the release carries a desktop extension for Claude Desktop. It also lets Claude show one card or one section right in the chat.</p></div>
      <div class="hx-box"><h4>The folder route</h4><p>If your evidence already sits in registers or CSV files, clone the repository too and build a pack with Python (see <b>For builders</b>).</p></div>
    </div>`});

/* ---------- 2. Make a builder ---------- */
HX_ANIM.make = {steps: 4, box: '0 0 1100 320', label: 'Saying make me a report builder publishes a new private builder that opens on its first-run screen',
  cap: 'Each report gets its own private builder in your Claude account. It opens empty, on How to use, then a three-step first-run screen: name it, plan it, load evidence.',
  svg: `
  <g class="k1">${hxSay(30, 40, 470, 'make me a report builder for Water Sector Threats')}</g>
  <g class="k2">${hxArrow(250, 120, 320)}<text x="30" y="126" class="pr sans" font-size="14">make-builder copies the page,</text><text x="30" y="146" class="pr sans" font-size="14">sets its title</text>
    <rect x="330" y="86" width="300" height="190" class="pn ln"/><text x="346" y="114" class="fg sans" font-size="15" font-weight="600">Water Sector Threats</text>
    <text x="346" y="138" class="mu sans" font-size="13">your own artifact</text>
    <g transform="translate(598,100)"><rect x="0" y="8" width="18" height="14" class="fg"/><path d="M3 8 V4 a6 6 0 0 1 12 0 V8" class="lf" stroke-width="2"/></g>
    <text x="346" y="176" class="pr sans" font-size="13">private until you share it</text>
    <text x="346" y="200" class="pr sans" font-size="13">its database holds this report:</text>
    <text x="346" y="220" class="pr sans" font-size="13">cards, plan, drafts, canvas,</text><text x="346" y="240" class="pr sans" font-size="13">suggestions and Snapshots</text></g>
  <g class="k3">${hxArrow(640, 180, 700)}<rect x="708" y="40" width="362" height="236" class="pn lf"/><text x="724" y="68" class="mu" font-size="11" letter-spacing="2">START THIS REPORT BUILDER</text>
    <g><circle cx="740" cy="104" r="12" class="fg"/><text x="740" y="109" class="on" font-size="12" text-anchor="middle">1</text><text x="762" y="109" class="fg sans" font-size="15">Name your report</text></g>
    <g><circle cx="740" cy="152" r="12" class="fg"/><text x="740" y="157" class="on" font-size="12" text-anchor="middle">2</text><text x="762" y="157" class="fg sans" font-size="15">Plan it: start from your hypothesis</text></g>
    <g><circle cx="740" cy="200" r="12" class="fg"/><text x="740" y="205" class="on" font-size="12" text-anchor="middle">3</text><text x="762" y="205" class="fg sans" font-size="15">Load evidence</text></g></g>
  <g class="k4"><text x="724" y="252" class="pr sans" font-size="13">The order is deliberate: the plan comes first.</text></g>`};
HX_CHAPTERS.push({id: 'make', grp: 'start', n: '2', nav: 'Make a builder', kick: 'Start',
  h: 'Each report gets its own private builder',
  lead: 'Ask Claude for a builder and the make-builder skill copies the builder page that comes with the plugin, sets its title to your report\'s name, and publishes it as a new artifact in your own account. It is private until you share it. Its database holds everything about this one report and nothing from any other.',
  say: ['make me a report builder for Water Sector Threats', '/new Water Sector Threats', 'open the example report'],
  anim: 'make',
  body: `<h3>See a finished one first</h3>
    <p>The <b>AI Attack Framework report</b> comes with the tool: 341 evidence cards from 40 sources, its plan and its full draft. Say "open the example report" (the <code>/report-builder:example</code> command) and Claude publishes it as your own private builder. Ask "what does a source say about a topic" or "check this quote", and Claude answers from the full source text that comes with the plugin. Every screenshot in this guide is from that report.</p>`});

/* ---------- 8. Library and cards ---------- */
HX_CHAPTERS.push({id: 'library', grp: 'evidence', n: '8', nav: 'Library and cards', kick: 'Evidence and writing',
  h: 'Find the evidence, read it in full',
  lead: 'The <b>Library</b> holds every card in the report. Search it, filter it by type or by the report\'s own fields, and open a card to read its full quote, its page and the facts that came with it. The report\'s own tables (findings and checks, the evidence register, sources) sit on their own tabs, after Claude edits.',
  shots: [
    {img: 'card-details', alt: 'A Finding card opened in the left panel, showing its title, what the source says, the supporting and qualifying quotes with citations, and its check result', pins: [
      [8.3, 16.8, 'A card you open shows in the Elements tab of the left panel, beside the draft.'],
      [1.6, 22.1, 'Its type, its id, and a plain title.'],
      [1.6, 37.6, 'What the source says, in context.'],
      [1.6, 50.9, 'The quote, word for word, with its source and its page or section. Insert quote puts exactly this in your draft.'],
      [1.6, 84.1, 'Facts that came with the card: here the check result, the evidence status and the reason.']],
      cap: 'A finding from the AI Attack Framework report, with a supporting and a qualifying quote.'},
    {img: 'table', alt: 'The Findings and checks tab: 250 findings with source, check result, failure mode, evidence status, frameworks and clusters', pins: [
      [1.1, 16.1, 'Search the table.'],
      [30.3, 16.1, 'Filter it by the report\'s own fields.'],
      [1.1, 29.4, 'Select a row: its card opens in the left panel, with the quote and the suggested wording.'],
      [56.2, 29.6, 'The check result for each finding, with the reason it was qualified.']],
      cap: 'Findings and checks: one of the AI Attack Framework report\'s own tables. Other reports have their own.'}],
  body: `<h3>Element types</h3>
    <p>Every card has a type (a finding, a source, an assessment, a conflict, a limit and so on), and each type has one colour and one shape. Colour means nothing else anywhere in the builder: anything that needs your action is shown inverted, never in a warning colour. <b>Your point</b> and <b>Visual element</b> are always in the Library too: your own words, and a note for a picture still to be made.</p>
    <h3>Grading</h3>
    <p>A card's details have a <b>Grading</b> row: your confidence in what the card says (high, moderate or low), and how far its source and its information can be trusted (A to F and 1 to 6, the Admiralty code). Once a card is graded, the Library can filter by each. The scales, and your own wording for the reliability grades, are in Settings, Style. In a builder whose evidence comes from files, the grading is kept in the draft, so add the card to a section first.</p>`,
  show: {label: 'the Library', go: {tab: 'build', side: 'library', sel: '.lp .lib-head'}}});

/* ---------- 9. Write with cards ---------- */
HX_ANIM.write = {steps: 5, box: '0 0 1100 380', label: 'A card dragged onto a section lands in its evidence tray; Insert quote and Cite put it to work in a paragraph',
  cap: 'You write the report; the cards keep it honest. A card dropped on a section waits in its evidence tray, support for you that never reaches the report, until you quote it or cite it in a paragraph.',
  svg: `
  <g class="k1"><text x="30" y="34" class="mu" font-size="11" letter-spacing="2">LIBRARY</text>
    <g class="m2" style="--to:translate(320px,238px)"><rect x="30" y="48" width="220" height="56" class="s-f"/><circle cx="46" cy="66" r="5" class="c-f"/><text x="58" y="70" class="c-f" font-size="11">FINDING · p. 4</text><text x="44" y="92" class="fg sans" font-size="13">Agents stall at MFA</text></g>
    <rect x="30" y="116" width="220" height="56" class="s-s"/><circle cx="46" cy="134" r="5" class="c-s"/><text x="58" y="138" class="c-s" font-size="11">SOURCE</text><text x="44" y="160" class="fg sans" font-size="13">Vendor report, Nov 2026</text></g>
  <g class="k1"><rect x="300" y="20" width="770" height="350" class="pn ln"/>
    <text x="318" y="50" class="fg sans" font-size="17" font-weight="600">3. They get in where the edge is soft</text>
    <text x="318" y="80" class="mu" font-size="11" letter-spacing="2">WRITE · THIS IS THE REPORT</text>
    <rect x="318" y="92" width="734" height="150" class="rs ln"/>
    <text x="334" y="120" class="pr sans" font-size="14">The agents reach old, exposed or weakly protected systems, and they stop where</text><text x="334" y="140" class="pr sans" font-size="14">authentication is enforced.</text>
    <text x="318" y="276" class="mu" font-size="11" letter-spacing="2">EVIDENCE AND NOTES · NOT IN THE REPORT</text></g>
  <g class="k3"><text x="334" y="170" class="fg sans" font-size="14">One vendor saw it directly: "the agents stalled at MFA" [vendor2026, p. 4].</text>
    <rect x="334" y="186" width="150" height="26" class="fg"/><text x="409" y="203" class="on" font-size="11" text-anchor="middle">Insert quote</text></g>
  <g class="k4"><rect x="334" y="214" width="250" height="22" class="bgf ln"/><text x="344" y="229" class="fg" font-size="11">uses vendor2026 F4 ×</text>
    <rect x="600" y="214" width="120" height="22" class="fg"/><text x="660" y="229" class="on" font-size="11" text-anchor="middle">Cite / Use in ¶</text></g>
  <g class="k5"><text x="318" y="362" class="pr sans" font-size="14">Every claim traced back to its card; the tray, canvas and links stay behind on export.</text></g>`};
HX_CHAPTERS.push({id: 'write', grp: 'evidence', n: '9', nav: 'Write with cards', kick: 'Evidence and writing',
  h: 'You write; the cards keep it honest',
  lead: 'Find evidence in the Library and drag it onto a section. It lands in the section\'s <b>evidence tray</b>: support for you, never in the report. Then write in the section\'s <b>write area</b>, which is the report itself, and bring the cards in as you need them.',
  anim: 'write',
  shots: [
    {img: 'build-section', alt: 'A section of the draft in Build: its header, the section plan menu, the claim line, the write area and its paragraphs with cited cards', pins: [
      [34.6, 7.7, 'Evidence and notes: the tray under each section\'s write area. It never goes into the report.'],
      [37.0, 15.1, 'A section: its title, how many cards it uses, and its tools (collapse, move, remove).'],
      [33.0, 20.1, 'Follow a section plan from the Framework, so the section\'s badge shows Met, Partly or Missing.'],
      [33.4, 25.4, 'The claim: the one thing this section argues.'],
      [33.4, 30.4, 'The write area is the report. Each paragraph can be moved, removed, and linked to the cards it uses.']],
      cap: 'Appendix A of the AI Attack Framework report in Build.'},
    {img: 'canvas', alt: 'The Canvas view: a whiteboard around the same draft, with sticky notes, groups and the draft frame', pins: [
      [32.5, 30.3, 'Add sticky notes, title ideas, visuals, groups and sections around the draft.'],
      [39.4, 36.1, 'Only what is inside the draft frame goes into the report.'],
      [85.4, 26.0, 'Zoom, fit everything, go to the draft, or work full screen.']],
      cap: 'Canvas: the same draft on a whiteboard, for when the shape is not clear yet.'}],
  body: `<h3>The tools in a section</h3>
    <div class="hx-cols">
      <div class="hx-box"><h4>Insert quote</h4><p>Puts the card's quote in word for word, with its citation. The quote is never retyped, so it cannot drift from the source.</p></div>
      <div class="hx-box"><h4>Cite and Use in ¶</h4><p>Link a paragraph to the cards it rests on, so every claim can be traced back to its evidence.</p></div>
      <div class="hx-box"><h4>Canvas</h4><p>A whiteboard around the same draft: loose cards, sticky notes, and groups that become sections.</p></div>
      <div class="hx-box"><h4>Drafts and dictation</h4><p>Up to ten drafts sit on tabs above the board, with an archive. Dictation types into the box you are in.</p></div>
    </div>`,
  show: {label: 'Build', go: {tab: 'build', out: 'edit', sel: '#main .board-head'}}});

/* ---------- 10. A second reader ---------- */
HX_ANIM.reader = {steps: 4, box: '0 0 1100 340', label: 'With the builder open beside the chat, Claude reads the focused section and coaches it there',
  cap: 'There is no Claude tab in the page. Claude reads the section you are focused on and answers in the chat; anything that would change the draft comes back as a suggestion.',
  svg: `
  <g class="k1"><rect x="30" y="20" width="500" height="300" class="pn ln"/><text x="48" y="48" class="mu" font-size="11" letter-spacing="2">YOUR BUILDER</text>
    <rect x="48" y="64" width="464" height="120" class="rs lf"/><text x="64" y="90" class="fg sans" font-size="15" font-weight="600">4. Cheap and fast, so test more often</text>
    <g class="mu"><rect x="64" y="108" width="400" height="6"/><rect x="64" y="122" width="360" height="6"/><rect x="64" y="136" width="380" height="6"/></g><text x="64" y="170" class="mu sans" font-size="12">focused</text>
    <rect x="48" y="196" width="464" height="60" class="rs ln"/><text x="64" y="232" class="mu sans" font-size="14">5. Critical infrastructure…</text></g>
  <g class="k2"><rect x="570" y="20" width="500" height="300" class="pn ln"/><text x="588" y="48" class="mu" font-size="11" letter-spacing="2">THE CHAT, BESIDE IT</text>
    ${hxSay(588, 62, 300, 'coach this section')}<path d="M540 124 H560" class="lf dash"/></g>
  <g class="k3"><rect x="588" y="112" width="464" height="120" class="rs ln"/><text x="604" y="138" class="fg sans" font-size="14">Claude, as a second reader:</text>
    <text x="604" y="162" class="pr sans" font-size="13">· Which card backs "tens of dollars a target"?</text><text x="604" y="182" class="pr sans" font-size="13">· The plan's second judgement has no evidence yet.</text><text x="604" y="202" class="pr sans" font-size="13">· Questions only: it never writes the prose.</text></g>
  <g class="k4"><rect x="588" y="244" width="464" height="60" class="fg"/><text x="604" y="270" class="on sans" font-size="14" font-weight="600">A suggested rewrite: Accept · Dismiss</text><text x="604" y="290" class="on sans" font-size="12">nothing changes until you accept</text></g>`};
HX_CHAPTERS.push({id: 'reader', grp: 'evidence', n: '10', nav: 'A second reader', kick: 'Evidence and writing · with Claude',
  h: 'Coaching, craft and titles happen beside the builder',
  lead: 'Keep the builder open beside the chat. Claude reads the section you are focused on and answers there, as a second reader. Anything that would change the draft comes back as a suggestion with Accept and Dismiss.',
  say: ['coach this section', 'tighten this paragraph', 'title ideas'],
  anim: 'reader',
  body: `<div class="hx-cols">
      <div class="hx-box"><h4>coach-section</h4><p>Asks questions and names gaps against the section's plan and evidence. It never writes the prose.</p></div>
      <div class="hx-box"><h4>writing-craft</h4><p>Looks at the point, the order, the detail and plainer sentences, with rewrites as suggestions.</p></div>
      <div class="hx-box"><h4>title-ideas</h4><p>Draws titles only from the evidence and notes in the builder.</p></div>
    </div>`});

/* ---------- 11. When Claude edits ---------- */
HX_ANIM.edits = {steps: 5, box: '0 0 1100 360', label: 'With Edit directly, Claude takes a Snapshot before it changes the draft, and the change is listed with a diff and Restore',
  cap: 'Suggest only is the default. Switch a report to Edit directly and ask, and Claude may change the draft, but only after it takes a Snapshot. Every change is listed with the request, the reason, a diff and Restore.',
  svg: `
  <g class="k1"><text x="30" y="34" class="mu" font-size="11" letter-spacing="2">HOW CLAUDE EDITS · PER REPORT</text>
    <g class="x2"><rect x="30" y="46" width="150" height="34" class="fg"/><text x="105" y="68" class="on" font-size="12" text-anchor="middle">Suggest only</text><rect x="180" y="46" width="210" height="34" class="bgf ln"/><text x="285" y="68" class="fg" font-size="12" text-anchor="middle">Edit directly when asked</text></g>
    <g class="k2"><rect x="30" y="46" width="150" height="34" class="bgf ln"/><text x="105" y="68" class="fg" font-size="12" text-anchor="middle">Suggest only</text><rect x="180" y="46" width="210" height="34" class="fg"/><text x="285" y="68" class="on" font-size="12" text-anchor="middle">Edit directly when asked</text></g></g>
  <g class="k2">${hxSay(430, 46, 300, 'cut the intro to one paragraph')}</g>
  <g class="k3"><rect x="30" y="110" width="320" height="100" class="pn lf"/><text x="46" y="138" class="fg sans" font-size="15" font-weight="600">Snapshot first</text><text x="46" y="162" class="pr sans" font-size="13">the whole draft, before any change;</text><text x="46" y="182" class="pr sans" font-size="13">the last 20 are kept</text>${hxArrow(358, 160, 410)}</g>
  <g class="k4"><rect x="418" y="110" width="652" height="100" class="pn ln"/><text x="434" y="138" class="fg sans" font-size="15" font-weight="600">Introduction</text>
    <rect x="434" y="150" width="300" height="20" class="bgf"/><text x="440" y="165" class="mu" font-size="12" text-decoration="line-through">The report in one sentence: AI attack…</text>
    <text x="440" y="194" class="fg" font-size="12">+ one paragraph: the bottom line only</text></g>
  <g class="k5"><rect x="30" y="234" width="1040" height="100" class="rs ln"/><text x="46" y="260" class="mu" font-size="11" letter-spacing="2">CLAUDE EDITS TAB</text>
    <text x="46" y="286" class="fg sans" font-size="14">Introduction · shortened · "cut the intro to one paragraph" · why: the bottom line repeats it</text>
    <rect x="46" y="298" width="90" height="26" class="bgf ln"/><text x="91" y="315" class="fg" font-size="12" text-anchor="middle">Diff</text><rect x="146" y="298" width="90" height="26" class="fg"/><text x="191" y="315" class="on" font-size="12" text-anchor="middle">Restore</text></g>`};
HX_CHAPTERS.push({id: 'edits', grp: 'evidence', n: '11', nav: 'When Claude edits', kick: 'Evidence and writing · with Claude',
  h: 'Suggest only, unless you say otherwise',
  lead: 'Each report has a <b>How Claude edits</b> setting. <b>Suggest only</b> is the default: Claude writes suggestions you accept or dismiss. Switch it to <b>Edit directly when asked</b> and ask, and Claude may change the draft, but only after it takes a Snapshot. The page also takes a Snapshot when something outside it changes the draft, and keeps the last 20.',
  say: ['review my draft', 'rewrite this section', '/edit cut the intro'],
  anim: 'edits',
  shots: [{img: 'edits', alt: 'The Claude edits tab, with the How Claude edits switch set to Suggest only and an empty list of changes', pins: [
    [1.1, 15.7, 'Every change Claude made, removed or suggested in this report, with why.'],
    [53.6, 17.8, 'How Claude edits: Suggest only, or Edit directly when asked. Set per report.'],
    [39.3, 33.3, 'Each change, section by section: the request, the reason, a diff, and Restore.']],
    cap: 'The Claude edits tab. It shows where the builder saves to its own database, as a Claude artifact does.'}],
  show: {label: 'Claude edits', go: {tab: 'edits', sel: '#main h2'}}});

/* ---------- 12. The finished draft ---------- */
HX_ANIM.finish = {steps: 5, box: '0 0 1100 300', label: 'The draft is reviewed against its plan, read as the report, exported as Markdown and given a final voice pass',
  cap: 'Draft review reads every section against its plan; Report output shows the report as a reader sees it; Export draft downloads the same Markdown; the writing skills give it a final pass.',
  svg: `
  <g class="k1">${hxBox(30, 60, 200, 150, 'Your draft', ['sections written', 'from cards'])}</g>
  <g class="k2">${hxArrow(238, 135, 280)}${hxBox(288, 40, 230, 190, 'Draft review', ['each section: met,', 'partly or missing,', 'and why; sections', 'with no plan; the', 'key judgement'])}</g>
  <g class="k3">${hxArrow(526, 135, 568)}${hxBox(576, 60, 200, 150, 'Report output', ['rendered, or', 'as Markdown'])}</g>
  <g class="k4">${hxArrow(784, 135, 826)}<rect x="834" y="40" width="236" height="110" class="pa"/><text x="850" y="66" class="ink" font-size="13" font-weight="600">report.md</text><text x="850" y="90" class="inkm" font-size="12">headings from sections</text><text x="850" y="110" class="inkm" font-size="12">quotes keep their citations</text><text x="850" y="130" class="inkm" font-size="12">tray and canvas stay behind</text></g>
  <g class="k5"><rect x="834" y="166" width="236" height="88" class="fg"/><text x="850" y="192" class="on sans" font-size="14" font-weight="600">Writing skills</text><text x="850" y="214" class="on sans" font-size="12">voice, structure and the</text><text x="850" y="232" class="on sans" font-size="12">uncertainty language</text>
    <text x="30" y="282" class="pr sans" font-size="14">Say "turn my builder draft into a finished report", then "review this draft".</text></g>`};
HX_CHAPTERS.push({id: 'finish', grp: 'finish', n: '12', nav: 'The finished draft', kick: 'Finish',
  h: 'Review the draft, then take it out as Markdown',
  lead: '<b>Draft review</b> reads the whole draft against the framework: per section plan, met, partly or missing, with suggestions; sections that follow no plan; the key judgement checked against the evidence. <b>Report output</b> shows the draft as the report, and <b>Export draft</b> downloads the same Markdown, saves the report as one HTML file or a Word document, or prints it (choose Save as PDF in the print dialog for a PDF); tick <b>Show grading</b> there to put each card\'s grading after its citation. Then the writing skills give it a final pass.',
  say: ['review my draft', 'turn my builder draft into a finished report', 'review this draft'],
  anim: 'finish',
  shots: [
    {img: 'draft-review', alt: 'Build, Draft review view, with the Review the draft button and what the review checks', pins: [
      [32.5, 15.7, 'Build, Canvas, Report output and Draft review: four views of the same draft.'],
      [32.5, 26.3, 'What the review reads and checks. Nothing in it is saved, and nothing goes into the draft until you add it.'],
      [90.4, 22.3, 'Review the draft: Claude reads every section in order, with the plan.']],
      cap: 'Draft review, before it runs.'},
    {img: 'output', alt: 'Report output, rendered: the Appendix A heading and its table, with citations shown as links to cards', pins: [
      [34.4, 30.6, 'Sections become headings.'],
      [44.3, 52.1, 'Quotes keep their citations; each citation opens its card.']],
      cap: 'Report output of the AI Attack Framework report, at Appendix A.'},
    {img: 'export', alt: 'The Export draft dialog with the draft as Markdown. Its buttons are Copy, Download .md, Download .html, Download Word (.docx) and Print or save as PDF; the picture shows the first two', pins: [
      [23.6, 28.2, 'Export draft: the same Markdown as Report output, plain or For publication.'],
      [63.3, 71.6, 'Copy it, download it as a .md file, an .html file or a Word document (.docx), or print it.']],
      cap: 'Export draft.'}],
  body: `<h3>The writing skills</h3>
    <p>Three skills come with the plugin for the final read: the house writing rules, an end-to-end process (key judgement first, outline before prose, then review rounds) and a fresh-context review that checks voice, structure and the uncertainty language. Use them on the exported draft.</p>
    <h3>For publication, and indicators</h3>
    <p><b>For publication</b> in Export draft adds a title and header block, a Sources appendix (when the report has no References list) and an Evidence appendix of every card the report uses. Its settings are kept for each draft, in the Framework tab's <b>This draft</b> panel. Two of them deal with indicators (IP addresses, domains, URLs, email addresses and file hashes): <b>Defang indicators</b> writes them so they cannot be clicked or resolved (<code>hxxps://evil.example[.]com</code>), and <b>Indicator appendix</b> lists each one once with its type, the sections it appears in and the cards it came from. Each is set to <b>For publication only</b>, <b>Every export</b> or <b>Never</b>. Your draft and cards are never changed, and links to your sources stay live. Before any export the builder lists what to look at first, such as a citekey with no source or an indicator written live.</p>
    <h3>Without the builder open</h3>
    <p>For a report kept in a folder (the MCP App and the ChatGPT plugin), the assistant can give or save the same export, as Markdown, HTML or a Word document, with those findings listed. Ask it to "export my draft for publication and save it".</p>`,
  show: {label: 'Report output', go: {tab: 'build', out: 'read', sel: '#main .board-head'}}});

/* ---------- + For builders ---------- */
HX_ANIM.folder = {steps: 5, box: '0 0 1100 260', label: 'The folder route: a research folder is scanned, given a pack, built, and published as a builder',
  cap: 'When the evidence already lives in files, code extracts it: scan the folder, write a pack, build, and publish the result as your own builder. From then on it works like any other builder.',
  svg: `
  <g class="k1">${hxBox(20, 60, 180, 120, 'Your folder', ['registers, CSV,', 'marked-up sources'])}</g>
  <g class="k2">${hxArrow(206, 120, 240)}${hxBox(246, 60, 180, 120, 'scan_folder.py', ['what it holds', 'new_pack.py'])}</g>
  <g class="k3">${hxArrow(432, 120, 466)}${hxBox(472, 60, 180, 120, 'A pack', ['pack.json', 'extract.py (reads only)'])}</g>
  <g class="k4">${hxArrow(658, 120, 692)}${hxBox(698, 60, 180, 120, 'build.py', ['validates, builds;', 'check_all.py tests'])}</g>
  <g class="k5">${hxArrow(884, 120, 918)}${hxBox(924, 60, 160, 120, 'Your builder', ['make_artifact.py', 'then publish'], 'fg')}</g>`};
HX_CHAPTERS.push({id: 'builders', grp: 'finish', n: '+', nav: 'For builders', kick: 'Reference',
  h: 'The folder route, and what each script does',
  lead: 'Some reports start with registers, CSV files or a corpus of marked-up sources rather than a stack of PDFs. Then the evidence is better extracted by code than loaded card by card. Clone the repository and open Claude Code in it: the report-builder-pack skill drives this ("make a builder for &lt;folder&gt;").',
  say: ['make a builder for my-research-folder'],
  anim: 'folder',
  body: `<p>Every script ships with the repository and needs only Python 3.11 or later (standard library). The two scripts inside skills run in Claude's own sandbox: you never run them by hand.</p>
    <h3>Run by Claude, inside a skill</h3>
    <table class="hx-tbl"><thead><tr><th>Script</th><th>Skill</th><th>What it does</th></tr></thead><tbody>
      <tr><td><code>check_quotes.py</code></td><td>load-evidence, edit-draft, writing-craft</td><td>Checks every quote (the headline quote and every <code>cites</code> entry) word for word against its source text, under the cited page or section, by the builder’s one rule (words and their order; case, punctuation and spacing forgiven). A failure is flagged, never dropped.</td></tr>
      <tr><td><code>prepare_page.py</code></td><td>make-builder</td><td>Copies the bundled builder page with its title set to the report name, changing nothing else.</td></tr>
    </tbody></table>
    <h3>Run by you, or Claude Code, on the folder route</h3>
    <table class="hx-tbl"><thead><tr><th>Script</th><th>When</th><th>What it does</th></tr></thead><tbody>
      <tr><td><code>scan_folder.py</code></td><td>new report</td><td>Lists what a research folder holds: CSV columns and id candidates, JSON shapes, headings, citation styles.</td></tr>
      <tr><td><code>new_pack.py</code></td><td>new report</td><td>Writes a new pack's starting <code>pack.json</code> and <code>extract.py</code>.</td></tr>
      <tr><td><code>extract.py</code></td><td>every build</td><td>The pack's own reader: turns the report's files into cards, tables and a framework. It only ever reads them.</td></tr>
      <tr><td><code>validate_pack.py</code></td><td>every build</td><td>Checks <code>pack.json</code> and the cards against the pack contract. The build stops on a problem.</td></tr>
      <tr><td><code>build.py</code></td><td>every build</td><td>Validates the pack and pours it into the builder page.</td></tr>
      <tr><td><code>check_all.py</code></td><td>after a change</td><td>Builds and tests every pack it finds.</td></tr>
      <tr><td><code>make_artifact.py</code></td><td>to publish</td><td>Turns a built pack into three files (the page, the evidence as <code>pack-data.json</code>, any drafts as <code>seed-store.json</code>) that publish as your own private builder.</td></tr>
      <tr><td><code>import_draft.py</code></td><td>existing drafts</td><td>Turns Markdown drafts with <code>[citekey, p. N]</code> citations into builder drafts linked to their cards.</td></tr>
    </tbody></table>`});
