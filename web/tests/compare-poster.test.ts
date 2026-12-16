import assert from "node:assert/strict";
import test from "node:test";
import {
  buildComparePosterModel,
  comparePosterFileName,
} from "../app/check/poster-export";
import type { BuildingDossier, Comparison } from "../app/check/data-loader";

function knownBreakdown(index: number, knownCount = 7) {
  const keys = ["transport", "industry", "access", "green", "home", "density", "wind"];
  return {
    v: 2,
    i: index,
    f: keys.map((_, i) => (i < knownCount ? 0.5 : null)),
    fl: [],
    v2: {
      index,
      flags: [],
      factors: Object.fromEntries(
        keys.map((key, i) => [
          key,
          i < knownCount
            ? { value: 0.5, status: "ok" }
            : { value: null, status: "not_classified" },
        ]),
      ),
    },
  };
}

function dossier(
  id: number,
  address: string | null,
  index: number | null,
  districtName: string,
): BuildingDossier {
  return {
    building: {
      id,
      index,
      address,
      year: 1970,
      yearSource: "gis_building_year",
      breakdown: index === null ? null : knownBreakdown(index),
    },
    district: { id: 1, name: districtName, bbox: [0, 0, 1, 1] },
    districtName,
    overallPercentile: 50,
    districtHomes: 100,
    factors: [],
    greenNear: null,
    synthetic: null,
  } as unknown as BuildingDossier;
}

const comparison: Comparison = {
  factors: [
    { key: "transport", label: "Транспорт", weight: 22, a: 0.8, b: 0.4, delta: 0.4, favor: "A", aKnown: true, bKnown: true, impact: 8.8 },
    { key: "green", label: "Зелень", weight: 12, a: 0.5, b: 0.2, delta: 0.3, favor: "A", aKnown: true, bKnown: true, impact: 3.6 },
    { key: "home", label: "Дом", weight: 10, a: 0.3, b: 0.7, delta: -0.4, favor: "B", aKnown: true, bKnown: true, impact: 4 },
    { key: "wind", label: "Ветер", weight: 8, a: 0.5, b: 0.5, delta: 0, favor: "tie", aKnown: true, bKnown: true, impact: 0 },
  ],
  commonCount: 4,
  totalCount: 7,
  aKnownCount: 4,
  bKnownCount: 4,
  differentCoverage: false,
  coverageNote: "Сравниваем по 4 общим факторам из 7",
  aStronger: ["транспорт", "зелень"],
  bStronger: ["дом"],
  same: ["ветер"],
  unknown: ["промышленность", "доступность", "плотность"],
  headline: "Чем дома отличаются",
  text: "A сильнее: транспорт, зелень. B сильнее: дом. Совпадает: ветер. Сравниваем по 4 общим факторам из 7.",
};

test("сравнительный постер: имя файла karta-sravnenie-<idA>-<idB>.png", () => {
  assert.equal(
    comparePosterFileName(1180386050, 56131648),
    "karta-sravnenie-1180386050-56131648.png",
  );
  assert.notEqual(
    comparePosterFileName(1180386050, 56131648),
    comparePosterFileName(56131648, 1180386050),
  );
});

test("сравнительный постер: две колонки, различия без победителя и дельт, дисклеймер", () => {
  const model = buildComparePosterModel(
    dossier(1180386050, "Пресненская набережная, 12", 7.46, "Пресненский"),
    dossier(56131648, null, null, "Тверской"),
    comparison,
    "15.12.2026",
  );

  assert.equal(model.title, "Сравнение домов");
  assert.equal(model.coverageNote, "Сравниваем по 4 общим факторам из 7");
  assert.equal("winnerLabel" in model, false);
  assert.equal("deltaText" in model, false);
  assert.equal(model.snapshot, "15.12.2026");
  assert.match(model.disclaimer, /Справочная информация по открытым данным/);
  assert.equal(model.fileName, "karta-sravnenie-1180386050-56131648.png");

  assert.equal(model.columns[0].slot, "A");
  assert.equal(model.columns[0].address, "Пресненская набережная, 12");
  assert.equal(model.columns[0].index, 7.46);
  assert.equal(model.columns[0].verdict, "Выше среднего по Москве");
  assert.equal(model.columns[1].slot, "B");
  assert.equal(model.columns[1].address, "Дом 56131648");
  assert.equal(model.columns[1].index, null);
  assert.equal(model.columns[1].verdict, "Индекс не считаем: мало данных");

  assert.equal(model.columns[0].factors.length, 3);
  assert.equal(model.columns[0].factors[0].value, "0.80");
  assert.equal(model.columns[1].factors[0].value, "0.40");

  assert.equal(model.differences.length, 3);
  assert.equal(model.differences[0].label, "Транспорт");
  assert.equal(model.differences[0].favor, "A");
  assert.equal(model.differences[1].label, "Дом");
  assert.equal(model.differences[1].favor, "B");
});

test("сравнительный постер: пустая дата и отсутствие общих факторов не ломают модель", () => {
  const model = buildComparePosterModel(
    dossier(1, "Адрес 1", 5.5, "Район"),
    dossier(2, "Адрес 2", 5.4, "Район"),
    {
      ...comparison,
      commonCount: 0,
      aKnownCount: 0,
      bKnownCount: 0,
      differentCoverage: false,
      coverageNote: "Сравниваем по 0 общим факторам из 7",
      aStronger: [],
      bStronger: [],
      same: [],
      unknown: ["транспорт", "зелень", "дом", "ветер"],
    },
    "",
  );
  assert.equal("winnerLabel" in model, false);
  assert.equal(model.headline, "Чем дома отличаются");
  assert.equal(model.snapshot, "");
});
