// Данные терминала /check: поиск по адресам и полный «рентген» дома.
//
// Отдельный модуль без React: те же данные, что у карты (компактный индекс
// 153 280 адресов + районы). Терминал рендерится и на главной (/), и на
// /check/, поэтому файлы читаются от корня сайта (basePath), а не от адреса
// страницы. Bbox районов пересекаются, поэтому район дома ищется сверкой
// buildingId в buildings-index.json кандидатов.

import { PMTiles } from "pmtiles";
import { isResidentialFlag } from "./building-flags";
import { fetchGreenNear } from "../green-near";
import { buildReportModel, TOTAL_FACTORS } from "../report-model";
import {
  SCORING_V2_FACTOR_ORDER,
  SCORING_V2_SIGNS,
  SCORING_V2_WEIGHTS,
} from "../scoring.generated";
import type {
  BuildingBreakdown,
  GreenNear,
  Percentiles,
  SelectedBuilding,
} from "../report-model";
import {
  isOperationYearFallback,
  normalizeYearSource,
  type YearSource,
} from "../year";
import {
  activeNoiseM,
  computeSynthetic,
  isNoiseClose,
  isNoiseWarn,
  NOISE_FAR_M,
  NOISE_WARN_M,
  parkingStateReason,
} from "./synthetic";
import { assetUrl } from "../asset-base";
import { decompressGzip } from "./gzip";
import { FetchTimeoutError, fetchWithTimeout, withDeadline } from "./http";
import {
  decodeReportBreakdownPayload,
  decodeReportBuildingsPayload,
  REPORT_BREAKDOWN_SHARDS,
} from "./report-payload";
import type {
  SyntheticCrashes,
  SyntheticIndices,
  SyntheticPenalties,
  SyntheticRoutes,
  SyntheticZone,
} from "./synthetic";

export type { SyntheticIndices } from "./synthetic";

export type CompactIndex = {
  v: number;
  ids: number[];
  lon: number[];
  lat: number[];
  addr: (string | null)[];
};

export type DistrictInfo = {
  id: number;
  name: string;
  bbox: [number, number, number, number];
};

type Manifest = {
  v: number;
  index: { role: string; path: string };
  districts: DistrictInfo[];
};

// [id, lon, lat, address, index, year, road, railway, construction, industrial]
// Последние четыре — перцентили штрафов, как их считает build_tiles.py.
export type IndexRow = [
  number,
  number,
  number,
  string | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
];

export type SearchEntry = {
  id: number;
  address: string;
  lon: number;
  lat: number;
  norm: string;
};

export type DossierFactor = {
  key: string;
  label: string;
  weight: number;
  directionText: string;
  value: number | null;
  /** high — 0.55+, low — 0.25+, иначе mid; null — нет данных. */
  level: "high" | "mid" | "low" | null;
  good: boolean;
  missing: string | null;
};

export type BuildingDossier = {
  building: SelectedBuilding;
  district: DistrictInfo;
  districtName: string;
  /** Доля домов района с меньшим индексом, 0..100. */
  overallPercentile: number | null;
  districtHomes: number;
  factors: DossierFactor[];
  greenNear: GreenNear[] | null;
  /** 5 синтетических индексов по геометрии района; null — не хватило контура. */
  synthetic: SyntheticIndices | null;
};

export type BuildContext = {
  row: IndexRow;
  district: DistrictInfo;
  rows: IndexRow[];
  feature: RawBuildingFeature;
  buildings: RawBuildingFeature[];
  redzones: SyntheticZone[] | null;
  routes: SyntheticRoutes;
  penalties: SyntheticPenalties;
  crashes: SyntheticCrashes;
};

type RawFactor = {
  value?: number | null;
  status?: string;
  distance_m?: number | null;
  class?: string | null;
};

type RawBreakdown = {
  v?: number;
  i?: number | null;
  f?: (number | null)[];
  fl?: string[];
  v2?: {
    index?: number | null;
    flags?: string[];
    factors?: Record<string, RawFactor>;
  };
  base?: number;
  index?: number | null;
  version?: number;
  bonuses?: BuildingBreakdown["bonuses"];
  penalties?: BuildingBreakdown["penalties"];
};

type RawRoutesBuilding = {
  categories?: Record<
    string,
    { minutes?: number; distance_m?: number; geometry?: { coordinates?: unknown } }
  >;
  breakdown?: RawBreakdown;
};

export type RawBuildingFeature = {
  properties: {
    id: number;
    index?: number | null;
    address?: string | null;
    year?: number | null;
    year_source?: string | null;
    height?: number | null;
    is_home?: boolean | number | string;
    breakdown?: unknown;
  };
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
};

// Порядок и веса факторов — из config/scoring.json (scoring.generated.ts):
// индекс в breakdown.f соответствует порядку весов в конфиге.
const FACTOR_KEYS = SCORING_V2_FACTOR_ORDER;

const FACTOR_META: Record<
  string,
  { label: string; weight: number; sign: 1 | -1 }
> = {
  transport: { label: "Транспорт", weight: SCORING_V2_WEIGHTS.transport, sign: SCORING_V2_SIGNS.transport },
  industry: { label: "Промышленность", weight: SCORING_V2_WEIGHTS.industry, sign: SCORING_V2_SIGNS.industry },
  access: { label: "Доступность", weight: SCORING_V2_WEIGHTS.access, sign: SCORING_V2_SIGNS.access },
  green: { label: "Зелень", weight: SCORING_V2_WEIGHTS.green, sign: SCORING_V2_SIGNS.green },
  home: { label: "Дом", weight: SCORING_V2_WEIGHTS.home, sign: SCORING_V2_SIGNS.home },
  density: { label: "Плотность", weight: SCORING_V2_WEIGHTS.density, sign: SCORING_V2_SIGNS.density },
  wind: { label: "Ветер", weight: SCORING_V2_WEIGHTS.wind, sign: SCORING_V2_SIGNS.wind },
};

const FLAG_LETTER: Record<string, string> = {
  transport: "t",
  industry: "i",
  access: "a",
  green: "g",
  home: "h",
  density: "d",
  wind: "w",
};

const FLAG_MESSAGE: Record<string, string> = {
  t: "нет данных по транспорту",
  i: "промышленный источник не классифицирован",
  a: "доступность не рассчитана",
  g: "нет площади парков",
  h: "нет данных о доме",
  d: "нет данных по плотности",
  w: "нет данных по ветру",
};

// Адреса в данных короткие («к1», «с3»), человек пишет «корп. 1», «стр 3».
// Нормализация общая для индекса и запроса: ё→е, регистр, лишние знаки,
// затем «к 1» → «к1» и «с 3» → «с3».
export function normalizeAddress(value: string): string {
  const collapsed = value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/корпус|корп\.?|кор\.?/g, " к ")
    .replace(/строение|стр\.?/g, " с ")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
  return collapsed.replace(/\b([кс])\s+(\d+)/g, "$1$2");
}

