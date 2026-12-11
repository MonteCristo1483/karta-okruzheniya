import { PMTiles } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { Geometry } from "geojson";
import { footprintAreaM2, lonLatToTileXY } from "./geo-utils";
import type { LonLatPair } from "./geo-utils";
import type { GreenNear } from "./report-model";
import { assetUrl } from "./asset-base";

// Путь относительный — статический экспорт живёт в подпапке
// basePath (/karta-okruzheniya на GitHub Pages). Тот же архив, что у
// источника basemap в map.tsx.
export const BASEMAP_URL = "data/basemap.pmtiles";

// --- «Зелень рядом»: честная эвристика ------------------------------------
// В basemap.pmtiles у слоя green остались только layer/class/name; исходные
// OSM-теги потеряны. Тип объекта выводим из class, названия и формы полигона,
// а в отчёте прямо помечаем это сноской.
export const GREEN_NEAR_RADIUS_M = 600;
export const GREEN_NEAR_LIMIT = 6;

// Зелень читаем прямо из архива: у basemap.pmtiles maxZoom = 14, и MapLibre
// на выборе дома (z16.4) всё равно показывает именно z14 (overzoom). Раньше
// сбор шёл через querySourceFeatures и видел только загруженные тайлы кадра —
// на кадре ~300 м зелень за его краем терялась.
const GREEN_TILE_MAX_ZOOM = 14;
// Ниже z11 подложка слишком грубая: полигоны зелени теряют форму, а мелкие
// скверы пропадают. Это порог остановки каскада.
const GREEN_TILE_MIN_ZOOM = 11;
const GREEN_TILE_TIMEOUT_MS = 8000;

type GreenProps = { layer?: string; class?: string; name?: string };

type GreenTileFeature = {
  props: { layer: string; class: string; name?: string };
  geometry: Geometry;
};

let greenArchive: PMTiles | null = null;

function getGreenArchive(): PMTiles {
  if (!greenArchive) {
    greenArchive = new PMTiles(new URL(assetUrl(BASEMAP_URL), window.location.origin).href);
  }
  return greenArchive;
}

// Кэш декодированных тайлов: соседние дома и переключение домов не тянут
// один и тот же тайл повторно. Ключ — z/x/y.
const greenTileCache = new globalThis.Map<string, Promise<GreenTileFeature[]>>();

function decodeGreenTile(
  buffer: ArrayBuffer,
  z: number,
  x: number,
  y: number,
): GreenTileFeature[] {
  const tile = new VectorTile(new PbfReader(new Uint8Array(buffer)));
  const layer = tile.layers.green;
  if (!layer) return [];
  const features: GreenTileFeature[] = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const props = feature.properties as GreenProps;
    // Слой в архиве общий для подложки; в green попадают только layer=green.
    if (props.layer && props.layer !== "green") continue;
    const geometry = feature.toGeoJSON(x, y, z).geometry;
    if (
      !geometry ||
      (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")
    ) {
      continue;
    }
    features.push({
      props: {
        layer: "green",
        class: typeof props.class === "string" ? props.class : "",
        ...(typeof props.name === "string" && props.name.trim()
          ? { name: props.name }
          : {}),
      },
      geometry,
    });
  }
  return features;
}

function greenTile(
  archive: PMTiles,
  z: number,
  x: number,
  y: number,
): Promise<GreenTileFeature[]> {
  const key = `${z}/${x}/${y}`;
  const cached = greenTileCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(
      () => controller.abort(),
      GREEN_TILE_TIMEOUT_MS,
    );
    try {
      // PMTiles.getZxy распаковывает тайл сам (tileCompression в заголовке).
      const res = await archive.getZxy(z, x, y, controller.signal);
      if (!res) return [];
      return decodeGreenTile(res.data, z, x, y);
    } finally {
      globalThis.clearTimeout(timer);
    }
  })();
  greenTileCache.set(key, pending);
  // Ошибку/таймаут не кэшируем: следующий выбор дома повторит запрос.
  pending.catch(() => {
    if (greenTileCache.get(key) === pending) greenTileCache.delete(key);
  });
  return pending;
}

