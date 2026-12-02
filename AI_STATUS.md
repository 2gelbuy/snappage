# Project Status

> Auto-updated. Read this before starting any work.
> Last updated: 2026-05-15 18:17 +05

## Goal

Build SnapPage as a privacy-first Chrome extension for local full-page, visible-area, and selected-region screenshots. Current priority is Chrome Web Store rejection recovery with truthful MVP scope.

## In Progress

- Chrome Web Store rejection recovery for v0.2.0 is complete and v0.2.1 is public in CWS.
- Firefox AMO v0.2.1 is public, but public metrics still show 0 daily users / 0 weekly downloads.
- Microsoft Edge product is tracked from MiranaApps and remains under review/monitoring.
- Full product audit completed on 2026-04-27 after uninstall feedback reported broken/missing screenshot content. Audit file: `AUDIT_2026-04-27.md`.
- 2026-05-08 refresh: regenerated `.output/snappage-extension-0.2.1-firefox.zip` and `.output/snappage-extension-0.2.1-sources.zip`; MiranaApps multi-store readiness now reports Firefox-ready `6/6`.
- 2026-05-08 growth pass: added an install-time first-run welcome page and replaced both CWS promo tiles with exact-text capture-focused assets.
- 2026-05-15 store-link consistency fix: added `homepage_url: "https://konabayev.com/snappage/"` to `wxt.config.ts` so future Chrome/Firefox/Edge packages carry the product landing URL in the generated manifest.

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
- **Reliability audit response started (2026-04-27):**
  - Consulted a multi-agent review plus Claude Code before implementation.
  - Added a 600ms `captureVisibleTab` cadence guard to respect Chrome's documented 2 calls/second limit.
  - Added JPEG quality clamping, lazy-content warmup, per-tile image/font/mutation settling, non-overlap stitch cropping, and real popup progress messages.
  - Popup success now shows the saved filename and keeps quick actions visible.
  - After user approval, removed orphaned editor/PDF/OCR implementation files and stale `test-extension.mjs` harness that expected unshipped behavior.
  - Removed unused runtime dependencies `jspdf` and `tesseract.js` from `package.json`.
  - Replaced stale CWS screenshots with MVP-only assets: full-page capture, visible-area capture, selected-region capture, smart local downloads, and privacy-first permissions.
  - Updated `STORE_LISTING.md` screenshot plan to forbid editor/PDF/OCR/auto-redaction/competitor-comparison screenshots until those features are actually connected and tested.
  - Verification after the pass: `npm run compile` passed, `npm run build` passed with Chrome MV3 total size 50.97 kB, and `npm run zip` produced `.output/snappage-extension-0.2.1-chrome.zip` at 20.8 kB.
  - Added `npm run smoke` via `scripts/smoke-mvp.mjs`. The smoke test uses a temporary `.output/smoke-extension` copy with `<all_urls>` host permission only for automation, because regular `activeTab` permission is granted only by real browser action/user gesture. The production `.output/chrome-mv3/manifest.json` remains unchanged.
  - Current verification: `npm run compile` passed, `npm run build` passed, `npm run smoke` passed, and `npm run zip` passed. Rebuilt Chrome zip remains `.output/snappage-extension-0.2.1-chrome.zip` at 20.8 kB.
  - Generated a new SnapPage visual concept with Codex built-in `image_gen`, copied it into `store/generated/`, derived CWS promo tiles in `store/promo/`, added a generated brand hero screenshot, and updated the production icon SVG.
  - Re-verified after icon/promo update: `npm run compile`, `npm run build`, `npm run smoke`, and `npm run zip` passed. Rebuilt Chrome zip is `.output/snappage-extension-0.2.1-chrome.zip` at 31.75 kB due the more detailed icon pack.
  - Attempted Chrome Web Store upload through `scripts/publish.sh --chrome`; OAuth/token succeeded, but CWS rejected upload with `ITEM_NOT_UPDATABLE` because item `mpgnpajldjibfcaiainoilfdbpconncg` is currently in pending review / ready-to-publish / deleted state. The new zip is ready locally but cannot replace the pending review package via API right now.
  - Attempted dashboard cancellation/withdrawal through Playwright on 2026-04-27. Saved Google auth state had expired; browser stayed on Google account chooser for 10 minutes and did not reach the CWS dashboard, so no cancellation was performed.
  - User confirmed there is no available way to cancel the current pending CWS review. Decision: keep waiting for the current review outcome and upload the prepared fixed package immediately after CWS allows updates again.
- **Blue Argon rejection response (2026-04-27):**
  - Chrome Web Store rejected the previously submitted package for MV3 remote hosted code, specifically `chunks/jspdf.es.min-MbjE_51C.js` referencing `https://cdnjs.cloudflare.com/ajax/libs/pdfobject/2.1.1/pdfobject.min.js`.
  - Confirmed the stale offending code was from old generated output/package content, not the current Chrome MV3 source after the reliability/truthfulness pass.
  - Removed the obsolete `html2canvas`/`data:text/javascript` Vite stub from `wxt.config.ts`; it was only needed by the old `jspdf` path and is no longer appropriate.
  - Added `npm run audit:remote-code` via `scripts/audit-mv3-package.mjs` to scan production MV3 output for `cdnjs`, `pdfobject`, `jspdf`, `tesseract.js`, `data:text/javascript`, `importScripts`, `eval`, and `new Function`.
  - Cleaned generated `.output` artifacts, rebuilt Chrome MV3, verified the unpacked output and the zipped package both pass the remote-code audit.
  - Re-uploaded and published `.output/snappage-extension-0.2.1-chrome.zip` to CWS item `mpgnpajldjibfcaiainoilfdbpconncg` through `C:\Projects\MiranaApps\scripts\publish.sh --chrome`; CWS API returned upload `SUCCESS` and publish status `OK`.
- **Growth pass verification (2026-05-08):** `npm run compile`, `npm run build`, and `npm run audit:remote-code` passed. `npm run smoke` is blocked in WSL by missing Chromium system library `libnspr4.so`; Playwright Chromium is installed, but `sudo` is not available to install OS deps.

## Next Up

1. Monitor public CWS/AMO/Edge metrics; current public store usage is still effectively zero/hidden.
2. Improve first-run activation if private CWS continues to show installs but 0 weekly active users; next measure whether the new welcome page improves WAU.
3. Build editor/PDF/OCR only after the capture MVP has retention, then update copy and screenshots.

## Key Decisions

- **Framework:** WXT 0.20.20 (Manifest V3)
- **Architecture:** Programmatic injection, offscreen canvas stitching, typed messages
- **Security:** Explicit CSP, sender validation, filename sanitization, 30K px limit, dev-only logging
- **Monetization:** Keep the MVP free until the portfolio has at least 100 meaningful users; revisit paid editor/OCR only after traction, not during the current activation push.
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
