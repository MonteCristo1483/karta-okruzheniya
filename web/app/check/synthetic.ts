// Синтетические индексы /check: геометрия района, которой нет ни в ЦИАН, ни
// в Яндексе. Всё считается по реальным контурам buildings.geojson и
// redzones.geojson, поэтому модуль чистый: данные приносит data-loader.
//
// 01 FACADE  — секторный рентген окон N/E/S/W: дистанция стена-к-стене,
//              высота соседа, ближайшая шумная трасса и её перекрытие.
// 02 SOLAR   — колодец: минимальный солнечный этаж по тени соседей.
// 03 DETOUR  — коэффициент крюка: пешком по маршруту vs «по прямой».
// 04 SWARM   — оценка давления человейника и парковки в окружении 200 м
//              (свободная от застройки площадь, не только двор).
// 05 TIMEBOMB— стройки, промзоны и рельсы в 300 м: метры и азимут.
// 06 LAST MILE — реальные наезды на пешеходов (ГИБДД / dtp-stat.ru):
//              250 м от дома, буфер 40 м вдоль пеших маршрутов и стройки.

import type { Geometry } from "geojson";
import { footprintAreaM2, geometryCenter } from "../geo-utils";
import { isResidentialFlag } from "./building-flags";

export type FacadeDir = "N" | "E" | "S" | "W";
export type FacadeStatus = "OPTIMAL" | "WARNING" | "CRITICAL";
export type FacadeAdvice = "TAKE" | "NEUTRAL" | "AVOID";
export type NoiseKind = "road" | "rail";

export type FacadeSector = {
  dir: FacadeDir;
  label: string;
  /** Минимальная дистанция стена-к-стене до соседа в секторе, м. */
  neighborM: number | null;
  /** Высота этого соседа, м. */
  neighborHeightM: number | null;
  /** Ближайшая высотная жилая стена (> 11 м, ≥ 4 этажей), м. */
  tallNeighborM: number | null;
  tallNeighborHeightM: number | null;
  /** Ближайшая низкая постройка (≤ 11 м, 1–3 этажа), м. */
  lowNeighborM: number | null;
  lowNeighborHeightM: number | null;
  /** Ближайший сосед — низкая постройка, а высотные дома дальше 35 м. */
  lowOnly: boolean;
  /** Ближайший источник шума (дорога или ж/д) в секторе, м. */
  noisyM: number | null;
  /** Что именно шумит в секторе: автодорога или ж/д. */
  noisyKind: NoiseKind | null;
  /** Ближайшая автодорога в секторе, м. */
  roadM: number | null;
  /** Ближайшая ж/д в секторе, м. */
  railM: number | null;
  /** Трасса перекрыта ближним соседом. */
  noisyOccluded: boolean;
  status: FacadeStatus;
  advice: FacadeAdvice;
};

/** Слышимый шум сектора: перекрытая капитальным домом трасса не считается. */
export function activeNoiseM(sector: FacadeSector): number | null {
  return sector.noisyOccluded ? null : sector.noisyM;
}

export type SolarBlockingDir = "E" | "S" | "W";

export type SolarState = "estimate" | "no_estimate";

/** Честная причина, почему разрез солнца/этажей не строим. */
export const SOLAR_NO_ESTIMATE_TEXT =
  "Нет данных о высоте соседних корпусов — сценарную оценку не строим";

