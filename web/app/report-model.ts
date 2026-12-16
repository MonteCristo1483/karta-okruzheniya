// Контракт данных отчёта по дому.
//
// Чистый модуль: без React и DOM, чтобы отчёт можно было собирать вне карты
// (экспорт, PNG-постеры, share-страницы) и не тянуть maplibre в бандл.

import {
  SCORING_INDEX_BASE,
  SCORING_INDEX_MAX,
  SCORING_INDEX_MIN,
  SCORING_V2_SIGNS,
  SCORING_V2_WEIGHTS,
} from "./scoring.generated";
import type { YearSource } from "./year";

export type BonusEntry = {
  distance_m: number;
  minutes: number;
  multiplier: number;
  bonus: number;
} | null;

export type PenaltyEntry = {
  distance_m: number;
  class: string;
  weight: number;
  penalty: number;
} | null;

export type V2BreakdownFactor = {
  value?: number | null;
  status?: string;
  distance_m?: number | null;
  class?: string | null;
  name?: string | null;
  hazard_class?: string | null;
  year?: number | null;
  rule?: string | null;
  material?: string | null;
  density_m2_per_ha?: number | null;
  sector?: string | null;
  sources?: number | null;
  normalizer?: number | null;
  types?: Record<
    string,
    { distance_m?: number | null; component?: number | null; weight?: number | null } | null
  >;
};

export type BuildingBreakdown = {
  v?: number;
  i?: number | null;
  /** 7 факторов 0..1: транспорт, промзоны, доступность, зелень, дом, плотность, ветер. */
  f?: (number | null)[];
  fl?: string[];
  base?: number;
  index?: number;
  bonuses?: Record<string, BonusEntry>;
  penalties?: Record<string, PenaltyEntry>;
  /**
   * Сырые факторы v2 из GeoJSON (расстояния, классы, год) — только для
   * человеческого объяснения балла; в тайлах их нет, поэтому поля опциональны.
   */
  v2?: {
    index?: number | null;
    flags?: string[];
    factors?: Record<string, V2BreakdownFactor>;
  };
};

export function isCompactBreakdown(b: BuildingBreakdown | null): b is BuildingBreakdown & { v: number; f: (number | null)[] } {
  return b !== null && typeof b.v === "number" && Array.isArray(b.f);
}

export type Percentiles = Partial<
  Record<"road" | "railway" | "construction" | "industrial", number>
>;

export type GreenNearType = "wood" | "boulevard" | "square" | "park" | "yard";

/**
 * Зелёный объект в 600 м от дома. В подложке нет исходных OSM-тегов, поэтому
 * type/label — эвристика по class, названию и форме полигона.
 */
export type GreenNear = {
  type: GreenNearType;
  label: string;
  name?: string;
  /** Расстояние от дома до ближайшей точки полигона, метры. */
  distance: number;
  /** Площадь полигона, м². */
  area: number;
  /**
   * Зум тайлов, из которых прочитана зелень (каскад 14→11, для отладки).
   * Меньше 14 — контуры упрощены, об этом честно пишем в отчёте.
   */
  sourceZoom?: number;
};

export type SelectedBuilding = {
  id: number;
  index: number | null;
  address: string | null;
  year: number | null;
  /**
   * Источник года из пайплайна. "gis_operation_year" — год ввода в
   * эксплуатацию (fallback), его нельзя показывать как год постройки;
   * "osm_start_date"/"osm_year" — год постройки из OSM.
   */
  yearSource?: YearSource;
  breakdown: BuildingBreakdown | null;
  /** Доля домов района, которые находятся дальше от объекта (тише), 0..1. */
  percentiles?: Percentiles | null;
  /** Высота здания в метрах, как в тайле. */
  height?: number | null;
  /** Жилой дом (индекс считается только для жилых). */
  isHome?: boolean;
  /** Центр здания: lon, lat. */
  center?: [number, number] | null;
  /** Название района. */
  district?: string | null;
  /**
   * Контур дома с карты для портрета — плоский список колец [lon, lat].
   * Каждое кольцо замкнуто (первая точка равна последней). Внешние кольца
   * обходятся против часовой стрелки (положительная площадь), дыры-дворы —
   * по часовой. MultiPolygon с карты развёрнут: кольца его частей идут
   * подряд, каждое отдельным элементом массива. null — контура нет.
   */
  footprint?: [number, number][][] | null;
  /** Зелень в 600 м; undefined/null — ещё не собрана. */
  greenNear?: GreenNear[] | null;
};

