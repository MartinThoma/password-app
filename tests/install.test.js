import assert from "node:assert/strict";
import { test } from "node:test";
import { detectPlatform, getButtonAppearance, getInstallSteps } from "../src/install.js";

for (const [id, userAgent, touchPoints, platform] of [
  ["iphone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", 5, "ios"],
  ["ipad-reports-mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", 5, "ios"],
  ["mac-safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", 0, "mac-safari"],
  ["mac-chrome", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", 0, "chromium"],
  ["windows-edge", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0", 0, "chromium"],
  ["linux-firefox", "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", 0, "firefox"],
  ["android-firefox", "Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0", 5, "firefox-android"],
  ["android-chrome", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", 5, "chromium"],
]) {
  test(`detectPlatform picks the install steps for the browser: ${id}`, () => {
    assert.equal(detectPlatform(userAgent, touchPoints), platform);
    assert.ok(getInstallSteps(platform).length > 20);
  });
}

const current = { app: "1.2.3", build: "abcdef0123456" };
for (const [id, installed, result, updating, label, icon, state] of [
  ["not-installed-latest", false, "latest", false, "Install", "i-install", "plain"],
  ["not-installed-outdated", false, "outdated", false, "Update", "i-install", "update"],
  ["not-installed-updating", false, "outdated", true, "Updating…", "i-install", "update"],
  ["installed-latest", true, "latest", false, "v1.2.3", "i-check", "latest"],
  ["installed-outdated", true, "outdated", false, "v1.2.3", "i-update", "outdated"],
  ["installed-updating", true, "outdated", true, "Updating…", "i-update", "outdated"],
  ["installed-checking", true, "checking", false, "v1.2.3", "i-install", "plain"],
  ["installed-unknown", true, "unknown", false, "v1.2.3", "i-install", "plain"],
]) {
  test(`the install button shows version and update state: ${id}`, () => {
    const appearance = getButtonAppearance({ installed, result, updating, current });
    assert.deepEqual([appearance.label, appearance.icon, appearance.state], [label, icon, state]);
  });
}
