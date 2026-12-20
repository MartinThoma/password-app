// The app's PWA plumbing (PWA standards TEST-01). Generic: copy unchanged into every app.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MANIFEST, ROOT, buildManifest } from "../scripts/build-manifest.js";
import { checkApp, listLocalReferences } from "../scripts/check-pwa.mjs";

const readText = (path) => readFileSync(join(ROOT, path), "utf8");

test("asset-manifest.js is up to date (run `make manifest`)", () => {
  assert.equal(readFileSync(MANIFEST, "utf8"), buildManifest());
});

test("the offline cache contains everything index.html loads", () => {
  const manifest = readFileSync(MANIFEST, "utf8");
  for (const ref of listLocalReferences(readText("index.html"))) {
    assert.ok(existsSync(join(ROOT, ref)), `${ref} is referenced by index.html but missing`);
    assert.ok(manifest.includes(`"./${ref}"`), `${ref} is missing from asset-manifest.js`);
  }
});

test("the offline cache contains every module the app imports", () => {
  const manifest = readFileSync(MANIFEST, "utf8");
  for (const url of manifest.match(/"\.\/src\/[^"]+\.js"/g)) {
    const source = readText(JSON.parse(url));
    for (const [, path] of source.matchAll(/from "\.\/([^"]+)"/g)) {
      assert.ok(manifest.includes(`"./src/${path}"`), `${JSON.parse(url)} imports ./${path}, which is not cached`);
    }
  }
});

test("the version shown in the app is the one in package.json, and its name the manifest's", async () => {
  const { APP_NAME, VERSION } = await import("../src/version.js");
  assert.equal(VERSION, JSON.parse(readText("package.json")).version);
  assert.equal(APP_NAME, JSON.parse(readText("manifest.webmanifest")).name);
});

test("the app passes every MUST rule of the PWA standards checker", async () => {
  const failed = (await checkApp(ROOT)).filter((result) => result.level === "MUST" && !result.ok && !result.skipped);
  assert.deepEqual(failed.map((result) => `${result.id} ${result.message}`), []);
});