// Публичный адрес статического экспорта на GitHub Pages (basePath из next.config).
// Одна ссылка на отчёт для карточки и для самого отчёта.
export const PUBLIC_BASE = "https://montecristo1483.github.io/karta-okruzheniya";

/** Короткая share-ссылка: страница /r/ сама переводит ?b= в ?building=<id>&view=report. */
export function shareUrlForReport(id: number): string {
  return `${PUBLIC_BASE}/r/?b=${id}`;
}

export const BONUS_LABELS: Record<string, string> = {  transport: "Транспорт",
  schools: "Школы",
  parks: "Парки",
  kindergartens: "Детские сады",
  shops: "Магазины",
};

export const PENALTY_LABELS: Record<string, string> = {
  road: "Магистраль",
  railway: "Ж/д",
  construction: "Стройка",
  industrial: "Промзона",
};

const PERCENTILE_LABELS: Record<string, string> = {
  road: "близости к магистрали",
  railway: "близости к ж/д",
  construction: "близости к стройке",
  industrial: "близости к промзоне",
};

// Пороги презентации, не формулы: что считаем красным флагом и что —
// главной причиной. Баллы остаются в config/scoring.json.
export const RED_FLAG_PENALTY = -0.2;
export const SEVERE_PENALTY = -0.5;

// Пороги вердикта — тоже презентация: балл считает пайплайн, карточка
// только называет уровень.
export const VERDICT_HIGH = 7.0;
export const VERDICT_MID = 5.0;

// v2: порядок и веса факторов — только для сортировки причин, не для балла.
// sign: -1 — «чем меньше, тем лучше» (нагрузка), +1 — «чем больше, тем лучше».
// Веса и знаки — из config/scoring.json через scoring.generated.ts.
const V2_FACTORS = [
  { key: "transport", label: "Транспорт", weight: SCORING_V2_WEIGHTS.transport, sign: SCORING_V2_SIGNS.transport, high: "Транспортная нагрузка высокая", mid: "Транспортный фон умеренный", low: "Тихий двор вдали от магистралей", zero: "Тихо — магистралей рядом нет" },
  { key: "industry", label: "Промышленность", weight: SCORING_V2_WEIGHTS.industry, sign: SCORING_V2_SIGNS.industry, high: "Промышленный источник рядом", mid: "Промышленный фон умеренный", low: "Промышленных источников рядом нет", zero: "Чисто — промышленных источников рядом нет" },
  { key: "access", label: "Доступность", weight: SCORING_V2_WEIGHTS.access, sign: SCORING_V2_SIGNS.access, high: "Метро и инфраструктура в пешей доступности", mid: "Часть инфраструктуры в пешей доступности", low: "До метро и инфраструктуры далеко", zero: "До метро и инфраструктуры далеко" },
  { key: "green", label: "Зелень", weight: SCORING_V2_WEIGHTS.green, sign: SCORING_V2_SIGNS.green, high: "Парк в пешей доступности", mid: "Зелени рядом немного", low: "Зелёных зон рядом нет", zero: "Зелёных зон рядом нет" },
  { key: "home", label: "Дом", weight: SCORING_V2_WEIGHTS.home, sign: SCORING_V2_SIGNS.home, high: "Дом новый или современной серии", mid: "Дом средней постройки", low: "Дом старый — панель до 1970", zero: "Дом старый — панель до 1970" },
  { key: "density", label: "Плотность", weight: SCORING_V2_WEIGHTS.density, sign: SCORING_V2_SIGNS.density, high: "Плотная застройка", mid: "Плотность застройки средняя", low: "Свободная застройка, мало соседей", zero: "Тихо — плотной застройки рядом нет" },
  { key: "wind", label: "Ветер", weight: SCORING_V2_WEIGHTS.wind, sign: SCORING_V2_SIGNS.wind, high: "Ветер часто со стороны предприятия", mid: "Ветер иногда со стороны предприятия", low: "Ветер редко приносит выбросы", zero: "Чисто — ветер не приносит выбросов" },
] as const;
const V2_FLAG_LETTERS: Record<string, string> = { t: "transport", i: "industry", a: "access", g: "green", h: "home", d: "density", w: "wind" };
const V2_MISSING: Record<string, string> = { transport: "нет данных по транспорту", industry: "промышленный источник не классифицирован", access: "доступность не рассчитана", green: "нет площади парков", home: "нет данных о доме", density: "нет данных по плотности", wind: "нет данных по ветру" };

