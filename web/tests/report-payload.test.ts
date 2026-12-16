import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import {
  decodeBreakdown,
  decodeReportBreakdownPayload,
  decodeReportBuildingsPayload,
} from "../app/check/report-payload";

// --- Декодер: обратное преобразование без потерь -------------------------

const encodedBreakdown = {
  b: 5,
  i: 5.8,
  vr: 2,
  bn: { parks: { bo: 0.667, mn: 7.6, d: 638, ml: 0.667 } },
  pn: { road: { cl: "secondary", w: 0.55, pe: -0.694, d: 99.1 } },
  v2: {
    i: 5.8,
    fl: ["home:not_classified"],
    f: {
      transport: {
        sg: "penalty",
        cl: "secondary",
        v: 0.176,
        st: "ok",
        w: 27,
        r: 100,
        d: 53.281,
        c: -0.475,
        rs: "близко",
        us: false,
        sk: "transport",
        wd: 225,
        bd: 45,
      },
      industry: {
        n: null,
        sg: "penalty",
        v: 0,
        st: "known_zero",
        w: 18,
        d: null,
        c: 0,
        hc: null,
        sh: 0,
      },
      access: {
        sg: "bonus",
        ty: {
          metro: { w: 0.3, r: 1000, cp: 0, d: 1985.3 },
          school: { w: 0.2, r: 500, cp: 0.4777, d: 261.2 },
        },
        v: 0.4801,
        st: "ok",
        w: 18,
        ms: [],
        c: 0.864,
      },
      green: { sg: "bonus", v: 0, st: "known_zero", w: 13.5, d: null, c: 0 },
      home: {
        rl: "fallback_known",
        sg: "bonus",
        y: 1973,
        v: 0.5,
        st: "ok",
        w: 9,
        mt: null,
        c: 0.45,
      },
      density: {
        sg: "penalty",
        v: 0.1773,
        st: "ok",
        w: 4.5,
        c: -0.08,
        dn: 15320.4,
      },
      wind: {
        rw: 0,
        sg: "penalty",
        v: 0,
        se: null,
        st: "known_zero",
        w: 10,
        so: 0,
        nm: 0.094001,
        c: 0,
      },
    },
  },
  custom_extra: { keep_me: [1, null, "да"] },
};

const decodedBreakdown = {
  base: 5,
  index: 5.8,
  version: 2,
  bonuses: { parks: { bonus: 0.667, minutes: 7.6, distance_m: 638, multiplier: 0.667 } },
  penalties: {
    road: { class: "secondary", weight: 0.55, penalty: -0.694, distance_m: 99.1 },
  },
  v2: {
    index: 5.8,
    flags: ["home:not_classified"],
    factors: {
      transport: {
        sign: "penalty",
        class: "secondary",
        value: 0.176,
        status: "ok",
        weight: 27,
        radius_m: 100,
        distance_m: 53.281,
        contribution: -0.475,
        reason: "близко",
        unknown_status: false,
        strongest: "transport",
        wind_from_deg: 225,
        bearing_from_source_deg: 45,
      },
      industry: {
        name: null,
        sign: "penalty",
        value: 0,
        status: "known_zero",
        weight: 18,
        distance_m: null,
        contribution: 0,
        hazard_class: null,
        share: 0,
      },
      access: {
        sign: "bonus",
        types: {
          metro: { weight: 0.3, radius_m: 1000, component: 0, distance_m: 1985.3 },
          school: { weight: 0.2, radius_m: 500, component: 0.4777, distance_m: 261.2 },
        },
        value: 0.4801,
        status: "ok",
        weight: 18,
        missing: [],
        contribution: 0.864,
      },
      green: {
        sign: "bonus",
        value: 0,
        status: "known_zero",
        weight: 13.5,
        distance_m: null,
        contribution: 0,
      },
      home: {
        rule: "fallback_known",
        sign: "bonus",
        year: 1973,
        value: 0.5,
        status: "ok",
        weight: 9,
        material: null,
        contribution: 0.45,
      },
      density: {
        sign: "penalty",
        value: 0.1773,
        status: "ok",
        weight: 4.5,
        contribution: -0.08,
        density_m2_per_ha: 15320.4,
      },
      wind: {
        raw: 0,
        sign: "penalty",
        value: 0,
        sector: null,
        status: "known_zero",
        weight: 10,
        sources: 0,
        normalizer: 0.094001,
        contribution: 0,
      },
    },
  },
  custom_extra: { keep_me: [1, null, "да"] },
};

