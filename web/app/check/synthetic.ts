// Синтетические индексы /check: геометрия района, которой нет ни в ЦИАН, ни
// в Яндексе. Всё считается по реальным контурам buildings.geojson и
// redzones.geojson, поэтому модуль чистый: данные приносит data-loader.
//
// 01 FACADE  — секторный рентген окон N/E/S/W: дистанция стена-к-стене,
//              высота соседа, ближайшая шумная трасса и её перекрытие.
// 02 SOLAR   — колодец: минимальный солнечный этаж по тени соседей.
// 03 DETOUR  — коэффициент крюка: пешком по маршруту vs «по прямой».
// 04 SWARM   — давление человейника и парковки в радиусе 200 м.
// 05 TIMEBOMB— стройки, промзоны и рельсы в 300 м: метры и азимут.
// 06 LAST MILE — реальные наезды на пешеходов (ГИБДД / dtp-stat.ru):
//              250 м от дома, буфер 40 м вдоль пеших маршрутов и стройки.

import type { Geometry } from "geojson";
import { footprintAreaM2, geometryCenter } from "../geo-utils";

export type FacadeDir = "N" | "E" | "S" | "W";
export type FacadeStatus = "OPTIMAL" | "WARNING" | "CRITICAL";
export type FacadeAdvice = "TAKE" | "NEUTRAL" | "AVOID";

export type FacadeSector = {
  dir: FacadeDir;
  label: string;
  /** Минимальная дистанция стена-к-стене до соседа в секторе, м. */
  neighborM: number | null;
  /** Высота этого соседа, м. */
  neighborHeightM: number | null;
  /** Ближайшая шумная трасса/ж-д в секторе, м. */
  noisyM: number | null;
  /** Трасса перекрыта ближним соседом. */
  noisyOccluded: boolean;
  status: FacadeStatus;
  advice: FacadeAdvice;
};

export type SolarIndex = {
  floors: number;
  /** Этажность дома для разреза: не ниже 12, если высота из OSM — стилобат. */
  buildingFloors: number;
  heightM: number;
  /** null — «с любого этажа»: тени соседей не достают. */
  recommendedFloor: number | null;
  /** Минимальная дистанция «окна-в-окна» по всем секторам, м. */
  minWallDistM: number | null;
  /** Максимальная высота тени соседа на фасаде, м. */
  shadowM: number;
  /** Сектор, который даёт эту тень. */
  shadowDir: FacadeDir | null;
};

export type DetourRow = {
  key: string;
  label: string;
  straightM: number;
  walkM: number;
  minutes: number;
  ratio: number;
};

export type DetourIndex = {
  rows: DetourRow[];
  maxRatio: number | null;
};

export type SwarmIndex = {
  /** Жилых корпусов вокруг, шт. */
  residential: number;
  /** Всего корпусов вокруг, шт. */
  total: number;
  footprintM2: number;
  floorAreaM2: number;
  flats: number;
  cars: number;
  /** Свободная площадь квартала: πR² − застройка, м². */
  courtyardM2: number;
  /** Площадь двора на один автомобиль, м² (норма ~25). */
  m2PerCar: number | null;
  /** 0..10, где 10 — свободно, 1–3 — жёсткий человейник. */
  pressure: number;
};

export type TimebombKey = "construction" | "industrial" | "railway";

export type TimebombItem = {
  key: TimebombKey;
  label: string;
  distanceM: number | null;
  sector: FacadeDir | null;
  /** GIS — полигон/линия из redzones, PENALTY — дистанция из breakdown. */
  source: "GIS" | "PENALTY";
};

/** Контур соседнего корпуса в метрах от центра дома: [dxM, dyM], север вверх. */
export type SiteFootprint = {
  rings: [number, number][][];
  height: number;
  minDistM: number;
};

/** Линии трасс/ж-д/строек в радиусе 200 м, метры от центра дома. */
export type SiteRedzone = {
  kind: "road" | "rail" | "construction" | "industrial";
  lines: [number, number][][];
  distanceM: number;
  /** Полигон (стройка/промзона) или линия (трасса/ж-д). */
  polygon: boolean;
};

/** Наезд на пешехода на генплане: [dxM, dyM, severityWeight]. */
export type SiteCrash = [number, number, number];