// --- Достоверность числового индекса ---------------------------------------
// UI-правила, не часть формулы: числа скоринга живут только в config/scoring.json.

export const TOTAL_FACTORS = 7;
/**
 * Минимальное число известных факторов, чтобы вообще показывать числовой балл.
 * Порог презентационный (не в config/scoring.json) — легко настраивается здесь;
 * можно уточнить по данным, когда накопится статистика неполных домов.
 */
export const MIN_KNOWN_FACTORS_FOR_INDEX = 4;
export const NOT_INCLUDED_IN_INDEX =
  "шум, воздух, солнце, парковка, ДТП, капремонт";
export const DATA_SNAPSHOT_DATE_DISPLAY = (
  process.env.NEXT_PUBLIC_DATA_SNAPSHOT_DATE_DISPLAY ?? ""
).trim();

const KNOWN_FACTOR_STATUSES = new Set(["ok", "known_zero"]);

function missingTextForStatus(factorKey: string, status: string): string {
  if (status === "not_classified") {
    return V2_MISSING[factorKey] ?? "не классифицировано";
  }
  if (status === "unknown_status" || status === "unknown") {
    return factorKey === "industry"
      ? "статус предприятия неизвестен"
      : "статус неизвестен";
  }
  if (status === "outside") return "вне зоны расчёта";
  return V2_MISSING[factorKey] ?? "нет данных";
}

export type ReliabilityMissingFactor = {
  key: string;
  label: string;
  reason: string;
};

export type ReliabilityInfo = {
  /** Сколько факторов известно (статусы ok/known_zero). */
  knownCount: number;
  totalCount: number;
  /** Можно ли показывать числовой балл. */
  showScore: boolean;
  /** Балл только если его разрешено показывать, иначе null. */
  score: number | null;
  /** Факторы без данных — для блока «Что мы не знаем об этом доме». */
  missingFactors: ReliabilityMissingFactor[];
};

export function formatReliabilityLine(
  score: number,
  knownCount: number,
  date: string = DATA_SNAPSHOT_DATE_DISPLAY,
): string {
  const parts = [
    `≈ ${score.toFixed(1)}`,
    "авторская эвристика",
    `учтено ${knownCount} из ${TOTAL_FACTORS}`,
    `не входит: ${NOT_INCLUDED_IN_INDEX}`,
  ];
  if (date) parts.push(`данные на ${date}`);
  return parts.join(" · ");
}

export function formatLowDataLine(
  knownCount: number,
  date: string = DATA_SNAPSHOT_DATE_DISPLAY,
): string {
  const parts = [
    "Индекс не считаем: мало данных",
    `учтено ${knownCount} из ${TOTAL_FACTORS}`,
    `не входит: ${NOT_INCLUDED_IN_INDEX}`,
  ];
  if (date) parts.push(`данные на ${date}`);
  return parts.join(" · ");
}

export function v2Verdict(score: number | null): string {
  if (score === null) return "Оценка недоступна";
  if (score >= VERDICT_HIGH) return "Выше среднего по Москве";
  if (score >= VERDICT_MID) return "Средний уровень по Москве";
  return "Ниже среднего по Москве";
}

