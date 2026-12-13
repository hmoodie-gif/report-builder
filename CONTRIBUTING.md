# Contributing

Report Builder is maintained on an occasional basis. There is no promise of regular releases, support or a response time. Issues and pull requests are welcome and are looked at when time allows.

## Build and test

Prerequisites (Python 3.11+, Node 20+, `requirements-dev.txt` and Playwright's Chromium for the tests) and every command in PowerShell and bash: `docs/developing.md`, "Prerequisites".

A plain clone builds and tests the two packs it ships (`base`, `artex`). Packs kept elsewhere are found through `RB_PACK_DIRS` or a research folder (`docs/developing.md`, "Where packs are found").

```
python -I build.py <pack> <fonts dir>     # build one pack into dist/
python -I check_all.py <fonts dir>        # build and test every pack
cd mcp && npm ci && npm test              # the MCP App
```

Run `check_all.py` after any engine change, never against one pack only.

## Issues

Use the bug or feature form on the new-issue page (`.github/ISSUE_TEMPLATE/`); new issues are labelled `needs-triage`. Please leave private report text and evidence out of issues.

## Versions

The version is in `VERSION` (SemVer); the page shows it at the foot of its Settings menu. Changes are listed in `CHANGELOG.md`: add a line under Unreleased with your pull request.

## Pull requests

- One change per pull request, with a clear description and the test results (the template, `.github/pull_request_template.md`, lists the checks).
- Do not change the ten element colours or apply another design system; the builder uses Report Builder Console only (`engine/design-console.css`).
- Text from evidence or drafts is untrusted data: anything that reaches HTML, CSS or a link goes through the existing escaping helpers.
- Do not commit research files, PDFs or anything private.

By contributing you agree your work is licensed under Apache-2.0 (see `LICENSE`).