test("декодер breakdown: все алиасы разворачиваются и ничего не теряется", () => {
  assert.deepEqual(decodeBreakdown(encodedBreakdown), decodedBreakdown);
  // Пустой, null и примитивы не меняются.
  assert.equal(decodeBreakdown(null), null);
  assert.deepEqual(decodeBreakdown({}), {});
  assert.deepEqual(decodeBreakdown({ ms: [] }), { missing: [] });
});

const polygonCoords = [
  [
    [0.1, 0.1],
    [0.1001, 0.1],
    [0.1001, 0.1001],
    [0.1, 0.1],
  ],
];
const multiPolygonCoords = [
  [
    [
      [0.2, 0.2],
      [0.2001, 0.2],
      [0.2001, 0.2001],
      [0.2, 0.2],
    ],
  ],
  [
    [
      [0.3, 0.3],
      [0.3001, 0.3],
      [0.3001, 0.3001],
      [0.3, 0.3],
    ],
  ],
];

test("декодер buildings: Polygon/MultiPolygon и properties как в geojson", () => {
  const features = decodeReportBuildingsPayload(
    {
      v: 1,
      district: 10,
      buildings: [
        [161, "Дом 1", 1973, "gis_building_year", 30.5, 1, 5.8, [0, polygonCoords]],
        [162, null, null, null, null, 0, null, [1, multiPolygonCoords]],
      ],
    },
    10,
  );
  assert.deepEqual(features, [
    {
      properties: {
        id: 161,
        index: 5.8,
        address: "Дом 1",
        year: 1973,
        year_source: "gis_building_year",
        height: 30.5,
        is_home: true,
      },
      geometry: { type: "Polygon", coordinates: polygonCoords },
    },
    {
      properties: {
        id: 162,
        index: null,
        address: null,
        year: null,
        year_source: null,
        height: null,
        is_home: false,
      },
      geometry: { type: "MultiPolygon", coordinates: multiPolygonCoords },
    },
  ]);
});

test("декодер отклоняет невалидный payload", () => {
  assert.throws(() => decodeReportBuildingsPayload(null, 10));
  assert.throws(() => decodeReportBuildingsPayload({ v: 2, district: 10, buildings: [] }, 10));
  assert.throws(() => decodeReportBuildingsPayload({ v: 1, district: 11, buildings: [] }, 10));
  assert.throws(() => decodeReportBuildingsPayload({ v: 1, district: 10, buildings: {} }, 10));
  assert.throws(() =>
    decodeReportBuildingsPayload({ v: 1, district: 10, buildings: [[161]] }, 10),
  );
  assert.throws(() =>
    decodeReportBuildingsPayload(
      { v: 1, district: 10, buildings: [["161", null, null, null, null, 0, null, [0, []]]] },
      10,
    ),
  );
  assert.throws(() =>
    decodeReportBuildingsPayload(
      { v: 1, district: 10, buildings: [[161, null, null, null, null, 2, null, [0, []]]] },
      10,
    ),
  );
  assert.throws(() =>
    decodeReportBuildingsPayload(
      { v: 1, district: 10, buildings: [[161, null, null, null, null, 0, null, [2, []]]] },
      10,
    ),
  );
  assert.throws(() =>
    decodeReportBuildingsPayload(
      { v: 1, district: 10, buildings: [[161, null, null, null, null, 0, null, [0, "x"]]] },
      10,
    ),
  );

  assert.throws(() => decodeReportBreakdownPayload({ v: 2, rows: {} }, 1));
  assert.throws(() => decodeReportBreakdownPayload({ v: 1, rows: [] }, 1));
  assert.throws(() => decodeReportBreakdownPayload({ v: 1, rows: { abc: {} } }, 1));
  assert.throws(() => decodeReportBreakdownPayload({ v: 1, rows: { "161": {} } }, 0));
});

// --- Загрузчик: payload вместо geojson и fallback --------------------------

