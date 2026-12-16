// Service Worker «Карта окружения».
// Навигации (HTML) и данные (data/*) —
// network-first: после деплоя пользователь сразу видит новую версию и
// свежие данные, офлайн — из кэша. Хэшированные чанки —
// stale-while-revalidate: открываются мгновенно и при сети, и из кэша.
const CACHE_NAME = "karta-okruzheniya-v15";
const BASE = "/karta-okruzheniya";
const OFFLINE_URL = BASE + "/offline.html";

// Стабильные файлы, кэшируемые при установке. JS/CSS-чанки hashed —
// их подхватывает runtime-стратегия ниже.
const PRECACHE = [
  BASE + "/",
  BASE + "/index.html",
  BASE + "/manifest.json",
  BASE + "/icon.svg",
  BASE + "/icon-192.png",
  BASE + "/icon-512.png",
  BASE + "/apple-touch-icon.png",
  BASE + "/offline.html",
  BASE + "/maplibre-gl-worker.mjs",
];

const OFFLINE_HTML_FALLBACK =
  '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Нет сети — Карта окружения</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#e9eff5;color:#1f2937"><main style="max-width:360px;padding:0 24px;text-align:center"><h1 style="font-size:20px">Нет подключения к сети</h1><p style="font-size:14px;color:#4b5563">Карта и новые данные требуют интернета — офлайн-карты нет.</p><p><a href="/karta-okruzheniya/" style="color:#059669;font-weight:700">Открыть сохранённый терминал</a></p></main></body></html>';

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        // По одному: один недоступный файл не должен ронять весь install.
        Promise.allSettled(PRECACHE.map((url) => cache.add(url))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Как обрабатывать офлайн-навигацию:
// - "offline": карта без ?view=report и /r/ — только честный офлайн-экран
//   (кэшированную оболочку карты не подсовываем: офлайн-карты нет);
// - "report": сохранённый отчёт (?building=&view=report) — только точное
//   попадание в кэш по полному URL с query, иначе офлайн-экран;
// - "saved": терминал и остальные страницы — сохранённая копия из кэша.
function offlineMode(url) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === BASE + "/map") {
    const building = url.searchParams.get("building");
    const view = url.searchParams.get("view");
    return view === "report" && building ? "report" : "offline";
  }
  if (path === BASE + "/r" || path.startsWith(BASE + "/r/")) {
    return "offline";
  }
  return "saved";
}

async function offlineFallback(cache) {
  const cached = await cache.match(OFFLINE_URL);
  const html = cached ? await cached.text() : OFFLINE_HTML_FALLBACK;
  // 200, а не 503: это полноценная страница-фолбэк, и браузер не пишет
  // ложную ошибку ресурса в консоль при переходе офлайн.
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function navigationOffline(request, cache) {
  const url = new URL(request.url);
  const mode = offlineMode(url);
  if (mode === "report") {
    const exact = await cache.match(request);
    if (exact) return exact;
    return offlineFallback(cache);
  }
  if (mode === "saved") {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path === BASE || path === BASE + "/index.html") {
      const shell =
        (await cache.match(BASE + "/index.html")) ||
        (await cache.match(BASE + "/"));
      if (shell) return shell;
    }
  }
  return offlineFallback(cache);
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const fetched = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || fetched;
}

// HTML и данные — сначала сеть: деплой виден сразу. Офлайн — кэш (PWA).
// bypassHttpCache: обход HTTP-кэша браузера — GitHub Pages отдаёт свежие
// файлы по старым URL с max-age, без no-store SW упаковал бы устаревший
// ответ в свой кэш (поймали на geojson после деплоя M8).
async function networkFirst(request, bypassHttpCache) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(
      bypassHttpCache ? new Request(request, { cache: "no-store" }) : request,
    );
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    if (request.mode === "navigate") {
      return navigationOffline(request, cache);
    }
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // PMTiles — мимо service worker. MapLibre тянет тайлы Range-запросами,
  // ответ 206 нельзя положить в Cache API (cache.put бросает исключение),
  // а после деплоя клиент должен видеть свежий файл. Пусть идёт напрямую.
  if (url.pathname.endsWith(".pmtiles")) return;
  // Данные — тоже network-first: файл по тому же URL перезаписывается
  // при деплое, stale-first отдавал старые данные до следующего захода.
  // Это же покрывает report-payload (data/report/...): файлы меньше geojson.
  const isData = url.pathname.startsWith(BASE + "/data/");
  event.respondWith(
    event.request.mode === "navigate" || isData
      ? networkFirst(event.request, true)
      : staleWhileRevalidate(event.request),
  );
});
