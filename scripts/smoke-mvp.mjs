import { chromium } from "playwright";
import { createServer } from "node:http";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const extensionPath = resolve(root, ".output/chrome-mv3");
const smokeExtensionPath = resolve(root, ".output/smoke-extension");
const userDataDir = resolve(root, ".output/smoke-profile");
const downloadsDir = resolve(root, ".output/smoke-downloads");

const fixtureHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>SnapPage smoke tall lazy sticky fixture</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; color: #0f172a; background: #f8fafc; }
      header { position: sticky; top: 0; z-index: 5; padding: 18px 32px; background: #0d9488; color: white; font-weight: 800; }
      main { padding: 32px; }
      section { min-height: 760px; margin: 0 0 32px; padding: 32px; border-radius: 24px; background: white; border: 1px solid #dbeafe; }
      h1, h2 { margin: 0 0 20px; }
      .marker { display: inline-block; padding: 12px 16px; border-radius: 14px; background: #f97316; color: white; font-weight: 900; }
      .lazy { display: block; width: 540px; max-width: 100%; height: 220px; margin-top: 24px; border-radius: 18px; background: #e0f2fe; object-fit: cover; }
      footer { min-height: 420px; padding: 48px 32px; background: #0f172a; color: white; }
    </style>
  </head>
  <body>
    <header>Sticky header that should not repeat through the entire screenshot</header>
    <main>
      <section><h1>Top content</h1><span class="marker">SMOKE_TOP_MARKER</span><p>Initial viewport content.</p></section>
      <section><h2>Lazy middle content</h2><span class="marker">SMOKE_MIDDLE_MARKER</span><img class="lazy" loading="lazy" src="/lazy.svg?middle" alt="lazy middle" /></section>
      <section><h2>Lazy lower content</h2><span class="marker">SMOKE_LOWER_MARKER</span><img class="lazy" loading="lazy" src="/lazy.svg?lower" alt="lazy lower" /></section>
      <section><h2>Bottom content</h2><span class="marker">SMOKE_BOTTOM_MARKER</span><p>The final stitched screenshot should include this area.</p></section>
    </main>
    <footer>SMOKE_FOOTER_MARKER</footer>
  </body>
</html>`;

function startServer() {
  const server = createServer((req, res) => {
    if (req.url?.startsWith("/lazy.svg")) {
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="220">
        <rect width="540" height="220" rx="22" fill="#bfdbfe"/>
        <text x="270" y="122" text-anchor="middle" font-size="34" font-family="Arial" font-weight="800" fill="#1e40af">Lazy image loaded</text>
      </svg>`);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(fixtureHtml);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, url: `http://127.0.0.1:${address.port}/` });
    });
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`PASS ${message}`);
}

async function prepareSmokeExtension(origin) {
  await rm(smokeExtensionPath, { recursive: true, force: true });
  await cp(extensionPath, smokeExtensionPath, { recursive: true });
  const manifestPath = resolve(smokeExtensionPath, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = ["<all_urls>"];
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function main() {
  await rm(userDataDir, { recursive: true, force: true });
  await rm(downloadsDir, { recursive: true, force: true });
  await mkdir(userDataDir, { recursive: true });
  await mkdir(downloadsDir, { recursive: true });

  const { server, url } = await startServer();
  const origin = new URL(url).origin;
  await prepareSmokeExtension(origin);
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    acceptDownloads: true,
    viewport: { width: 1280, height: 720 },
    args: [
      `--disable-extensions-except=${smokeExtensionPath}`,
      `--load-extension=${smokeExtensionPath}`,
      "--no-first-run",
      "--disable-default-apps",
    ],
  });

  try {
    const sw =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker", { timeout: 10000 }));
    const extensionId = sw.url().split("/")[2];
    assert(Boolean(extensionId), "extension service worker loaded");

    const fixture = await context.newPage();
    await fixture.goto(url, { waitUntil: "networkidle" });
    assert((await fixture.title()).includes("SnapPage smoke"), "fixture page loaded");

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.waitForLoadState("domcontentloaded");
    assert((await popup.textContent(".header-title")) === "SnapPage", "popup renders title");
    assert((await popup.locator(".mode-tab").count()) === 3, "popup exposes three capture modes");
    assert((await popup.locator("#format option").count()) === 2, "popup exposes PNG and JPG only");
    assert((await popup.textContent(".version-tag"))?.includes("v0.2.1"), "popup shows current version");

    await popup.evaluate(async () => {
      await chrome.downloads.setShelfEnabled?.(false);
    }).catch(() => undefined);

    await fixture.bringToFront();
    const fullResult = await popup.evaluate(async (fixtureUrl) => {
      const [tab] = await chrome.tabs.query({ url: `${fixtureUrl}*` });
      await chrome.tabs.update(tab.id, { active: true });
      return chrome.runtime.sendMessage({
        type: "START_CAPTURE",
        mode: "full-page",
        format: "png",
        quality: 100,
      });
    }, url);
    assert(
      fullResult?.type === "CAPTURE_COMPLETE",
      `full-page capture completes (${fullResult?.type || "no response"}${fullResult?.error ? `: ${fullResult.error}` : ""})`,
    );
    assert(fullResult?.filename?.endsWith(".png"), "full-page capture returns png filename");
    assert(fullResult?.filename?.includes("127.0.0.1"), "filename includes local host");

    const visibleResult = await popup.evaluate(async (fixtureUrl) => {
      const [tab] = await chrome.tabs.query({ url: `${fixtureUrl}*` });
      await chrome.tabs.update(tab.id, { active: true });
      return chrome.runtime.sendMessage({
        type: "START_CAPTURE",
        mode: "visible-area",
        format: "jpeg",
        quality: 90,
      });
    }, url);
    assert(
      visibleResult?.type === "CAPTURE_COMPLETE",
      `visible-area capture completes (${visibleResult?.type || "no response"}${visibleResult?.error ? `: ${visibleResult.error}` : ""})`,
    );
    assert(visibleResult?.filename?.endsWith(".jpg"), "visible-area capture returns jpg filename");

    await popup.close();
    await fixture.close();
  } finally {
    await context.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(`FAIL ${error.message}`);
  process.exit(1);
});