const BASE = "/karta-okruzheniya/";
const requests: string[] = [];

const manifest = {
  v: 1,
  index: { role: "index", path: "data/index.json.gz" },
  districts: [
    { id: 10, name: "Район R", bbox: [0, 0, 1, 1] },
    { id: 11, name: "Район G", bbox: [0, 0, 1, 1] },
    { id: 12, name: "Район B", bbox: [0, 0, 1, 1] },
    { id: 13, name: "Район S", bbox: [0, 0, 1, 1] },
    { id: 14, name: "Район I", bbox: [0, 0, 1, 1] },
    { id: 15, name: "Район D", bbox: [0, 0, 1, 1] },
  ],
};

const indexRowsByDistrict: Record<number, unknown[]> = {
  10: [
    [161, 0.1, 0.1, "Тестовая улица, 1", 5.8, 1973, 0.1, 0.2, 0.3, 0.4],
    [162, 0.3, 0.3, "Промышленная, 2", null, null],
  ],
  11: [[177, 0.5, 0.5, "Улица Б, 1", 5, 1990]],
  12: [[193, 0.5, 0.5, "Улица В, 1", 5, 1990]],
  13: [[209, 0.5, 0.5, "Улица Г, 1", 5, 1990]],
  14: [[225, 0.5, 0.5, "Улица Д, 1", 5, 1990]],
  15: [[241, 0.5, 0.5, "Улица Е, 1", 5, 1990]],
};

const reportBuildings10 = {
  v: 1,
  district: 10,
  buildings: [
    [161, "Тестовая улица, 1", 1973, "gis_building_year", 30, 1, 5.8, [1, multiPolygonCoords]],
    [162, "Промышленная, 2", null, null, null, 0, null, [0, polygonCoords]],
  ],
};

const reportShard10 = { v: 1, rows: { "161": encodedBreakdown } };

function sourceBreakdown(id: number) {
  return {
    v2: {
      flags: [],
      index: 5.5,
      factors: {
        transport: { value: 0.5, status: "ok", distance_m: 100, class: "primary", weight: 27, contribution: -0.2 },
        industry: { value: 0, status: "known_zero", distance_m: null, weight: 18, contribution: 0 },
        access: { value: 0.5, status: "ok", weight: 18, contribution: 0.9 },
        green: { value: 0.5, status: "ok", weight: 13.5, contribution: 0.67 },
        home: { value: 0.5, status: "ok", year: 1990, rule: "brick_monolith_1990", weight: 9, contribution: 0.45 },
        density: { value: 0.5, status: "ok", density_m2_per_ha: 15000, weight: 4.5, contribution: -0.2 },
        wind: { value: 0.5, status: "ok", weight: 10, contribution: -0.1 },
      },
    },
    base: 5,
    index: 5.5,
    version: 2,
    bonuses: { parks: { bonus: 0.667, minutes: 7.6, distance_m: 638, multiplier: 0.667 } },
    penalties: { road: { class: "primary", weight: 0.55, penalty: -0.5, distance_m: 100 } },
    marker: id,
  };
}

function geoFeature(id: number, address: string) {
  return {
    type: "Feature",
    properties: {
      id,
      index: 5.5,
      address,
      year: 1990,
      year_source: "gis_building_year",
      height: 25,
      is_home: true,
      breakdown: sourceBreakdown(id),
    },
    geometry: { type: "Polygon", coordinates: polygonCoords },
  };
}

function geojson(id: number, features: unknown[]) {
  return { type: "FeatureCollection", features };
}

