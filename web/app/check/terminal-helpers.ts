// Чистые помощники терминала: разбор параметров ссылки (?b=, ?cmp=) и
// реальные минуты пешей доступности до метро/школы из графа улиц.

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
