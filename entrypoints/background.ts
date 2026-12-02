import type { CaptureMode, ImageFormat } from "../utils/messages";
import { buildFilename } from "../utils/sanitize";
import { MAX_PAGE_HEIGHT, MAX_CAPTURE_TILES } from "../utils/constants";

// GoFullPage-style overlap: prevents gaps from subpixel/rounding errors
const SCROLL_PAD = 200;
const CAPTURE_WAIT = 350;
const MIN_CAPTURE_INTERVAL_MS = 600;

let lastCaptureVisibleTabAt = 0;

export default defineBackground(() => {
  // Set uninstall URL for feedback collection
  chrome.runtime.setUninstallURL("https://konabayev.com/snappage/uninstall/");

  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
      void chrome.tabs.create({ url: chrome.runtime.getURL("/welcome.html") });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "START_CAPTURE") {
      handleCapture(message)
        .then((res) => {
          try {
            sendResponse(res);
          } catch {
            /* popup may have closed */
          }
        })
        .catch((err) => {
          try {
            sendResponse({
              type: "CAPTURE_ERROR",
              error: err instanceof Error ? err.message : String(err),
            });
          } catch {
            /* popup may have closed */
          }
        });
      return true;
    }
  });

  async function handleCapture(msg: {
    mode: CaptureMode;
    format: ImageFormat;
    quality: number;
    outputFormat?: string;
  }): Promise<{ type: string; [key: string]: unknown }> {
    const quality = clampQuality(msg.quality);
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab?.id) throw new Error("No active tab found");

    const url = tab.url || "";
    if (
      url.startsWith("chrome://") ||
      url.startsWith("chrome-extension://") ||
      url.startsWith("edge://") ||
      url.startsWith("about:")
    ) {
      throw new Error(
        "Cannot capture this page. Chrome blocks screenshots on internal pages.",
      );
    }

    if (msg.mode === "visible-area") {
      return captureAndSave(tab, msg.format, quality);
    }
    if (msg.mode === "selection") {
      return captureSelection(tab, msg.format, quality);
    }
    return captureFullPage(tab, msg.format, quality);
  }

  // === Capture visible area and download directly ===
  async function captureAndSave(
    tab: chrome.tabs.Tab,
    format: ImageFormat,
    quality: number,
  ): Promise<{ type: string; filename: string }> {
    sendProgress(20, "Capturing visible area...");
    const dataUrl = await safeCaptureVisibleTab(format, quality);
    sendProgress(85, "Saving file...");
    const host = await getTabHostname(tab.id!);
    const filename = buildFilename(host, tab.title || "screenshot", format);
    await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
    return { type: "CAPTURE_COMPLETE", filename };
  }

  // === Selection capture ===
  async function captureSelection(
    tab: chrome.tabs.Tab,
    format: ImageFormat,
    quality: number,
  ): Promise<{ type: string; filename: string }> {
    const tabId = tab.id!;
    sendProgress(10, "Waiting for selection...");

    const rect = await new Promise<{
      x: number;
      y: number;
      w: number;
      h: number;
      dpr: number;
    }>((resolve, reject) => {
      const listener = (message: any, sender: chrome.runtime.MessageSender) => {
        if (sender.tab?.id !== tabId) return;
        if (message.type === "SELECTION_DONE") {
          chrome.runtime.onMessage.removeListener(listener);
          resolve(message.rect);
        }
        if (message.type === "SELECTION_CANCEL") {
          chrome.runtime.onMessage.removeListener(listener);
          reject(new Error("Selection cancelled"));
        }
      };
      chrome.runtime.onMessage.addListener(listener);
      chrome.scripting
        .executeScript({
          target: { tabId },
          func: injectSelectionOverlay,
        })
        .catch(reject);
    });

    sendProgress(55, "Cropping selected area...");
    const dataUrl = await safeCaptureVisibleTab(format, quality);

    // Crop to selection
    const blob = await (await fetch(dataUrl)).blob();
    const bitmap = await createImageBitmap(blob);
    const dpr = rect.dpr;
    const sx = Math.round(rect.x * dpr);
    const sy = Math.round(rect.y * dpr);
    const sw = Math.round(rect.w * dpr);
    const sh = Math.round(rect.h * dpr);

    const canvas = new OffscreenCanvas(sw, sh);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    bitmap.close();

    const mime = format === "jpeg" ? "image/jpeg" : "image/png";
    const croppedBlob = await canvas.convertToBlob({
      type: mime,
      quality: format === "jpeg" ? quality / 100 : undefined,
    });
    const croppedDataUrl = await blobToDataUrl(croppedBlob);

    const host = await getTabHostname(tabId);
    const filename = buildFilename(host, tab.title || "screenshot", format);
    sendProgress(90, "Saving file...");
    await chrome.downloads.download({
      url: croppedDataUrl,
      filename,
      saveAs: false,
    });
    return { type: "CAPTURE_COMPLETE", filename };
  }

  // === Selection overlay (injected into page) ===
  function injectSelectionOverlay() {
    document.getElementById("__ss-select-overlay")?.remove();

    const overlay = document.createElement("div");
    overlay.id = "__ss-select-overlay";
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      background: "rgba(0,0,0,0.3)",
      cursor: "crosshair",
    });

    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "absolute",
      border: "2px solid #3b82f6",
      background: "rgba(59,130,246,0.1)",
      display: "none",
    });
    overlay.appendChild(box);

    const hint = document.createElement("div");
    Object.assign(hint.style, {
      position: "fixed",
      top: "16px",
      left: "50%",
      transform: "translateX(-50%)",
      background: "#1e293b",
      color: "#fff",
      padding: "8px 16px",
      borderRadius: "8px",
      fontSize: "14px",
      fontFamily: "system-ui, sans-serif",
      zIndex: "1",
      boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
    });
    hint.textContent = "Draw a rectangle to select area. Press Esc to cancel.";
    overlay.appendChild(hint);

    let startX = 0,
      startY = 0,
      drawing = false;

    overlay.addEventListener("mousedown", (e) => {
      startX = e.clientX;
      startY = e.clientY;
      drawing = true;
      box.style.display = "block";
      box.style.left = startX + "px";
      box.style.top = startY + "px";
      box.style.width = "0";
      box.style.height = "0";
    });

    overlay.addEventListener("mousemove", (e) => {
      if (!drawing) return;
      const x = Math.min(e.clientX, startX);
      const y = Math.min(e.clientY, startY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      box.style.left = x + "px";
      box.style.top = y + "px";
      box.style.width = w + "px";
      box.style.height = h + "px";
    });

    overlay.addEventListener("mouseup", (e) => {
      if (!drawing) return;
      drawing = false;
      const x = Math.min(e.clientX, startX);
      const y = Math.min(e.clientY, startY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      overlay.remove();

      if (w < 10 || h < 10) {
        chrome.runtime.sendMessage({ type: "SELECTION_CANCEL" });
        return;
      }
      chrome.runtime.sendMessage({
        type: "SELECTION_DONE",
        rect: { x, y, w, h, dpr: window.devicePixelRatio || 1 },
      });
    });

    document.addEventListener("keydown", function esc(e) {
      if (e.key === "Escape") {
        overlay.remove();
        document.removeEventListener("keydown", esc);
        chrome.runtime.sendMessage({ type: "SELECTION_CANCEL" });
      }
    });

    document.body.appendChild(overlay);
  }

  // === Full page capture ===
  async function captureFullPage(
    tab: chrome.tabs.Tab,
    format: ImageFormat,
    quality: number,
  ): Promise<{ type: string; filename: string }> {
    const tabId = tab.id!;

    sendProgress(5, "Reading page size...");
    const [infoResult] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const originalScrollY = window.scrollY;
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
        return {
          totalWidth: Math.max(
            document.documentElement.scrollWidth,
            document.body?.scrollWidth || 0,
          ),
          totalHeight: Math.max(
            document.documentElement.scrollHeight,
            document.body?.scrollHeight || 0,
          ),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          devicePixelRatio: window.devicePixelRatio || 1,
          originalScrollY,
        };
      },
    });

    const info = infoResult.result as {
      totalWidth: number;
      totalHeight: number;
      viewportWidth: number;
      viewportHeight: number;
      devicePixelRatio: number;
      originalScrollY: number;
    };

    if (!info || info.viewportHeight <= 0)
      throw new Error("Could not read page dimensions");
    if (info.totalHeight > MAX_PAGE_HEIGHT)
      throw new Error(
        `Page too tall (${info.totalHeight}px, max ${MAX_PAGE_HEIGHT}px)`,
      );

    // Single viewport — just capture and save
    if (info.totalHeight <= info.viewportHeight) {
      return captureAndSave(tab, format, quality);
    }

    // Build scroll positions with overlap
    const yStep =
      info.viewportHeight - (info.viewportHeight > SCROLL_PAD ? SCROLL_PAD : 0);
    const scrollPositions: number[] = [];
    let yPos = info.totalHeight - info.viewportHeight;
    while (yPos > -yStep) {
      scrollPositions.push(Math.max(0, yPos));
      yPos -= yStep;
    }
    scrollPositions.reverse();

    if (scrollPositions.length > MAX_CAPTURE_TILES) {
      throw new Error(`Too many tiles needed (${scrollPositions.length})`);
    }

    sendProgress(10, "Preparing lazy content...");
    await chrome.scripting.executeScript({
      target: { tabId },
      func: injectWarmup,
      args: [info.totalHeight, info.viewportHeight],
    });

    // Prepare page (hide fixed elements, force instant scroll)
    sendProgress(18, "Preparing page...");
    await chrome.scripting.executeScript({
      target: { tabId },
      func: injectPrepare,
    });

    const captures: Array<{
      dataUrl: string;
      scrollX: number;
      scrollY: number;
    }> = [];

    try {
      for (let index = 0; index < scrollPositions.length; index++) {
        const targetY = scrollPositions[index];
        const [scrollResult] = await chrome.scripting.executeScript({
          target: { tabId },
          func: async (y: number) => {
            window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
            await new Promise((resolve) => requestAnimationFrame(resolve));
            await new Promise((resolve) => requestAnimationFrame(resolve));

            const fontReady = (document as any).fonts?.ready;
            if (fontReady?.then) {
              await Promise.race([
                fontReady.catch(() => undefined),
                new Promise((resolve) => setTimeout(resolve, 500)),
              ]);
            }

            const visibleImages = Array.from(document.images)
              .filter((img) => {
                const rect = img.getBoundingClientRect();
                return (
                  rect.bottom >= 0 &&
                  rect.top <= window.innerHeight &&
                  rect.width > 0 &&
                  rect.height > 0 &&
                  !img.complete
                );
              })
              .slice(0, 30);
            if (visibleImages.length > 0) {
              await Promise.race([
                Promise.allSettled(
                  visibleImages.map((img) =>
                    img.decode ? img.decode().catch(() => undefined) : Promise.resolve(),
                  ),
                ),
                new Promise((resolve) => setTimeout(resolve, 700)),
              ]);
            }

            await new Promise<void>((resolve) => {
              let done = false;
              let timer = window.setTimeout(finish, 250);
              const observer = new MutationObserver(() => {
                window.clearTimeout(timer);
                timer = window.setTimeout(finish, 250);
              });
              function finish() {
                if (done) return;
                done = true;
                observer.disconnect();
                resolve();
              }
              observer.observe(document.documentElement, {
                attributes: true,
                childList: true,
                subtree: true,
              });
              window.setTimeout(finish, 900);
            });

            return { scrollX: window.scrollX, scrollY: window.scrollY };
          },
          args: [targetY],
        });

        const pos = scrollResult.result as { scrollX: number; scrollY: number };
        await sleep(CAPTURE_WAIT);

        sendProgress(
          20 + Math.round(((index + 1) / scrollPositions.length) * 60),
          `Capturing section ${index + 1}/${scrollPositions.length}...`,
        );
        const dataUrl = await safeCaptureVisibleTab(format, quality);
        captures.push({ dataUrl, scrollX: pos.scrollX, scrollY: pos.scrollY });
      }

      // Stitch tiles
      sendProgress(85, "Stitching screenshot...");
      const stitched = await stitchTiles(captures, info, format, quality);

      const host = await getTabHostname(tabId);
      const filename = buildFilename(host, tab.title || "screenshot", format);
      sendProgress(94, "Saving file...");
      await chrome.downloads.download({
        url: stitched,
        filename,
        saveAs: false,
      });
      return { type: "CAPTURE_COMPLETE", filename };
    } finally {
      // Restore page
      await chrome.scripting
        .executeScript({
          target: { tabId },
          func: (origY: number) => {
            const w = window as any;
            (w.__ssHidden || []).forEach(
              ({ el, css }: { el: HTMLElement; css: string }) => {
                el.style.cssText = css;
              },
            );
            const sb = w.__ssScrollBehavior;
            if (sb) {
              document.documentElement.style.scrollBehavior = sb.html;
              document.body && (document.body.style.scrollBehavior = sb.body);
            }
            window.scrollTo({
              top: origY,
              behavior: "instant" as ScrollBehavior,
            });
            delete w.__ssHidden;
            delete w.__ssScrollBehavior;
            delete w.__ssScrollY;
          },
          args: [info.originalScrollY],
        })
        .catch(() => {});
    }
  }

  // --- captureVisibleTab with retry ---
  async function safeCaptureVisibleTab(
    format: "png" | "jpeg",
    quality: number,
    retries = 3,
  ): Promise<string> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await waitForCaptureSlot();
        const dataUrl = await chrome.tabs.captureVisibleTab({
          format,
          quality: format === "jpeg" ? quality : undefined,
        });
        if (!dataUrl) throw new Error("captureVisibleTab returned empty");
        return dataUrl;
      } catch (err) {
        if (attempt >= retries) throw err;
        await sleep(MIN_CAPTURE_INTERVAL_MS * (attempt + 1));
      }
    }
    throw new Error("captureVisibleTab failed after retries");
  }

  // --- Stitch tiles ---
  async function stitchTiles(
    captures: Array<{ dataUrl: string; scrollX: number; scrollY: number }>,
    info: {
      viewportWidth: number;
      viewportHeight: number;
      totalWidth: number;
      totalHeight: number;
      devicePixelRatio: number;
    },
    format: ImageFormat,
    quality: number,
  ): Promise<string> {
    const firstBlob = await (await fetch(captures[0].dataUrl)).blob();
    const firstBitmap = await createImageBitmap(firstBlob);
    const scale = firstBitmap.width / info.viewportWidth;
    firstBitmap.close();

    const canvasW = Math.round(info.viewportWidth * scale);
    const canvasH = Math.round(info.totalHeight * scale);
    const canvas = new OffscreenCanvas(canvasW, canvasH);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("OffscreenCanvas 2D context failed");

    const orderedCaptures = [...captures]
      .sort((a, b) => a.scrollY - b.scrollY)
      .filter((capture, index, arr) => index === 0 || capture.scrollY > arr[index - 1].scrollY);

    for (let index = 0; index < orderedCaptures.length; index++) {
      const capture = orderedCaptures[index];
      const blob = await (await fetch(capture.dataUrl)).blob();
      const bitmap = await createImageBitmap(blob);
      const nextScrollY = orderedCaptures[index + 1]?.scrollY ?? info.totalHeight;
      const segmentCssHeight = Math.max(
        0,
        Math.min(info.viewportHeight, nextScrollY - capture.scrollY, info.totalHeight - capture.scrollY),
      );
      const sourceHeight = Math.round(segmentCssHeight * scale);
      if (sourceHeight <= 0) {
        bitmap.close();
        continue;
      }
      ctx.drawImage(
        bitmap,
        0,
        0,
        Math.min(bitmap.width, canvasW),
        Math.min(sourceHeight, bitmap.height),
        Math.round(capture.scrollX * scale),
        Math.round(capture.scrollY * scale),
        Math.min(bitmap.width, canvasW),
        Math.min(sourceHeight, bitmap.height),
      );
      bitmap.close();
    }

    const mime = format === "jpeg" ? "image/jpeg" : "image/png";
    const blob = await canvas.convertToBlob({
      type: mime,
      quality: format === "jpeg" ? quality / 100 : undefined,
    });
    return blobToDataUrl(blob);
  }

  // === Hide fixed/sticky elements ===
  function injectPrepare() {
    const w = window as any;
    w.__ssScrollY = window.scrollY;
    w.__ssScrollBehavior = {
      html: document.documentElement.style.scrollBehavior,
      body: document.body?.style.scrollBehavior || "",
    };
    document.documentElement.style.setProperty(
      "scroll-behavior",
      "auto",
      "important",
    );
    document.body?.style.setProperty("scroll-behavior", "auto", "important");
    document.documentElement.style.setProperty(
      "overflow-y",
      "scroll",
      "important",
    );
    document.documentElement.style.setProperty(
      "scrollbar-width",
      "none",
      "important",
    );

    const sel =
      'header,nav,footer,[style*="position: fixed"],[style*="position:fixed"],[style*="position: sticky"],[style*="position:sticky"],.fixed,.sticky,.navbar,.toolbar,.cookie-banner,.cookie-consent,[class*="fixed"],[class*="sticky"],[class*="header"],[class*="navbar"],[class*="banner"],[class*="toast"]';
    const hidden: Array<{ el: HTMLElement; css: string }> = [];

    try {
      document.querySelectorAll(sel).forEach((el) => {
        const s = getComputedStyle(el);
        if (s.position === "fixed" || s.position === "sticky") {
          const h = el as HTMLElement;
          hidden.push({ el: h, css: h.style.cssText });
          h.style.setProperty("display", "none", "important");
        }
      });
    } catch {
      /* ignore */
    }

    w.__ssHidden = hidden;
  }

  async function injectWarmup(totalHeight: number, viewportHeight: number) {
    const originalY = window.scrollY;
    const step = Math.max(300, Math.floor(viewportHeight * 0.85));
    const positions: number[] = [];
    for (let y = 0; y < totalHeight; y += step) {
      positions.push(Math.min(y, Math.max(0, totalHeight - viewportHeight)));
    }
    positions.push(Math.max(0, totalHeight - viewportHeight));

    for (const y of [...new Set(positions)]) {
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => setTimeout(resolve, 80));
    }

    window.scrollTo({ top: originalY, behavior: "instant" as ScrollBehavior });
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }

  async function getTabHostname(tabId: number): Promise<string> {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => window.location.hostname,
      });
      return result?.result || "screenshot";
    } catch {
      return "screenshot";
    }
  }

  async function blobToDataUrl(blob: Blob): Promise<string> {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const CHUNK = 0x8000;
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i += CHUNK) {
      parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
    }
    return `data:${blob.type};base64,${btoa(parts.join(""))}`;
  }

  function sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function waitForCaptureSlot(): Promise<void> {
    const now = Date.now();
    const waitMs = Math.max(0, MIN_CAPTURE_INTERVAL_MS - (now - lastCaptureVisibleTabAt));
    if (waitMs > 0) await sleep(waitMs);
    lastCaptureVisibleTabAt = Date.now();
  }

  function clampQuality(quality: number): number {
    if (!Number.isFinite(quality)) return 100;
    return Math.max(1, Math.min(100, Math.round(quality)));
  }

  function sendProgress(percent: number, text: string): void {
    chrome.runtime
      .sendMessage({
        type: "CAPTURE_PROGRESS",
        current: Math.max(0, Math.min(100, percent)),
        total: 100,
        text,
      })
      .catch(() => {
        /* popup may be closed */
      });
  }
});
