// Декодер компактного report-payload (R3): зеркало
// pipeline/build_report_payload.py. Формат версии 1:
//
//   report/<district>/buildings.json.gz
//     {"v":1,"district":<id>,"buildings":[
//       [id,address|null,year|null,year_source|null,height|null,
//        is_home(0/1),index|null,[kind,coordinates]]
//     ]}
//     kind: 0 — Polygon, 1 — MultiPolygon; координаты без округления.
//
//   report/<district>/breakdown/<id%16>.json.gz
//     {"v":1,"rows":{"<id>":<breakdown>}}
//     Ключи breakdown сжаты короткими алиасами; decodeBreakdown возвращает
//     исходные имена и сохраняет все поля без потерь.

import type { RawBuildingFeature } from "./data-loader";

export const REPORT_PAYLOAD_VERSION = 1;
export const REPORT_BREAKDOWN_SHARDS = 16;

// Короткий алиас → длинное имя (KEY_ALIASES из генератора, обратное).
export const REPORT_BREAKDOWN_ALIASES: Record<string, string> = {
  b: "base",
  i: "index",
  vr: "version",
  bn: "bonuses",
  pn: "penalties",
  fl: "flags",
  f: "factors",
  sg: "sign",
  v: "value",
  st: "status",
  w: "weight",
  c: "contribution",
  d: "distance_m",
  cl: "class",
  r: "radius_m",
  n: "name",
  hc: "hazard_class",
  y: "year",
  rl: "rule",
  mt: "material",
  dn: "density_m2_per_ha",
  se: "sector",
  so: "sources",
  nm: "normalizer",
  ty: "types",
  ms: "missing",
  rw: "raw",
  rs: "reason",
  us: "unknown_status",
  sk: "strongest",
  bo: "bonus",
  mn: "minutes",
  ml: "multiplier",
  pe: "penalty",
  cp: "component",
  sh: "share",
  wd: "wind_from_deg",
  bd: "bearing_from_source_deg",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Обратное к encode_breakdown: разворачивает алиасы ключей рекурсивно. */
export function decodeBreakdown(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => decodeBreakdown(item));
  if (isPlainObject(value)) {
    const decoded: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const long = REPORT_BREAKDOWN_ALIASES[key] ?? key;
      decoded[long] = decodeBreakdown(item);
    }
    return decoded;
  }
  return value;
}

/**
 * buildings.json.gz → RawBuildingFeature[] (properties без breakdown —
 * breakdown дома подставляется отдельно из шарда).
 */
export function decodeReportBuildingsPayload(
  payload: unknown,
  districtId: number,
): RawBuildingFeature[] {
  if (!isPlainObject(payload)) {
    throw new Error(`${districtId}: buildings.json.gz должен быть объектом`);
  }
  if (payload.v !== REPORT_PAYLOAD_VERSION) {
    throw new Error(`${districtId}: неверная версия payload`);
  }
  if (payload.district !== districtId) {
    throw new Error(`${districtId}: district в payload не совпадает`);
  }
  const rows = payload.buildings;
  if (!Array.isArray(rows)) {
    throw new Error(`${districtId}: нет массива buildings`);
  }
  return rows.map((row, position) => decodeBuildingRow(row, districtId, position));
}

function decodeBuildingRow(
  row: unknown,
  districtId: number,
  position: number,
): RawBuildingFeature {
  if (!Array.isArray(row) || row.length !== 8) {
    throw new Error(`${districtId}#${position}: запись здания должна быть массивом из 8 полей`);
  }
  const [
    buildingId,
    address,
    year,
    yearSource,
    height,
    homeFlag,
    index,
    geometry,
  ] = row;
  if (typeof buildingId !== "number" || !Number.isInteger(buildingId)) {
    throw new Error(`${districtId}#${position}: id здания должен быть int`);
  }
  if (homeFlag !== 0 && homeFlag !== 1) {
    throw new Error(`${districtId}#${buildingId}: is_home должен быть 0/1`);
  }
  if (!Array.isArray(geometry) || geometry.length !== 2) {
    throw new Error(`${districtId}#${buildingId}: geometry должна быть [kind, coordinates]`);
  }
  const [kind, coordinates] = geometry;
  if (kind !== 0 && kind !== 1) {
    throw new Error(`${districtId}#${buildingId}: неизвестный kind geometry: ${String(kind)}`);
  }
  if (!Array.isArray(coordinates)) {
    throw new Error(`${districtId}#${buildingId}: coordinates должны быть массивом`);
  }
  const feature: RawBuildingFeature = {
    properties: {
      id: buildingId,
      index: (index ?? null) as number | null,
      address: (address ?? null) as string | null,
      year: (year ?? null) as number | null,
      year_source: (yearSource ?? null) as string | null,
      height: (height ?? null) as number | null,
      is_home: homeFlag === 1,
    },
    geometry: {
      type: kind === 0 ? "Polygon" : "MultiPolygon",
      coordinates: coordinates as number[][][] | number[][][][],
    },
  };
  return feature;
}

/**
 * breakdown/<shard>.json.gz → строки дома с полностью развёрнутыми ключами.
 * Ключ дома остаётся строкой (как в JSON); id проверяется на целочисленность,
 * принадлежность шарду и попадание в диапазон safe integer.
 */
export function decodeReportBreakdownPayload(
  payload: unknown,
  shard: number,
): Record<string, unknown> {
  if (!isPlainObject(payload)) {
    throw new Error(`шард ${shard}: breakdown должен быть объектом`);
  }
  if (payload.v !== REPORT_PAYLOAD_VERSION) {
    throw new Error(`шард ${shard}: неверная версия payload`);
  }
  if (!isPlainObject(payload.rows)) {
    throw new Error(`шард ${shard}: нет rows`);
  }
  const decoded: Record<string, unknown> = {};
  for (const [buildingId, encoded] of Object.entries(payload.rows)) {
    if (!/^\d+$/.test(buildingId)) {
      throw new Error(`шард ${shard}: некорректный id ${buildingId}`);
    }
    const numericId = Number(buildingId);
    if (!Number.isSafeInteger(numericId) || numericId % REPORT_BREAKDOWN_SHARDS !== shard) {
      throw new Error(`шард ${shard}: id ${buildingId} лежит не в своём шарде`);
    }
    decoded[buildingId] = decodeBreakdown(encoded);
  }
  return decoded;
}