/** Генплан участка: реальная геометрия двора 250×250 м. */
export type SiteModel = {
  targetRings: [number, number][][];
  footprints: SiteFootprint[];
  redzones: SiteRedzone[];
  /** Пеший маршрут до транспорта, метры от центра. */
  routeLine: [number, number][];
  /** Реальные наезды на пешеходов в радиусе 140 м, метры от центра. */
  crashes: SiteCrash[];
};

/** Слой ГИБДД: [lon, lat, severityWeight, year], сжатый до 5 знаков. */
export type SyntheticCrash = [number, number, number, number];

export type SyntheticCrashes = {
  meta?: { source?: string; years?: number[]; total?: number };
  items: SyntheticCrash[];
} | null;

/** Безопасность последней мили: наезды на пешеходов и активные стройки. */
export type PedestrianSafety = {
  /** Наезды в радиусе 250 м от дома, шт. */
  crashes250m: number;
  /** Из них тяжёлые/с погибшими (severityWeight ≥ 2). */
  severe250m: number;
  /** Наезды в буфере 40 м вдоль маршрута до школы. */
  schoolRouteCrashes: number;
  /** Наезды в буфере 40 м вдоль маршрута до транспорта. */
  transportRouteCrashes: number;
  /** Активные стройплощадки (полигоны construction) в радиусе 350 м. */
  constructionCount350m: number;
  /** Годы среза ГИБДД и всего точек в слое. */
  years: [number, number] | null;
  total: number;
};

export type SyntheticIndices = {
  facade: FacadeSector[];
  bestDir: FacadeDir | null;
  worstDir: FacadeDir | null;
  solar: SolarIndex;
  detour: DetourIndex;
  swarm: SwarmIndex;
  timebomb: TimebombItem[];
  safety: PedestrianSafety;
  site: SiteModel;
  metrics: { buildings: number; redzones: boolean; routes: boolean };
};

// --- Входные данные (структурно совместимы с RawBuildingFeature) -----------

export type GeometryLike = { type: string; coordinates: unknown };

export type SyntheticBuilding = {
  properties: {
    id: number;
    height?: number | null;
    is_home?: boolean | number | string | null;
  };
  geometry: GeometryLike;
};

export type SyntheticZone = {
  properties: { kind?: string | null; class?: string | null };
  geometry: GeometryLike;
};

export type SyntheticPenalties = Record<
  string,
  { distance_m?: number | null } | null
> | null;

export type SyntheticRoutes = {
  categories?: Record<
    string,
    { minutes?: number; distance_m?: number; geometry?: { coordinates?: unknown } }
  >;
  breakdown?: { penalties?: SyntheticPenalties };
} | null;

export type SyntheticInput = {
  center: [number, number];
  rings: [number, number][][] | null;
  heightM: number | null;
  targetId: number;
  buildings: readonly SyntheticBuilding[];
  redzones: readonly SyntheticZone[] | null;
  routes: SyntheticRoutes;
  penalties: SyntheticPenalties;
  crashes: SyntheticCrashes;
};

// --- Константы -------------------------------------------------------------

const DEG = Math.PI / 180;
const M_LAT = 110574;
const FLOOR_M = 3;
const DEFAULT_HEIGHT_M = 24;
const SUN_ELEVATION_DEG = 19;
const SUN_TAN = Math.tan(SUN_ELEVATION_DEG * DEG);
const FACADE_RADIUS_M = 180;
const SITE_RADIUS_M = 180;
const SITE_ZONE_RADIUS_M = 200;
const SITE_AREA_ZONE_RADIUS_M = 250;
const SWARM_RADIUS_M = 200;
const CANDIDATE_RADIUS_M = 260;
const SITE_MAX_FOOTPRINTS = 60;
const SITE_MAX_REDZONES = 24;
const SITE_MAX_POINTS = 40;
const CRASH_RADIUS_M = 250;
const CRASH_SITE_RADIUS_M = 140;
const CRASH_ROUTE_BUFFER_M = 40;
const CONSTRUCTION_RADIUS_M = 350;
const SITE_MAX_CRASHES = 80;

const DIR_ORDER: FacadeDir[] = ["N", "E", "S", "W"];
const DIR_LABEL: Record<FacadeDir, string> = {
  N: "Север",
  E: "Восток",
  S: "Юг",
  W: "Запад",
};

// --- Геометрия -------------------------------------------------------------

