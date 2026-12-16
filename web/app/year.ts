// Честное отображение года постройки: отсутствие данных не маскируется
// пустым местом, нулём или выдуманным годом.
export type BuildingYear = number | null | undefined;

// Источник года из пайплайна: реальный год постройки или fallback
// «год ввода в эксплуатацию» (ГИС ЖКХ). null/undefined — старые данные.
export type YearSource = "gis_building_year" | "gis_operation_year" | null;

export function hasBuildingYear(year: BuildingYear): year is number {
  return typeof year === "number" && Number.isFinite(year) && year > 0;
}

/** Нормализовать годовой источник из GeoJSON/PMTiles; мусор → null. */
export function normalizeYearSource(source: unknown): YearSource {
  return source === "gis_building_year" || source === "gis_operation_year"
    ? source
    : null;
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
