# Project Status

> Auto-updated. Read this before starting any work.
> Last updated: 2026-04-26 11:58

## Release 0.3.0 prepared — 2026-11-17 (branch release/0.3.0, not submitted)

- 2026-12-02, branch `listing/0.3.1-timestamp` (not submitted): name "Full Page Screenshot with URL, Date & Time" (42 chars, brand dropped to stay under 45), summary now says "timestamp", version 0.3.1, no code change. Why: CWS search positions on 2026-12-02 were 5 for "screenshot with date", 10 for "screenshot with url", not in the top 50 for "screenshot timestamp" or "full page screenshot"; autocomplete favours "screenshot with url and date" and "full page screenshot with date and time". The live CWS detailed description (478 chars) still predates the URL & date stamp; paste the STORE_LISTING.md text and add `store/screenshots/06-url-date-stamp.png` in the same review.
- Version 0.3.0 with the URL & date stamp (merged in PR #4). Store name in the manifest is now "Full Page Screenshot + URL & Date - SnapPage" (44 chars; the research draft said "with", shortened to stay under the 45-char limit in STORE_LISTING.md). Summary: "Full-page, visible-area or selected-region screenshots with an optional URL and date stamp. Saved locally as PNG/JPG, no account." Permissions unchanged from 0.2.2.
- STORE_LISTING.md: new name, summary, a stamp paragraph and bullet for the detailed description, tabs-permission rationale, tags. The detailed description and screenshots are edited in the store dashboards, not in the package.
- Verified: compile, 7 tests, `npm run zip` and `npm run zip:firefox` (chrome, firefox and sources zips), manifest in the zip checked, and a Playwright run of the zipped build: all 7 captures and the popup toggle work.
- Not done: no CWS/Edge/AMO upload or submit (needs owner approval); store screenshot showing the stamp not made yet; landing page konabayev.com/snappage/ not updated.
- Measure after approval: CWS impressions and page views over the first clean 30 days against the 9 impressions / 37 page views baseline (30 days to 2026-11-15).

## URL & date stamp — 2026-11-17 (branch feat/url-date-stamp, merged to master in PR #4, released with 0.3.0)

- Why: SnapPage gets almost no store-search impressions (9 in 30 days to 2026-11-15). Head terms are saturated; "screenshot with URL" has proven demand and one strong incumbent. Research: `../MiranaApps/docs/snappage-keyword-research-2026-11-17.md`.
- What: optional "Stamp URL & date" toggle in the popup (off by default, saved in `chrome.storage.local`). When on, every mode (full page, visible area, selection, PNG and JPG) gets a light band above the image with the page URL (credentials stripped, long URLs cut with an ellipsis) and the local capture time with UTC offset. Rendering is local (OffscreenCanvas in the background); the output still respects the 16384px canvas limit. File names now use the local date, matching the stamp.
- Verified: `npm run compile`, `npm test` (5 node:test tests for `utils/stamp.ts`), `npm run build`, and a Playwright run of the built extension in headless Chromium on a local page: all five captures complete, band and text render correctly, the toggle defaults off and persists. Headless Chromium captures 713px of an 800px viewport, so full-page images there end ~90px short with or without the stamp; this is a harness artifact, not checked in a real Chrome window.
- Review fixes (CodeRabbit on PR #4): the stamp and the file name now share one capture time taken after the image exists; captures too narrow for URL and time on one line get a two-line band (time under the URL, shrunk rather than cut); the credential test URL is built at runtime. Verified: 7 tests, compile, build, Playwright run including a 200px-wide selection.
- Next, after the owner approves a release: bump version, then rename the listing to "Full Page Screenshot with URL & Date - SnapPage" with the matching summary, and measure impressions/page views for 30 days against the baseline above. No live store action taken.

## Goal

Build SnapPage as a privacy-first Chrome extension for local full-page, visible-area, and selected-region screenshots. Current priority is Chrome Web Store rejection recovery with truthful MVP scope.

## In Progress

- Chrome Web Store rejection recovery for v0.2.0 is complete.
- v0.2.1 is uploaded and resubmitted to Chrome Web Store review.
- Firefox AMO v0.2.1 is submitted and awaiting AMO approval.

## Done

- Project scaffolding with WXT
- Full audit (2026-03-20): Architecture, UI/UX, Security, Market Research
- Competitive landscape research
- Monetization + growth strategy (STRATEGY.md)
- **MVP BUILT:**
  - Full-page capture engine (scroll + captureVisibleTab + offscreen canvas stitch)
  - Visible area capture mode
  - Sticky/fixed element auto-hide during capture
  - Smart auto-naming ({domain}_{title}_{date})
  - Typed message system (discriminated unions)
  - Offscreen document for canvas stitching (DPR-aware)
  - Full popup UI: mode selector, format/quality settings, progress bar, loading/success/error states
  - Design system: CSS custom properties, dark mode, accessibility (aria-live, focus-visible)
  - Keyboard shortcut: Alt+Shift+S
  - Auto-generated icons (16/32/48/128px, green theme)
  - Security: CSP, sender.id validation, filename sanitization, 30K px page height limit
  - Settings persistence (chrome.storage.local)
  - TypeScript: 0 errors, strict mode
  - Chrome build works with Manifest V3
- **v0.2.1 rescue prep (2026-04-26):**
  - Removed unsupported public claims for editor, PDF export, OCR, and auto-redaction from store listing and local privacy policy.
  - Confirmed generated Chrome manifest permissions are `activeTab`, `scripting`, `downloads`, `tabs`, and `storage`; no `unlimitedStorage` in the current build output.
  - Bumped package and popup version to 0.2.1 for a clean resubmission package.
  - Built `.output/snappage-extension-0.2.1-chrome.zip` and submitted it to CWS item `mpgnpajldjibfcaiainoilfdbpconncg`; API status is now `PENDING_REVIEW` for version `0.2.1`.
  - Built `.output/snappage-extension-0.2.1-firefox.zip` plus source package for AMO readiness.
  - Submitted Firefox AMO listed version with `web-ext sign`; AMO version URL: `https://addons.mozilla.org/en-US/developers/addon/snappage-full-page-screenshot-/versions/6235748`.
  - Saved local `FIREFOX_EXTENSION_ID=snappage-full-page-screenshot-` in `.env.submit` for future automated AMO updates.

## Next Up

1. Monitor CWS review for v0.2.1; if approved, replace coming-soon CTAs on konabayev.com with the public install link.
2. Monitor AMO review for version `6235748`.
3. Create the first Microsoft Edge Add-ons product in Partner Center to obtain `EDGE_PRODUCT_ID`; API automation can handle updates after that.
4. Build editor/PDF/OCR only after the capture MVP is approved, then update copy and screenshots.

## Key Decisions

- **Framework:** WXT 0.20.20 (Manifest V3)
- **Architecture:** Programmatic injection, offscreen canvas stitching, typed messages
- **Security:** Explicit CSP, sender validation, filename sanitization, 30K px limit, dev-only logging
- **Monetization:** Keep free MVP until approval and traction; revisit paid editor/OCR after core listing is live.
- **Privacy-first:** No analytics, telemetry, remote AI, or screenshot uploads during normal use.
- **Positioning:** "The Privacy-First Smart Screenshot Tool"

<!-- AUTO:GIT_LOG -->

## Recent Commits

```
d8c0fa9 auto: AI_STATUS.md
b32973b auto: AI_STATUS.md
b946ca4 auto: AI_STATUS.md
7b58df6 auto: AI_STATUS.md
70bdacb auto: AI_STATUS.md
0ee5fc7 auto: AI_STATUS.md
d4f1c75 auto: AI_STATUS.md
aa35116 auto: AI_STATUS.md
269fc51 auto: AI_STATUS.md
9af4dbb auto: AI_STATUS.md
```

<!-- /AUTO:GIT_LOG -->

<!-- AUTO:GIT_STATUS -->

## Uncommitted Changes

Branch: `master`
_Clean working tree._

<!-- /AUTO:GIT_STATUS -->