/** Тайлы zoom, покрывающие bbox центра ±radiusM (обычно 2×2). */
function greenBBox(
  center: LonLatPair,
  radiusM: number,
): [number, number, number, number] {
  const [lon, lat] = center;
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

/** Пересекается ли полигон с bbox (по любой вершине; упрощение для каскада). */
function greenInBBox(
  geom: Geometry,
  box: [number, number, number, number],
): boolean {
  const [minLon, minLat, maxLon, maxLat] = box;
  for (const rings of greenPolygonRings(geom)) {
    for (const ring of rings) {
      for (const [lon, lat] of ring) {
        if (lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat) {
          return true;
        }
      }
    }
  }
  return false;
}

function greenTileRange(
  center: LonLatPair,
  radiusM: number,
  zoom: number,
): [number, number][] {
  const [minLon, minLat, maxLon, maxLat] = greenBBox(center, radiusM);
  const [x0, y0] = lonLatToTileXY(minLon, maxLat, zoom);
  const [x1, y1] = lonLatToTileXY(maxLon, minLat, zoom);
  const tiles: [number, number][] = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
      tiles.push([x, y]);
    }
  }
  return tiles;
}

function greenLocalProjector(center: LonLatPair): (p: LonLatPair) => LonLatPair {
  const [lon0, lat0] = center;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  return ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * 111320];
}

function greenPolygonRings(geom: Geometry): LonLatPair[][][] {
  if (geom.type === "Polygon") return [geom.coordinates as LonLatPair[][]];
  if (geom.type === "MultiPolygon") return geom.coordinates as unknown as LonLatPair[][][];
  return [];
}

function ringPerimeterM(ring: LonLatPair[]): number {
  if (ring.length < 2) return 0;
  const project = greenLocalProjector(ring[0]);
  let perimeter = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = project(ring[i]);
    const [bx, by] = project(ring[i + 1]);
    perimeter += Math.hypot(bx - ax, by - ay);
  }
  return perimeter;
}

/** Вытянутость: perimeter² / (4π·площадь). Круг ≈ 1, полоса заметно больше. */
function greenElongation(geom: Geometry, areaM2: number): number {
  if (areaM2 <= 0) return 0;
  let perimeter = 0;
  for (const rings of greenPolygonRings(geom)) {
    if (rings[0]) perimeter += ringPerimeterM(rings[0]);
  }
  return (perimeter * perimeter) / (4 * Math.PI * areaM2);
}

/** Расстояние от дома до ближайшей точки полигона; внутри зелени — 0. */
function distanceToGreenM(geom: Geometry, center: LonLatPair): number {
  const project = greenLocalProjector(center);
  const insideRing = (ring: LonLatPair[]): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = project(ring[i]);
      const [xj, yj] = project(ring[j]);
      if (
        (yi > 0) !== (yj > 0) &&
        0 < ((xj - xi) * -yi) / (yj - yi) + xi
      ) {
        inside = !inside;
      }
    }
    return inside;
  };
  let best = Infinity;
  for (const rings of greenPolygonRings(geom)) {
    if (!rings.length) continue;
    const outer = rings[0];
    const inHole = rings
      .slice(1)
      .some((hole) => hole.length >= 4 && insideRing(hole));
    if (outer.length >= 4 && insideRing(outer) && !inHole) return 0;
    for (const ring of rings) {
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, ay] = project(ring[i]);
        const [bx, by] = project(ring[i + 1]);
        const abx = bx - ax;
        const aby = by - ay;
        const len2 = abx * abx + aby * aby;
        const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * abx + ay * aby) / len2)) : 0;
        const d = Math.hypot(ax + t * abx, ay + t * aby);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

