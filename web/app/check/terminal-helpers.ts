// Чистые помощники терминала: разбор параметров ссылки (?b=, ?cmp=),
// реальные минуты пешей доступности до метро/школы из графа улиц и
// человеческие причины балла без технического жаргона.

import type { BuildingBreakdown, CompactReason } from "../report-model";

export function getParamIgnoreCase(params: URLSearchParams, name: string): string | null {
  const target = name.toLowerCase();
  for (const [key, value] of params) {
    if (key.toLowerCase() === target) return value;
  }
  return null;
}

export function deleteParamIgnoreCase(params: URLSearchParams, name: string): void {
  const target = name.toLowerCase();
  for (const key of [...params.keys()]) {
    if (key.toLowerCase() === target) params.delete(key);
  }
}

export function getAllParamsIgnoreCase(params: URLSearchParams, name: string): string[] {
  const target = name.toLowerCase();
  const values: string[] = [];
  for (const [key, value] of params) {
    if (key.toLowerCase() === target) values.push(value);
  }
  return values;
}

export function parseHouseId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const id = Number(trimmed);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** ?cmp=<A>,<B> (также поддерживаются -, :, _, ; и повторный параметр). */
export function parseCompareParam(params: URLSearchParams): [number, number] | null {
  const values = getAllParamsIgnoreCase(params, "cmp");
  if (values.length === 0) return null;
  const raw = values.join(",").trim();
  if (!/^\d+(?:[\s,;:_-]+\d+)*$/.test(raw)) return null;
  const parts = raw.split(/[\s,;:_-]+/);
  if (parts.length !== 2) return null;
  const first = parseHouseId(parts[0]);
  const second = parseHouseId(parts[1]);
  if (first === null || second === null) return null;
  return [first, second];
}

export type WalkTimes = {
  metro: number | null;
  school: number | null;
};

type MinuteRow = { key: string; minutes: number };

function rowMinutes(rows: readonly MinuteRow[] | null | undefined, key: string): number | null {
  const row = rows?.find((item) => item.key === key);
  if (!row || !Number.isFinite(row.minutes)) return null;
  return Math.max(1, Math.round(row.minutes));
}

/** Реальные минуты до метро (transport) и школы (schools), а не максимальный крюк. */
export function walkTimes(rows: readonly MinuteRow[] | null | undefined): WalkTimes {
  return {
    metro: rowMinutes(rows, "transport"),
    school: rowMinutes(rows, "schools"),
  };
}

export function walkTimesLabel(times: WalkTimes): string {
  if (times.metro === null && times.school === null) return "—";
  const metro = times.metro === null ? "—" : String(times.metro);
  const school = times.school === null ? "—" : String(times.school);
  return `${metro} / ${school}`;
}

export function walkTimesNumber(times: WalkTimes): number | null {
  if (times.metro === null && times.school === null) return null;
  return (times.metro ?? 0) + (times.school ?? 0);
}

// --- Человеческие причины «Почему такой балл» -------------------------------

const ZERO_EPSILON = 0.005;
// Оценка времени ходьбы по методике: скорость 5 км/ч.
const WALK_M_PER_MINUTE = 5000 / 60;

const ROAD_CLASS_LABEL: Record<string, string> = {
  trunk: "Магистраль",
  primary: "Магистраль",
  secondary: "Дорога",
  tertiary: "Улица",
};

const HOME_RULE_LABEL: Record<string, string> = {
  new_build_2015: "новостройка (с 2015 года)",
  panel_pre_1970: "панель до 1970",
  panel_1970_1990: "панель 1970–1990",
  brick_monolith_1990: "кирпич/монолит 1991–2014",
};

const ACCESS_TYPE_LABEL: Record<string, string> = {
  metro: "Метро",
  school: "Школа",
  kindergarten: "Детский сад",
  polyclinic: "Поликлиника",
  grocery: "Продукты",
};

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function hasKnownValue(reason: CompactReason): reason is CompactReason & { value: number } {
  return !reason.gap && reason.value !== null && Number.isFinite(reason.value);
}

/** Знак вклада фактора: «−» штраф/минус, «+» плюс, «·» нет данных/нейтрально. */
export function humanReasonSign(reason: CompactReason): "−" | "+" | "·" {
  if (!hasKnownValue(reason)) return "·";
  if (reason.direction === "less") {
    return reason.value < ZERO_EPSILON ? "·" : "−";
  }
  return reason.value > ZERO_EPSILON ? "+" : "−";
}