export type VerdictTone = "good" | "mid" | "bad" | "neutral";

export function verdictTone(score: number | null): VerdictTone {
  if (score === null) return "neutral";
  if (score >= VERDICT_HIGH) return "good";
  if (score >= VERDICT_MID) return "mid";
  return "bad";
}

export type FactorDirection = "less" | "more";

export const V2_DIRECTION_TEXT: Record<FactorDirection, string> = {
  less: "чем меньше — тем лучше",
  more: "чем больше — тем лучше",
};

export type CompactReason = {
  key: string;
  label: string;
  gap: boolean;
  impact: number;
  tone: "good" | "bad" | "neutral";
  text: string;
  value: number | null;
  level: "high" | "mid" | "low" | null;
  weight: number;
  direction: FactorDirection;
  directionText: string;
  missing: string | null;
};

export type CompactInfo = {
  /** Все 7 факторов v2: карточка берёт из них 3, отчёт — все. */
  reasons: CompactReason[];
  missing: string[];
  /** Сумма весов факторов (100 для v2). */
  weightTotal: number;
  source: string;
};

/** Единая формулировка причины для карточки и отчёта. */
export function formatReason(reason: CompactReason): string {
  return reason.text;
}

/**
 * Показывать ли у причины число. «Не классифицировано» (gap) и отсутствие
 * значения — это не 0: сырое 0.00 рядом с пометкой вводило в заблуждение.
 * Вес фактора остаётся в таблице факторов, значение — тоже только там.
 */
export function reasonHasValue(reason: CompactReason): boolean {
  return reason.value !== null && !reason.gap;
}

const V2_SOURCE = "config/scoring.json · v2";
// Значение меньше 0.005 показывается как «0.00» — для факторов-нагрузок
// объясняем нуль словом «тихо/чисто», а не оставляем сухое число.
const ZERO_EPSILON = 0.005;

function v2Reasons(compact: BuildingBreakdown, year: number | null): CompactInfo {
  const missing = new Map<string, string>();
  for (const flag of compact.fl ?? []) {
    const [letter, ...parts] = flag.split(":");
    const factor = V2_FLAG_LETTERS[letter];
    if (factor && parts.length > 0) {
      const reason = parts[parts.length - 1];
      missing.set(
        factor,
        reason === "us" || reason === "unknown_status" || reason === "unknown"
          ? "статус предприятия неизвестен"
          : V2_MISSING[factor],
      );
    }
  }
  if (year === null) missing.set("home", "нет года постройки");
  const reasons: CompactReason[] = V2_FACTORS.map((factor, index) => {
    const raw = compact.f?.[index];
    const value = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
    const rawStatus = compact.v2?.factors?.[factor.key]?.status;
    const status = typeof rawStatus === "string" ? rawStatus : null;
    // Данные статусов ok/known_zero — известны; missing/not_classified/unknown/outside — нет.
    if (status !== null && !KNOWN_FACTOR_STATUSES.has(status) && !missing.has(factor.key)) {
      missing.set(factor.key, missingTextForStatus(factor.key, status));
    }
    const gap = missing.has(factor.key);
    const level = gap || value === null ? null : value >= 0.55 ? "high" : value <= 0.25 ? "low" : "mid";
    const good = level === "high" ? factor.sign > 0 : level === "low" ? factor.sign < 0 : false;
    const direction: FactorDirection = factor.sign < 0 ? "less" : "more";
    const missingText = missing.get(factor.key) ?? null;
    let text: string;
    if (gap) text = `${factor.label}: ${missingText ?? "данных нет"}`;
    else if (value === null || level === null) text = `${factor.label}: нет данных`;
    else if (factor.sign < 0 && value < ZERO_EPSILON) text = factor.zero;
    else text = factor[level];
    return {
      key: factor.key,
      label: factor.label,
      gap,
      impact: gap || value === null ? 0 : Math.abs(value * factor.weight),
      tone: gap || level === null ? "neutral" : level === "mid" ? "neutral" : good ? "good" : "bad",
      text,
      value: gap ? null : value,
      level,
      weight: factor.weight,
      direction,
      directionText: V2_DIRECTION_TEXT[direction],
      missing: missingText,
    };
  });
  const ordered = [...reasons].sort(
    (a, b) => Number(a.gap) - Number(b.gap) || b.impact - a.impact,
  );
  return {
    reasons: ordered,
    missing: Array.from(new Set(missing.values())),
    weightTotal: V2_FACTORS.reduce((sum, factor) => sum + factor.weight, 0),
    source: V2_SOURCE,
  };
}