let manifestPromise: Promise<Manifest> | null = null;
let indexPromise: Promise<CompactIndex> | null = null;
let entriesPromise: Promise<SearchEntry[]> | null = null;
// Точки дома из уже загруженного поискового индекса: deep-link не тянет
// index.json.gz, но после поиска район можно сузить по bbox без сканирования.
let searchPointsById: Map<number, [number, number]> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  return fetchWithTimeout(url, async (response) => (await response.json()) as T);
}

async function fetchGzipJson<T>(url: string): Promise<T> {
  return fetchWithTimeout(url, async (response) => {
    const compressed = new Uint8Array(await response.arrayBuffer());
    const raw = await decompressGzip(compressed);
    return JSON.parse(new TextDecoder().decode(raw)) as T;
  });
}

export function loadManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = fetchJson<Manifest>(assetUrl("data/districts/manifest.json"))
      .then((manifest) => {
        if (
          manifest.v !== 1 ||
          !Array.isArray(manifest.districts) ||
          manifest.districts.length === 0
        ) {
          throw new Error("Манифест районов пуст или повреждён");
        }
        return manifest;
      })
      .catch((error: unknown) => {
        manifestPromise = null;
        throw error;
      });
  }
  return manifestPromise;
}

function loadIndex(): Promise<CompactIndex> {
  if (!indexPromise) {
    indexPromise = fetchGzipJson<CompactIndex>(assetUrl("data/index.json.gz"))
      .then((index) => {
        const lengths = [
          index.ids?.length,
          index.lon?.length,
          index.lat?.length,
          index.addr?.length,
        ];
        if (
          index.v !== 1 ||
          lengths.some((length) => !Number.isInteger(length)) ||
          new Set(lengths).size !== 1 ||
          index.ids.length === 0
        ) {
          throw new Error("Компактный индекс пуст или повреждён");
        }
        const points = new Map<number, [number, number]>();
        for (let i = 0; i < index.ids.length; i++) {
          points.set(index.ids[i], [index.lon[i], index.lat[i]]);
        }
        searchPointsById = points;
        return index;
      })
      .catch((error: unknown) => {
        indexPromise = null;
        throw error;
      });
  }
  return indexPromise;
}

/** Все адреса индекса с нормализованной формой — один раз на сессию. */
export function loadSearchEntries(): Promise<SearchEntry[]> {
  if (!entriesPromise) {
    entriesPromise = loadIndex()
      .then((index) => {
        const entries: SearchEntry[] = [];
        for (let i = 0; i < index.ids.length; i++) {
          const address = index.addr[i];
          if (!address) continue;
          entries.push({
            id: index.ids[i],
            address,
            lon: index.lon[i],
            lat: index.lat[i],
            norm: normalizeAddress(address),
          });
        }
        return entries;
      })
      .catch((error: unknown) => {
        entriesPromise = null;
        throw error;
      });
  }
  return entriesPromise;
}

export type ParsedSearch = {
  /** Адрес без мусора из описания: квартира, площадь, этаж, цена, URL. */
  address: string;
  /** Этаж квартиры, если он был в строке («4/22 эт.», «6 этаж», «эт. 5»). */
  floor: number | null;
  /** Этажность дома, если она была в дроби «4/22». */
  totalFloors: number | null;
};

