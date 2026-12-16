import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";

const BASE = "/karta-okruzheniya";
const ORIGIN = "https://example.test";
const PUBLIC_DIR = resolve(process.cwd(), "public");

type ManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
};

function readPngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  assert.equal(
    bytes.subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
    `${file}: не PNG`,
  );
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test("PWA: manifest содержит PNG 192/512, maskable и apple-touch-icon нужных размеров", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(PUBLIC_DIR, "manifest.json"), "utf8"),
  ) as { icons: ManifestIcon[] };
  const pngIcons = manifest.icons.filter((icon) => icon.type === "image/png");
  assert.ok(pngIcons.length >= 4, "ожидаются PNG any + maskable");

  const expected: Array<[string, string]> = [
    ["192x192", "any"],
    ["512x512", "any"],
    ["192x192", "maskable"],
    ["512x512", "maskable"],
  ];
  for (const [sizes, purpose] of expected) {
    const icon = pngIcons.find(
      (item) => item.sizes === sizes && (item.purpose ?? "any") === purpose,
    );
    assert.ok(icon, `нет PNG ${sizes} purpose=${purpose}`);
    assert.ok(icon.src.startsWith(BASE + "/"), `${icon.src}: нужен basePath`);
    const file = resolve(PUBLIC_DIR, icon.src.slice(BASE.length + 1));
    assert.ok(existsSync(file), `${icon.src}: файла нет`);
    const [w, h] = sizes.split("x").map(Number);
    assert.deepEqual(readPngSize(file), { width: w, height: h }, icon.src);
  }

  const appleFile = resolve(PUBLIC_DIR, "apple-touch-icon.png");
  assert.ok(existsSync(appleFile), "нет apple-touch-icon.png");
  assert.deepEqual(readPngSize(appleFile), { width: 180, height: 180 });

  const layout = readFileSync(resolve(process.cwd(), "app/layout.tsx"), "utf8");
  assert.match(layout, /apple-touch-icon\.png/);
  assert.match(layout, /180x180/);
  assert.match(layout, /icon-192\.png/);
  assert.match(layout, /icon-512\.png/);
  assert.match(layout, /serviceWorker\.register\("\/karta-okruzheniya\/sw\.js"\)/);
});

test("PWA: офлайн-страница честная — без обещания офлайн-карты", () => {
  const offline = readFileSync(resolve(PUBLIC_DIR, "offline.html"), "utf8");
  assert.match(offline, /data-testid="offline-fallback"/);
  assert.match(offline, /Нет подключения к сети/);
  assert.match(offline, /офлайн-карты нет/i);
  assert.match(offline, /href="\/karta-okruzheniya\/"/);
  assert.match(offline, /© OpenStreetMap contributors/);
  assert.match(offline, /openstreetmap\.org\/copyright/);
  assert.doesNotMatch(offline, /карта (доступна|работает) офлайн/i);
});

// Мини-эмуляция окружения Service Worker: реальный public/sw.js исполняется в vm,
// сеть выключена, кэш — в памяти. Проверяем route-aware офлайн-фолбэк.
class FakeResponse {
  body: string;
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  constructor(
    body = "",
    init: { status?: number; headers?: Record<string, string> } = {},
  ) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = init.headers ?? {};
  }
  clone() {
    return new FakeResponse(this.body, {
      status: this.status,
      headers: { ...this.headers },
    });
  }
  async text() {
    return this.body;
  }
}

type FakeRequestInput = string | { url: string; method?: string; mode?: string };

class FakeRequest {
  url: string;
  method: string;
  mode: string;
  cache?: string;
  constructor(
    input: FakeRequestInput,
    init: { method?: string; mode?: string; cache?: string } = {},
  ) {
    if (typeof input === "string") {
      this.url = input;
      this.method = init.method ?? "GET";
      this.mode = init.mode ?? "cors";
    } else {
      this.url = input.url;
      this.method = init.method ?? input.method ?? "GET";
      this.mode = init.mode ?? input.mode ?? "cors";
    }
    this.cache = init.cache;
  }
}

