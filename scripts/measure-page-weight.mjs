#!/usr/bin/env node
/**
 * Page weight of a running build, measured in Chromium: JS/CSS/other bytes as transferred (encoded), request counts, timings, and the origin of every API request.
 * Used to compare the frontend before/after a change on the same machine and network (numbers are only comparable within one run environment).
 *
 *   node scripts/measure-page-weight.mjs http://127.0.0.1:4173 / /products /admin/dashboard
 *
 * Prints one JSON line per page. Nothing is written to disk.
 */
import { chromium } from "playwright-core";

const [base, ...paths] = process.argv.slice(2);
if (!base || !paths.length) {
  console.error("usage: measure-page-weight.mjs <base-url> <path> [path...]");
  process.exit(2);
}

const browser = await chromium.launch();
try {
  for (const path of paths) {
    const context = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block" });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    const byId = new Map();
    cdp.on("Network.responseReceived", (e) => byId.set(e.requestId, { url: e.response.url, type: e.type, bytes: 0 }));
    cdp.on("Network.loadingFinished", (e) => { const r = byId.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
    const started = Date.now();
    await page.goto(new URL(path, base).toString(), { waitUntil: "networkidle", timeout: 60_000 });
    const elapsed = Date.now() - started;
    const timing = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0];
      return { domContentLoaded: Math.round(nav?.domContentLoadedEventEnd ?? 0), load: Math.round(nav?.loadEventEnd ?? 0), fcp: Math.round(fcp?.startTime ?? 0) };
    });
    const sum = (pred) => [...byId.values()].filter(pred).reduce((a, r) => a + r.bytes, 0);
    const origin = new URL(base).origin;
    const sameOrigin = (r) => { try { return new URL(r.url).origin === origin; } catch { return false; } };
    const apiOrigins = [...new Set([...byId.values()].filter((r) => /\/api\/v1\//.test(r.url)).map((r) => new URL(r.url).origin))];
    console.log(JSON.stringify({
      path,
      requests: byId.size,
      scripts: [...byId.values()].filter((r) => r.type === "Script" && sameOrigin(r)).length,
      jsBytes: sum((r) => r.type === "Script" && sameOrigin(r)),
      cssBytes: sum((r) => r.type === "Stylesheet" && sameOrigin(r)),
      docBytes: sum((r) => r.type === "Document"),
      fontBytes: sum((r) => r.type === "Font"),
      totalBytes: sum(() => true),
      apiOrigins,
      ...timing,
      networkIdleMs: elapsed,
    }));
    await context.close();
  }
} finally {
  await browser.close();
}