const FLOOR_SLASH = /(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:эт\.?|этаж(?:а|ей|ом)?)/i;
const FLOOR_AFTER = /(?:эт\.?|этаж(?:а|ей|ом)?)\s*[№#:]?\s*(\d{1,2})(?!\d)/i;
const FLOOR_BEFORE = /(?<!\d)(\d{1,2})\s*(?:-?(?:й|ый|ой))?\s*(?:эт\.?|этаж(?:а|ей|ом)?)/i;

/**
 * Разбор вставленного текста: длинное описание квартиры, URL или строка
 * текста превращаются в чистый адрес + этаж. Поиск по индексу работает
 * по адресу, этаж уходит в селектор «ЭТАЖ КВАРТИРЫ».
 */
export function parseSearchQuery(value: string): ParsedSearch {
  let rest = value.replace(/https?:\/\/\S+/gi, " ");
  let floor: number | null = null;
  let totalFloors: number | null = null;

  const cut = (match: RegExpExecArray) => {
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`;
  };

  const slash = FLOOR_SLASH.exec(rest);
  if (slash) {
    floor = Number(slash[1]);
    totalFloors = Number(slash[2]);
    cut(slash);
  }
  if (floor === null) {
    const after = FLOOR_AFTER.exec(rest);
    if (after) {
      floor = Number(after[1]);
      cut(after);
    }
  }
  if (floor === null) {
    const before = FLOOR_BEFORE.exec(rest);
    if (before) {
      floor = Number(before[1]);
      cut(before);
    }
  }

  rest = rest
    .replace(/\d{1,2}\s*-\s*к\.?\s*кв\.?/gi, " ")
    .replace(/\d{1,2}\s*[-–—]?\s*комн(?:атн)?\.?/gi, " ")
    .replace(/\d{1,3}(?:[.,]\d+)?\s*(?:м²|м2|кв\.?\s*м|кв\.?м)/gi, " ")
    .replace(/\d+(?:[.,]\d+)?\s*(?:млн|тыс)\.?\s*(?:₽|руб\.?|рублей)/gi, " ")
    .replace(/\d[\d\s]{3,}\s*(?:₽|руб\.?|рублей)/gi, " ")
    .replace(/(продается|продаётся|сдается|сдаётся|срочно|торг|квартира|апартаменты|новостройка)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const address = rest.length >= 2 ? rest : "";
  return { address, floor, totalFloors };
}

export function searchAddresses(
  entries: SearchEntry[],
  query: string,
  limit = 8,
): SearchEntry[] {
  const parsed = parseSearchQuery(query);
  const q = normalizeAddress(parsed.address || query);
  if (q.length < 2) return [];
  const tokens = q.split(" ").filter(Boolean);
  const scored: { entry: SearchEntry; score: number }[] = [];
  for (const entry of entries) {
    if (!tokens.every((token) => entry.norm.includes(token))) continue;
    let score = 0;
    if (entry.norm.startsWith(q)) score += 4;
    if (tokens.every((token) => entry.norm.split(" ").includes(token))) score += 2;
    // Короткий адрес — более точное совпадение.
    score += Math.max(0, 1 - entry.address.length / 120);
    scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.entry.address.length - b.entry.address.length)
    .slice(0, limit)
    .map((item) => item.entry);
}

export function searchEntryById(
  entries: SearchEntry[],
  id: number,
): SearchEntry | null {
  for (const entry of entries) if (entry.id === id) return entry;
  return null;
}

type DistrictIndex = {
  info: DistrictInfo;
  rows: IndexRow[];
  rowById: Map<number, IndexRow>;
};

// Лёгкие индексы районов (id → строка дома) грузятся отдельно от тяжёлой
// геометрии: buildings.geojson скачивается только для подтверждённого района.
const districtIndexCache = new Map<number, Promise<DistrictIndex>>();
const loadedDistrictIndexes = new Map<number, DistrictIndex>();
const districtGeojsonCache = new Map<number, Promise<RawBuildingFeature[]>>();
const districtReportCache = new Map<number, Promise<RawBuildingFeature[]>>();
// Шард breakdown report-payload: при ошибке null → fallback на geojson.
const reportBreakdownCache = new Map<string, Promise<Record<string, unknown> | null>>();
type DistrictBuildingsSource = "report" | "geojson";
type LoadedDistrictBuildings = {
  features: RawBuildingFeature[];
  source: DistrictBuildingsSource;
};
const districtBuildingsCache = new Map<number, Promise<LoadedDistrictBuildings>>();
const DISTRICT_SCAN_CONCURRENCY = 6;
const DOSSIER_TIMEOUT_MS = 20_000;

// redzones и шард маршрутов — по району/шарду, не по дому.
const redzonesCache = new Map<number, Promise<SyntheticZone[] | null>>();
const routesShardCache = new Map<string, Promise<Record<string, RawRoutesBuilding> | null>>();
let crashesPromise: Promise<SyntheticCrashes> | null = null;

function loadRedzones(districtId: number): Promise<SyntheticZone[] | null> {
  const cached = redzonesCache.get(districtId);
  if (cached) return cached;
  const pending = fetchJson<{ features?: SyntheticZone[] }>(
    assetUrl(`data/districts/${districtId}/redzones.geojson`),
  )
    .then((file) => (Array.isArray(file.features) && file.features.length ? file.features : null))
    .catch(() => null);
  redzonesCache.set(districtId, pending);
  return pending;
}

function loadRoutesShard(
  districtId: number,
  buildingId: number,
): Promise<Record<string, RawRoutesBuilding> | null> {
  const shard = buildingId % 16;
  const key = `${districtId}/${shard}`;
  const cached = routesShardCache.get(key);
  if (cached) return cached;
  const pending = fetchGzipJson<Record<string, RawRoutesBuilding>>(
    assetUrl(`data/routes/${districtId}/${shard}.json.gz`),
  ).catch(() => null);
  routesShardCache.set(key, pending);
  return pending;
}

type RawCrashes = {
  meta?: { source?: string; years?: number[]; total?: number };
  items?: unknown;
};

/**
 * Наезды на пешеходов ГИБДД (dtp-stat.ru) — один общий файл на всю Москву,
 * поэтому грузится и кэшируется один раз за сессию. Файла ещё нет или
 * браузер не умеет gzip — честный fallback null без падения терминала.
 */
function loadPedestrianCrashes(): Promise<SyntheticCrashes> {
  if (!crashesPromise) {
    crashesPromise = fetchGzipJson<RawCrashes>(assetUrl("data/pedestrian-crashes.json.gz"))
      .then((file) => {
        if (!Array.isArray(file.items) || file.items.length === 0) return null;
        return {
          meta: file.meta,
          items: file.items as NonNullable<SyntheticCrashes>["items"],
        };
      })
      .catch(() => null);
  }
  return crashesPromise;
}

function loadDistrictIndex(info: DistrictInfo): Promise<DistrictIndex> {
  const cached = districtIndexCache.get(info.id);
  if (cached) return cached;
  const pending = fetchJson<IndexRow[]>(
    assetUrl(`data/districts/${info.id}/buildings-index.json`),
  ).then((rows) => {
    const rowById = new Map<number, IndexRow>();
    for (const row of rows) rowById.set(row[0], row);
    const data: DistrictIndex = { info, rows, rowById };
    loadedDistrictIndexes.set(info.id, data);
    return data;
  });
  districtIndexCache.set(info.id, pending);
  pending.catch(() => {
    if (districtIndexCache.get(info.id) === pending) districtIndexCache.delete(info.id);
  });
  return pending;
}

function loadDistrictGeojson(districtId: number): Promise<RawBuildingFeature[]> {
  const cached = districtGeojsonCache.get(districtId);
  if (cached) return cached;
  const pending = fetchJson<{ features?: RawBuildingFeature[] }>(
    assetUrl(`data/districts/${districtId}/buildings.geojson`),
  ).then((file) => (Array.isArray(file.features) ? file.features : []));
  districtGeojsonCache.set(districtId, pending);
  pending.catch(() => {
    if (districtGeojsonCache.get(districtId) === pending) districtGeojsonCache.delete(districtId);
  });
  return pending;
}

function loadDistrictReport(districtId: number): Promise<RawBuildingFeature[]> {
  const cached = districtReportCache.get(districtId);
  if (cached) return cached;
  const pending = fetchGzipJson<unknown>(
    assetUrl(`data/report/${districtId}/buildings.json.gz`),
  ).then((payload) => decodeReportBuildingsPayload(payload, districtId));
  districtReportCache.set(districtId, pending);
  pending.catch(() => {
    if (districtReportCache.get(districtId) === pending) {
      districtReportCache.delete(districtId);
    }
  });
  return pending;
}

/**
 * Геометрия района: сначала компактный report-payload, а при 404/ошибке/
 * невалидном payload — прежний districts/<id>/buildings.geojson.
 * Результат (включая выбор источника) кэшируется на район.
 */
function loadDistrictBuildings(districtId: number): Promise<LoadedDistrictBuildings> {
  const cached = districtBuildingsCache.get(districtId);
  if (cached) return cached;
  const pending = loadDistrictReport(districtId)
    .then((features) => ({ features, source: "report" as const }))
    .catch(() =>
      loadDistrictGeojson(districtId).then((features) => ({
        features,
        source: "geojson" as const,
      })),
    );
  districtBuildingsCache.set(districtId, pending);
  pending.catch(() => {
    if (districtBuildingsCache.get(districtId) === pending) {
      districtBuildingsCache.delete(districtId);
    }
  });
  return pending;
}

function loadReportBreakdownShard(
  districtId: number,
  shard: number,
): Promise<Record<string, unknown> | null> {
  const key = `${districtId}/${shard}`;
  const cached = reportBreakdownCache.get(key);
  if (cached) return cached;
  const pending = fetchGzipJson<unknown>(
    assetUrl(`data/report/${districtId}/breakdown/${shard}.json.gz`),
  )
    .then((payload) => decodeReportBreakdownPayload(payload, shard))
    .catch(() => null);
  reportBreakdownCache.set(key, pending);
  return pending;
}

/**
 * Находит дом в геометрии района и (для report-payload) подставляет его
 * breakdown из шарда. Если дома нет в payload или шард недоступен/невалиден —
 * честный fallback на geojson, без запроса к нему при успешном payload.
 */
async function loadGeoFeatureForDossier(
  districtId: number,
  id: number,
): Promise<{ features: RawBuildingFeature[]; feature: RawBuildingFeature }> {
  const features = await loadDistrictGeojson(districtId);
  const feature = features.find((item) => item.properties.id === id);
  if (!feature) throw new BuildingLoadError("not-found", "Дом не найден");
  return { features, feature };
}

async function loadDistrictFeatureForDossier(
  districtId: number,
  id: number,
): Promise<{ features: RawBuildingFeature[]; feature: RawBuildingFeature }> {
  const loaded = await loadDistrictBuildings(districtId);
  const feature = loaded.features.find((item) => item.properties.id === id);
  if (loaded.source === "geojson") {
    if (!feature) throw new BuildingLoadError("not-found", "Дом не найден");
    return { features: loaded.features, feature };
  }
  if (!feature) return loadGeoFeatureForDossier(districtId, id);
  if (!isResidentialFlag(feature.properties.is_home)) {
    return { features: loaded.features, feature };
  }
  const shardRows = await loadReportBreakdownShard(
    districtId,
    id % REPORT_BREAKDOWN_SHARDS,
  );
  const key = String(id);
  if (shardRows && Object.prototype.hasOwnProperty.call(shardRows, key)) {
    return {
      features: loaded.features,
      feature: {
        ...feature,
        properties: { ...feature.properties, breakdown: shardRows[key] },
      },
    };
  }
  return loadGeoFeatureForDossier(districtId, id);
}

function bboxContains(
  bbox: [number, number, number, number],
  point: [number, number],
  pad = 0,
): boolean {
  return (
    point[0] >= bbox[0] - pad &&
    point[0] <= bbox[2] + pad &&
    point[1] >= bbox[1] - pad &&
    point[1] <= bbox[3] + pad
  );
}

/**
 * Район дома. Сначала проверяем уже загруженные лёгкие индексы и (если
 * поиск уже открывался) точку из поискового индекса + bbox кандидатов.
 * Без поискового индекса (deep-link ?b=) сканируем только лёгкие
 * buildings-index.json параллельно, НЕ трогая buildings.geojson чужих районов:
 * геометрия грузится только для подтверждённого района.
 */
async function findDistrictForBuilding(id: number): Promise<DistrictIndex> {
  for (const data of loadedDistrictIndexes.values()) {
    if (data.rowById.has(id)) return data;
  }
  const manifest = await loadManifest();
  if (searchPointsById) {
    const point = searchPointsById.get(id);
    if (!point) throw new BuildingLoadError("not-found", "Дом не найден");
    const exact = manifest.districts.filter((d) => bboxContains(d.bbox, point));
    const padded = manifest.districts.filter(
      (d) => !exact.includes(d) && bboxContains(d.bbox, point, 0.002),
    );
    for (const info of [...exact, ...padded]) {
      const data = await loadDistrictIndex(info).catch(() => null);
      if (data && data.rowById.has(id)) return data;
    }
    throw new BuildingLoadError("not-found", "Дом не найден");
  }
  const infos = manifest.districts.filter((d) => !loadedDistrictIndexes.has(d.id));
  let next = 0;
  let found: DistrictIndex | null = null;
  const worker = async (): Promise<void> => {
    while (!found) {
      const info = infos[next++];
      if (!info) return;
      try {
        const data = await loadDistrictIndex(info);
        if (data.rowById.has(id)) found = data;
      } catch {
        // один недоступный район не должен ронять поиск по остальным
      }
    }
  };
  const workers = Math.min(DISTRICT_SCAN_CONCURRENCY, Math.max(1, infos.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (found) return found;
  throw new BuildingLoadError("not-found", "Дом не найден");
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export type BuildingLoadErrorKind = "not-found" | "non-residential";

/** Дружелюбная ошибка загрузки дома: UI показывает плашку, а не технический текст. */
export class BuildingLoadError extends Error {
  readonly kind: BuildingLoadErrorKind;

  constructor(kind: BuildingLoadErrorKind, message: string) {
    super(message);
    this.name = "BuildingLoadError";
    this.kind = kind;
  }
}

/**
 * breakdown в districts/*.geojson хранит v2 как объект factors; отчёт ждёт
 * компактный {v:2, i, f:[7], fl}. Переводим здесь, не меняя формул.
 */
export function toCompactBreakdown(value: unknown): BuildingBreakdown | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as RawBreakdown;
  if (typeof raw.v === "number" && Array.isArray(raw.f)) return raw as BuildingBreakdown;
  const v2 = raw.v2;
  if (!v2) return raw as BuildingBreakdown;
  const factors = FACTOR_KEYS.map((key) => {
    const factor = v2.factors?.[key];
    return typeof factor?.value === "number" && Number.isFinite(factor.value)
      ? factor.value
      : null;
  });
  const flags = (v2.flags ?? []).map((flag) => {
    const [name, ...rest] = flag.split(":");
    const letter = FLAG_LETTER[name];
    return letter ? [letter, ...rest].join(":") : flag;
  });
  return {
    ...raw,
    v: 2,
    i: numeric(v2.index) ?? numeric(raw.index),
    f: factors,
    fl: flags,
  } as BuildingBreakdown;
}

function ringsFromGeometry(
  geometry: RawBuildingFeature["geometry"],
): [number, number][][] | null {
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates as number[][][]]
      : (geometry.coordinates as number[][][][]);
  const rings: [number, number][][] = [];
  for (const polygon of polygons) {
    if (!Array.isArray(polygon)) continue;
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 3) continue;
      const points: [number, number][] = [];
      for (const point of ring) {
        const lon = numeric(point?.[0]);
        const lat = numeric(point?.[1]);
        if (lon === null || lat === null) continue;
        points.push([lon, lat]);
      }
      if (points.length < 4) continue;
      const first = points[0];
      const last = points[points.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        points.push([first[0], first[1]]);
      }
      rings.push(points);
    }
  }
  return rings.length ? rings : null;
}

const PERCENTILE_KEYS = ["road", "railway", "construction", "industrial"] as const;

function percentilesFromRow(row: IndexRow): Percentiles | null {
  const percentiles: Percentiles = {};
  let any = false;
  PERCENTILE_KEYS.forEach((key, index) => {
    const value = row[6 + index];
    if (typeof value === "number" && Number.isFinite(value)) {
      percentiles[key] = value;
      any = true;
    }
  });
  return any ? percentiles : null;
}

/** Доля домов района с меньшим индексом — «выше N% домов района». */
export function overallPercentileOf(
  rows: IndexRow[],
  score: number | null,
): { percentile: number | null; homes: number } {
  const values: number[] = [];
  for (const row of rows) {
    const value = row[4];
    if (typeof value === "number" && Number.isFinite(value)) values.push(value);
  }
  if (score === null || values.length === 0) {
    return { percentile: null, homes: values.length };
  }
  const better = values.filter((value) => value < score).length;
  return {
    percentile: Math.round((better / values.length) * 100),
    homes: values.length,
  };
}

function factorsFromBreakdown(building: SelectedBuilding): DossierFactor[] {
  const model = buildReportModel(building);
  const reasons = model.compactInfo?.reasons ?? [];
  return FACTOR_KEYS.map((key) => {
    const reason = reasons.find((item) => item.key === key);
    const meta = FACTOR_META[key];
    // Нет данных (статус missing/not_classified/unknown/outside) — это не ноль.
    const value = reason?.gap ? null : reason?.value ?? null;
    const level =
      reason?.gap || value === null
        ? null
        : value >= 0.55
          ? "high"
          : value <= 0.25
            ? "low"
            : "mid";
    const good =
      level !== null &&
      level !== "mid" &&
      (meta.sign > 0 ? level === "high" : level === "low");
    return {
      key,
      label: meta.label,
      weight: meta.weight,
      directionText: meta.sign > 0 ? "чем больше — тем лучше" : "чем меньше — тем лучше",
      value,
      level,
      good,
      missing: reason?.gap ? reason.missing ?? "нет данных" : null,
    };
  });
}

let greenArchive: PMTiles | null = null;

function getCheckGreenArchive(): PMTiles {
  if (!greenArchive) {
    greenArchive = new PMTiles(assetUrl("data/basemap.pmtiles"));
  }
  return greenArchive;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      () => {
        globalThis.clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

function buildDossier(
  context: BuildContext,
  greenNear: GreenNear[] | null,
): BuildingDossier {
  const { row, district, rows, feature, buildings, redzones, routes, penalties, crashes } = context;
  const id = numeric(feature.properties.id) ?? row[0];
  const center: [number, number] = [row[1], row[2]];
  const breakdown = toCompactBreakdown(feature.properties.breakdown);
  const index = numeric(feature.properties.index) ?? numeric(row[4]);
  const rawHeight = numeric(feature.properties.height);
  const height = rawHeight !== null && rawHeight > 0 ? rawHeight : null;
  const { percentile, homes } = overallPercentileOf(rows, index);
  const featureYear = numeric(feature.properties.year);
  const featureYearSource: YearSource = normalizeYearSource(
    feature.properties.year_source,
  );
  const building: SelectedBuilding = {
    id,
    index,
    address: feature.properties.address ?? row[3] ?? null,
    year: featureYear ?? numeric(row[5]),
    yearSource: featureYear !== null ? featureYearSource : null,
    breakdown,
    percentiles: percentilesFromRow(row),
    height,
    isHome: isResidentialFlag(feature.properties.is_home),
    center,
    district: district.name,
    footprint: ringsFromGeometry(feature.geometry),
    greenNear,
  };
  const rawBreakdown = feature.properties.breakdown as RawBreakdown | null | undefined;
  const nearRoadM = numeric(rawBreakdown?.v2?.factors?.transport?.distance_m);
  const synthetic = computeSynthetic({
    center,
    rings: building.footprint ?? null,
    heightM: height,
    targetId: id,
    buildings,
    redzones,
    routes,
    penalties,
    crashes,
    nearRoadM,
  });
  return {
    building,
    district,
    districtName: district.name,
    overallPercentile: percentile,
    districtHomes: homes,
    factors: factorsFromBreakdown(building),
    greenNear,
    synthetic,
  };
}

/**
 * Полный объект для отчёта и сравнения: 7 факторов v2, перцентили района,
 * контур дома и зелень в 600 м. Зелень — та же эвристика, что на карте;
 * нет ответа за 6 с — отчёт честно покажет «Недостаточно данных».
 * Общий дедлайн + таймаут каждого запроса не дают терминалу зависнуть.
 */
export async function loadBuildingDossier(id: number): Promise<BuildingDossier> {
  try {
    return await withDeadline(loadBuildingDossierInner(id), DOSSIER_TIMEOUT_MS);
  } catch (error: unknown) {
    if (error instanceof BuildingLoadError) throw error;
    if (error instanceof FetchTimeoutError) throw new Error(error.message);
    throw new Error(
      "Не удалось загрузить данные дома. Проверьте соединение и попробуйте ещё раз.",
    );
  }
}

async function loadBuildingDossierInner(id: number): Promise<BuildingDossier> {
  const districtData = await findDistrictForBuilding(id);
  const row = districtData.rowById.get(id);
  if (!row) throw new BuildingLoadError("not-found", "Дом не найден");
  const { features, feature } = await loadDistrictFeatureForDossier(
    districtData.info.id,
    id,
  );
  if (!isResidentialFlag(feature.properties.is_home)) {
    throw new BuildingLoadError("non-residential", "Нежилое");
  }
  const center: [number, number] = [row[1], row[2]];
  const [greenNear, redzones, routesShard, crashes] = await Promise.all([
    withTimeout(fetchGreenNear(center, undefined, getCheckGreenArchive()), 6000),
    loadRedzones(districtData.info.id),
    loadRoutesShard(districtData.info.id, id),
    loadPedestrianCrashes(),
  ]);
  const routes = routesShard?.[String(id)] ?? null;
  const penalties = (routes?.breakdown?.penalties ??
    toCompactBreakdown(feature.properties.breakdown)?.penalties ??
    null) as SyntheticPenalties;
  return buildDossier(
    {
      row,
      district: districtData.info,
      rows: districtData.rows,
      feature,
      buildings: features,
      redzones,
      routes,
      penalties,
      crashes,
    },
    greenNear,
  );
}

// --- Факторы среды: ориентир методики vs собственное значение ---------------

// Это НЕ нормативы (СанПиН/СП/ВОЗ), а авторские ориентиры методики.
// Подтверждённая нормативная опора одна — ориентировочные радиусы СЗЗ по
// классам I–V (СанПиН 2.2.1/2.1.1.1200-03); остальное — эвристика.
// Подробное объяснение — на странице /methodology/.
const METHOD_GUIDELINES: Record<string, string> = {
  transport: `Ориентир методики: магистрали не ближе ${NOISE_WARN_M} м (эвристика, не шумовая норма)`,
  industry:
    "Ориентир методики: ориентировочная СЗЗ по классу объекта I–V (радиусы по СанПиН 2.2.1/2.1.1.1200-03)",
  access:
    "Ориентир методики: школа, сад и продукты до 10 минут, метро до 15 минут (эвристика)",
  green:
    "Ориентир методики: парк от 0,5 га в 300 м (по мотивам 3-30-300, не норматив ВОЗ)",
  home: "Ориентир методики: серия, год и материал дома (эвристика)",
  density:
    "Ориентир методики: 10 000–40 000 м²/га застройки (эвристика)",
  wind:
    "Ориентир методики: выбросы не на фасад при господствующем ветре (эвристика)",
};

export type NormTag = "VERIFIED" | "WARNING" | "CRITICAL";

export type NormRow = {
  key: string;
  label: string;
  /** Ориентир методики, с которым сверяется значение (не норматив). */
  claim: string;
  measured: string;
  value: number | null;
  tag: NormTag;
};

/**
 * Сверка 7 факторов v2 с ориентирами методики (не нормативами).
 * Мы работаем от собственных значений и ориентиров методики, без посредников.
 * Пороги severity — презентация: формула остаётся в config/scoring.json.
 */
export function normCrossCheck(building: SelectedBuilding): NormRow[] {
  const model = buildReportModel(building);
  const reasons = model.compactInfo?.reasons ?? [];
  return reasons.map((reason) => {
    const meta = FACTOR_META[reason.key] ?? {
      label: reason.label,
      weight: reason.weight,
      sign: 1 as const,
    };
    const value = reason.value;
    let tag: NormTag = "WARNING";
    if (!reason.gap && value !== null && reason.level !== null) {
      if (reason.tone === "good") tag = "VERIFIED";
      else if (reason.tone === "bad") {
        const critical =
          meta.sign > 0 ? value <= 0.25 : value >= 0.55;
        tag = critical ? "CRITICAL" : "WARNING";
      }
    }
    const measured = value !== null && !reason.gap
      ? `${reason.text} · значение ${value.toFixed(2)}`
      : reason.text;
    return {
      key: reason.key,
      label: meta.label,
      claim: METHOD_GUIDELINES[reason.key] ?? reason.label,
      measured,
      value: reason.gap ? null : value,
      tag,
    };
  });
}

const SITE_CHECKS: Record<string, string> = {
  transport:
    "Встаньте у окна в час пик: слышно ли магистраль? Спросите, какие окна выходят на дорогу.",
  industry:
    "Уточните, что за предприятие рядом и работает ли оно ночью; сверьтесь с розой ветров.",
  access:
    "Пройдите маршрут до метро в час пик и засеките время: «5 минут» считают по прямой, а не по графу улиц.",
  green:
    "Найдите ближайший сквер пешком — есть ли где гулять с ребёнком и собакой.",
  home:
    "Запросите год капремонта и состояние стояков: дом старой серии.",
  density:
    "Посмотрите двор вечером: парковка, машины под окнами, плотность соседей.",
  wind:
    "Сверьте сторону окон с предприятием: при ветре с его стороны выбросы идут на дом.",
};

const DIR_WHERE: Record<string, string> = {
  N: "севере",
  E: "востоке",
  S: "юге",
  W: "западе",
};

const DIR_FROM: Record<string, string> = {
  N: "севера",
  E: "востока",
  S: "юга",
  W: "запада",
};

const DIR_NAME_RU: Record<string, string> = {
  N: "СЕВЕР",
  E: "ВОСТОК",
  S: "ЮГ",
  W: "ЗАПАД",
};

const DIR_TO_RU: Record<string, string> = {
  N: "север",
  E: "восток",
  S: "юг",
  W: "запад",
};

const DIR_ADJ_RU: Record<string, string> = {
  N: "северной",
  E: "восточной",
  S: "южной",
  W: "западной",
};

function floorsWordRu(n: number): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return "этаж";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "этажа";
  return "этажей";
}

/** Чек-лист «что проверить лично» — всегда ровно 3 конкретных пункта. */
export type SiteCheck = { key: string; text: string };

function routeRow(
  dossier: BuildingDossier,
  key: string,
): { walkM: number; minutes: number } | null {
  const row = dossier.synthetic?.detour.rows.find((item) => item.key === key);
  return row ? { walkM: row.walkM, minutes: row.minutes } : null;
}

export function siteChecks(dossier: BuildingDossier): SiteCheck[] {
  const synthetic = dossier.synthetic;
  if (!synthetic) {
    return [
      { key: "transport", text: SITE_CHECKS.transport },
      { key: "access", text: SITE_CHECKS.access },
      { key: "density", text: SITE_CHECKS.density },
    ];
  }
  const noiseSector = nearestActiveNoise(synthetic);
  const solar = synthetic.solar;
  const blocking = solar.blockingSector;
  const swarm = synthetic.swarm;
  const parkingCheck =
    swarm.pressure === null
      ? swarm.state === "no_estimate"
        ? `Парковка: нет достоверной оценки — ${parkingStateReason(
            swarm,
          )}. Числовой балл не показываем. Приезжайте после 19:00 — посмотрите свободные места, состояние подъезда и лифтов.`
        : "Парковка: в радиусе 200 м нет жилых корпусов — оценку парковки не строим. Приезжайте после 19:00 — посмотрите свободные места, состояние подъезда и лифтов."
      : `Парковка и подъезд: оценка свободы парковки в окружении 200 м — ${Math.round(
          swarm.pressure,
        )} из 10${
          swarm.m2PerCar === null
            ? ""
            : `, ~${swarm.m2PerCar} м² свободной от застройки площади на машину при ориентире методики 25 м²`
        } (эвристика по контурам, не измерение двора). Приезжайте после 19:00 — посмотрите свободные места, состояние подъезда и лифтов.`;
  const checks: SiteCheck[] = [
    {
      key: "transport",
      text:
        noiseSector
          ? `Шум: со стороны ${DIR_FROM[noiseSector.sector.dir] ?? "улицы"} проходит ${
              noiseSector.sector.noisyKind === "rail" ? "ж/д" : "улица"
            } в ${Math.round(noiseSector.m)} м. Послушайте фон у окна в час пик (7–9 и 18–20), закройте окно и сравните тишину.`
          : "Шум: больших магистралей и ж/д рядом нет, но проверьте фон со стороны ближайшей улицы в час пик — утром и вечером.",
    },
    {
      key: "solar",
      text:
        blocking && solar.recommendedFloor !== null
          ? solar.recommendedFloor > solar.buildingFloors
            ? `Освещённость: с ${DIR_ADJ_RU[blocking] ?? "западной"} стороны соседний дом перекрывает солнце на всех этажах — проверьте свет в комнатах, если окна выходят на ${DIR_TO_RU[blocking] ?? "запад"}.`
            : `Освещённость: с ${DIR_ADJ_RU[blocking] ?? "западной"} стороны соседний дом затеняет этажи ниже ${solar.recommendedFloor}-го — проверьте свет в комнатах, если окна выходят на ${DIR_TO_RU[blocking] ?? "запад"}.`
          : "Освещённость: тени соседей нет — днём проверьте, не закрывают ли окна деревья, козырьки или соседние корпуса.",
    },
    {
      key: "home",
      text: parkingCheck,
    },
  ];
  return checks.slice(0, 3);
}

// --- Баланс локации: сильные стороны и слабые места -------------------------

export type LocationBalanceTone = "good" | "warn" | "bad";

export type LocationBalanceRow = {
  key: string;
  label: string;
  tone: LocationBalanceTone;
  /** Конкретный физический факт у этого дома. */
  fact: string;
  /** Ориентир методики, от которого отталкиваемся (не норматив). */
  norm: string;
};

/**
 * Шесть главных факторов локации одним сбалансированным списком: конкретный
 * факт и ориентир методики, от которого он отклоняется. Без «парк не в зоне норматива».
 */
function nearestActiveNoise(
  synthetic: BuildingDossier["synthetic"],
): { sector: SyntheticIndices["facade"][number]; m: number } | null {
  if (!synthetic) return null;
  let best: { sector: SyntheticIndices["facade"][number]; m: number } | null = null;
  for (const sector of synthetic.facade) {
    const m = activeNoiseM(sector);
    if (m !== null && (best === null || m < best.m)) best = { sector, m };
  }
  return best;
}

export function locationBalance(dossier: BuildingDossier): LocationBalanceRow[] {
  const synthetic = dossier.synthetic;
  const factor = (key: string) => dossier.factors.find((item) => item.key === key) ?? null;
  const toneOf = (key: string, override?: LocationBalanceTone): LocationBalanceTone => {
    if (override) return override;
    const item = factor(key);
    if (!item || item.missing || item.level === null) return "warn";
    return item.good ? "good" : item.level === "mid" ? "warn" : "bad";
  };
  const fmtM = (value: number) => `${Math.round(value)} м`;
  const fmtMin = (value: number) => `${Math.max(1, Math.round(value))} мин`;

  const transportRow = routeRow(dossier, "transport");
  const schoolRow = routeRow(dossier, "schools");
  const kindergartenRow = routeRow(dossier, "kindergartens");
  const parkRow = routeRow(dossier, "parks");
  const shopsRow = routeRow(dossier, "shops");
  const noise = nearestActiveNoise(synthetic);
  const noiseM = noise?.m ?? null;
  const noiseTone: LocationBalanceTone = isNoiseClose(noiseM)
    ? "bad"
    : isNoiseWarn(noiseM)
      ? "warn"
      : "good";
  const noiseFact =
    noise && noiseM !== null
      ? `Ближайший шум — ${noise.sector.noisyKind === "rail" ? "ж/д" : "автодорога"} в ${fmtM(
          noiseM,
        )}${DIR_WHERE[noise.sector.dir] ? ` (на ${DIR_WHERE[noise.sector.dir]})` : ""}.`
      : `Магистралей и ж/д в пределах ${NOISE_FAR_M} м нет.`;
  const metroTone: LocationBalanceTone = transportRow
    ? transportRow.minutes <= 15
      ? "good"
      : transportRow.minutes <= 20
        ? "warn"
        : "bad"
    : "warn";
  const metroFact = transportRow
    ? `Метро или МЦК — ${fmtMin(transportRow.minutes)} пешком (${fmtM(transportRow.walkM)}).`
    : "Пеший маршрут до метро или МЦК не рассчитан.";

  const industry = synthetic?.timebomb.find((item) => item.key === "industrial") ?? null;
  const indDist = industry && industry.distanceM !== null ? industry.distanceM : null;
  const industryFact =
    indDist !== null
      ? `Ближайший промышленный объект — ${fmtM(indDist)}.`
      : "Промышленных источников в 300 м в данных не найдено — это не значит, что их нет.";
  // Промзона ближе 300 м не может быть «сильной стороной», даже если фактор
  // v2 считает только крупные ТЭЦ и отдаёт высокий балл.
  const industryTone: LocationBalanceTone =
    indDist !== null && indDist < 300
      ? indDist < 150
        ? "bad"
        : "warn"
      : toneOf("industry");

  const accessParts: string[] = [];
  if (schoolRow) accessParts.push(`школа — ${fmtMin(schoolRow.minutes)} (${fmtM(schoolRow.walkM)})`);
  if (kindergartenRow) {
    accessParts.push(
      `детский сад — ${fmtMin(kindergartenRow.minutes)} (${fmtM(kindergartenRow.walkM)})`,
    );
  }
  if (shopsRow) accessParts.push(`продукты — ${fmtMin(shopsRow.minutes)} (${fmtM(shopsRow.walkM)})`);
  const accessFact = accessParts.length
    ? `${accessParts.join(", ")}.`
    : "Пешие маршруты до инфраструктуры не рассчитаны.";
  const schoolClose =
    schoolRow !== null && (schoolRow.minutes <= 12 || schoolRow.walkM < 900);
  const kindergartenClose = kindergartenRow !== null && kindergartenRow.minutes <= 10;
  const shopsClose = shopsRow !== null && shopsRow.minutes <= 8;
  const accessTone: LocationBalanceTone =
    schoolClose && kindergartenClose && shopsClose ? "good" : toneOf("access");

  const greenFact = parkRow
    ? `Ближайший парк или сквер — в ${fmtM(parkRow.walkM)} (${fmtMin(parkRow.minutes)} пешком).`
    : "Ближайший парк или сквер в данных не найден — это не значит, что его нет.";

  const windFactor = factor("wind");
  const windFact =
    windFactor && windFactor.value !== null && windFactor.value <= 0.005
      ? "Господствующий ветер не приносит выбросы на фасад."
      : windFactor?.missing
        ? `Ветер: ${windFactor.missing}.`
        : "Ветер иногда приносит выбросы со стороны промобъектов.";

  const solar = synthetic?.solar ?? null;
  const solarPart = solar
    ? `${solar.buildingFloors} ${floorsWordRu(solar.buildingFloors)} (${Math.round(solar.heightM)} м)`
    : "";
  const buildingYear = dossier.building.year;
  const homeFact = isOperationYearFallback(
    buildingYear,
    dossier.building.yearSource,
  )
    ? `Год постройки — нет данных, в эксплуатации с ${buildingYear}${
        solarPart ? `, ${solarPart}` : ""
      }.`
    : buildingYear
      ? `Дом ${buildingYear} года${solarPart ? `, ${solarPart}` : ""}.`
      : `Год постройки — нет данных${solarPart ? `, ${solarPart}` : ""}.`;

  return [
    {
      key: "quiet",
      label: "Тишина у дома (дороги/ж-д)",
      tone: noiseTone,
      fact: noiseFact,
      norm: `магистрали и ж/д не ближе ${NOISE_WARN_M} м (эвристика, не шумовая норма)`,
    },
    {
      key: "transport",
      label: "Близость метро/МЦК",
      tone: metroTone,
      fact: metroFact,
      norm: "метро или МЦК — до 15 минут пешком (эвристика методики)",
    },
    {
      key: "industry",
      label: "Промышленность",
      tone: industryTone,
      fact: industryFact,
      norm: "промышленный объект не ближе 300 м; радиусы СЗЗ по классам — СанПиН 2.2.1/2.1.1.1200-03, привязка объектов — эвристика",
    },
    {
      key: "access",
      label: "Пешая инфраструктура",
      tone: accessTone,
      fact: accessFact,
      norm: "школа и детский сад — в пределах 10 минут ходьбы, продукты — до 10 минут (эвристика методики)",
    },
    {
      key: "green",
      label: "Зелень и парки",
      tone: toneOf("green"),
      fact: greenFact,
      norm: "парк от 0,5 га в 300 м (эвристика методики по мотивам 3-30-300, не норматив ВОЗ)",
    },
    {
      key: "wind",
      label: "Ветер и выбросы",
      tone: toneOf("wind"),
      fact: windFact,
      norm: "выбросы не идут на фасад при господствующем ветре (эвристика методики)",
    },
    {
      key: "home",
      label: "Дом",
      tone: toneOf("home"),
      fact: homeFact,
      norm: "серия, год постройки и материал дома (эвристика методики)",
    },
  ];
}

// --- Сравнение A vs B ------------------------------------------------------

export type CompareFactor = {
  key: string;
  label: string;
  weight: number;
  /** Известные значения (null — нет данных / не классифицировано). */
  a: number | null;
  b: number | null;
  /** Разница только когда известны оба значения (иначе null, не 0.00). */
  delta: number | null;
  /** Кто сильнее по общему известному фактору; tie — совпадает или нет данных. */
  favor: "A" | "B" | "tie";
  aKnown: boolean;
  bKnown: boolean;
  impact: number;
};

export type Comparison = {
  factors: CompareFactor[];
  /** Общие известные факторы (оба дома знают значение). */
  commonCount: number;
  totalCount: number;
  aKnownCount: number;
  bKnownCount: number;
  /** У домов разная полнота данных. */
  differentCoverage: boolean;
  /** «Сравниваем по N общим факторам из 7» — если общих меньше 7. */
  coverageNote: string | null;
  aStronger: string[];
  bStronger: string[];
  same: string[];
  unknown: string[];
  headline: string;
  text: string;
};

function knownFactorValue(factor: DossierFactor | undefined): number | null {
  if (!factor || factor.missing || factor.value === null) return null;
  return factor.value;
}

function factorFavor(
  key: string,
  a: number | null,
  b: number | null,
): { favor: "A" | "B" | "tie"; impact: number } {
  const meta = FACTOR_META[key];
  if (a === null || b === null || !meta) return { favor: "tie", impact: 0 };
  const diff = (a - b) * meta.sign;
  const impact = Math.abs(a - b) * meta.weight;
  if (Math.abs(diff) < 0.03) return { favor: "tie", impact };
  return { favor: diff > 0 ? "A" : "B", impact };
}

export function compareDossiers(a: BuildingDossier, b: BuildingDossier): Comparison {
  const factors: CompareFactor[] = a.factors.map((factor) => {
    const other = b.factors.find((item) => item.key === factor.key);
    const aValue = knownFactorValue(factor);
    const bValue = knownFactorValue(other);
    const aKnown = aValue !== null;
    const bKnown = bValue !== null;
    const bothKnown = aKnown && bKnown;
    const delta = bothKnown ? (aValue as number) - (bValue as number) : null;
    const { favor, impact } = factorFavor(factor.key, aValue, bValue);
    return {
      key: factor.key,
      label: factor.label,
      weight: factor.weight,
      a: aValue,
      b: bValue,
      delta,
      favor,
      aKnown,
      bKnown,
      impact,
    };
  });

  const aKnownCount = factors.filter((item) => item.aKnown).length;
  const bKnownCount = factors.filter((item) => item.bKnown).length;
  const commonCount = factors.filter((item) => item.aKnown && item.bKnown).length;
  const differentCoverage = aKnownCount !== bKnownCount;
  const coverageNote =
    commonCount < TOTAL_FACTORS
      ? `Сравниваем по ${commonCount} общим факторам из ${TOTAL_FACTORS}`
      : null;

  const ordered = [...factors].sort(
    (x, y) => y.impact - x.impact || y.weight - x.weight,
  );
  const labelOf = (item: CompareFactor) => item.label.toLowerCase();
  const aStronger = ordered.filter((item) => item.favor === "A").map(labelOf);
  const bStronger = ordered.filter((item) => item.favor === "B").map(labelOf);
  const same = ordered
    .filter((item) => item.aKnown && item.bKnown && item.favor === "tie")
    .map(labelOf);
  const unknown = ordered
    .filter((item) => !item.aKnown || !item.bKnown)
    .map(labelOf);

  const headline = "Чем дома отличаются";
  const lines: string[] = [];
  if (aStronger.length > 0) lines.push(`A сильнее: ${aStronger.join(", ")}.`);
  if (bStronger.length > 0) lines.push(`B сильнее: ${bStronger.join(", ")}.`);
  if (same.length > 0) lines.push(`Совпадает: ${same.join(", ")}.`);
  if (lines.length === 0) {
    lines.push(
      commonCount > 0
        ? "По общим факторам различий нет — дома близки."
        : "Общих известных факторов нет — сравнить по факторам пока нельзя.",
    );
  }
  if (coverageNote) lines.push(`${coverageNote}.`);

  return {
    factors,
    commonCount,
    totalCount: TOTAL_FACTORS,
    aKnownCount,
    bKnownCount,
    differentCoverage,
    coverageNote,
    aStronger,
    bStronger,
    same,
    unknown,
    headline,
    text: lines.join(" "),
  };
}

export const PRESET_IDS = [
  { id: 28121119, tag: "01 // СИТИ" },
  { id: 105651752, tag: "02 // ТОП БАЛЛ" },
  { id: 310686398, tag: "03 // СЛАБЫЕ ФАКТОРЫ" },
] as const;