function missingPhrase(reason: CompactReason): string {
  const missing = (reason.missing ?? "").trim();
  if (!missing) return `Нет данных: ${reason.label.toLowerCase()}`;
  if (reason.key === "home" && /год/i.test(missing)) return "Нет данных о годе постройки";
  const normalized = missing.toLowerCase();
  if (normalized === "нет данных") return "Нет данных";
  return capitalize(missing);
}

type AccessTypes =
  | Record<
      string,
      { distance_m?: number | null; component?: number | null; weight?: number | null } | null
    >
  | null
  | undefined;

function accessPhrase(types: AccessTypes): string | null {
  if (!types) return null;
  const items = Object.entries(types)
    .filter(([, item]) => item && typeof item.distance_m === "number" && Number.isFinite(item.distance_m))
    .map(([key, item]) => ({
      key,
      label: ACCESS_TYPE_LABEL[key] ?? key,
      distance: item!.distance_m as number,
      component: typeof item!.component === "number" ? item!.component : 0,
    }))
    .sort((a, b) => b.component - a.component || a.distance - b.distance)
    .slice(0, 2);
  if (items.length === 0) return null;
  return items
    .map((item) => {
      if (item.distance <= 30) return `${item.label} рядом`;
      const minutes = Math.max(1, Math.round(item.distance / WALK_M_PER_MINUTE));
      return `${item.label} ≈ ${minutes} мин`;
    })
    .map((text, index) => (index === 0 ? text : lowerFirst(text)))
    .join(", ");
}

/** Короткая человеческая причина без знака, веса и технических чисел 0.00. */
export function humanReasonPhrase(
  reason: CompactReason,
  breakdown: BuildingBreakdown | null | undefined,
): string {
  if (!hasKnownValue(reason)) return `${missingPhrase(reason)} — фактор не участвует`;
  const raw = breakdown?.v2?.factors?.[reason.key] ?? null;
  const value = reason.value;

  if (reason.key === "transport") {
    if (value < ZERO_EPSILON) return reason.text;
    if (raw && typeof raw.distance_m === "number" && Number.isFinite(raw.distance_m)) {
      const label = (raw.class && ROAD_CLASS_LABEL[raw.class]) || "Дорога";
      return `${label} в ${Math.round(raw.distance_m)} м`;
    }
    return reason.text;
  }

  if (reason.key === "industry") {
    if (value < ZERO_EPSILON) return reason.text;
    if (raw && typeof raw.distance_m === "number" && Number.isFinite(raw.distance_m)) {
      return `${raw.name ?? "Промышленный объект"} в ${Math.round(raw.distance_m)} м`;
    }
    return reason.text;
  }

  if (reason.key === "access") {
    const phrase = accessPhrase(raw?.types ?? null);
    return phrase ?? reason.text;
  }

  if (reason.key === "green") {
    if (value < ZERO_EPSILON) return reason.text;
    if (raw && typeof raw.distance_m === "number" && Number.isFinite(raw.distance_m)) {
      return `Парк в ${Math.round(raw.distance_m)} м`;
    }
    return reason.text;
  }

  if (reason.key === "home") {
    if (raw) {
      const rule = raw.rule ? HOME_RULE_LABEL[raw.rule] : null;
      const year = typeof raw.year === "number" && Number.isFinite(raw.year) ? raw.year : null;
      if (rule && year !== null) return `${year} год — ${rule}`;
      if (rule) return capitalize(rule);
    }
    return reason.text;
  }

  if (reason.key === "density") {
    const density = raw?.density_m2_per_ha;
    if (typeof density === "number" && Number.isFinite(density)) {
      return `Плотность застройки ${Math.round(density)} м²/га`;
    }
    return reason.text;
  }

  return reason.text;
}

/** Строка «Почему такой балл»: знак + факт + фактор и вес; без 0.00. */
export function formatHumanReason(
  reason: CompactReason,
  breakdown: BuildingBreakdown | null | undefined,
): string {
  const sign = humanReasonSign(reason);
  const phrase = humanReasonPhrase(reason, breakdown);
  if (!hasKnownValue(reason)) return `${sign} ${phrase}`;
  return `${sign} ${phrase} (${reason.label.toLowerCase()}, вес ${reason.weight})`;
}