async function createSw() {
  const cachesStore = new Map<string, Map<string, FakeResponse>>();
  const absolute = (raw: string) => new URL(raw, ORIGIN).href;

  const cachesMock = {
    async open(name: string) {
      if (!cachesStore.has(name)) cachesStore.set(name, new Map());
      const entries = cachesStore.get(name)!;
      return {
        async add(url: string) {
          const path = new URL(url, ORIGIN).pathname;
          const relative = path.startsWith(BASE + "/")
            ? path.slice(BASE.length + 1)
            : "";
          const file = relative ? resolve(PUBLIC_DIR, relative) : "";
          const body =
            file && existsSync(file)
              ? readFileSync(file, "utf8")
              : `<html>precached:${path}</html>`;
          entries.set(absolute(url), new FakeResponse(body));
        },
        async put(
          request: string | { url: string },
          response: FakeResponse,
        ) {
          const key =
            typeof request === "string" ? absolute(request) : request.url;
          entries.set(key, response.clone());
        },
        async match(
          request: string | { url: string },
          options: { ignoreSearch?: boolean } = {},
        ) {
          const raw =
            typeof request === "string" ? request : request.url;
          const target = new URL(raw, ORIGIN);
          if (options.ignoreSearch) {
            const key = target.origin + target.pathname;
            for (const [url, response] of entries) {
              const candidate = new URL(url);
              if (candidate.origin + candidate.pathname === key) {
                return response.clone();
              }
            }
            return undefined;
          }
          return entries.get(target.href)?.clone();
        },
        async delete() {
          return true;
        },
      };
    },
    async keys() {
      return [...cachesStore.keys()];
    },
    async delete(name: string) {
      return cachesStore.delete(name);
    },
  };

  const listeners: Record<string, (event: unknown) => void> = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener(type: string, fn: (event: unknown) => void) {
      listeners[type] = fn;
    },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };

  const offlineFetch = async (): Promise<never> => {
    throw new TypeError("offline");
  };

  const sandbox = {
    self,
    caches: cachesMock,
    fetch: offlineFetch,
    Response: FakeResponse,
    Request: FakeRequest,
    URL,
    Promise,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    readFileSync(resolve(PUBLIC_DIR, "sw.js"), "utf8"),
    sandbox,
  );

  let installDone: Promise<unknown> | undefined;
  listeners.install({
    waitUntil(promise: Promise<unknown>) {
      installDone = promise;
    },
  });
  await installDone;
  const cacheName = [...cachesStore.keys()][0];
  const entries = cachesStore.get(cacheName)!;

  async function navigate(pathAndQuery: string): Promise<FakeResponse> {
    const request = new FakeRequest(ORIGIN + pathAndQuery, {
      mode: "navigate",
    });
    let response: Promise<FakeResponse> | undefined;
    listeners.fetch({
      request,
      respondWith(promise: Promise<FakeResponse>) {
        response = promise;
      },
    });
    assert.ok(response, "SW не перехватил навигацию");
    return response;
  }

  return {
    entries,
    navigate,
    seed(pathAndQuery: string, html: string) {
      entries.set(absolute(pathAndQuery), new FakeResponse(html));
    },
  };
}

test("SW офлайн: /map/ и /r/ — честный офлайн-экран, не терминал", async () => {
  const sw = await createSw();
  sw.seed(BASE + "/map/", "<html>cached-map-shell</html>");
  sw.seed(BASE + "/r/", "<html>cached-share-shell</html>");

  for (const url of [
    BASE + "/map/",
    BASE + "/map/?building=1180386050",
    BASE + "/r/?b=1180386050",
  ]) {
    const response = await sw.navigate(url);
    assert.equal(response.status, 200, url);
    assert.match(response.body, /data-testid="offline-fallback"/, url);
    assert.match(response.body, /Нет подключения к сети/, url);
    assert.doesNotMatch(response.body, /precached|saved|cached-map|cached-share/, url);
  }
});

test("SW офлайн: сохранённый терминал и отчёт открываются, несохранённый отчёт — фолбэк", async () => {
  const sw = await createSw();

  const terminal = await sw.navigate(BASE + "/");
  assert.equal(terminal.status, 200);
  assert.match(terminal.body, /precached:\/karta-okruzheniya\//);
  assert.doesNotMatch(terminal.body, /offline-fallback/);

  const reportUrl = BASE + "/map/?building=1180386050&view=report";
  const notSaved = await sw.navigate(reportUrl);
  assert.equal(notSaved.status, 200);
  assert.match(notSaved.body, /data-testid="offline-fallback"/);

  sw.seed(reportUrl, "<html>saved-report</html>");
  const saved = await sw.navigate(reportUrl);
  assert.equal(saved.status, 200);
  assert.equal(saved.body, "<html>saved-report</html>");

  // Терминал (?b=) остаётся доступным из сохранённой оболочки.
  const legacyLink = await sw.navigate(BASE + "/?b=1180386050");
  assert.equal(legacyLink.status, 200);
  assert.match(legacyLink.body, /precached:\/karta-okruzheniya\//);
});
