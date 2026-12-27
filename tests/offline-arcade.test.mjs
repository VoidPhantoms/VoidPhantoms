import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const page = readFileSync(new URL("../arcade-offline.html", import.meta.url), "utf8");
const workerSource = readFileSync(new URL("../offline-arcade-sw.js", import.meta.url), "utf8");
const registerSource = readFileSync(new URL("../offline-arcade-register.js", import.meta.url), "utf8");
const license = readFileSync(new URL("../OFFLINE_ARCADE_LICENSE.txt", import.meta.url), "utf8");

test("offline page is independently branded and contains all four mini-games", () => {
  assert.match(page, /VOIDPHANTOMS/);
  assert.match(page, /NO CONNECTION/);
  assert.match(page, /ARCADE LOCKED/);
  assert.match(page, /const GAMES = \[Runner, Snake, Flappy, Breakout\]/);
  assert.doesNotMatch(page, /St\. Mary's|school website|Ghazipur/i);
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2026 Marktech Studios/);
});

test("offline page is self-contained and its inline game script parses", () => {
  const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  assert.doesNotMatch(scripts[0][1], /\bsrc\s*=/i);
  assert.doesNotMatch(page, /(?:src|href)=[\"']https?:\/\//i);
  assert.doesNotMatch(page, /@import\s+url\(/i);
  assert.doesNotThrow(() => new vm.Script(scripts[0][2]));
});

test("service worker and registration script are valid JavaScript", () => {
  assert.doesNotThrow(() => new vm.Script(workerSource));
  assert.doesNotThrow(() => new vm.Script(registerSource));
  assert.match(registerSource, /navigator\.serviceWorker\.register/);
  assert.match(workerSource, /request\.mode !== "navigate"/);
  assert.match(workerSource, /return await fetch\(request\)/);
});

function makeWorkerHarness() {
  const listeners = new Map();
  const base = "https://voidphantoms.github.io/VoidPhantoms/";
  const cachesByName = new Map([
    ["voidphantoms-offline-arcade-v1", new Map()],
    ["unrelated-cache", new Map()]
  ]);
  let online = true;
  let claimed = false;
  let skippedWaiting = false;

  const caches = {
    async open(name) {
      if (!cachesByName.has(name)) cachesByName.set(name, new Map());
      const store = cachesByName.get(name);
      return {
        async add(request) {
          const pathname = new URL(request.url, base).pathname;
          store.set(pathname, new Response(page, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" }
          }));
        },
        async match(request) {
          const pathname = typeof request === "string"
            ? new URL(request, base).pathname
            : new URL(request.url, base).pathname;
          return store.get(pathname) || null;
        }
      };
    },
    async keys() {
      return [...cachesByName.keys()];
    },
    async delete(name) {
      return cachesByName.delete(name);
    }
  };

  const self = {
    location: new URL(base + "offline-arcade-sw.js"),
    registration: { scope: base },
    clients: { claim: async () => { claimed = true; } },
    addEventListener(type, handler) { listeners.set(type, handler); },
    skipWaiting: async () => { skippedWaiting = true; }
  };

  class WorkerRequest extends Request {
    constructor(input, init) {
      super(new URL(input, base).href, init);
    }
  }

  const workerFetch = async () => {
    if (!online) throw new TypeError("Network unavailable");
    return new Response("portfolio-online", { status: 200 });
  };

  vm.runInNewContext(workerSource, {
    self, caches, Request: WorkerRequest, Response, URL, fetch: workerFetch
  });

  return {
    listeners, cachesByName, base,
    setOnline(value) { online = value; },
    get claimed() { return claimed; },
    get skippedWaiting() { return skippedWaiting; }
  };
}

async function installAndActivate(harness) {
  let installPromise;
  harness.listeners.get("install")({ waitUntil(promise) { installPromise = promise; } });
  await installPromise;

  let activatePromise;
  harness.listeners.get("activate")({ waitUntil(promise) { activatePromise = promise; } });
  await activatePromise;
}

async function navigate(harness, url, requestMode = "navigate") {
  let called = false;
  let responsePromise;
  harness.listeners.get("fetch")({
    request: { method: "GET", mode: requestMode, url },
    respondWith(promise) {
      called = true;
      responsePromise = promise;
    }
  });
  return { called, response: called ? await responsePromise : null };
}

test("install caches the standalone page and activation removes only old arcade caches", async () => {
  const harness = makeWorkerHarness();
  await installAndActivate(harness);
  assert.equal(harness.skippedWaiting, true);
  assert.equal(harness.claimed, true);
  assert.equal(harness.cachesByName.has("voidphantoms-offline-arcade-v2"), true);
  assert.equal(harness.cachesByName.has("voidphantoms-offline-arcade-v1"), false);
  assert.equal(harness.cachesByName.has("unrelated-cache"), true);
});

test("online navigation is passed through without replacing the portfolio", async () => {
  const harness = makeWorkerHarness();
  await installAndActivate(harness);
  const result = await navigate(harness, harness.base);
  assert.equal(result.called, true);
  assert.equal(await result.response.text(), "portfolio-online");
});

test("offline navigation falls back to self-contained page with the correct project base", async () => {
  const harness = makeWorkerHarness();
  await installAndActivate(harness);
  harness.setOnline(false);
  const result = await navigate(harness, harness.base + "games/tic-tac-toe/");
  assert.equal(result.called, true);
  assert.equal(result.response.status, 200);
  assert.match(result.response.headers.get("Content-Security-Policy"), /script-src 'unsafe-inline'/);
  const body = await result.response.text();
  assert.match(body, /content="\/VoidPhantoms\/"/);
  assert.match(body, /VOIDPHANTOMS/);
  assert.match(body, /Runner/);
  assert.match(body, /Breakout/);
});

test("non-navigation requests and cross-origin navigations are not intercepted", async () => {
  const harness = makeWorkerHarness();
  await installAndActivate(harness);
  const asset = await navigate(harness, harness.base + "styles.css", "cors");
  const external = await navigate(harness, "https://example.org/");
  assert.equal(asset.called, false);
  assert.equal(external.called, false);
});
