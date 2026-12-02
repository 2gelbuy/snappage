import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] || ".output/chrome-mv3");

const blockedPatterns = [
  /https:\/\/cdnjs\.cloudflare\.com/i,
  /pdfobject/i,
  /\bjspdf\b/i,
  /\btesseract\.js\b/i,
  /data:text\/javascript/i,
  /\bimportScripts\s*\(/i,
  /\beval\s*\(/i,
  /\bnew\s+Function\b/i,
];

const scannedExtensions = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".mjs",
  ".svg",
  ".ts",
  ".txt",
]);

const findings = [];
let scanned = 0;

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!entry.isFile()) continue;
    const dot = entry.name.lastIndexOf(".");
    const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : "";
    if (!scannedExtensions.has(ext)) continue;
    const info = await stat(path);
    if (info.size > 2_000_000) continue;
    const text = await readFile(path, "utf8");
    scanned += 1;
    for (const pattern of blockedPatterns) {
      if (pattern.test(text)) {
        findings.push(`${path}: ${pattern}`);
      }
    }
  }
}

try {
  await walk(root);
} catch (error) {
  console.error(`FAIL cannot scan ${root}: ${error.message}`);
  process.exit(1);
}

if (findings.length > 0) {
  console.error("FAIL remote-code audit found blocked patterns:");
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log(`PASS remote-code audit scanned ${scanned} files under ${root}`);
