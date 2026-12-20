// Renders the PNG icons from icons/icon.svg and icons/icon-maskable.svg (PWA standards ICON-02).
// The iOS icon (180 px) comes from the maskable source: iOS rounds the corners itself and shows
// transparent corners badly.
//
// Usage: node scripts/icons.js   (needs Google Chrome; CHROME=/path/to/chrome to override)

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ICONS = join(dirname(fileURLToPath(import.meta.url)), "..", "icons");
const icon = readFileSync(join(ICONS, "icon.svg"), "utf8");
const maskable = readFileSync(join(ICONS, "icon-maskable.svg"), "utf8");

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" });
const page = await browser.newPage();
for (const [name, size, source] of [
  ["icon-180.png", 180, maskable],
  ["icon-192.png", 192, icon],
  ["icon-512.png", 512, icon],
  ["icon-maskable-512.png", 512, maskable],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  );
  await page.screenshot({ path: join(ICONS, name), omitBackground: true });
}
await browser.close();
console.log("icons/*.png written");
