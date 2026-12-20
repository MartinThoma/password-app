// End-to-end test in a real (headless) Chrome (PWA standards TEST-02, TEST-03): the service worker
// takes control, the version dialog and install prompt work, the app's feature works, it starts and
// works offline, a phone-width viewport has no horizontal scrolling, a new version arrives even
// while a CDN still serves the old asset-manifest.js, and a new version that fails to download
// leaves the current one running. Writes the README screenshot to docs/.
//
// Keep the PWA steps; replace the "feature" steps with your app's own.
//
// Usage: node scripts/browser-test.js   (needs Google Chrome; CHROME=/path/to/chrome to override,
//                                        HEADED=1 to watch)

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { writeManifest } from "./build-manifest.js";
import { startServer } from "./serve.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs");
const appVersion = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

writeManifest();
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({
  headless: !process.env.HEADED,
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }),
});
const context = await browser.newContext({ viewport: { width: 1024, height: 720 } });
const page = await context.newPage();
const problems = [];
page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error" || /Content Security Policy|Refused to/.test(message.text())) {
    problems.push(`console: ${message.text()}`);
  }
});

const logStep = (name) => console.log(`• ${name}`);
/** A README screenshot, without toasts and without the focus ring the last click or key left behind. */
async function saveScreenshot(name) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    scrollTo(0, 0);
    for (const toast of document.querySelectorAll(".toast")) toast.remove();
  });
  await page.screenshot({ path: join(DOCS, name) });
}
const getPassword = () => page.evaluate(() => window.app.getPassword());
const getBits = async () => Number(await page.textContent("#entropy-bits"));
const manifestPath = join(ROOT, "asset-manifest.js");
const realManifest = readFileSync(manifestPath, "utf8");

