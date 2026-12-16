import assert from "node:assert/strict";
import test from "node:test";
import { compareDossiers } from "../app/check/data-loader";
import type { BuildingDossier, DossierFactor } from "../app/check/data-loader";

function factor(
  key: string,
  label: string,
  value: number | null,
  missing: string | null = null,
): DossierFactor {
  const known = value !== null && missing === null;
  const level = !known
    ? null
    : value >= 0.55
      ? "high"
      : value <= 0.25
        ? "low"
        : "mid";
  return {
    key,
    label,
    weight: 10,
    directionText: "чем больше — тем лучше",
    value: known ? value : null,
    level,
    good: level === "high",
    missing: known ? null : missing ?? "нет данных",
  };
}

function dossier(id: number, factors: DossierFactor[]): BuildingDossier {
  return {
    building: {
      id,
      index: null,
      address: `Дом ${id}`,
      year: 2000,
      breakdown: null,
    },
    district: { id: 1, name: "Район", bbox: [0, 0, 1, 1] },
    districtName: "Район",
    overallPercentile: null,
    districtHomes: 10,
    factors,
    greenNear: null,
    synthetic: null,
  } as unknown as BuildingDossier;
}

test("Сравнение: различия по факторам без победителя, дельт 0.00 и ложного нуля", () => {
  const a = dossier(1, [
    factor("transport", "Транспорт", 0.1),
    factor("industry", "Промышленность", 0.2),
    factor("access", "Доступность", 0.2),
    factor("green", "Зелень", 0.4),
    factor("home", "Дом", 0.9),
    factor("density", "Плотность", 0.3),
    factor("wind", "Ветер", 0.5),
  ]);
  const b = dossier(2, [
    factor("transport", "Транспорт", 0.8),
    factor("industry", "Промышленность", 0.2),
    factor("access", "Доступность", 0.7),
    factor("green", "Зелень", null, "нет площади парков"),
    factor("home", "Дом", 0.5),
    factor("density", "Плотность", 0.3),
    factor("wind", "Ветер", null, "вне зоны расчёта"),
  ]);

  const comparison = compareDossiers(a, b);
  assert.equal("winner" in comparison, false);
  assert.equal("scoreDelta" in comparison, false);
  assert.equal(comparison.headline, "Чем дома отличаются");
  assert.deepEqual(comparison.aStronger, ["транспорт", "дом"]);
  assert.deepEqual(comparison.bStronger, ["доступность"]);
  assert.deepEqual([...comparison.same].sort(), [
    "плотность",
    "промышленность",
  ]);
  assert.deepEqual([...comparison.unknown].sort(), ["ветер", "зелень"]);
  // known: оба знают 5 общих (transport, industry, access, home, density)
  assert.equal(comparison.commonCount, 5);
  assert.equal(comparison.totalCount, 7);
  assert.equal(comparison.aKnownCount, 7);
  assert.equal(comparison.bKnownCount, 5);
  assert.equal(comparison.differentCoverage, true);
  assert.equal(comparison.coverageNote, "Сравниваем по 5 общим факторам из 7");

  const green = comparison.factors.find((item) => item.key === "green");
  const wind = comparison.factors.find((item) => item.key === "wind");
  assert.ok(green && wind);
  assert.equal(green.b, null);
  assert.equal(green.delta, null, "нет данных — не ложный ноль и не дельта 0.00");
  assert.equal(green.favor, "tie");
  assert.equal(green.bKnown, false);
  assert.equal(wind.aKnown, true);
  assert.equal(wind.bKnown, false);
  assert.equal(wind.delta, null);

  assert.match(comparison.text, /A сильнее: транспорт, дом/);
  assert.match(comparison.text, /B сильнее: доступность/);
  assert.match(comparison.text, /Сравниваем по 5 общим факторам из 7/);
  assert.doesNotMatch(comparison.text, /победител|лучше|0\.00/i);
});

test("Сравнение: одинаковая полнота — всё равно без победителя, просто различия", () => {
  const make = (id: number, transport: number, home: number) =>
    dossier(id, [
      factor("transport", "Транспорт", transport),
      factor("industry", "Промышленность", 0),
      factor("access", "Доступность", 0.5),
      factor("green", "Зелень", null, "нет площади парков"),
      factor("home", "Дом", home),
      factor("density", "Плотность", 0.5),
      factor("wind", "Ветер", 0),
    ]);
  const comparison = compareDossiers(make(1, 0.1, 0.2), make(2, 0.9, 0.8));
  assert.equal(comparison.aKnownCount, 6);
  assert.equal(comparison.bKnownCount, 6);
  assert.equal(comparison.commonCount, 6);
  assert.equal(comparison.differentCoverage, false);
  assert.equal(comparison.coverageNote, "Сравниваем по 6 общим факторам из 7");
  assert.equal("winner" in comparison, false);
  assert.ok(comparison.aStronger.includes("транспорт"));
  assert.ok(comparison.bStronger.includes("дом"));
  assert.ok(comparison.unknown.includes("зелень"));
});

test("Сравнение: если у одного дома мало данных, общие факторы считаются честно", () => {
  const a = dossier(1, [
    factor("transport", "Транспорт", 0.1),
    factor("industry", "Промышленность", null, "не классифицировано"),
    factor("access", "Доступность", null, "не классифицировано"),
    factor("green", "Зелень", null, "нет площади парков"),
    factor("home", "Дом", null, "нет года постройки"),
    factor("density", "Плотность", 0.3),
    factor("wind", "Ветер", null, "нет данных"),
  ]);
  const b = dossier(2, [
    factor("transport", "Транспорт", 0.3),
    factor("industry", "Промышленность", null, "не классифицировано"),
    factor("access", "Доступность", null, "не классифицировано"),
    factor("green", "Зелень", null, "нет площади парков"),
    factor("home", "Дом", null, "нет года постройки"),
    factor("density", "Плотность", 0.3),
    factor("wind", "Ветер", null, "нет данных"),
  ]);
  const comparison = compareDossiers(a, b);
  assert.equal(comparison.aKnownCount, 2);
  assert.equal(comparison.bKnownCount, 2);
  assert.equal(comparison.commonCount, 2);
  assert.equal(comparison.coverageNote, "Сравниваем по 2 общим факторам из 7");
  assert.deepEqual(comparison.aStronger, ["транспорт"]);
  assert.deepEqual(comparison.bStronger, []);
  assert.deepEqual(comparison.same, ["плотность"]);
  assert.equal(comparison.unknown.length, 5);
  for (const item of comparison.factors) {
    if (!item.aKnown || !item.bKnown) {
      assert.equal(item.delta, null, "нет ложной дельты 0.00 для отсутствующих данных");
    }
  }
});
