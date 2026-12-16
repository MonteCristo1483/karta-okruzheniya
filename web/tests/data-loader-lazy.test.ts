import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";

// Проверяем ленивую загрузку терминала без браузера: подменяем fetch
// маленькими фикстурами и смотрим, какие URL реально запрашиваются.
const BASE = "/karta-okruzheniya/";
const requests: string[] = [];

const indexRows = [
  [111, 0.1, 0.1, "Тестовая улица, 1", 6, 2000, 0.1, 0.2, 0.3, 0.4],
];

const manifest = {
  v: 1,
  index: { role: "index", path: "data/index.json.gz" },
  districts: [
    { id: 1, name: "Район A", bbox: [0, 0, 1, 1] },
    { id: 2, name: "Район B", bbox: [0, 0, 1, 1] },
  ],
};

const geojson = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: {
        id: 111,
        address: "Тестовая улица, 1",
        year: 2000,
        height: 30,
        index: 6,
        is_home: true,
        breakdown: { v: 2, i: 6, f: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], fl: [] },
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [0.1, 0.1],
            [0.1001, 0.1],
            [0.1001, 0.1001],
            [0.1, 0.1001],
            [0.1, 0.1],
          ],
        ],
      },
    },
  ],
};

const searchIndex = gzipSync(
  Buffer.from(
    JSON.stringify({
      v: 1,
      ids: [111],
      lon: [0.1],
      lat: [0.1],
      addr: ["Тестовая улица, 1"],
    }),
  ),
);

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  requests.push(url);
  if (url === `${BASE}data/districts/manifest.json`) {
    return new Response(JSON.stringify(manifest), { status: 200 });
  }
  if (url === `${BASE}data/districts/1/buildings-index.json`) {
    return new Response(JSON.stringify(indexRows), { status: 200 });
  }
  if (url === `${BASE}data/districts/2/buildings-index.json`) {
    return new Response(JSON.stringify([[222, 0.9, 0.9, "Другая, 2", 5, 1990]]), {
      status: 200,
    });
  }
  if (url === `${BASE}data/districts/1/buildings.geojson`) {
    return new Response(JSON.stringify(geojson), { status: 200 });
  }
  if (url === `${BASE}data/districts/2/buildings.geojson`) {
    return new Response(JSON.stringify({ type: "FeatureCollection", features: [] }), {
      status: 200,
    });
  }
  if (url === `${BASE}data/index.json.gz`) {
    return new Response(searchIndex, { status: 200 });
  }
  return new Response("not found", { status: 404 });
}) as typeof fetch;

test("deep-link ?b=: не грузит index.json.gz и geojson чужих районов", async () => {
  const { BuildingLoadError, loadBuildingDossier } = await import(
    "../app/check/data-loader"
  );
  const dossier = await loadBuildingDossier(111);
  assert.equal(dossier.building.id, 111);
  assert.equal(dossier.districtName, "Район A");
  assert.equal(
    requests.filter((url) => url.endsWith("/data/index.json.gz")).length,
    0,
  );
  // report-payload 404 → честный fallback на geojson (по одному запросу).
  assert.deepEqual(
    requests.filter((url) => url.includes("/data/report/1/")),
    [`${BASE}data/report/1/buildings.json.gz`],
  );
  const geojsonRequests = requests.filter((url) => /\/buildings\.geojson$/.test(url));
  assert.deepEqual(geojsonRequests, [`${BASE}data/districts/1/buildings.geojson`]);

  await assert.rejects(
    loadBuildingDossier(999),
    (error: unknown) =>
      error instanceof BuildingLoadError && error.kind === "not-found",
  );
  const after = requests.filter((url) => /\/buildings\.geojson$/.test(url));
  assert.deepEqual(after, [`${BASE}data/districts/1/buildings.geojson`]);
  assert.equal(
    requests.filter((url) => url.endsWith("/data/index.json.gz")).length,
    0,
  );
});

test("поиск: индекс грузится один раз и без параллельных дублей", async () => {
  const { loadSearchEntries } = await import("../app/check/data-loader");
  const before = requests.filter((url) => url.endsWith("/data/index.json.gz")).length;
  const [a, b] = await Promise.all([loadSearchEntries(), loadSearchEntries()]);
  assert.equal(a.length, 1);
  assert.equal(a[0].address, "Тестовая улица, 1");
  assert.equal(b.length, 1);
  const after = requests.filter((url) => url.endsWith("/data/index.json.gz")).length;
  assert.equal(after - before, 1);
});
