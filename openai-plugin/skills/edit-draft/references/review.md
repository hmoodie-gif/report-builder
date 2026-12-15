# Running a draft review from the chat

The page has its own **Draft review** and **Framework review** buttons, whose results are drawn on the sections. From the chat, do the same review and answer in the chat; offer concrete fixes as suggestions (Suggest only) or, under Edit directly and only when asked, as direct edits.

## What to check

1. **Each Section plan** (`read_plan`: its `sections`, by `id`): does the draft meet it? Verdict `met`, `partly` or `missing`, and why in one or two sentences naming card ids. Up to 3 concrete fixes, each under 40 words.
   - Met: the sections that follow the plan (their `framework_entry` in `read_draft`) hold every card in its `evidence`, words of their own, and support each judgement at its confidence.
   - Missing: no section follows it.
2. **The draft as a whole:** its point in one sentence (or say it has none); whether the order serves the reader; what to cut; what is missing; the voice.
3. **Sections that follow no plan:** one note each: keep, merge or cut, and why.
   - When the draft follows a blueprint, `read_plan` gives its `questions` (under `draft_blueprints`): name each question that is `open` and not ticked, with the section that is empty or missing. A ticked question is the analyst's call: leave it.
4. **Quotes:** every quoted passage of four words or more in the paragraphs, checked against the cards the section holds (`check_quote`). List failures; change nothing.

Review the draft only: do not propose changes to the plan here (a **Framework review** is asked for separately: then check the plan's own shape, the key judgement, its confidence and basis, and whether each Section plan has a judgement and the evidence it needs).

## How to answer

- A short block per plan: `<heading>: partly. <why>` and its fixes as bullets.
- Then the whole-draft notes, then the outside sections, then quote failures.
- Use only material in the report; card quotes are verbatim; the draft's spelling and voice.
- Offer: "Shall I put these fixes in as suggestions?" Write none until the analyst says yes, unless their request already asked for them.
