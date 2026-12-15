// Честное отображение года постройки: отсутствие данных не маскируется
// пустым местом, нулём или выдуманным годом.
export type BuildingYear = number | null | undefined;

export function hasBuildingYear(year: BuildingYear): year is number {
  return typeof year === "number" && Number.isFinite(year) && year > 0;
}

/** «1970» или «нет данных» — для полей с отдельной подписью. */
export function formatBuildingYearValue(year: BuildingYear): string {
  return hasBuildingYear(year) ? String(year) : "нет данных";
}

/** «Год постройки — 1970» / «Год постройки — нет данных». */
export function formatBuildingYearLine(year: BuildingYear): string {
  return hasBuildingYear(year)
    ? `Год постройки — ${year}`
    : "Год постройки — нет данных";
}

/** «1970 год» / «Год постройки — нет данных» — для строк метаданных. */
export function formatBuildingYearLabel(year: BuildingYear): string {
  return hasBuildingYear(year) ? `${year} год` : "Год постройки — нет данных";
}
