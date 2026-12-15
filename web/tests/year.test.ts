import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBuildingYearLabel,
  formatBuildingYearLine,
  formatBuildingYearValue,
  hasBuildingYear,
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
});