export function formatSigned(value: number): string {
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}`;
}

export function distancePhrase(distance: number): string {
  return distance < 15 ? "рядом" : `в ${Math.round(distance)} м`;
}

export function formatMinutes(minutes: number): string {
  return `${Math.round(minutes)} мин`;
}

/** Классификация штрафа: главный минус, красный флаг или незначительный. */
export function penaltySeverity(penalty: number): "severe" | "flag" | "minor" {
  if (penalty < SEVERE_PENALTY) return "severe";
  if (penalty < RED_FLAG_PENALTY) return "flag";
  return "minor";
}

/** Классификация бонуса: заметный плюс, слабый или отсутствует. */
export function bonusSeverity(bonus: number): "good" | "weak" | "none" {
  if (bonus > 0.05) return "good";
  if (bonus > 0) return "weak";
  return "none";
}

export type Silhouette = {
  meters: number;
  floors: number;
  heightSource: "data" | "fallback";
};

/**
 * Силуэт дома для отчёта. Фолбэк тот же, что у экструзии на карте:
 * height coalesce 9 м, этаж 3 м, первый этаж 1 м.
 */
export function silhouetteOf(b: Pick<SelectedBuilding, "height">): Silhouette {
  const height = b.height;
  if (typeof height === "number" && height > 0) {
    return {
      meters: height,
      floors: Math.max(1, Math.round(height / 3)),
      heightSource: "data",
    };
  }
  return { meters: 9, floors: 3, heightSource: "fallback" };
}

export type ReportVerdict = {
  title: string;
  text: string;
  tone: VerdictTone;
};

export type ReportFactor = {
  key: string;
  label: string;
  value: number | null;
  kind: "bonus" | "penalty";
  distance_m?: number | null;
  minutes?: number | null;
  weight?: number | null;
  class?: string | null;
  amount: number | null;
};

export type Checksum = {
  base: number;
  bonusSum: number;
  penaltySum: number;
  /** base + бонусы − штрафы, ограничено шкалой 0..10. */
  computed: number;
  /** Неограниченная сумма — то, что показывает карточка. */
  raw: number;
  actual: number | null;
  ok: boolean | null;
  /** Расхождение больше допуска: карточка пишет «→ ограничено». */
  clamped: boolean;
};

export type ScoreChip = { key: string; label: string; value: number; max: number };

export type ReportModel = {
  hasIndex: boolean;
  index: number | null;
  score: number | null;
  compact: boolean;
  compactInfo: CompactInfo | null;
  verdict: ReportVerdict;
  base: number;
  factors: ReportFactor[];
  checksum: Checksum | null;
  redFlags: [string, NonNullable<PenaltyEntry>][];
  greenFacts: [string, NonNullable<BonusEntry>][];
  /** v2: главные минусы = bad-причины из compactInfo.reasons (без gap). */
  mainMinuses: CompactReason[];
  /** Достоверность числового балла: сколько факторов известно и можно ли его показывать. */
  reliability: ReliabilityInfo;
  /** Есть ли вообще значения факторов/штрафов, чтобы отличить «минусов нет» от «нет данных». */
  hasFactorData: boolean;
  softMinuses: string[];
  missing: string[];
  silhouette: Silhouette;
  breakdown: BuildingBreakdown | null;
  penaltyRows: { label: string; value: number }[];
  bonusRows: { label: string; value: number }[];
  scoreChips: ScoreChip[];
  hiddenCount: number;
  checks: string[];
  percentileLine: string | null;
  /** Зелень в 600 м; null — для дома ещё не собрана. */
  greenNear: GreenNear[] | null;
};

function reliabilityFromReasons(
  reasons: CompactReason[],
  score: number | null,
  compact: boolean,
  hasBreakdown: boolean,
): ReliabilityInfo {
  if (!compact) {
    // Legacy v1-разбивка без v2-факторов: не выдумываем счёт и работаем по-старому.
    const knownCount = hasBreakdown ? TOTAL_FACTORS : 0;
    const showScore = hasBreakdown && score !== null;
    return {
      knownCount,
      totalCount: TOTAL_FACTORS,
      showScore,
      score: showScore ? score : null,
      missingFactors: [],
    };
  }
  const knownCount = reasons.filter((reason) => !reason.gap && reason.value !== null).length;
  const showScore = knownCount >= MIN_KNOWN_FACTORS_FOR_INDEX && score !== null;
  const missingFactors = reasons
    .filter((reason) => reason.gap || reason.value === null)
    .map((reason) => ({
      key: reason.key,
      label: reason.label,
      reason: reason.missing ?? "нет данных",
    }));
  return {
    knownCount,
    totalCount: TOTAL_FACTORS,
    showScore,
    score: showScore ? score : null,
    missingFactors,
  };
}

/** Достоверность балла для дома — общая для терминала, отчёта, сравнения и PNG. */
export function buildReliability(b: SelectedBuilding): ReliabilityInfo {
  const breakdown = b.breakdown ?? null;
  const compact = isCompactBreakdown(breakdown) ? breakdown : null;
  const score = compact?.i ?? b.index ?? null;
  if (!compact) {
    return reliabilityFromReasons([], score, false, breakdown !== null);
  }
  const info = v2Reasons(compact, b.year);
  return reliabilityFromReasons(info.reasons, score, true, true);
}

export function buildReportModel(b: SelectedBuilding): ReportModel {
  const breakdown = b.breakdown ?? null;
  const compact = isCompactBreakdown(breakdown) ? breakdown : null;
  const score = compact?.i ?? b.index ?? null;
  const compactInfo = compact ? v2Reasons(compact, b.year) : null;
  const reliability = compactInfo
    ? reliabilityFromReasons(compactInfo.reasons, score, true, breakdown !== null)
    : reliabilityFromReasons([], score, false, breakdown !== null);

  const penaltyEntries = Object.entries(breakdown?.penalties ?? {})
    .filter((entry): entry is [string, NonNullable<PenaltyEntry>] => entry[1] !== null)
    .sort((a, b) => a[1].penalty - b[1].penalty);

  const bonusEntries = Object.entries(breakdown?.bonuses ?? {})
    .filter((entry): entry is [string, NonNullable<BonusEntry>] => entry[1] !== null)
    .sort((a, b) => b[1].bonus - a[1].bonus);

  const redFlags = penaltyEntries.filter(([, entry]) => penaltySeverity(entry.penalty) !== "minor").slice(0, 3);
  const greenFacts = bonusEntries.filter(([, entry]) => bonusSeverity(entry.bonus) === "good").slice(0, 3);

  // Единый источник причин для v2 — compactInfo.reasons; старые списки
  // бонусов/штрафов остаются только для legacy v1.
  const mainMinuses = compactInfo
    ? compactInfo.reasons.filter((reason) => reason.tone === "bad" && !reason.gap)
    : [];
  const hasFactorData = compact
    ? (compactInfo?.reasons.some((reason) => !reason.gap && reason.value !== null) ?? false)
    : breakdown !== null;

  // Бонус 0 — это не только «нет объекта», но и «дальше 15 минут».
  // Показываем такие категории отдельной осторожной строкой, чтобы
  // «школа 18 мин» не выглядела как «школы нет».
  const softMinuses = bonusEntries
    .filter(([, entry]) => entry.bonus < 0.05 && entry.minutes > 15)
    .slice(0, 2)
    .map(
      ([kind, entry]) =>
        `${BONUS_LABELS[kind] ?? kind} — ${formatMinutes(entry.minutes)}`,
    );

  const penaltyRows = penaltyEntries
    .filter(([, entry]) => entry.penalty < -0.005)
    .map(([key, entry]) => ({
      label: PENALTY_LABELS[key] ?? key,
      value: entry.penalty,
    }));

  const bonusRows = bonusEntries
    .filter(([, entry]) => entry.bonus > 0.005)
    .map(([key, entry]) => ({
      label: BONUS_LABELS[key] ?? key,
      value: entry.bonus,
    }));

  // Компактная разбивка: единая сетка плашек ± в 2 колонки.
  const visibleBonuses = bonusEntries.filter(([, entry]) => entry.bonus > 0.005);
  const visiblePenalties = penaltyEntries.filter(([, entry]) => entry.penalty < -0.005);
  const bonusChips = visibleBonuses.slice(0, 3).map(([key, entry]) => ({
    key: `b-${key}`,
    label: BONUS_LABELS[key] ?? key,
    value: entry.bonus,
  }));
  const penaltyChips = visiblePenalties.slice(0, 3).map(([key, entry]) => ({
    key: `p-${key}`,
    label: PENALTY_LABELS[key] ?? key,
    value: entry.penalty,
  }));
  const bonusMax = Math.max(1, ...bonusChips.map((item) => Math.abs(item.value)));
  const penaltyMax = Math.max(1, ...penaltyChips.map((item) => Math.abs(item.value)));
  const scoreChips: ScoreChip[] = [
    ...bonusChips.map((item) => ({ ...item, max: bonusMax })),
    ...penaltyChips.map((item) => ({ ...item, max: penaltyMax })),
  ];
  const hiddenCount =
    Math.max(0, visibleBonuses.length - 3) +
    Math.max(0, visiblePenalties.length - 3);

  const severeFlags = redFlags.filter(([, entry]) => penaltySeverity(entry.penalty) === "severe");

  const verdict: ReportVerdict = compact
    ? reliability.showScore
      ? {
          title: v2Verdict(reliability.score),
          text: `Индекс окружения — ${reliability.score === null ? "—" : reliability.score.toFixed(1)} из 10`,
          tone: verdictTone(reliability.score),
        }
      : {
          title: "Индекс не считаем: мало данных",
          text: `Учтено ${reliability.knownCount} из ${TOTAL_FACTORS} факторов — числовой балл не показываем.`,
          tone: "neutral",
        }
    : {
        title: "Индекс окружения",
        text: !breakdown
          ? "Недостаточно данных — проверьте окружение лично"
          : severeFlags.length >= 2
            ? `Шумное место: ${PENALTY_LABELS[severeFlags[0][0]]?.toLowerCase() ?? severeFlags[0][0]} ${distancePhrase(severeFlags[0][1].distance_m)} и ${PENALTY_LABELS[severeFlags[1][0]]?.toLowerCase() ?? severeFlags[1][0]} ${distancePhrase(severeFlags[1][1].distance_m)}`
            : severeFlags.length === 1
              ? `Главный минус: ${PENALTY_LABELS[severeFlags[0][0]]?.toLowerCase() ?? severeFlags[0][0]} ${distancePhrase(severeFlags[0][1].distance_m)}`
              : greenFacts.length >= 3
                ? "Спокойный дом с хорошей инфраструктурой"
                : greenFacts.length >= 1
                  ? "Есть плюсы, но проверьте детали"
                  : "Мало данных — проверьте окружение лично",
        tone: verdictTone(score),
      };

  const worstPercentile = (Object.entries(b.percentiles ?? {}) as [
    string,
    number | undefined,
  ][])
    .filter(
      ([kind, p]) =>
        typeof p === "number" &&
        p >= 0.6 &&
        redFlags.some(([k]) => k === kind),
    )
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];

  const percentileLine = worstPercentile
    ? `По ${PERCENTILE_LABELS[worstPercentile[0]] ?? worstPercentile[0]} хуже ${Math.round(
        (worstPercentile[1] ?? 0) * 100,
      )}% домов Пресни`
    : null;

  const bonusByKey = Object.fromEntries(bonusEntries) as Record<
    string,
    NonNullable<BonusEntry>
  >;

  const checks: string[] = [];
  for (const [kind, entry] of redFlags) {
    if (kind === "road" && entry.distance_m < 200) {
      checks.push("Выйдите на балкон в час пик: слышно ли магистраль?");
    } else if (kind === "railway" && entry.distance_m < 300) {
      checks.push("Послушайте поезда вечером — ж/д рядом.");
    } else if (kind === "construction") {
      checks.push("Уточните, что строят и до какого года.");
    } else if (kind === "industrial") {
      checks.push("Проверьте, работает ли производство и есть ли выбросы.");
    }
  }
  if (bonusByKey.transport && bonusByKey.transport.bonus < 0.05) {
    checks.push("Пройдите маршрут до метро в час пик: в карточке больше 15 минут.");
  }
  if (bonusByKey.schools && bonusByKey.schools.bonus < 0.05) {
    checks.push("Проверьте, как ребёнок дойдёт до школы.");
  }
  if (checks.length === 0) checks.push("Посмотрите двор вечером и парковку.");

  const base = breakdown?.base ?? SCORING_INDEX_BASE;
  const bonusSum = bonusEntries.reduce((sum, [, entry]) => sum + entry.bonus, 0);
  const penaltySum = penaltyEntries.reduce((sum, [, entry]) => sum + entry.penalty, 0);
  const rawTotal = base + bonusSum + penaltySum;
  const checksum: Checksum | null = !compact && breakdown
    ? {
        base,
        bonusSum,
        penaltySum,
        computed: Math.min(SCORING_INDEX_MAX, Math.max(SCORING_INDEX_MIN, rawTotal)),
        raw: rawTotal,
        actual: b.index,
        ok: b.index === null ? null : Math.abs(rawTotal - b.index) <= 0.05,
        clamped: b.index !== null && Math.abs(rawTotal - b.index) > 0.05,
      }
    : null;

  const factors: ReportFactor[] = [];
  for (const [kind, entry] of penaltyEntries) {
    factors.push({
      key: kind,
      label: PENALTY_LABELS[kind] ?? kind,
      value: entry.penalty,
      kind: "penalty",
      distance_m: entry.distance_m ?? null,
      minutes: null,
      weight: entry.weight ?? null,
      class: entry.class ?? null,
      amount: entry.penalty,
    });
  }
  for (const [kind, entry] of bonusEntries) {
    factors.push({
      key: kind,
      label: BONUS_LABELS[kind] ?? kind,
      value: entry.bonus,
      kind: "bonus",
      distance_m: entry.distance_m ?? null,
      minutes: entry.minutes ?? null,
      weight: null,
      class: null,
      amount: entry.bonus,
    });
  }

  const missing: string[] = [];
  if (b.year === null || b.year === undefined) missing.push("нет года постройки");
  if (!breakdown) missing.push("нет разбивки индекса");
  const silhouette = silhouetteOf(b);
  if (silhouette.heightSource === "fallback") missing.push("нет высоты здания");
  if (compactInfo) for (const reason of compactInfo.missing) missing.push(reason);

  return {
    hasIndex: b.index !== null && breakdown !== null,
    index: b.index,
    score,
    compact: compact !== null,
    compactInfo,
    verdict,
    base,
    factors,
    checksum,
    redFlags,
    greenFacts,
    mainMinuses,
    reliability,
    hasFactorData,
    softMinuses,
    missing: Array.from(new Set(missing)),
    silhouette,
    breakdown,
    penaltyRows,
    bonusRows,
    scoreChips,
    hiddenCount,
    checks,
    percentileLine,
    greenNear: b.greenNear ?? null,
  };
}