type LonLat = [number, number];
type Seg = { ax: number; ay: number; bx: number; by: number };

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseRing(raw: unknown): LonLat[] {
  if (!Array.isArray(raw)) return [];
  const points: LonLat[] = [];
  for (const item of raw) {
    if (!Array.isArray(item)) continue;
    const lon = num(item[0]);
    const lat = num(item[1]);
    if (lon === null || lat === null) continue;
    const prev = points[points.length - 1];
    if (prev && Math.abs(prev[0] - lon) < 1e-9 && Math.abs(prev[1] - lat) < 1e-9) {
      continue;
    }
    points.push([lon, lat]);
  }
  if (points.length >= 3) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first[0] - last[0]) > 1e-9 || Math.abs(first[1] - last[1]) > 1e-9) {
      points.push([first[0], first[1]]);
    }
  }
  return points;
}

/** Все контуры геометрии: Polygon/MultiPolygon/LineString/MultiLineString. */
function geometryRings(geometry: GeometryLike): LonLat[][] {
  const coords = geometry.coordinates;
  if (!Array.isArray(coords)) return [];
  switch (geometry.type) {
    case "LineString":
      return [parseRing(coords)];
    case "MultiLineString":
      return (coords as unknown[]).flatMap((line) =>
        Array.isArray(line) ? [parseRing(line)] : [],
      );
    case "Polygon":
      return (coords as unknown[]).flatMap((ring) =>
        Array.isArray(ring) ? [parseRing(ring)] : [],
      );
    case "MultiPolygon":
      return (coords as unknown[]).flatMap((polygon) =>
        Array.isArray(polygon)
          ? polygon.flatMap((ring) => (Array.isArray(ring) ? [parseRing(ring)] : []))
          : [],
      );
    default:
      return [];
  }
}

function projector(origin: LonLat): (point: LonLat) => [number, number] {
  const kx = 111320 * Math.cos(origin[1] * DEG);
  return (point) => [(point[0] - origin[0]) * kx, (point[1] - origin[1]) * M_LAT];
}

function ringSegments(
  rings: LonLat[][],
  project: (point: LonLat) => [number, number],
): Seg[] {
  const segments: Seg[] = [];
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = project(ring[i]);
      const b = project(ring[i + 1]);
      segments.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1] });
    }
  }
  return segments;
}

function closestOnSeg(px: number, py: number, seg: Seg): { d2: number; qx: number; qy: number } {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - seg.ax) * dx + (py - seg.ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = seg.ax + t * dx;
  const qy = seg.ay + t * dy;
  const ex = px - qx;
  const ey = py - qy;
  return { d2: ex * ex + ey * ey, qx, qy };
}

/** Сегменты пешего маршрута из routes.categories[key].geometry. */
function routeSegments(
  routes: SyntheticRoutes,
  key: string,
  project: (point: LonLat) => [number, number],
): Seg[] {
  const coords = routes?.categories?.[key]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return [];
  return ringSegments([parseRing(coords)], project);
}

