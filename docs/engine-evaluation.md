# Browser engine evaluation (pillar 2, spec §14.4)

Candidates tested: **Playwright** (`playwright` 1.x, Apache-2.0) and **Puppeteer** (`puppeteer-core` 23, Apache-2.0). Both drive Chromium over CDP. Each ran the same checks against a local fixture page in headless Chromium (`chrome-headless-shell`). Scripts: `evaluation/engine/`.

## Results

| Check | Playwright | Puppeteer |
|---|---|---|
| Launch time | 92 ms | 119–134 ms |
| Navigate, title, URL | Pass | Pass |
| Accessibility / semantic snapshot | Pass: `ariaSnapshot` shows button "Search" and textbox "Search terms" | Pass: `accessibility.snapshot()` finds both |
| Click and type into a field, verify result | Pass | Pass |
| Real file download to a managed folder | Pass: `report.txt`, 4000 bytes | Pass after setting download behaviour at browser level (first try missed it, page-level setting does not apply) |
| Block third-party requests | Pass: 2 blocked, page saw failure | Pass: 2 blocked, page saw failure |
| Cookie isolation between contexts | Pass: no leak | Pass: no leak |
| Screenshot | Pass (13 KB) | Pass (11 KB) |
| Renderer crash detected | Pass: `crash` event fired | Pass: target crash seen |
| Recovery after crash | Browser closed. A new browser was needed. Not verified with a relaunch in this run | Browser connection closed. Relaunch then navigation succeeded |

Harness note: both scripts printed complete results but the Node process did not exit before the shell timeout. This is a test-harness issue, not an engine finding. Fix it before the adapter tests run in CI.

## Decision

**Playwright is the adapter candidate. Puppeteer is the fallback.**

Reasons:
- Its `ariaSnapshot` gives role and name trees, which fit the element-reference model in spec §4.1 (semantic targeting).
- Its context and request-routing API covers the isolation and blocking checks.
- The project already uses it for end-to-end tests, so there is one automation stack to maintain.
- Puppeteer is lighter and closer to raw CDP. It is the fallback if Playwright's element model becomes a constraint.

Both engines share the same weakness: a renderer crash closes the browser. The adapter must treat a crash as a session loss. It must relaunch and mark the task interrupted. It must never replay a consequential step (spec §9.2).

## Not decided: where Chromium runs

Neither engine can run inside the Vercel web app. A real browser needs a long-running host, which is a separate decision. Open options are listed in the pillar 2 status. Until that decision is made, pillar 2 cannot give genuine browser control in the deployed app.
