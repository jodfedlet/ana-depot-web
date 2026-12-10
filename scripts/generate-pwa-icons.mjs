/**
 * Renders the app icons from the brand mark (`BrandMark` in `components/layout/wordmark.tsx`: the depot's arched door with a parcel waiting in it).
 * The shapes and colours below mirror that component and the design tokens (CSS variables are not available to a rasteriser): change them together.
 *
 *   node scripts/generate-pwa-icons.mjs
 *
 * Output: public/icons/icon-192.png, icon-512.png, icon-maskable-512.png, public/apple-touch-icon.png (180px, full bleed; iOS rounds the corners itself)
 * and public/favicon.ico (32px PNG inside an ICO container).
 */
import fs from "node:fs";
import os from "node:os";
import { chromium } from "playwright-core";

const BRAND_700 = "#0f4640", CANVAS = "#f8f5ee", ACCENT_600 = "#b5441b", OCHRE_100 = "#f5e1a8";

/** `radius` in the 32-unit grid (0 = full bleed); `scale` shrinks the mark into the maskable "safe zone". */
const svg = (size, radius, scale) => {
  const inner = `<path d="M7 32V15.5a9 9 0 0 1 18 0V32Z" fill="${CANVAS}"/><rect x="11.5" y="22" width="9" height="10" fill="${ACCENT_600}"/><path d="M15 22h2v4h-2Z" fill="${OCHRE_100}"/>`;
  const mark = scale === 1 ? inner : `<g transform="translate(16 16) scale(${scale}) translate(-16 -19.25)">${inner}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><rect width="32" height="32" rx="${radius}" fill="${BRAND_700}"/>${mark}</svg>`;
};

const base = process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${os.homedir()}/.cache/ms-playwright`;
const dir = fs.readdirSync(base).find((d) => d.startsWith("chromium-"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? `${base}/${dir}/${process.arch === "arm64" ? "chrome-linux-arm64" : "chrome-linux64"}/chrome`, args: ["--no-sandbox"] });

async function render(size, radius, scale) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg(size, radius, scale)}`);
  const png = await page.locator("svg").screenshot({ omitBackground: true });
  await page.close();
  return png;
}

const jobs = [
  ["public/icons/icon-192.png", 192, 5, 1],
  ["public/icons/icon-512.png", 512, 5, 1],
  // maskable: the whole canvas is the brand colour and the door sits, centred, inside the central safe zone
  ["public/icons/icon-maskable-512.png", 512, 0, 0.78],
  ["public/apple-touch-icon.png", 180, 0, 1],
];
for (const [out, size, radius, scale] of jobs) {
  fs.writeFileSync(out, await render(size, radius, scale));
  console.log("wrote", out);
}

const png = await render(32, 5, 1);
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // one image
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10); // colour planes
header.writeUInt16LE(32, 12); // bits per pixel
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(22, 18);
fs.writeFileSync("public/favicon.ico", Buffer.concat([header, png]));
console.log("wrote public/favicon.ico");
await browser.close();