try {
  logStep("start page; the service worker takes control");
  await page.goto(base);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20_000 });

  logStep("version dialog: latest version, install prompt, offline ready");
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => (window.prompted = true);
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    dispatchEvent(event);
  });
  await page.click("#install");
  await page.waitForSelector('#install-dialog [data-version-status][data-state="latest"]');
  const shown = await page.locator("[data-version-current]").textContent();
  assert.ok(shown.startsWith(`${appVersion} (build `), shown);
  await page.click("[data-install-now]");
  assert.equal(await page.evaluate(() => window.prompted), true, "native prompt shown");
  await page.waitForSelector('#install-dialog [data-offline-status][data-state="ready"]');
  await page.keyboard.press("Escape");

  logStep("feature: a strong password with the default settings, shown with its entropy");
  const first = await getPassword();
  assert.equal(first.length, 20);
  assert.equal((await page.textContent("#password")).trim(), first);
  assert.equal(await getBits(), 129);
  assert.equal((await page.textContent("#strength-label")).trim(), "Very strong");
  await page.click("#regenerate");
  assert.notEqual(await getPassword(), first, "New password makes a different one");

  logStep("feature: \"entropy\" opens an explanation with the time to crack each hash type");
  await page.click(".strength-bits [data-explain-entropy]");
  await page.waitForSelector("#entropy-dialog[open]");
  assert.equal(await page.textContent("#entropy-count"), "Your settings: 129.7 bits, about 1.1 × 10³⁹ possible passwords.");
  assert.equal(await page.locator("#crack-rows tr").count(), 10);
  assert.equal(await page.textContent("#crack-same-time"), "Average time for every hash below: far longer than the age of the universe.");
  assert.match(await page.textContent("#crack-rows tr:first-child"), /^NTLM.*2\.7 trillion$/);
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.setItem("password-generator", JSON.stringify({ length: 10 })));
  await page.reload();
  await page.click(".strength-bits [data-explain-entropy]");
  assert.equal(await page.isVisible("#crack-same-time"), false, "different times are shown per hash");
  assert.equal(await page.textContent("#crack-rows tr:first-child td:last-child"), "45 days");
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#entropy-dialog"), false);
  await page.evaluate(() => localStorage.removeItem("password-generator"));
  await page.reload();

  logStep("feature: the password-manager advice is one line until it is opened");
  assert.equal(await page.isVisible("#advice .info-body"), false);
  await page.click("#advice summary");
  assert.equal(await page.isVisible("#advice .info-body"), true);
  await page.click("#advice summary");
  assert.equal(await page.isVisible("#advice .info-body"), false);

  logStep("feature: the settings page opens next to New password; Done, Back and Escape return");
  assert.equal(await page.isVisible("#length-number"), false, "settings are not on the generator page");
  await page.click("#open-settings");
  await page.waitForSelector("#settings-view:not([hidden])");
  assert.equal(await page.isVisible("#password"), false);
  await page.click("#close-settings");
  await page.waitForSelector("#generator-view:not([hidden])");
  await page.click(".summary a");
  await page.waitForSelector("#settings-view:not([hidden])");
  await page.goBack();
  await page.waitForSelector("#generator-view:not([hidden])");
  await page.click("#open-settings");
  await page.waitForSelector("#settings-view:not([hidden])");
  await page.focus("#exclude");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#generator-view:not([hidden])");
  await page.click("#open-settings");
  await page.waitForSelector("#settings-view:not([hidden])");

  logStep("feature: length and character types change the password and its entropy");
  await page.fill("#length-number", "12");
  await page.press("#length-number", "Enter");
  assert.equal((await getPassword()).length, 12);
  assert.equal(await page.inputValue("#length-range"), "12");
  assert.equal((await page.textContent("#preview-password")).trim(), await getPassword(), "the preview follows");
  const bitsWithSymbols = await getBits();
  await page.click("label:has(#symbols)");
  assert.match(await getPassword(), /^[A-Za-z0-9]{12}$/);
  assert.ok((await getBits()) < bitsWithSymbols, "fewer characters, less entropy");
  await page.click("label:has(#lowercase)");
  await page.click("label:has(#uppercase)");
  await page.click("label:has(#digits)");
  assert.equal(await getPassword(), "");
  await page.click("#close-settings");
  assert.equal(await page.isVisible("#empty-note"), true, "an empty selection is explained");
  assert.equal(await page.isDisabled("#copy"), true);
  await page.click("#empty-note a");
  await page.click("#reset");
  assert.equal((await getPassword()).length, 20);
  await page.click("#close-settings");
  await page.waitForSelector("#generator-view:not([hidden])");

  logStep("feature: copy puts the password on the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.click("#copy");
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await getPassword());

  logStep("feature: settings survive a reload, the password is never stored");
  await page.click("#open-settings");
  await page.fill("#length-number", "24");
  await page.press("#length-number", "Enter");
  await page.click("label:has(#avoid-look-alikes)");
  await saveScreenshot("screenshot-settings.png");
  await page.click("#close-settings");
  await page.waitForSelector("#generator-view:not([hidden])");
  const before = await getPassword();
  await page.reload();
  assert.equal((await getPassword()).length, 24);
  assert.equal(await page.isChecked("#avoid-look-alikes"), true);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  assert.ok(!stored.includes(before), "the password is not in localStorage");
  mkdirSync(DOCS, { recursive: true });
  await saveScreenshot("screenshot.png");

  logStep("offline: reload from the cache and use the feature");
  await context.setOffline(true);
  await page.reload();
  assert.equal((await getPassword()).length, 24);
  const offlinePassword = await getPassword();
  await page.click("#regenerate");
  assert.notEqual(await getPassword(), offlinePassword);
  await context.setOffline(false);

  logStep("installed: the button shows the version, green when it is the latest");
  await page.evaluate(() => dispatchEvent(new Event("appinstalled")));
  assert.equal((await page.locator("#install .label").textContent()).trim(), `v${appVersion}`);
  await page.click("#install");
  await page.waitForSelector('#install[data-state="latest"] use[href="#i-check"]', { state: "attached" });
  await page.keyboard.press("Escape");

  logStep("phone width: no horizontal scrolling, even for the longest password");
  await page.setViewportSize({ width: 360, height: 740 });
  for (const view of ["settings", "generator"]) {
    await page.click(view === "settings" ? "#open-settings" : "#close-settings");
    await page.waitForSelector(`#${view}-view:not([hidden])`);
    if (view === "settings") {
      await page.fill("#length-number", "128");
      await page.press("#length-number", "Enter");
      assert.equal((await getPassword()).length, 128);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `the ${view} page scrolls sideways on a phone`);
  }
  await page.click("#open-settings");
  await page.fill("#length-number", "20");
  await page.press("#length-number", "Enter");
  await page.click("#close-settings");
  await page.waitForSelector("#generator-view:not([hidden])");
  await saveScreenshot("screenshot-phone.png");
  await page.setViewportSize({ width: 1024, height: 720 });

  logStep("a new version behind a stale CDN arrives, and the page switches to it");
  writeFileSync(manifestPath, realManifest.replace(/"version": "[0-9a-f]+"/, '"version": "feedfeedfeed"'));
  // Like a CDN right after a deploy: the plain URL still gives the old copy; only URLs with a
  // query string (which the CDN has not cached) reach the new file.
  server.override = (path, search) => (path === "/asset-manifest.js" && !search ? realManifest : undefined);
  const reloaded = page.waitForEvent("load", { timeout: 30_000 });
  await page.click("#install"); // opening the dialog looks for a new version
  await reloaded; // nothing is open (isBusy() is false), so it switches by itself
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.click("#install");
  await page.waitForSelector('#install-dialog [data-version-status][data-state="latest"]');
  assert.match(await page.locator("[data-version-current]").textContent(), /build feedfee/);
  assert.equal((await getPassword()).length, 20, "the settings survive the update");
  await page.keyboard.press("Escape");

  logStep("a new version that cannot be downloaded: a message, the current version keeps running");
  writeFileSync(manifestPath, realManifest.replace(/"version": "[0-9a-f]+"/, '"version": "deadbeefdead"'));
  server.override = (path, search) => (path === "/src/main.js" && search === "?v=deadbeefdead" ? null : undefined);
  await page.click("#install");
  await page.waitForSelector('#install-dialog [data-version-status][data-state="outdated"]');
  let reloadedAgain = false;
  page.once("load", () => (reloadedAgain = true));
  await page.click("[data-update-now]");
  await page.waitForSelector(".toast.error", { timeout: 30_000 });
  assert.match(await page.locator(".toast.error").last().textContent(), /could not be downloaded/);
  assert.equal(reloadedAgain, false, "no reload into the same old version");
  assert.equal((await page.textContent("[data-update-now]")).trim(), "Update now");
  assert.match(await page.locator("[data-version-current]").textContent(), /build feedfee/);
  await page.keyboard.press("Escape");

  assert.deepEqual(problems, [], "no errors in the console");
  console.log("\nBrowser test passed. Screenshots in docs/.");
} catch (error) {
  mkdirSync(join(ROOT, "test-output"), { recursive: true });
  await page.screenshot({ path: join(ROOT, "test-output", "failure.png") }).catch(() => {});
  if (problems.length) console.error("Console problems:\n" + problems.join("\n"));
  throw error;
} finally {
  server.override = undefined;
  writeFileSync(manifestPath, realManifest);
  await browser.close();
  server.close();
}
