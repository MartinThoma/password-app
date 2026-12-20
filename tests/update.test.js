import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MANIFEST } from "../scripts/build-manifest.js";
import { compareVersions, describeVersion, parseManifest } from "../src/update.js";
import { VERSION } from "../src/version.js";

test("parseManifest reads app version and build from asset-manifest.js", () => {
  const manifest = parseManifest(readFileSync(MANIFEST, "utf8"));
  assert.equal(manifest.app, VERSION);
  assert.match(manifest.build, /^[0-9a-f]{12}$/);
});

test("parseManifest rejects a page that is not an asset manifest", () => {
  assert.equal(parseManifest("<html>not found</html>"), null);
});

const current = { app: "1.0.0", build: "aaaaaaaaaaaa" };
for (const [id, running, latest, expected] of [
  ["same-build", current, { app: "1.0.0", build: "aaaaaaaaaaaa" }, "latest"],
  ["same-number-other-files", current, { app: "1.0.0", build: "bbbbbbbbbbbb" }, "outdated"],
  ["server-unreachable", current, null, "unknown"],
  ["no-build-known-newer-number", { app: "1.0.0", build: "" }, { app: "1.1.0", build: "bbbbbbbbbbbb" }, "outdated"],
  ["no-build-known-same-number", { app: "1.0.0", build: "" }, { app: "1.0.0", build: "bbbbbbbbbbbb" }, "latest"],
]) {
  test(`compareVersions tells if what runs is what the server has: ${id}`, () => {
    assert.equal(compareVersions(running, latest), expected);
  });
}

test("describeVersion shows the number and the short build", () => {
  assert.equal(describeVersion({ app: "1.2.3", build: "abcdef123456" }), "1.2.3 (build abcdef1)");
  assert.equal(describeVersion({ app: "1.2.3", build: "" }), "1.2.3");
});