export type SolarIndex = {
  /** estimate — есть достаточно известных высот; no_estimate — сценарий не строим. */
  state: SolarState;
  floors: number;
  /** Этажность дома для разреза: round(height / 3), 12 только если высоты нет. */
  buildingFloors: number;
  heightM: number;
  /** null — «с любого этажа»: тени соседей не достают. */
  recommendedFloor: number | null;
  /** Минимальная дистанция «окна-в-окна» по всем секторам, м. */
  minWallDistM: number | null;
  /** Максимальная высота тени соседа на фасаде, м. */
  shadowM: number;
  /** Сектор, который даёт максимальную тень (утро/день/вечер). */
  blockingSector: SolarBlockingDir | null;
  /** Свободные солнечные стороны: тени нет или она ниже первого этажа. */
  openSunSectors: SolarBlockingDir[];
  /** Совместимость: равен blockingSector. */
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

export type SwarmState = "estimate" | "no_residential" | "no_estimate";

export type SwarmNoEstimateReason =
  | "no_heights"
  | "sparse_data"
  | "duplicate_addresses";

export type SwarmIndex = {
  /** Жилых корпусов вокруг, шт. */
  residential: number;
  /** Всего корпусов вокруг, шт. */
  total: number;
  footprintM2: number;
  floorAreaM2: number;
  flats: number;
  cars: number;
  /** Свободная от застройки площадь в круге 200 м: πR² − пятна домов, м².
   *  Это оценка застройки окружения (включает чужие дворы и проезды), не измерение двора. */
  courtyardM2: number;
  /** Оценка свободной площади окружения на автомобиль, м² (ориентир методики 25). */
  m2PerCar: number | null;
  /** Оценка 1..10: 5 — ориентир методики 25 м²/авто, 10 — свободно, 1–3 — тесно.
   *  null — нет жилых корпусов/машин или нет достоверных данных, давление не считаем. */
  pressure: number | null;
  /** true — рассчитано эвристикой по контурам; это оценка, а не измерение. */
  estimated: boolean;
  /** estimate — есть что оценивать; no_residential — жилых корпусов/машин нет;
   *  no_estimate — данных недостаточно для честного числового балла. */
  state: SwarmState;
  /** Почему числовой балл не строится (пустой массив для estimate/no_residential). */
  noEstimateReasons: SwarmNoEstimateReason[];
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
  /** Стороны, на которые выходит улица / дорога (ближе 65 м). */
  roadSides: FacadeDir[];
  /** Реальные наезды на пешеходов в радиусе 140 м, метры от центра. */
  crashes: SiteCrash[];
  /** Загружен ли слой ГИБДД: пустой массив при false — не «ноль ДТП». */
  crashesAvailable: boolean;
};

/** Слой ГИБДД: [lon, lat, severityWeight, year], сжатый до 5 знаков. */
export type SyntheticCrash = [number, number, number, number];

export type SyntheticCrashes = {
  meta?: { source?: string; years?: number[]; total?: number };
  items: SyntheticCrash[];
} | null;

/** Безопасность последней мили: наезды на пешеходов и активные стройки. */
export type PedestrianSafety = {
  /** Слой ГИБДД загружен; при false нули означают «нет данных», а не «чисто». */
  available: boolean;
  /** Наезды в радиусе 250 м от дома, шт. */
  crashes250m: number;
  /** Из них тяжёлые/с погибшими (severityWeight ≥ 2). */
  severe250m: number;
  /** Наезды в буфере 40 м вдоль маршрута до школы. */
  schoolRouteCrashes: number;
  /** Наезды в буфере 40 м вдоль маршрута до транспорта. */
  transportRouteCrashes: number;
  /** Уникальные наезды хотя бы на одном из маршрутов (без двойного счёта). */
  routeCrashes: number;
  /** Геометрия маршрута до школы загружена. */
  schoolRouteAvailable: boolean;
  /** Геометрия маршрута до транспорта загружена. */
  transportRouteAvailable: boolean;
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
    /** Адрес нужен только для флага дублей в радиусе 200 м. */
    address?: string | null;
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
  /** Ближайшая улица из фактора транспорта, м (OSM tertiary и т.п.). */
  nearRoadM?: number | null;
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
/** Калибровка веб-эвристики парковки/двора (не скоринг config/scoring.json). */
export const SWARM_LIVE_AREA_SHARE = 0.72;
export const SWARM_FLAT_AREA_M2 = 52;
export const SWARM_CARS_PER_FLAT = 0.45;
/** Ориентир методики по площади на машину, м²: ему соответствует нейтральная оценка 5/10 (не норматив). */
export const PARKING_NORM_M2_PER_CAR = 25;
export const PARKING_PRESSURE_NEUTRAL = 5;
/** Каждое удвоение площади на машину меняет оценку на 2 балла (шкала log2). */
export const PARKING_PRESSURE_SLOPE = 2;
export const PARKING_PRESSURE_MIN = 1;
export const PARKING_PRESSURE_MAX = 10;
/** Достоверность эвристики парковки: если известна высота меньше чем у половины
 *  жилых корпусов в 200 м — этажность (а значит и число машин) — выдумка. */
export const SWARM_MIN_KNOWN_HEIGHT_SHARE = 0.5;
/** Если «свободно» больше 80% круга 200 м — в данных нет дорог/парков/лесов/чужих
 *  территорий, и доля свободной площади не говорит о реальной парковке. */
export const SWARM_MAX_FREE_SHARE = 0.8;
const CANDIDATE_RADIUS_M = 260;
const SITE_MAX_FOOTPRINTS = 60;
const SITE_MAX_REDZONES = 24;
const SITE_MAX_POINTS = 40;
const CRASH_RADIUS_M = 250;
const CRASH_SITE_RADIUS_M = 140;
const CRASH_ROUTE_BUFFER_M = 40;
const CONSTRUCTION_RADIUS_M = 350;
const SITE_MAX_CRASHES = 80;
/** Низкая постройка: 1–3 этажа (школа, сад, ТП, стилобат). */
const LOW_BUILDING_MAX_H = 11;
const LOW_BUILDING_MAX_FLOORS = 3;
/** «Окна в окна» — только высотная стена ближе 30 м. */
export const WALL_TIGHT_M = 30;
/** Сосед ближе 15 м — обзор уже ограничен, «во двор» не пишем. */
export const NEIGHBOR_CLOSE_M = 15;
/** Порог, после которого низкая постройка уже не считается «близким соседом». */
export const LOW_ONLY_TALL_FAR_M = 35;
/** Шум ближе 65 м — сторона шумная; ближе 100 м — с оговоркой; от 120 м — далеко. */
export const NOISE_CLOSE_M = 65;
export const NOISE_WARN_M = 100;
export const NOISE_FAR_M = 120;
/** Высотная стена ближе 60 м — сторона ещё не «в норме» (WARNING). */
const WALL_OPEN_MIN_M = 60;
/** Дорога ближе 60 м не считается «свободной стороной» при выборе лучшей. */
const OPEN_ROAD_MIN_M = 60;

/** Оценка свободы парковки 1..10 по площади на машину: 25 → 5, 10 → ≤3, 50 → ≥7.
 *  null — машин/жилых корпусов нет, оценку не строим. */
export function parkingPressure(m2PerCar: number | null): number | null {
  if (m2PerCar === null || !Number.isFinite(m2PerCar) || m2PerCar < 0) return null;
  const safe = Math.max(m2PerCar, 0.01);
  const raw =
    PARKING_PRESSURE_NEUTRAL +
    PARKING_PRESSURE_SLOPE * Math.log2(safe / PARKING_NORM_M2_PER_CAR);
  return Math.max(
    PARKING_PRESSURE_MIN,
    Math.min(PARKING_PRESSURE_MAX, Math.round(raw)),
  );
}

export function parkingPressureWord(
  pressure: number | null,
  state: SwarmState = "estimate",
): string {
  if (pressure === null) {
    return state === "no_estimate" ? "нет достоверной оценки" : "нет жилых корпусов";
  }
  if (pressure <= 3) return "очень тесно";
  if (pressure <= 6) return "плотно";
  return "свободно";
}

export function parkingNoEstimateReasonText(
  reasons: readonly SwarmNoEstimateReason[],
): string {
  return reasons
    .map((reason) => {
      if (reason === "no_heights") return "нет данных о высоте корпусов";
      if (reason === "sparse_data")
        return "слишком мало данных о застройке — незастроено больше 80% площади круга";
      return "в радиусе 200 м есть дубли адресов";
    })
    .join("; ");
}

export function parkingStateReason(swarm: SwarmIndex): string {
  return parkingNoEstimateReasonText(swarm.noEstimateReasons);
}

/** Текст-вывод про парковку: всегда помечает оценку и не называет круг 200 м двором без оговорки. */
export function parkingVerdict(swarm: SwarmIndex): string {
  if (swarm.pressure === null) {
    if (swarm.state === "no_estimate") {
      const reason = parkingStateReason(swarm);
      return `Парковка: нет достоверной оценки — ${reason}. Числовой балл не показываем, чтобы не выдавать догадку за факт.`;
    }
    return "Оценка парковки: в радиусе 200 м нет жилых корпусов — давление на парковку не считаем.";
  }
  const pressure = Math.round(swarm.pressure);
  const perCar =
    swarm.m2PerCar === null
      ? ""
      : `, ~${swarm.m2PerCar} м² свободной от застройки площади окружения на машину при ориентире методики 25 м²`;
  const head = `Оценка свободы парковки в окружении 200 м: ${pressure} из 10${perCar} (эвристика по контурам, не измерение двора).`;
  const cars = swarm.cars.toLocaleString("ru-RU");
  if (pressure >= 7) return `${head} Вечером место для машины найти проще.`;
  if (pressure >= 4) return `${head} Вечером бывает тесно.`;
  return `${head} Жилых корпусов вокруг: ${swarm.residential}, ~${cars} машин — вечером парковка забита.`;
}

/** Пояснение под карточкой парковки: честно про пустое состояние и оценку окружения. */
export function parkingEstimateNote(swarm: SwarmIndex): string {
  if (swarm.pressure === null) {
    if (swarm.state === "no_estimate") {
      return `Парковка: нет достоверной оценки — ${parkingStateReason(swarm)}. Оценку по контурам не строим, чтобы не выдавать догадку за факт; посмотрите двор вечером.`;
    }
    return "В радиусе 200 м нет жилых корпусов — оценку парковки не строим.";
  }
  const flats = swarm.flats.toLocaleString("ru-RU");
  const cars = swarm.cars.toLocaleString("ru-RU");
  const perCar = swarm.m2PerCar === null ? "—" : `${swarm.m2PerCar} м²`;
  return `~${flats} квартир и ~${cars} машин в радиусе 200 м: ${perCar} свободной от застройки площади окружения на машину (оценка по контурам, не только двор) при ориентире методики 25 м² (эвристика).`;
}

/** Единые пороги и чистые предикаты сторон света для схемы, карточек и сводок. */
export function isWallTight(tallNeighborM: number | null): boolean {
  return tallNeighborM !== null && tallNeighborM < WALL_TIGHT_M;
}

export function isNeighborClose(neighborM: number | null): boolean {
  return neighborM !== null && neighborM < NEIGHBOR_CLOSE_M;
}

export function isNoiseClose(noiseM: number | null): boolean {
  return noiseM !== null && noiseM < NOISE_CLOSE_M;
}

export function isNoiseWarn(noiseM: number | null): boolean {
  return noiseM !== null && noiseM < NOISE_WARN_M;
}

export function isNoiseFar(noiseM: number | null): boolean {
  return noiseM === null || noiseM >= NOISE_FAR_M;
}

/** Тишина стороны: активного шума нет или он не ближе 100 м. */
export function isSideQuiet(sector: FacadeSector): boolean {
  const noise = activeNoiseM(sector);
  return noise === null || noise >= NOISE_WARN_M;
}

/** Тихая сторона «во двор»: есть стена-сосед не ближе 15 м, нет шума < 100 м
 *  и стены впритык; открытый простор без соседа — не «во двор». */
export function isQuietCourtyardSide(sector: FacadeSector): boolean {
  if (sector.status === "CRITICAL") return false;
  if (isWallTight(sector.tallNeighborM)) return false;
  if (sector.neighborM === null || isNeighborClose(sector.neighborM)) return false;
  return isSideQuiet(sector);
}

export function roadNoiseSides(facade: readonly FacadeSector[]): FacadeSector[] {
  return facade.filter(
    (sector) => sector.noisyKind === "road" && isNoiseClose(activeNoiseM(sector)),
  );
}

export function railNoiseSides(facade: readonly FacadeSector[]): FacadeSector[] {
  return facade.filter(
    (sector) => sector.noisyKind === "rail" && isNoiseClose(activeNoiseM(sector)),
  );
}

export function tightWallSides(facade: readonly FacadeSector[]): FacadeSector[] {
  return facade.filter((sector) => isWallTight(sector.tallNeighborM));
}

/** «Меньше солнца» — WARNING-сторона, только если нет CRITICAL. */
export function softWorstSide(facade: readonly FacadeSector[]): FacadeSector | null {
  if (facade.some((sector) => sector.status === "CRITICAL")) return null;
  return facade.find((sector) => sector.status === "WARNING") ?? null;
}

/** Сторона для окна: OPTIMAL, высотный сосед не ближе 35 м и дорога не ближе 60 м. */
export function isOpenFacadeSector(sector: FacadeSector): boolean {
  const noise = activeNoiseM(sector);
  return (
    sector.status === "OPTIMAL" &&
    !(sector.tallNeighborM !== null && sector.tallNeighborM < LOW_ONLY_TALL_FAR_M) &&
    !(noise !== null && noise < OPEN_ROAD_MIN_M)
  );
}

export type FacadeSummary = {
  tightWallDirs: FacadeDir[];
  quietDirs: FacadeDir[];
  roadDirs: FacadeDir[];
  railDirs: FacadeDir[];
  softWorstDir: FacadeDir | null;
};

/** Единая сводка сторон для видимого текста и aria-label схемы. */
export function summarizeFacade(facade: readonly FacadeSector[]): FacadeSummary {
  return {
    tightWallDirs: tightWallSides(facade).map((sector) => sector.dir),
    quietDirs: facade.filter(isQuietCourtyardSide).map((sector) => sector.dir),
    roadDirs: roadNoiseSides(facade).map((sector) => sector.dir),
    railDirs: railNoiseSides(facade).map((sector) => sector.dir),
    softWorstDir: softWorstSide(facade)?.dir ?? null,
  };
}

// --- Схема 1: классификация стороны и подпись (чистые функции) ---------------

export type RadarSideKind = "wall" | "low" | "road" | "rail" | "noise" | "free";

export type RadarSide = {
  kind: RadarSideKind;
  meters: number | null;
  floors: number | null;
  noiseKind: NoiseKind | null;
  noiseMeters: number | null;
  quiet: boolean;
};

function radarFloors(height: number | null): number | null {
  if (height === null || !Number.isFinite(height)) return null;
  return Math.max(1, Math.round(height / FLOOR_M));
}

/** Что на стороне: стена впритык (< 30 м) важнее шума < 65 м; без соседа
 *  дорога/ж-д не «свободный простор», а «До дороги/ж-д N м». */
export function radarSide(sector: FacadeSector): RadarSide {
  const noise = activeNoiseM(sector);
  const noiseKind = noise === null ? null : sector.noisyKind;
  const quiet = isSideQuiet(sector);
  const tallM = sector.tallNeighborM;
  if (isWallTight(tallM)) {
    return {
      kind: "wall",
      meters: tallM,
      floors: radarFloors(sector.tallNeighborHeightM),
      noiseKind,
      noiseMeters: noise,
      quiet,
    };
  }
  if (isNoiseClose(noise)) {
    return {
      kind: sector.noisyKind === "rail" ? "rail" : "road",
      meters: noise,
      floors: null,
      noiseKind,
      noiseMeters: noise,
      quiet,
    };
  }
  if (sector.neighborM !== null) {
    const mainH = sector.neighborHeightM;
    const isLow = mainH !== null && mainH <= LOW_BUILDING_MAX_H;
    return {
      kind: isLow ? "low" : "wall",
      meters: sector.neighborM,
      floors: radarFloors(mainH),
      noiseKind,
      noiseMeters: noise,
      quiet,
    };
  }
  if (noise !== null) {
    return {
      kind: "noise",
      meters: noise,
      floors: null,
      noiseKind,
      noiseMeters: noise,
      quiet,
    };
  }
  return {
    kind: "free",
    meters: null,
    floors: null,
    noiseKind: null,
    noiseMeters: null,
    quiet: true,
  };
}

export function radarLabel(side: RadarSide): { title: string; hint: string } {
  const fmt = (value: number) => `${Math.round(value)}`;
  const openView = side.quiet && (side.meters ?? 0) >= NEIGHBOR_CLOSE_M;
  if (side.kind === "wall") {
    const floors = side.floors ? `${side.floors} эт.` : "сосед";
    return {
      title: `Дом ${floors} в ${fmt(side.meters ?? 0)} м`,
      hint: isWallTight(side.meters) ? "(окна в окна)" : "(стена напротив)",
    };
  }
  if (side.kind === "low") {
    const floors = side.floors ? `${side.floors} эт.` : "1–3 эт.";
    return {
      title: `Низкое здание (${floors}) в ${fmt(side.meters ?? 0)} м`,
      hint: openView
        ? "(обзор открыт · тихо)"
        : (side.meters ?? 0) < NEIGHBOR_CLOSE_M
          ? "(близко · обзор ограничен)"
          : "(шум ближе 100 м)",
    };
  }
  if (side.kind === "road") {
    return {
      title: `Выходит на дорогу (${fmt(side.meters ?? 0)} м)`,
      hint: "шумнее",
    };
  }
  if (side.kind === "rail") {
    return {
      title: `Выходит на ж/д (${fmt(side.meters ?? 0)} м)`,
      hint: "шумнее",
    };
  }
  if (side.kind === "noise") {
    const what = side.noiseKind === "rail" ? "ж/д" : "дороги";
    return {
      title: `До ${what} ${fmt(side.meters ?? 0)} м`,
      hint: isNoiseWarn(side.meters)
        ? "(шум ближе 100 м)"
        : isNoiseFar(side.meters)
          ? "(шум далеко)"
          : "(шум слышен)",
    };
  }
  return {
    title: "Свободно 120+ м",
    hint: "(открытый простор · тихо)",
  };
}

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

/**
 * Сторона выхода из дома на улицу по первым точкам пеших маршрутов: локальные
 * улицы (tertiary) не всегда есть в redzones, а маршрут к школе/метро
 * всегда выходит на ближайшую улицу.
 */
function inferExitDir(
  routes: SyntheticRoutes,
  project: (point: LonLat) => [number, number],
): FacadeDir | null {
  const keys = ["transport", "schools", "shops", "parks", "kindergartens"];
  const counts: Record<FacadeDir, number> = { N: 0, E: 0, S: 0, W: 0 };
  for (const key of keys) {
    const coords = routes?.categories?.[key]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    for (const point of coords) {
      if (!Array.isArray(point)) continue;
      const lon = num(point[0]);
      const lat = num(point[1]);
      if (lon === null || lat === null) continue;
      const [dx, dy] = project([lon, lat]);
      if (Math.hypot(dx, dy) < 18) continue;
      counts[dirOf(dx, dy)] += 1;
      break;
    }
  }
  let best: FacadeDir | null = null;
  for (const dir of DIR_ORDER) {
    if (counts[dir] > 0 && (best === null || counts[dir] > counts[best])) best = dir;
  }
  return best;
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

type NeighborAccum = { m: number; h: number };

type SectorAccum = {
  tall: NeighborAccum | null;
  low: NeighborAccum | null;
  noisy: { m: number; kind: NoiseKind } | null;
  roadM: number | null;
  railM: number | null;
};

function emptySectors(): Record<FacadeDir, SectorAccum> {
  return {
    N: { tall: null, low: null, noisy: null, roadM: null, railM: null },
    E: { tall: null, low: null, noisy: null, roadM: null, railM: null },
    S: { tall: null, low: null, noisy: null, roadM: null, railM: null },
    W: { tall: null, low: null, noisy: null, roadM: null, railM: null },
  };
}

function noteNoise(acc: SectorAccum, distance: number, kind: NoiseKind): void {
  if (acc.noisy === null || distance < acc.noisy.m) {
    acc.noisy = { m: distance, kind };
  }
  if (kind === "road") {
    if (acc.roadM === null || distance < acc.roadM) acc.roadM = distance;
  } else if (acc.railM === null || distance < acc.railM) {
    acc.railM = distance;
  }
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

/** Нормализованный ключ адреса для поиска дублей: «Апрельская улица, 1» и
 *  «р-н Бекасово, ул Апрельская, 1» дают один ключ «апрельская 1». */
function addressDuplicateKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.toLowerCase().replace(/ё/g, "е");
  text = text.replace(
    /^(?:р-н|район)\s+.*?\s(?:ул\.?|улица)\s+/u,
    "",
  );
  text = text.replace(/[.,]/g, " ");
  const tokens = text
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !["г", "ул", "улица", "д", "дом", "район", "р-н"].includes(token));
  return tokens.length >= 2 ? tokens.join(" ") : null;
}

export function computeSynthetic(input: SyntheticInput): SyntheticIndices {
  const {
    center,
    rings,
    heightM,
    targetId,
    buildings,
    redzones,
    routes,
    penalties,
    crashes,
    nearRoadM = null,
  } = input;
  const project = projector(center);
  const targetSegs = ringSegments(rings ?? [], project);
  const sectors = emptySectors();

  // Последняя миля: реальные наезды на пешеходов ГИБДД в 250 м, на генплане
  // (140 м) и в буфере 40 м вдоль пеших маршрутов до школы и транспорта.
  const schoolSegments = routeSegments(routes, "schools", project);
  const transportSegments = routeSegments(routes, "transport", project);
  const crashesAvailable = crashes !== null && Array.isArray(crashes.items);
  const crashItems = crashes && Array.isArray(crashes.items) ? crashes.items : [];
  let crashes250m = 0;
  let severe250m = 0;
  let schoolRouteCrashes = 0;
  let transportRouteCrashes = 0;
  let routeCrashes = 0;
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
    const onSchool =
      schoolSegments.length > 0 &&
      minDistanceToSegments(dx, dy, schoolSegments) <= CRASH_ROUTE_BUFFER_M;
    const onTransport =
      transportSegments.length > 0 &&
      minDistanceToSegments(dx, dy, transportSegments) <= CRASH_ROUTE_BUFFER_M;
    if (onSchool) schoolRouteCrashes += 1;
    if (onTransport) transportRouteCrashes += 1;
    // Один и тот же наезд у общего участка маршрутов считается один раз.
    if (onSchool || onTransport) routeCrashes += 1;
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
  let residentialWithHeight = 0;
  const addressCounts = new Map<string, number>();
  const siteFootprints: SiteFootprint[] = [];

  const rawHeight = heightM !== null && heightM > 0 ? heightM : null;
  // Если в OSM есть реальная высота от 3 м — используем её; 36 м / 12 эт.
  // только при полном отсутствии высоты (раньше 9 м превращались в 36 м).
  const selfHeight = rawHeight !== null && rawHeight >= 3 ? rawHeight : 36;
  const buildingFloors = Math.max(1, Math.round(selfHeight / FLOOR_M));

  for (const building of buildings) {
    const isTarget = building.properties.id === targetId;
    const centerPoint = geometryCenter(building.geometry as unknown as Geometry);
    if (!centerPoint) continue;
    const local = project(centerPoint);
    const centerDist = Math.hypot(local[0], local[1]);
    if (centerDist > CANDIDATE_RADIUS_M) continue;

    const neighborRings = geometryRings(building.geometry);
    const neighborSegs = isTarget ? [] : ringSegments(neighborRings, project);
    const nearest = isTarget ? null : segmentSetDistance(targetSegs, neighborSegs);
    const wallDist = isTarget ? 0 : nearest ? nearest.dist : centerDist;
    const height = isTarget ? selfHeight : num(building.properties.height) ?? DEFAULT_HEIGHT_M;

    if (!isTarget) {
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
        const isLow = height <= LOW_BUILDING_MAX_H;
        if (isLow) {
          if (acc.low === null || wallDist < acc.low.m) {
            acc.low = { m: wallDist, h: height };
          }
        } else if (acc.tall === null || wallDist < acc.tall.m) {
          acc.tall = { m: wallDist, h: height };
        }
      }
    }

    // В парковке и дворе сам дом тоже занимает место и создаёт машины.
    // Считаем только корпуса с центром в круге 200 м: дом за границей, чья
    // стена ближе 200 м, не должен раздувать площадь и число жилых корпусов.
    if (centerDist <= SWARM_RADIUS_M) {
      total += 1;
      const footprint = footprintAreaM2(building.geometry as unknown as Geometry);
      footprintM2 += footprint;
      if (isResidentialFlag(building.properties.is_home)) {
        residential += 1;
        floorAreaM2 += footprint * (height / FLOOR_M);
        const rawKnown = isTarget
          ? rawHeight !== null
          : (() => {
              const value = num(building.properties.height);
              return value !== null && value > 0;
            })();
        if (rawKnown) residentialWithHeight += 1;
        const addrKey = addressDuplicateKey(building.properties.address);
        if (addrKey) addressCounts.set(addrKey, (addressCounts.get(addrKey) ?? 0) + 1);
      }
    }
  }

  // Шум: трассы и ж/д из redzones раздельно, чтобы не называть ж/д дорогой.
  if (redzones) {
    for (const zone of redzones) {
      const road = isRoad(zone);
      const rail = !road && isRail(zone);
      if (!road && !rail) continue;
      const zoneSegs = ringSegments(geometryRings(zone.geometry), project);
      const nearest = segmentSetDistance(targetSegs, zoneSegs);
      if (!nearest) continue;
      const dir = dirOf(nearest.qx, nearest.qy);
      noteNoise(sectors[dir], nearest.dist, road ? "road" : "rail");
    }
  }
  // Локальная улица (tertiary) из фактора транспорта: в redzones её нет,
  // сторону берём по выходу пешего маршрута из дома.
  if (nearRoadM !== null && nearRoadM > 0) {
    const dir = inferExitDir(routes, project);
    if (dir) noteNoise(sectors[dir], nearRoadM, "road");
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
    const tall = acc.tall;
    const low = acc.low;
    const noisyM = acc.noisy?.m ?? null;
    const noisyKind = acc.noisy?.kind ?? null;
    // Главный сосед сектора — тот, кто реально даёт наибольший угол
    // перекрытия atan2(H, dist), а не просто ближайший по дистанции.
    const main =
      tall && low
        ? Math.atan2(tall.h, Math.max(tall.m, 0.1)) >=
          Math.atan2(low.h, Math.max(low.m, 0.1))
          ? tall
          : low
        : tall ?? low ?? null;
    // «Почти не слышно» только за капитальным домом, сопоставимым с нашим.
    const occluded =
      tall !== null &&
      tall.h >= 15 &&
      tall.h >= 0.5 * selfHeight &&
      noisyM !== null &&
      tall.m < noisyM;
    const roadActive = noisyM !== null && !occluded;
    const noisyCritical = roadActive && isNoiseClose(noisyM);
    const noisyWarn = roadActive && isNoiseWarn(noisyM);
    const wallCritical = isWallTight(tall?.m ?? null);
    const lowOnly = low !== null && (tall === null || tall.m >= LOW_ONLY_TALL_FAR_M);
    let status: FacadeStatus;
    if (noisyCritical || wallCritical) {
      status = "CRITICAL";
    } else if (
      (tall === null || tall.m >= WALL_OPEN_MIN_M) &&
      !noisyWarn &&
      isNoiseFar(noisyM)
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
      neighborM: main === null ? null : round1(main.m),
      neighborHeightM: main?.h ?? null,
      tallNeighborM: tall === null ? null : round1(tall.m),
      tallNeighborHeightM: tall?.h ?? null,
      lowNeighborM: low === null ? null : round1(low.m),
      lowNeighborHeightM: low?.h ?? null,
      lowOnly,
      noisyM: noisyM === null ? null : round1(noisyM),
      noisyKind,
      roadM: acc.roadM === null ? null : round1(acc.roadM),
      railM: acc.railM === null ? null : round1(acc.railM),
      noisyOccluded: occluded,
      status,
      advice,
    };
  });

  // Шум дороги штрафует сильнее, чем низкая/средняя постройка во дворе.
  const roadActiveOf = (sector: FacadeSector): number | null => activeNoiseM(sector);
  const wallClose = (sector: FacadeSector): boolean =>
    isWallTight(sector.tallNeighborM);
  const sunnySide = (dir: FacadeDir): boolean =>
    dir === "S" || dir === "E" || dir === "W";
  // Лучшая сторона для окон: никогда CRITICAL и не стена впритык (< 30 м).
  // Сначала OPTIMAL по isOpenFacadeSector, с бонусом за
  // ЮГ/ВОСТОК/ЗАПАД; если таких нет — WARNING с максимальной дистанцией до стены.
  const eligible = facade.filter(
    (sector) => sector.status !== "CRITICAL" && !wallClose(sector),
  );
  const openSectors = eligible.filter(isOpenFacadeSector);
  const bestRank = (sector: FacadeSector): number => {
    const road = roadActiveOf(sector) ?? 300;
    const tall = sector.tallNeighborM ?? 200;
    const low = sector.lowNeighborM ?? 200;
    return (
      (sunnySide(sector.dir) ? 2000 : 0) +
      Math.min(tall, 200) * 10 +
      Math.min(road, 300) * 4 +
      Math.min(low, 200)
    );
  };
  const warningSectors = eligible.filter((sector) => sector.status === "WARNING");
  const bestPool = openSectors.length
    ? openSectors
    : warningSectors.length
      ? warningSectors
      : eligible;
  const bestSector = bestPool.length
    ? [...bestPool].sort((a, b) => {
        if (!openSectors.length) {
          const tallDiff = (b.tallNeighborM ?? 999) - (a.tallNeighborM ?? 999);
          if (tallDiff !== 0) return tallDiff;
        }
        return bestRank(b) - bestRank(a);
      })[0]
    : null;
  const bestDir = bestSector?.dir ?? null;

  // Избегать (окна соседа впритык / шумная дорога): самая тяжёлая CRITICAL-сторона.
  const criticalSectors = facade.filter((sector) => sector.status === "CRITICAL");
  const avoidRank = (sector: FacadeSector): number => {
    // Стена впритык (< 30 м) важнее шумной дороги (< 65 м).
    const wall = wallClose(sector)
      ? 10000 + (WALL_TIGHT_M - (sector.tallNeighborM ?? WALL_TIGHT_M)) * 10
      : 0;
    const road = isNoiseClose(roadActiveOf(sector))
      ? NOISE_CLOSE_M - (roadActiveOf(sector) ?? NOISE_CLOSE_M)
      : 0;
    return 1000 + wall + road;
  };
  const worstSector = criticalSectors.length
    ? [...criticalSectors].sort((a, b) => avoidRank(b) - avoidRank(a))[0]
    : null;
  const worstDir = worstSector?.dir ?? null;

  // Достоверность высот для сценария солнца и парковки: без высот хотя бы
  // половины жилых корпусов этажность (и тень, и машины) — выдумка.
  const unknownHeightShare =
    residential > 0 ? residentialWithHeight / residential : 1;
  const solarState: SolarState =
    unknownHeightShare < SWARM_MIN_KNOWN_HEIGHT_SHARE
      ? "no_estimate"
      : "estimate";

  // Солнце: тень соседа на фасаде = H − d·tan(19°). Юг/восток/запад.
  let shadowM = 0;
  let blockingSector: SolarBlockingDir | null = null;
  const sectorShadow: Record<SolarBlockingDir, number> = { E: 0, S: 0, W: 0 };
  for (const dir of ["S", "E", "W"] as const) {
    const sector = facade.find((item) => item.dir === dir);
    if (!sector) continue;
    let shadow = 0;
    if (sector.tallNeighborM !== null && sector.tallNeighborHeightM !== null) {
      shadow = Math.max(
        shadow,
        sector.tallNeighborHeightM - sector.tallNeighborM * SUN_TAN,
      );
    }
    if (sector.lowNeighborM !== null && sector.lowNeighborHeightM !== null) {
      shadow = Math.max(
        shadow,
        sector.lowNeighborHeightM - sector.lowNeighborM * SUN_TAN,
      );
    }
    sectorShadow[dir] = Math.max(0, shadow);
    if (shadow > shadowM) {
      shadowM = shadow;
      blockingSector = dir;
    }
  }
  const openSunSectors = (["E", "S", "W"] as const).filter(
    (dir) => sectorShadow[dir] <= FLOOR_M,
  );
  // «Окна в окна» — только высотные стены; низкая постройка не считается.
  const tallDistances = facade
    .map((sector) => sector.tallNeighborM)
    .filter((value): value is number => value !== null);
  const anyDistances = facade
    .map((sector) => sector.neighborM)
    .filter((value): value is number => value !== null);
  const wallDistances = tallDistances.length ? tallDistances : anyDistances;
  const minWallDistM = wallDistances.length ? Math.min(...wallDistances) : null;
  const solar: SolarIndex = {
    state: solarState,
    floors: buildingFloors,
    buildingFloors,
    heightM: selfHeight,
    recommendedFloor: shadowM > 0.5 ? Math.ceil(shadowM / FLOOR_M) + 1 : null,
    minWallDistM,
    shadowM: round1(Math.max(0, shadowM)),
    blockingSector,
    openSunSectors,
    shadowDir: blockingSector,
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

  // Стороны, где проходит улица / автодорога (ближе 65 м): для генплана.
  // Ж/д сюда не попадает — она показывается отдельной линией redzones.
  const roadSides = facade
    .filter((sector) => isNoiseClose(sector.roadM))
    .map((sector) => sector.dir);

  // Человейник: оценка квартир, машин и свободной площади в окружении 200 м.
  const flats = (floorAreaM2 * SWARM_LIVE_AREA_SHARE) / SWARM_FLAT_AREA_M2;
  const carsRaw = flats * SWARM_CARS_PER_FLAT;
  const cars = Math.round(carsRaw);
  const circleAreaM2 = Math.PI * SWARM_RADIUS_M ** 2;
  const courtyardM2 = Math.max(0, circleAreaM2 - footprintM2);
  // cars=0 (нет жилых корпусов) — не 10/10 и не 0 м²: честное null-состояние.
  const hasCars = cars > 0;
  const m2PerCarRaw = hasCars ? courtyardM2 / cars : null;
  // Достоверность: без высот корпусов этажность/машины выдуманы, а доля
  // свободной площади >80% круга означает, что в данных нет застройки окружения.
  const freeShare = courtyardM2 / circleAreaM2;
  const noEstimateReasons: SwarmNoEstimateReason[] = [];
  if (hasCars) {
    if (unknownHeightShare < SWARM_MIN_KNOWN_HEIGHT_SHARE) {
      noEstimateReasons.push("no_heights");
    }
    if (freeShare > SWARM_MAX_FREE_SHARE) {
      noEstimateReasons.push("sparse_data");
    }
    let hasDuplicate = false;
    for (const count of addressCounts.values()) {
      if (count > 1) {
        hasDuplicate = true;
        break;
      }
    }
    if (hasDuplicate) noEstimateReasons.push("duplicate_addresses");
  }
  const state: SwarmState = !hasCars
    ? "no_residential"
    : noEstimateReasons.length
      ? "no_estimate"
      : "estimate";
  const pressure =
    state === "estimate" ? parkingPressure(m2PerCarRaw) : null;
  const swarm: SwarmIndex = {
    residential,
    total,
    footprintM2: Math.round(footprintM2),
    floorAreaM2: Math.round(floorAreaM2),
    flats: Math.round(flats),
    cars,
    courtyardM2: Math.round(courtyardM2),
    m2PerCar:
      pressure !== null && m2PerCarRaw !== null ? Math.round(m2PerCarRaw) : null,
    pressure,
    estimated: pressure !== null,
    state,
    noEstimateReasons,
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
    available: crashesAvailable,
    crashes250m,
    severe250m,
    schoolRouteCrashes,
    transportRouteCrashes,
    routeCrashes,
    schoolRouteAvailable: schoolSegments.length > 0,
    transportRouteAvailable: transportSegments.length > 0,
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
      roadSides,
      crashes: siteCrashMarkers,
      crashesAvailable,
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
      label: "СВОБОДА ПАРКОВКИ // 200 М",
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
