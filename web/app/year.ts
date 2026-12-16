// Честное отображение года постройки: отсутствие данных не маскируется
// пустым местом, нулём или выдуманным годом.
export type BuildingYear = number | null | undefined;

// Источник года из пайплайна: реальный год постройки (ГИС ЖКХ или OSM) или
// fallback «год ввода в эксплуатацию» (ГИС ЖКХ). null/undefined — старые данные.
export type YearSource =
  | "gis_building_year"
  | "gis_operation_year"
  | "osm_start_date"
  | "osm_year"
  | null;

const KNOWN_YEAR_SOURCES: ReadonlySet<string> = new Set([
  "gis_building_year",
  "gis_operation_year",
  "osm_start_date",
  "osm_year",
]);

export function hasBuildingYear(year: BuildingYear): year is number {
  return typeof year === "number" && Number.isFinite(year) && year > 0;
}

/** Нормализовать годовой источник из GeoJSON/PMTiles; мусор → null. */
export function normalizeYearSource(source: unknown): YearSource {
  return typeof source === "string" && KNOWN_YEAR_SOURCES.has(source)
    ? (source as Exclude<YearSource, null>)
    : null;
}

/** Источник из ГИС ЖКХ (год постройки или год ввода в эксплуатацию). */
export function isGisYearSource(source: unknown): boolean {
  const normalized = normalizeYearSource(source);
  return (
    normalized === "gis_building_year" || normalized === "gis_operation_year"
  );
}

/** Источник из OSM (start_date или year). */
export function isOsmYearSource(source: unknown): boolean {
  const normalized = normalizeYearSource(source);
  return normalized === "osm_start_date" || normalized === "osm_year";
}

/** Год есть, но это год ввода в эксплуатацию, а не год постройки. */
export function isOperationYearFallback(
  year: BuildingYear,
  source?: unknown,
): boolean {
  return (
    hasBuildingYear(year) && normalizeYearSource(source) === "gis_operation_year"
  );
}

/** Подпись источника рядом с годом: «OSM» / «ГИС ЖКХ» / «нет данных». */
export function formatYearSourceLabel(source?: unknown): string {
  if (isOsmYearSource(source)) return "OSM";
  if (isGisYearSource(source)) return "ГИС ЖКХ";
  return "нет данных";
}

/** Подсказка title для подписи источника года. */
export function formatYearSourceTitle(source?: unknown): string {
  if (isOsmYearSource(source)) {
    return "Источник: OpenStreetMap (год постройки из тегов OSM)";
  }
  if (isGisYearSource(source)) {
    return "Источник: ГИС ЖКХ (dom.gosuslugi.ru)";
  }
  return "Источник года: нет данных";
}

/** «1970» или «нет данных» — для полей с отдельной подписью. */
export function formatBuildingYearValue(
  year: BuildingYear,
  source?: unknown,
): string {
  if (isOperationYearFallback(year, source)) return "нет данных";
  return hasBuildingYear(year) ? String(year) : "нет данных";
}

/** «Год постройки — 1970» / «Год постройки — нет данных» (+ ввод в эксплуатацию). */
export function formatBuildingYearLine(
  year: BuildingYear,
  source?: unknown,
): string {
  if (isOperationYearFallback(year, source)) {
    return `Год постройки — нет данных · В эксплуатации с ${year}`;
  }
  return hasBuildingYear(year)
    ? `Год постройки — ${year}`
    : "Год постройки — нет данных";
}

/** «1970 год» / «Год постройки — нет данных» — для строк метаданных. */
export function formatBuildingYearLabel(
  year: BuildingYear,
  source?: unknown,
): string {
  if (isOperationYearFallback(year, source)) {
    return `Год постройки — нет данных · В эксплуатации с ${year}`;
  }
  return hasBuildingYear(year) ? `${year} год` : "Год постройки — нет данных";
}

/** «1970 год · ГИС ЖКХ» / «1928 год · OSM» / «Год постройки — нет данных». */
export function formatBuildingYearLabelWithSource(
  year: BuildingYear,
  source?: unknown,
): string {
  const label = formatBuildingYearLabel(year, source);
  return hasBuildingYear(year)
    ? `${label} · ${formatYearSourceLabel(source)}`
    : label;
}

/** Короткая подпись года для портрета: «1970» / «в эксплуатации с 1969». */
export function formatBuildingYearShort(
  year: BuildingYear,
  source?: unknown,
): string {
  if (isOperationYearFallback(year, source)) {
    return `в эксплуатации с ${year}`;
  }
  return hasBuildingYear(year) ? String(year) : formatBuildingYearLine(year);
}
