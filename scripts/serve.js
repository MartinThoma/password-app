// Minimal static server for development and the browser test. Serves only the files the app
// needs (never .git/, node_modules/, scripts/ …), also when it listens on the local network.
// Rewrites asset-manifest.js on start and whenever an app file changes, so the service worker
// picks up edits the same way it picks up a deploy.
//
// Usage: node scripts/serve.js                 http://localhost:8000/ on this computer only
//        HOST=0.0.0.0 node scripts/serve.js    also reachable from the local network (`make run`)
//        PORT=8080 node scripts/serve.js       another port

import { createReadStream, existsSync, readFileSync, statSync, watch } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, writeManifest } from "./build-manifest.js";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

// URL paths that may be served; everything else is 404.
const PUBLIC_FILES = new Set(["/index.html", "/manifest.webmanifest", "/sw.js", "/asset-manifest.js"]);
const PUBLIC_DIRS = ["/icons/", "/src/", "/vendor/"];

function isPublic(path) {
  if (path.split("/").some((part) => part.startsWith("."))) return false;
  return PUBLIC_FILES.has(path) || PUBLIC_DIRS.some((dir) => path.startsWith(dir));
}

function sendText(response, status, type, body) {
  response.writeHead(status, { "content-type": type, "cache-control": "no-cache" }).end(body);
}

/**
 * Starts the server. For the browser test, `server.override(path, search)` may return (or resolve
 * to) the text to send instead of the file, e.g. to act like a CDN that still has an old copy,
 * or null for "404 Not found".
 */
export function startServer(port = 0, host = "127.0.0.1") {
  const server = createServer(async (request, response) => {
    let path;
    let search;
    try {
      const url = new URL(request.url, "http://localhost");
      path = normalize(decodeURIComponent(url.pathname));
      search = url.search;
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (path === "/") path = "/index.html";
    const override = await server.override?.(path, search);
    if (override === null) return sendText(response, 404, "text/plain", "Not found");
    if (override !== undefined) {
      return sendText(response, 200, TYPES[extname(path)] ?? "application/octet-stream", override);
    }
    const file = join(ROOT, path);
    try {
      if (!isPublic(path) || !statSync(file).isFile()) throw new Error("not public");
    } catch {
      return sendText(response, 404, "text/plain", "Not found");
    }
    response.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": "no-cache",
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

/** IPv4 addresses of this computer in the local network. */
function getLanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net && net.family === "IPv4" && !net.internal)
    .map((net) => net.address);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 8000);
  const title = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8")).name;
  writeManifest();
  let timer;
  const rewriteSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(writeManifest, 150);
  };
  for (const dir of ["src", "icons", "vendor"]) {
    if (existsSync(join(ROOT, dir))) watch(join(ROOT, dir), { recursive: true }, rewriteSoon);
  }
  watch(join(ROOT, "index.html"), rewriteSoon);
  watch(join(ROOT, "manifest.webmanifest"), rewriteSoon);

  let server;
  try {
    server = await startServer(port, host);
  } catch (error) {
    console.error(error.code === "EADDRINUSE" ? `Port ${port} is in use. Try: make run PORT=8080` : error.message);
    process.exit(1);
  }
  const actual = server.address().port;
  console.log(`${title} is running (Ctrl+C to stop):\n`);
  console.log(`  This computer:  http://localhost:${actual}/`);
  if (host === "0.0.0.0" || host === "::") {
    for (const address of getLanAddresses()) console.log(`  Local network:  http://${address}:${actual}/`);
    console.log(
      `\n  On other devices the app works, but offline mode and installing need HTTPS\n` +
        `  (browsers allow service workers only on https:// and on localhost).`,
    );
  }
}