/** Минимальная дистанция точки до набора сегментов, м. */
function minDistanceToSegments(px: number, py: number, segments: Seg[]): number {
  let best = Infinity;
  for (const seg of segments) {
    const { d2 } = closestOnSeg(px, py, seg);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** Дистанция между двумя наборами контуров + ближайшая точка второго. */
function segmentSetDistance(
  target: Seg[],
  other: Seg[],
): { dist: number; qx: number; qy: number } | null {
  if (!target.length || !other.length) return null;
  let bestD2 = Infinity;
  let bestQx = 0;
  let bestQy = 0;
  for (const os of other) {
    for (const ts of target) {
      const e1 = closestOnSeg(os.ax, os.ay, ts);
      if (e1.d2 < bestD2) {
        bestD2 = e1.d2;
        bestQx = os.ax;
        bestQy = os.ay;
      }
      const e2 = closestOnSeg(os.bx, os.by, ts);
      if (e2.d2 < bestD2) {
        bestD2 = e2.d2;
        bestQx = os.bx;
        bestQy = os.by;
      }
      const t1 = closestOnSeg(ts.ax, ts.ay, os);
      if (t1.d2 < bestD2) {
        bestD2 = t1.d2;
        bestQx = t1.qx;
        bestQy = t1.qy;
      }
      const t2 = closestOnSeg(ts.bx, ts.by, os);
      if (t2.d2 < bestD2) {
        bestD2 = t2.d2;
        bestQx = t2.qx;
        bestQy = t2.qy;
      }
    }
  }
  return { dist: Math.sqrt(bestD2), qx: bestQx, qy: bestQy };
}

function dirOf(dx: number, dy: number): FacadeDir {
  const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  if (bearing >= 315 || bearing < 45) return "N";
  if (bearing < 135) return "E";
  if (bearing < 225) return "S";
  return "W";
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Контур в метрах от центра; длинные кольца прореживаются для компактности. */
function siteRings(
  rings: LonLat[][],
  project: (point: LonLat) => [number, number],
  maxPoints = SITE_MAX_POINTS,
): [number, number][][] {
  const out: [number, number][][] = [];
  for (const ring of rings) {
    if (ring.length < 4) continue;
    const projected = ring.map((point) => project(point));
    const step = Math.max(1, Math.ceil(projected.length / maxPoints));
    const compact: [number, number][] = [];
    for (let i = 0; i < projected.length; i += step) {
      compact.push([round1(projected[i][0]), round1(projected[i][1])]);
    }
    const first = projected[0];
    const tail = compact[compact.length - 1];
    if (!tail || tail[0] !== round1(first[0]) || tail[1] !== round1(first[1])) {
      compact.push([round1(first[0]), round1(first[1])]);
    }
    if (compact.length >= 3) out.push(compact);
  }
  return out;
}

function siteZoneKind(zone: SyntheticZone): SiteRedzone["kind"] | null {
  const kind = zone.properties.kind ?? "";
  const klass = zone.properties.class ?? "";
  if (kind === "road") return "road";
  if (kind === "railway" || kind === "rail" || klass === "rail") return "rail";
  if (kind === "construction") return "construction";
  if (kind === "industrial") return "industrial";
  return null;
}

// --- Расчёт ---------------------------------------------------------------

type SectorAccum = {
  neighborM: number | null;
  neighborHeightM: number | null;
  noisyM: number | null;
};

function emptySectors(): Record<FacadeDir, SectorAccum> {
  return {
    N: { neighborM: null, neighborHeightM: null, noisyM: null },
    E: { neighborM: null, neighborHeightM: null, noisyM: null },
    S: { neighborM: null, neighborHeightM: null, noisyM: null },
    W: { neighborM: null, neighborHeightM: null, noisyM: null },
  };
}

function isResidential(value: unknown): boolean {
  return (
    value === true ||
    value === 1 ||
    value === "1" ||
    value === "true" ||
    value === undefined ||
    value === null
  );
}

function isRoad(zone: SyntheticZone): boolean {
  return zone.properties.kind === "road";
}

function isRail(zone: SyntheticZone): boolean {
  const kind = zone.properties.kind ?? "";
  const klass = zone.properties.class ?? "";
  return kind === "railway" || kind === "rail" || klass === "rail";
}

const ROUTE_META: { key: string; label: string }[] = [
  { key: "transport", label: "Транспорт" },
  { key: "schools", label: "Школа" },
  { key: "parks", label: "Парк" },
  { key: "kindergartens", label: "Сад" },
  { key: "shops", label: "Магазины" },
];

export function computeSynthetic(input: SyntheticInput): SyntheticIndices {
  const { center, rings, heightM, targetId, buildings, redzones, routes, penalties, crashes } = input;
  const project = projector(center);
  const targetSegs = ringSegments(rings ?? [], project);
  const sectors = emptySectors();

  // Последняя миля: реальные наезды на пешеходов ГИБДД в 250 м, на генплане
  // (140 м) и в буфере 40 м вдоль пеших маршрутов до школы и транспорта.
  const schoolSegments = routeSegments(routes, "schools", project);
  const transportSegments = routeSegments(routes, "transport", project);
  const crashItems = crashes && Array.isArray(crashes.items) ? crashes.items : [];
  let crashes250m = 0;
  let severe250m = 0;
  let schoolRouteCrashes = 0;
  let transportRouteCrashes = 0;
  const siteCrashes: { dx: number; dy: number; severity: number; dist: number }[] = [];

  for (const item of crashItems) {
    if (!Array.isArray(item)) continue;
    const lon = num(item[0]);
    const lat = num(item[1]);
    const severity = num(item[2]);
    if (lon === null || lat === null || severity === null) continue;
    const [dx, dy] = project([lon, lat]);
    const dist = Math.hypot(dx, dy);
    if (dist <= CRASH_RADIUS_M) {
      crashes250m += 1;
      if (severity >= 2) severe250m += 1;
      if (dist <= CRASH_SITE_RADIUS_M) {
        siteCrashes.push({ dx, dy, severity, dist });
      }
    }
    if (
      schoolSegments.length &&
      minDistanceToSegments(dx, dy, schoolSegments) <= CRASH_ROUTE_BUFFER_M
    ) {
      schoolRouteCrashes += 1;
    }
    if (
      transportSegments.length &&
      minDistanceToSegments(dx, dy, transportSegments) <= CRASH_ROUTE_BUFFER_M
    ) {
      transportRouteCrashes += 1;
    }
  }
  siteCrashes.sort((a, b) => a.dist - b.dist);
  const siteCrashMarkers: SiteCrash[] = siteCrashes
    .slice(0, SITE_MAX_CRASHES)
    .map((crash) => [round1(crash.dx), round1(crash.dy), crash.severity]);
  let constructionCount350m = 0;

  let residential = 0;
  let total = 0;
  let footprintM2 = 0;
  let floorAreaM2 = 0;
  const siteFootprints: SiteFootprint[] = [];

  for (const building of buildings) {
    if (building.properties.id === targetId) continue;
    const centerPoint = geometryCenter(building.geometry as unknown as Geometry);
    if (!centerPoint) continue;
    const local = project(centerPoint);
    const centerDist = Math.hypot(local[0], local[1]);
    if (centerDist > CANDIDATE_RADIUS_M) continue;

    const neighborRings = geometryRings(building.geometry);
    const neighborSegs = ringSegments(neighborRings, project);
    const nearest = segmentSetDistance(targetSegs, neighborSegs);
    const wallDist = nearest ? nearest.dist : centerDist;
    const height = num(building.properties.height) ?? DEFAULT_HEIGHT_M;

    if (
      (centerDist <= SITE_RADIUS_M || wallDist <= SITE_RADIUS_M) &&
      siteFootprints.length < SITE_MAX_FOOTPRINTS
    ) {
      const ringsM = siteRings(neighborRings, project);
      if (ringsM.length) {
        siteFootprints.push({
          rings: ringsM,
          height: Math.round(height),
          minDistM: round1(wallDist),
        });
      }
    }

    if (wallDist <= FACADE_RADIUS_M) {
      const qx = nearest ? nearest.qx : local[0];
      const qy = nearest ? nearest.qy : local[1];
      const dir = dirOf(qx, qy);
      const acc = sectors[dir];
      if (acc.neighborM === null || wallDist < acc.neighborM) {
        acc.neighborM = wallDist;
        acc.neighborHeightM = height;
      }
    }

    if (centerDist <= SWARM_RADIUS_M || wallDist <= SWARM_RADIUS_M) {
      total += 1;
      const footprint = footprintAreaM2(building.geometry as unknown as Geometry);
      footprintM2 += footprint;
      if (isResidential(building.properties.is_home)) {
        residential += 1;
        floorAreaM2 += footprint * (height / FLOOR_M);
      }
    }
  }

  // Шум: трассы и ж/д из redzones, сектор — по ближайшей точке линии.
  if (redzones) {
    for (const zone of redzones) {
      if (!isRoad(zone) && !isRail(zone)) continue;
      const zoneSegs = ringSegments(geometryRings(zone.geometry), project);
      const nearest = segmentSetDistance(targetSegs, zoneSegs);
      if (!nearest) continue;
      const dir = dirOf(nearest.qx, nearest.qy);
      const acc = sectors[dir];
      if (acc.noisyM === null || nearest.dist < acc.noisyM) {
        acc.noisyM = nearest.dist;
      }
    }
  }

  // Генплан: линии трасс, ж/д и полигоны строек/промзон в радиусе 250 м.
  const siteRedzones: SiteRedzone[] = [];
  if (redzones) {
    for (const zone of redzones) {
      const kind = siteZoneKind(zone);
      if (!kind) continue;
      const zoneRings = geometryRings(zone.geometry);
      const nearest = segmentSetDistance(
        targetSegs,
        ringSegments(zoneRings, project),
      );
      if (!nearest) continue;
      if (kind === "construction" && nearest.dist <= CONSTRUCTION_RADIUS_M) {
        constructionCount350m += 1;
      }
      const polygon = zone.geometry.type === "Polygon" || zone.geometry.type === "MultiPolygon";
      const radius = polygon ? SITE_AREA_ZONE_RADIUS_M : SITE_ZONE_RADIUS_M;
      if (nearest.dist > radius) continue;
      const lines = siteRings(zoneRings, project, 60);
      if (!lines.length) continue;
      siteRedzones.push({
        kind,
        lines,
        distanceM: round1(nearest.dist),
        polygon,
      });
    }
    // Полигоны строек/промзон важнее линий: сначала они, затем по дистанции.
    siteRedzones.sort((a, b) =>
      a.polygon === b.polygon
        ? a.distanceM - b.distanceM
        : a.polygon
          ? -1
          : 1,
    );
    siteRedzones.splice(SITE_MAX_REDZONES);
  }

  const facade: FacadeSector[] = DIR_ORDER.map((dir) => {
    const acc = sectors[dir];
    const occluded =
      acc.neighborM !== null && acc.noisyM !== null && acc.neighborM < acc.noisyM;
    const noisyCritical =
      acc.noisyM !== null && !occluded && acc.noisyM < 80;
    const wallCritical = acc.neighborM !== null && acc.neighborM < 30;
    let status: FacadeStatus;
    if (noisyCritical || wallCritical) {
      status = "CRITICAL";
    } else if (
      (acc.neighborM === null || acc.neighborM >= 60) &&
      (acc.noisyM === null || acc.noisyM >= 120)
    ) {
      status = "OPTIMAL";
    } else {
      status = "WARNING";
    }
    const advice: FacadeAdvice =
      status === "OPTIMAL" ? "TAKE" : status === "CRITICAL" ? "AVOID" : "NEUTRAL";
    return {
      dir,
      label: DIR_LABEL[dir],
      neighborM: acc.neighborM === null ? null : round1(acc.neighborM),
      neighborHeightM: acc.neighborHeightM,
      noisyM: acc.noisyM === null ? null : round1(acc.noisyM),
      noisyOccluded: occluded,
      status,
      advice,
    };
  });

  const sectorScore = (sector: FacadeSector): number =>
    Math.min(sector.noisyM ?? 300, 300) +
    Math.min(sector.neighborM ?? 200, 200) * 0.7 +
    (sector.noisyOccluded ? 60 : 0);
  const sortedSectors = [...facade].sort((a, b) => sectorScore(b) - sectorScore(a));
  const bestDir = sortedSectors[0]?.dir ?? null;
  const worstDir = sortedSectors[sortedSectors.length - 1]?.dir ?? null;

  // Солнце: тень соседа на фасаде = H − d·tan(19°). Юг/восток/запад.
  let shadowM = 0;
  let shadowDir: FacadeDir | null = null;
  for (const dir of ["S", "E", "W"] as const) {
    const sector = facade.find((item) => item.dir === dir);
    if (!sector || sector.neighborM === null || sector.neighborHeightM === null) continue;
    const shadow = sector.neighborHeightM - sector.neighborM * SUN_TAN;
    if (shadow > shadowM) {
      shadowM = shadow;
      shadowDir = dir;
    }
  }
  const wallDistances = facade
    .map((sector) => sector.neighborM)
    .filter((value): value is number => value !== null);
  const minWallDistM = wallDistances.length ? Math.min(...wallDistances) : null;
  const rawHeight = heightM !== null && heightM > 0 ? heightM : null;
  // Высота из OSM часто приходит от мелкого стилобата (башня Федерация,
  // 28121119, — 9 м в полигоне): для этажности берём 36 м и пол в 12 этажей,
  // чтобы разрез и степпер не зажимали пользователя в «3 эт. из 3».
  const knownHeight = rawHeight !== null && rawHeight >= 9 ? rawHeight : null;
  const height = knownHeight ?? 36;
  const buildingFloors =
    knownHeight !== null
      ? Math.max(1, Math.round(knownHeight / FLOOR_M))
      : Math.max(12, Math.round(36 / FLOOR_M));
  const solar: SolarIndex = {
    floors: buildingFloors,
    buildingFloors,
    heightM: height,
    recommendedFloor: shadowM > 0.5 ? Math.ceil(shadowM / FLOOR_M) + 1 : null,
    minWallDistM,
    shadowM: round1(Math.max(0, shadowM)),
    shadowDir,
  };

  // Крюк: реальная пешая дистанция vs прямая до конечной точки маршрута.
  const detourRows: DetourRow[] = [];
  for (const meta of ROUTE_META) {
    const route = routes?.categories?.[meta.key];
    if (!route) continue;
    const walkM = num(route.distance_m);
    const minutes = num(route.minutes);
    const coords = route.geometry?.coordinates;
    if (walkM === null || walkM <= 0 || !Array.isArray(coords) || coords.length === 0) {
      continue;
    }
    const last = coords[coords.length - 1];
    if (!Array.isArray(last)) continue;
    const start = coords[0];
    const lon = num(last[0]);
    const lat = num(last[1]);
    if (lon === null || lat === null) continue;
    // Прямая считается от выхода из дома (первая точка маршрута): центр
    // большого корпуса даёт крюк < 1, что физически невозможно.
    const origin =
      Array.isArray(start) && num(start[0]) !== null && num(start[1]) !== null
        ? ([num(start[0]) as number, num(start[1]) as number] as LonLat)
        : center;
    const [x0, y0] = project(origin);
    const [x1, y1] = project([lon, lat]);
    const straightM = Math.hypot(x1 - x0, y1 - y0);
    if (straightM < 10) continue;
    detourRows.push({
      key: meta.key,
      label: meta.label,
      straightM: round1(straightM),
      walkM: round1(walkM),
      minutes: minutes === null ? 0 : round1(minutes),
      ratio: round2(walkM / straightM),
    });
  }
  const detour: DetourIndex = {
    rows: detourRows,
    maxRatio: detourRows.length
      ? Math.max(...detourRows.map((row) => row.ratio))
      : null,
  };

  // Пеший выход к транспорту: реальный граф улиц в метрах от центра дома.
  const routeLine: [number, number][] = [];
  const transportCoords = routes?.categories?.transport?.geometry?.coordinates;
  if (Array.isArray(transportCoords) && transportCoords.length >= 2) {
    const step = Math.max(1, Math.ceil(transportCoords.length / 80));
    for (let i = 0; i < transportCoords.length; i += step) {
      const point = transportCoords[i];
      if (!Array.isArray(point)) continue;
      const lon = num(point[0]);
      const lat = num(point[1]);
      if (lon === null || lat === null) continue;
      const [dx, dy] = project([lon, lat]);
      routeLine.push([round1(dx), round1(dy)]);
    }
    const lastPoint = transportCoords[transportCoords.length - 1];
    if (Array.isArray(lastPoint)) {
      const lon = num(lastPoint[0]);
      const lat = num(lastPoint[1]);
      if (lon !== null && lat !== null) {
        const [dx, dy] = project([lon, lat]);
        const tail = routeLine[routeLine.length - 1];
        if (!tail || tail[0] !== round1(dx) || tail[1] !== round1(dy)) {
          routeLine.push([round1(dx), round1(dy)]);
        }
      }
    }
  }

  // Человейник: квартиры и машины в радиусе 200 м.
  const flats = (floorAreaM2 * 0.72) / 52;
  const cars = flats * 0.45;
  const courtyardM2 = Math.max(0, Math.PI * SWARM_RADIUS_M ** 2 - footprintM2);
  const m2PerCar = cars > 0 && courtyardM2 > 0 ? courtyardM2 / cars : null;
  const demand = m2PerCar !== null && m2PerCar > 0 ? 25 / m2PerCar : 0;
  const pressure =
    courtyardM2 <= 0 ? 1 : Math.max(1, Math.min(10, Math.round(10 - 9 * Math.min(1, demand / 3))));
  const swarm: SwarmIndex = {
    residential,
    total,
    footprintM2: Math.round(footprintM2),
    floorAreaM2: Math.round(floorAreaM2),
    flats: Math.round(flats),
    cars: Math.round(cars),
    courtyardM2: Math.round(courtyardM2),
    m2PerCar: m2PerCar === null ? null : Math.round(m2PerCar),
    pressure,
  };

  // Таймбомба: стройка/промзона из GIS, ж/д из breakdown (в redzones её нет).
  const zoneNearest = (match: (zone: SyntheticZone) => boolean) => {
    let best: { distanceM: number; sector: FacadeDir | null } | null = null;
    if (!redzones) return best;
    for (const zone of redzones) {
      if (!match(zone)) continue;
      const nearest = segmentSetDistance(targetSegs, ringSegments(geometryRings(zone.geometry), project));
      if (!nearest) continue;
      if (!best || nearest.dist < best.distanceM) {
        best = { distanceM: nearest.dist, sector: dirOf(nearest.qx, nearest.qy) };
      }
    }
    return best;
  };
  const penaltyDistance = (key: TimebombKey): number | null =>
    num(penalties?.[key]?.distance_m);

  const timebomb: TimebombItem[] = [
    { key: "construction", label: "Стройка" },
    { key: "industrial", label: "Промзона" },
    { key: "railway", label: "Ж/Д" },
  ].map((item) => {
    const key = item.key as TimebombKey;
    const zone =
      key === "railway"
        ? zoneNearest(isRail)
        : zoneNearest((candidate) => candidate.properties.kind === key);
    const penalty = penaltyDistance(key);
    if (zone) {
      return {
        key,
        label: item.label,
        distanceM: round1(zone.distanceM),
        sector: zone.sector,
        source: "GIS" as const,
      };
    }
    return {
      key,
      label: item.label,
      distanceM: penalty === null ? null : round1(penalty),
      sector: null,
      source: "PENALTY" as const,
    };
  });

  const crashYears = crashes?.meta?.years;
  const safety: PedestrianSafety = {
    crashes250m,
    severe250m,
    schoolRouteCrashes,
    transportRouteCrashes,
    constructionCount350m,
    years:
      Array.isArray(crashYears) &&
      crashYears.length >= 2 &&
      Number.isFinite(crashYears[0]) &&
      Number.isFinite(crashYears[1])
        ? [crashYears[0], crashYears[1]]
        : null,
    total: num(crashes?.meta?.total) ?? crashItems.length,
  };

  return {
    facade,
    bestDir,
    worstDir,
    solar,
    detour,
    swarm,
    timebomb,
    safety,
    site: {
      targetRings: siteRings(rings ?? [], project),
      footprints: siteFootprints,
      redzones: siteRedzones,
      routeLine,
      crashes: siteCrashMarkers,
    },
    metrics: {
      buildings: total,
      redzones: Boolean(redzones && redzones.length),
      routes: detourRows.length > 0,
    },
  };
}

// --- Сравнение A vs B ------------------------------------------------------

export type SyntheticCompareRow = {
  key: string;
  label: string;
  a: number | null;
  b: number | null;
  unit: "m" | "floor" | "score" | "x";
  better: "high" | "low";
};

export function compareSynthetic(
  a: SyntheticIndices | null,
  b: SyntheticIndices | null,
): SyntheticCompareRow[] {
  const routeRatio = (index: SyntheticIndices | null, key: string): number | null => {
    const row = index?.detour.rows.find((item) => item.key === key);
    return row ? row.ratio : null;
  };
  const rows: SyntheticCompareRow[] = [
    {
      key: "wall",
      label: "ОКНА-В-ОКНА // МИН. СТЕНА",
      a: a?.solar.minWallDistM ?? null,
      b: b?.solar.minWallDistM ?? null,
      unit: "m",
      better: "high",
    },
    {
      key: "floor",
      label: "СОЛНЕЧНЫЙ ЭТАЖ // ПОРОГ",
      a: a?.solar.recommendedFloor ?? 0,
      b: b?.solar.recommendedFloor ?? 0,
      unit: "floor",
      better: "low",
    },
    {
      key: "pressure",
      label: "ДАВЛЕНИЕ ДВОРА // 200 М",
      a: a?.swarm.pressure ?? null,
      b: b?.swarm.pressure ?? null,
      unit: "score",
      better: "high",
    },
    {
      key: "transport",
      label: "КРЮК // ТРАНСПОРТ",
      a: routeRatio(a, "transport"),
      b: routeRatio(b, "transport"),
      unit: "x",
      better: "low",
    },
    {
      key: "schools",
      label: "КРЮК // ШКОЛА",
      a: routeRatio(a, "schools"),
      b: routeRatio(b, "schools"),
      unit: "x",
      better: "low",
    },
  ];
  return rows;
}

export function compareFavor(row: SyntheticCompareRow): "A" | "B" | "tie" {
  if (row.a === null || row.b === null) return "tie";
  if (Math.abs(row.a - row.b) < 0.05) return "tie";
  return row.better === "high"
    ? row.a > row.b
      ? "A"
      : "B"
    : row.a < row.b
      ? "A"
      : "B";
}