function greenLocalBBox(
  geom: Geometry,
  center: LonLatPair,
): [number, number, number, number] {
  const project = greenLocalProjector(center);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rings of greenPolygonRings(geom)) {
    for (const ring of rings) {
      for (const point of ring) {
        const [x, y] = project(point);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return [minX, minY, maxX, maxY];
}

function classifyGreen(
  props: GreenProps,
  areaM2: number,
  elongation: number,
): { type: GreenNear["type"]; label: string } | null {
  const hectares = areaM2 / 10000;
  const name = typeof props.name === "string" ? props.name.trim() : "";
  const lower = name.toLowerCase();
  if (props.class === "wood") {
    return { type: "wood", label: hectares >= 50 ? "Лесопарк" : "Роща" };
  }
  if (lower.includes("бульвар")) return { type: "boulevard", label: "Бульвар" };
  if (lower.includes("сквер")) return { type: "square", label: "Сквер" };
  if (lower.includes("парк")) return { type: "park", label: "Парк" };
  if (name) {
    return hectares >= 10
      ? { type: "park", label: "Парк" }
      : { type: "square", label: "Сквер" };
  }
  if (elongation > 3.5 && hectares < 10) {
    return { type: "boulevard", label: "Бульвар" };
  }
  if (hectares >= 10) return { type: "park", label: "Парк (безымянный)" };
  if (hectares >= 0.5) return { type: "yard", label: "Озеленение" };
  return null;
}

function rankGreenNear(
  features: GreenTileFeature[],
  center: LonLatPair,
  radiusM: number,
  sourceZoom: number,
): GreenNear[] {
  const candidates: {
    green: GreenNear;
    box: [number, number, number, number];
    key: string;
  }[] = [];
  for (const feature of features) {
    const props = feature.props;
    if (props.layer !== "green") continue;
    const geometry = feature.geometry;
    const area = footprintAreaM2(geometry);
    if (!(area > 0)) continue;
    const distance = distanceToGreenM(geometry, center);
    if (!Number.isFinite(distance) || distance > radiusM) continue;
    const classified = classifyGreen(props, area, greenElongation(geometry, area));
    if (!classified) continue;
    const name =
      typeof props.name === "string" && props.name.trim()
        ? props.name.trim()
        : undefined;
    candidates.push({
      green: {
        type: classified.type,
        label: classified.label,
        ...(name ? { name } : {}),
        distance: Math.round(distance),
        area: Math.round(area),
        sourceZoom,
      },
      box: greenLocalBBox(geometry, center),
      key: `${classified.type}|${name?.toLowerCase() ?? ""}`,
    });
  }
  // Крупные полигоны tippecanoe режет по границам тайлов: куски одного
  // объекта с пересекающимися bbox склеиваем, оставляя крупнейший.
  const kept: typeof candidates = [];
  for (const candidate of candidates.sort((a, b) => b.green.area - a.green.area)) {
    const duplicate = kept.some(
      (other) =>
        other.key === candidate.key &&
        !(
          candidate.box[2] < other.box[0] ||
          candidate.box[0] > other.box[2] ||
          candidate.box[3] < other.box[1] ||
          candidate.box[1] > other.box[3]
        ),
    );
    if (!duplicate) kept.push(candidate);
  }
  return kept
    .map((candidate) => candidate.green)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, GREEN_NEAR_LIMIT);
}

/**
 * Зелень в радиусе от центра — из тайлов basemap.pmtiles, а не из кадра карты.
 *
 * Каскад зумов 14→11: если в bbox дома на зуме нет ни одной green-фичи,
 * берём следующий, более мелкий (контуры упрощены, но зелень видна).
 * `null` — данные получить не удалось (сеть/декодирование) или зелени нет
 * ни на одном зуме (пробел данных): UI честно пишет «Недостаточно данных».
 * Пустой массив — зелень в bbox есть, но в 600 м ничего не классифицировалось.
 */
export async function fetchGreenNear(
  center: LonLatPair,
  radiusM: number = GREEN_NEAR_RADIUS_M,
  archive: PMTiles = getGreenArchive(),
): Promise<GreenNear[] | null> {
  try {
    const header = await archive.getHeader();
    const top = Math.min(GREEN_TILE_MAX_ZOOM, header.maxZoom);
    const bottom = Math.max(GREEN_TILE_MIN_ZOOM, header.minZoom);
    if (top < bottom) return [];
    const box = greenBBox(center, radiusM);
    for (let zoom = top; zoom >= bottom; zoom--) {
      const tiles = greenTileRange(center, radiusM, zoom);
      const batches = await Promise.all(
        tiles.map(([x, y]) => greenTile(archive, zoom, x, y)),
      );
      const inBox = batches
        .flat()
        .filter((feature) => greenInBBox(feature.geometry, box));
      if (!inBox.length) continue;
      return rankGreenNear(inBox, center, radiusM, zoom);
    }
    // Зелени вокруг дома нет ни на одном зуме — это пробел данных подложки,
    // а не «не нашли»: отчёт должен честно показать «Недостаточно данных».
    return null;
  } catch {
    return null;
  }
}