function gz(value: unknown) {
  return new Response(gzipSync(Buffer.from(JSON.stringify(value))), { status: 200 });
}

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  requests.push(url);
  if (url === `${BASE}data/districts/manifest.json`) {
    return new Response(JSON.stringify(manifest), { status: 200 });
  }
  const indexMatch = /data\/districts\/(\d+)\/buildings-index\.json$/.exec(url);
  if (indexMatch) {
    const districtId = Number(indexMatch[1]);
    return new Response(JSON.stringify(indexRowsByDistrict[districtId] ?? []), { status: 200 });
  }
  // District 10: валидный payload (шард 1 для 161).
  if (url === `${BASE}data/report/10/buildings.json.gz`) return gz(reportBuildings10);
  if (url === `${BASE}data/report/10/breakdown/1.json.gz`) return gz(reportShard10);
  // District 11: payload 404 → fallback geojson.
  if (url === `${BASE}data/districts/11/buildings.geojson`) {
    return new Response(
      JSON.stringify(geojson(11, [geoFeature(177, "Улица Б, 1")])),
      { status: 200 },
    );
  }
  // District 12: невалидный buildings.json.gz → fallback geojson.
  if (url === `${BASE}data/report/12/buildings.json.gz`) {
    return gz({ v: 2, district: 12, buildings: [] });
  }
  if (url === `${BASE}data/districts/12/buildings.geojson`) {
    return new Response(
      JSON.stringify(geojson(12, [geoFeature(193, "Улица В, 1")])),
      { status: 200 },
    );
  }
  // District 13: payload валиден, но шард 1 отсутствует → fallback geojson.
  if (url === `${BASE}data/report/13/buildings.json.gz`) {
    return gz({
      v: 1,
      district: 13,
      buildings: [
        [209, "Улица Г, 1", 1990, "gis_building_year", 25, 1, 5.5, [0, polygonCoords]],
      ],
    });
  }
  if (url === `${BASE}data/districts/13/buildings.geojson`) {
    return new Response(
      JSON.stringify(geojson(13, [geoFeature(209, "Улица Г, 1")])),
      { status: 200 },
    );
  }
  // District 14: payload валиден, но шард невалиден → fallback geojson.
  if (url === `${BASE}data/report/14/buildings.json.gz`) {
    return gz({
      v: 1,
      district: 14,
      buildings: [
        [225, "Улица Д, 1", 1990, "gis_building_year", 25, 1, 5.5, [0, polygonCoords]],
      ],
    });
  }
  if (url === `${BASE}data/report/14/breakdown/1.json.gz`) {
    return gz({ v: 2, rows: {} });
  }
  if (url === `${BASE}data/districts/14/buildings.geojson`) {
    return new Response(
      JSON.stringify(geojson(14, [geoFeature(225, "Улица Д, 1")])),
      { status: 200 },
    );
  }
  // District 15: payload 404; две параллельные загрузки не дублируют запросы.
  if (url === `${BASE}data/districts/15/buildings.geojson`) {
    return new Response(
      JSON.stringify(geojson(15, [geoFeature(241, "Улица Е, 1")])),
      { status: 200 },
    );
  }
  return new Response("not found", { status: 404 });
}) as typeof fetch;

function requestsSince(from: number): string[] {
  return requests.slice(from);
}

test("загрузчик: payload успешен — buildings.geojson не запрашивается", async () => {
  const { BuildingLoadError, loadBuildingDossier } = await import(
    "../app/check/data-loader"
  );
  const from = requests.length;
  const dossier = await loadBuildingDossier(161);
  assert.equal(dossier.building.id, 161);
  assert.equal(dossier.districtName, "Район R");
  assert.equal(dossier.building.isHome, true);
  assert.equal(dossier.building.footprint?.length, 2);

  // toCompactBreakdown: v2-факторы собраны по порядку scoring.generated.ts.
  const breakdown = dossier.building.breakdown;
  assert.equal(breakdown?.v, 2);
  assert.equal(breakdown?.i, 5.8);
  assert.deepEqual(breakdown?.f, [0.176, 0, 0.4801, 0, 0.5, 0.1773, 0]);
  assert.deepEqual(breakdown?.fl, ["h:not_classified"]);
  assert.deepEqual(breakdown?.penalties?.road?.distance_m, 99.1);
  assert.equal(breakdown?.v2?.factors?.transport?.distance_m, 53.281);
  assert.equal(breakdown?.v2?.factors?.access?.types?.metro?.distance_m, 1985.3);
  assert.deepEqual(breakdown?.bonuses?.parks?.minutes, 7.6);
  // Полный декод сохранил и длинные ключи верхнего уровня.
  assert.equal((breakdown as unknown as { version?: number }).version, 2);

  const used = requestsSince(from);
  assert.deepEqual(
    used.filter((url) => url.includes("/data/report/")),
    [
      `${BASE}data/report/10/buildings.json.gz`,
      `${BASE}data/report/10/breakdown/1.json.gz`,
    ],
  );
  assert.deepEqual(used.filter((url) => /\/buildings\.geojson$/.test(url)), []);
  assert.deepEqual(used.filter((url) => url.endsWith("/data/index.json.gz")), []);

  // Нежилое здание в том же payload: ошибка как раньше, без geojson.
  const beforeNonResidential = requests.length;
  await assert.rejects(
    loadBuildingDossier(162),
    (error: unknown) =>
      error instanceof BuildingLoadError && error.kind === "non-residential",
  );
  const afterNonResidential = requestsSince(beforeNonResidential);
  assert.deepEqual(
    afterNonResidential.filter((url) => /\/buildings\.geojson$/.test(url)),
    [],
  );
  assert.deepEqual(
    afterNonResidential.filter((url) => url.includes("/data/report/")),
    [],
  );
});

