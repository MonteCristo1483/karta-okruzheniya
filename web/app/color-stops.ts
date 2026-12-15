// Пороги окраски домов по индексу окружения (5 ступеней).
// Цвет — презентация: формула индекса (config/scoring.json) не затрагивается.
// Калибровка 2026-12-15 по buildings.pmtiles (153 280 домов, v2):
// p20/p40/p60/p80 = 5.0/5.4/5.8/6.4, но на ровно 5.0 приходится ~18.9% домов,
// поэтому чистые квантили дают перекос (6.2%/33.2%/...). Стопы 5.1/5.5/5.8/6.4
// дают 25.1/17.6/16.6/19.5/21.3% — все пять ступеней непусты и сбалансированы.
export type ColorStops = { t1: number; t2: number; t3: number; t4: number; mid: number };

export const DEFAULT_COLOR_STOPS: ColorStops = {
  t1: 5.1,
  t2: 5.5,
  t3: 5.8,
  t4: 6.4,
  mid: 5.8,
};

export function isColorStopsOrdered(stops: ColorStops): boolean {
  return (
    [stops.t1, stops.t2, stops.t3, stops.t4, stops.mid].every(
      (v) => typeof v === "number" && Number.isFinite(v),
    ) &&
    stops.t1 < stops.t2 &&
    stops.t2 < stops.t3 &&
    stops.t3 < stops.t4
  );
}

// Дома без индекса получают mid (как ["coalesce", ["get", "index"], stops.mid]).
export function resolveBuildingIndex(
  index: number | null | undefined,
  stops: ColorStops = DEFAULT_COLOR_STOPS,
): number {
  return typeof index === "number" && Number.isFinite(index) ? index : stops.mid;
}

// Номер ступени 0..4 — та же семантика, что у MapLibre ["step", ...].
export function colorBucket(
  index: number | null | undefined,
  stops: ColorStops = DEFAULT_COLOR_STOPS,
): number {
  const value = resolveBuildingIndex(index, stops);
  if (value < stops.t1) return 0;
  if (value < stops.t2) return 1;
  if (value < stops.t3) return 2;
  if (value < stops.t4) return 3;
  return 4;
}
