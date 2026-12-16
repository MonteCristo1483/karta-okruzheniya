import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBuildingYearLabel,
  formatBuildingYearLabelWithSource,
  formatBuildingYearLine,
  formatBuildingYearShort,
  formatBuildingYearValue,
  formatYearSourceLabel,
  formatYearSourceTitle,
  hasBuildingYear,
  isGisYearSource,
  isOperationYearFallback,
  isOsmYearSource,
  normalizeYearSource,
} from "../app/year";

test("год постройки: отсутствие данных — явная подпись, а не пустое место", () => {
  for (const missing of [null, undefined, 0, -1, Number.NaN]) {
    assert.equal(hasBuildingYear(missing), false);
    assert.equal(formatBuildingYearValue(missing), "нет данных");
    assert.equal(formatBuildingYearLine(missing), "Год постройки — нет данных");
    assert.equal(formatBuildingYearLabel(missing), "Год постройки — нет данных");
  }
});

test("год постройки: известный год выводится как раньше", () => {
  assert.equal(hasBuildingYear(1970), true);
  assert.equal(formatBuildingYearValue(1970), "1970");
  assert.equal(formatBuildingYearLine(1970), "Год постройки — 1970");
  assert.equal(formatBuildingYearLabel(1970), "1970 год");
  assert.equal(formatBuildingYearShort(1970), "1970");
});

test("год постройки: пустой или неизвестный источник — поведение как раньше", () => {
  for (const source of [null, undefined, "", "other", "unknown"]) {
    assert.equal(normalizeYearSource(source), null);
    assert.equal(isOperationYearFallback(1970, source), false);
    assert.equal(formatBuildingYearValue(1970, source), "1970");
    assert.equal(formatBuildingYearLine(1970, source), "Год постройки — 1970");
    assert.equal(formatBuildingYearLabel(1970, source), "1970 год");
  }
  assert.equal(
    formatBuildingYearLine(1970, "gis_building_year"),
    "Год постройки — 1970",
  );
  assert.equal(
    formatBuildingYearValue(1970, "gis_building_year"),
    "1970",
  );
  assert.equal(
    formatBuildingYearLabel(1970, "gis_building_year"),
    "1970 год",
  );
});

test("operation_year fallback: не выдаётся за год постройки", () => {
  assert.equal(normalizeYearSource("gis_operation_year"), "gis_operation_year");
  assert.equal(isOperationYearFallback(1996, "gis_operation_year"), true);
  assert.equal(isOperationYearFallback(null, "gis_operation_year"), false);
  assert.equal(formatBuildingYearValue(1996, "gis_operation_year"), "нет данных");
  assert.equal(
    formatBuildingYearLine(1996, "gis_operation_year"),
    "Год постройки — нет данных · В эксплуатации с 1996",
  );
  assert.equal(
    formatBuildingYearLabel(1996, "gis_operation_year"),
    "Год постройки — нет данных · В эксплуатации с 1996",
  );
  assert.equal(
    formatBuildingYearShort(1996, "gis_operation_year"),
    "в эксплуатации с 1996",
  );
  // Числовая логика скоринга не меняется: год остаётся числом.
  assert.equal(hasBuildingYear(1996), true);
});

test("osm_start_date/osm_year: год OSM считается годом постройки, источник — OSM", () => {
  for (const source of ["osm_start_date", "osm_year"]) {
    assert.equal(normalizeYearSource(source), source);
    assert.equal(isOsmYearSource(source), true);
    assert.equal(isGisYearSource(source), false);
    assert.equal(isOperationYearFallback(1928, source), false);
    assert.equal(formatBuildingYearValue(1928, source), "1928");
    assert.equal(formatBuildingYearLine(1928, source), "Год постройки — 1928");
    assert.equal(formatBuildingYearLabel(1928, source), "1928 год");
    assert.equal(formatBuildingYearShort(1928, source), "1928");
    assert.equal(formatYearSourceLabel(source), "OSM");
    assert.equal(
      formatBuildingYearLabelWithSource(1928, source),
      "1928 год · OSM",
    );
    assert.doesNotMatch(formatYearSourceTitle(source), /ГИС ЖКХ/);
  }
});

test("подпись источника года: ГИС ЖКХ только для gis_*, отсутствие — нет данных", () => {
  assert.equal(formatYearSourceLabel("gis_building_year"), "ГИС ЖКХ");
  assert.equal(formatYearSourceLabel("gis_operation_year"), "ГИС ЖКХ");
  assert.equal(formatYearSourceLabel(null), "нет данных");
  assert.equal(formatYearSourceLabel(undefined), "нет данных");
  assert.equal(formatYearSourceLabel("unknown"), "нет данных");
  assert.match(formatYearSourceTitle("gis_building_year"), /ГИС ЖКХ/);
  assert.match(formatYearSourceTitle("osm_year"), /OpenStreetMap/);
  assert.equal(formatYearSourceTitle(null), "Источник года: нет данных");
  assert.equal(isGisYearSource("gis_building_year"), true);
  assert.equal(isGisYearSource("gis_operation_year"), true);
  assert.equal(isGisYearSource("osm_start_date"), false);
  assert.equal(isGisYearSource(null), false);
  assert.equal(
    formatBuildingYearLabelWithSource(1970, "gis_building_year"),
    "1970 год · ГИС ЖКХ",
  );
  assert.equal(
    formatBuildingYearLabelWithSource(1996, "gis_operation_year"),
    "Год постройки — нет данных · В эксплуатации с 1996 · ГИС ЖКХ",
  );
  assert.equal(
    formatBuildingYearLabelWithSource(1970, null),
    "1970 год · нет данных",
  );
  assert.equal(
    formatBuildingYearLabelWithSource(null, null),
    "Год постройки — нет данных",
  );
});