test("загрузчик: payload 404 — fallback на buildings.geojson", async () => {
  const { loadBuildingDossier } = await import("../app/check/data-loader");
  const from = requests.length;
  const dossier = await loadBuildingDossier(177);
  assert.equal(dossier.building.id, 177);
  assert.equal(dossier.building.breakdown?.v, 2);
  assert.equal(dossier.building.breakdown?.i, 5.5);
  assert.equal(dossier.building.breakdown?.f?.[0], 0.5);
  const used = requestsSince(from);
  assert.deepEqual(
    used.filter((url) => url.includes("/data/report/11/buildings.json.gz")),
    [`${BASE}data/report/11/buildings.json.gz`],
  );
  assert.deepEqual(
    used.filter((url) => /\/buildings\.geojson$/.test(url)),
    [`${BASE}data/districts/11/buildings.geojson`],
  );
});

test("загрузчик: невалидный payload или шард — fallback на geojson", async () => {
  const { loadBuildingDossier } = await import("../app/check/data-loader");

  let from = requests.length;
  const invalidBuildings = await loadBuildingDossier(193);
  assert.equal(invalidBuildings.building.id, 193);
  assert.equal(invalidBuildings.building.breakdown?.i, 5.5);
  assert.deepEqual(
    requestsSince(from).filter((url) => /\/buildings\.geojson$/.test(url)),
    [`${BASE}data/districts/12/buildings.geojson`],
  );

  from = requests.length;
  const missingShard = await loadBuildingDossier(209);
  assert.equal(missingShard.building.id, 209);
  const missingShardRequests = requestsSince(from);
  assert.deepEqual(
    missingShardRequests.filter((url) => /\/buildings\.geojson$/.test(url)),
    [`${BASE}data/districts/13/buildings.geojson`],
  );
  assert.deepEqual(
    missingShardRequests.filter((url) => url.endsWith("/breakdown/1.json.gz")),
    [`${BASE}data/report/13/breakdown/1.json.gz`],
  );

  from = requests.length;
  const invalidShard = await loadBuildingDossier(225);
  assert.equal(invalidShard.building.id, 225);
  // Fallback взял breakdown из geojson (marker=225), а не из битого шарда.
  assert.equal(
    (invalidShard.building.breakdown as unknown as { marker?: number } | null)?.marker,
    225,
  );
  assert.deepEqual(
    requestsSince(from).filter((url) => /\/buildings\.geojson$/.test(url)),
    [`${BASE}data/districts/14/buildings.geojson`],
  );
});

test("загрузчик: параллельные вызовы не дублируют запросы (включая fallback)", async () => {
  const { loadBuildingDossier } = await import("../app/check/data-loader");
  const from = requests.length;
  const [a, b] = await Promise.all([
    loadBuildingDossier(241),
    loadBuildingDossier(241),
  ]);
  assert.equal(a.building.id, 241);
  assert.equal(b.building.id, 241);
  const used = requestsSince(from);
  assert.deepEqual(
    used.filter((url) => url.endsWith("/data/report/15/buildings.json.gz")),
    [`${BASE}data/report/15/buildings.json.gz`],
  );
  assert.deepEqual(
    used.filter((url) => /\/buildings\.geojson$/.test(url)),
    [`${BASE}data/districts/15/buildings.geojson`],
  );
});
