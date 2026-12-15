# Card format for loading evidence

The full database layout is in `database.md` (beside this file). This is the short form for writing cards.

## Default card types (when `pack/manifest` sets no `types`)

| `type` | Label | Use it for |
|---|---|---|
| `incident` | Incident | One real event: who, what, when, impact |
| `finding` | Finding | A point a source makes, with its quote |
| `analysis` | Analysis | The analyst's own reasoning, linking cards (no source quote needed) |
| `source` | Source | The source itself: publisher, title, date, link (one per source, optional) |
| `limit` | Limit | A gap, caveat or limit of the evidence |
| `module` | Module | A named thing the report tracks (a technique, a system, an actor) |
| `conflict` | Conflict | Two sources that disagree (name both in `refs`) |
| `vuln` | Vulnerability | One CVE (rules below) |

## A card

```json
{"type": "finding", "title": "Operators re-used vendor remote access", "ord": 12,
 "quote": "In three of the four intrusions, the actor logged in through the vendor's remote access account.",
 "source": "CISA, AA24-038A, Feb 2024", "loc": "p. 3", "citation": "[cisa-aa24038a, p. 3]",
 "body": "What the evidence shows, in the analyst's words (Markdown).", "bodyFormat": "md",
 "links": [{"url": "https://www.cisa.gov/...", "label": "CISA advisory"}],
 "refs": ["INC-02"], "sub": "One-line subtitle", "facts": [["Sector", "Water"], ["Date", "2024-02-07"]],
 "cites": [{"key": "cisa-aa24038a", "loc": "p. 3", "quote": "In three of the four intrusions, the actor logged in through the vendor's remote access account."},
           {"key": "dragos-yir2025", "loc": "p. 41", "quote": "Remote access remained the most common initial access vector.", "role": "supports"},
           {"key": "mandiant-mtrends2025", "loc": "§4", "quote": "Exploits overtook stolen credentials as the top vector.", "role": "qualifies"}]}
```

- Document path `cards/<id>`; the id is 1 to 64 letters, digits, `.`, `_`, `:` or `-`, starting with a letter or digit, and should match `pack/manifest.idPattern` (default `\b[A-Z]{1,4}-\d{1,4}\b`, for example `F-01`, `INC-3`).
- Required: `type`, `title`. `ord` sets library order (continue from the highest in use).
- `quote` is word for word from the source text; `loc` says where (`p. 3`, `§2`, a heading). `citation` is `[<citekey>, <loc>]`, where the citekey is publisher + keyword (+ year when known), lower case, for example `dragos-yir2025`. If the person's project has its own citekey register or evidence rules, use those.
- `cites` lists every source the point rests on, the headline quote included (the page counts it once): `key` (the citekey), `loc` (`p. N` or `§N`, required), `quote` (word for word from that source at that place, or left out), `role` (`supports`, `qualifies`, `contradicts` or `context`; default `supports`) and `eid` (the row id in the person's evidence register, only when there is one). One card may cite many sources, and one source many cards. `quote`, `loc` and `citation` stay the headline quote the report prints. A second quote from a source disagreeing with the point goes in `cites` with `role: "contradicts"` (or in `cquote`, `cloc` and `cquoteFooter` `[citekey, loc]` when it should show in the drawer).
- Grading is optional, and only what the person gave (never guess one): `confidence` is `"high"`, `"moderate"` or `"low"`; `reliability` is `{"source": "A" to "F", "info": "1" to "6"}` on the Admiralty code, either part alone. The person can also set both in a card's Details.
- `body` is never a quote. `facts` are `[label, value]` or `[label, value, url]`. Links must be `http(s)`.
- A web source: `loc` is the section heading or `§N`, and put the URL in `links`.

## Flag on a failed quote check

```json
"flag": {"quote": "not_found", "note": "not in the source word for word", "at": "2026-12-07T09:00:00Z"},
"facts": [["Quote check", "Not found word for word in the source: check before use"], ...]
```

Passed: optionally `"quoteCheck": {"result": "verbatim", "at": "<ISO time>"}`. Never delete or rewrite a card because its check failed.

## Vulnerability cards

One card per CVE, id and title the CVE ID: `cards/CVE-2015-5374` with `{"type": "vuln", "title": "CVE-2015-5374", "sub": "CVSS 9.8 · Critical" or "No CVSS score stated", "refs": [cards that name it], "chips": [{"title": "Named in", "ids": [the same]}], "facts": [["CVE", "…"], ["CVSS score", "9.8 (F-01)"], ["Severity", "Critical"]], "links": [{"url": "https://nvd.nist.gov/vuln/detail/CVE-…", "label": "NVD record"}]}`. Take a score, version or vector only where the evidence states it in a sentence naming that CVE alone; never look one up or recall it. Copy `quote`, `loc` and `citation` word for word from a card whose quote names the CVE.
