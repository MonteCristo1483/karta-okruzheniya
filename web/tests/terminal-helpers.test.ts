import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteParamIgnoreCase,
  formatHumanReason,
  getParamIgnoreCase,
  humanReasonSign,
  parseCompareParam,
  parseHouseId,
  walkTimes,
  walkTimesLabel,
  walkTimesNumber,
} from "../app/check/terminal-helpers";
import {
  MIN_KNOWN_FACTORS_FOR_INDEX,
  buildReliability,
  buildReportModel,
  formatLowDataLine,
  formatReliabilityLine,
} from "../app/report-model";
import type { SelectedBuilding } from "../app/report-model";

test("?b= читается без учёта регистра", () => {
  const params = new URLSearchParams("?B=1180386050");
  assert.equal(getParamIgnoreCase(params, "b"), "1180386050");
  assert.equal(parseHouseId(getParamIgnoreCase(params, "b")), 1180386050);
  assert.equal(parseHouseId("abc"), null);
  assert.equal(parseHouseId("0"), null);

  const params2 = new URLSearchParams("?B=1&b=2&cmp=3,4");
  deleteParamIgnoreCase(params2, "b");
  deleteParamIgnoreCase(params2, "cmp");
  assert.equal(params2.toString(), "");
});

test("?cmp= принимает пару id с разными разделителями", () => {
  assert.deepEqual(parseCompareParam(new URLSearchParams("?cmp=1180386050,56131648")), [
    1180386050, 56131648,
  ]);
  assert.deepEqual(parseCompareParam(new URLSearchParams("?CMP=1180386050-56131648")), [
    1180386050, 56131648,
  ]);
  assert.deepEqual(parseCompareParam(new URLSearchParams("?cmp=1180386050&cmp=56131648")), [
    1180386050, 56131648,
  ]);
  assert.equal(parseCompareParam(new URLSearchParams("?cmp=1180386050")), null);
  assert.equal(parseCompareParam(new URLSearchParams("?cmp=1180386050,abc")), null);
  assert.equal(parseCompareParam(new URLSearchParams("?b=1")), null);
});

test("минуты сравнения берутся из реальных маршрутов метро и школы, а не из максимального крюка", () => {
  const rows = [
    { key: "transport", minutes: 7.4 },
    { key: "schools", minutes: 3.2 },
    { key: "shops", minutes: 1 },
    { key: "parks", minutes: 12 },
  ];
  const times = walkTimes(rows);
  assert.deepEqual(times, { metro: 7, school: 3 });
  assert.equal(walkTimesLabel(times), "7 / 3");
  assert.equal(walkTimesNumber(times), 10);

  const onlyMetro = walkTimes([{ key: "transport", minutes: 0.2 }]);
  assert.deepEqual(onlyMetro, { metro: 1, school: null });
  assert.equal(walkTimesLabel(onlyMetro), "1 / —");
  assert.equal(walkTimesNumber(onlyMetro), 1);

  const empty = walkTimes(null);
  assert.deepEqual(empty, { metro: null, school: null });
  assert.equal(walkTimesLabel(empty), "—");
  assert.equal(walkTimesNumber(empty), null);
});

test("«Почему такой балл»: человеческие причины со знаком, без 0.00 и с фактами", () => {
  const building: SelectedBuilding = {
    id: 1,
    index: 4.2,
    address: "Тест",
    year: null,
    breakdown: {
      v: 2,
      i: 4.2,
      f: [0.9, 0, 0.9, 0, 0.6, 0.1, 0],
      fl: ["h:nc"],
      base: 5,
      v2: {
        index: 4.2,
        flags: ["home:not_classified"],
        factors: {
          transport: { value: 0.9, class: "primary", distance_m: 40 },
          access: {
            value: 0.9,
            types: {
              metro: { distance_m: 500, component: 0.9, weight: 0.3 },
              school: { distance_m: 250, component: 0.3, weight: 0.2 },
            },
          },
          home: { status: "not_classified", value: 0 },
          density: { value: 0.1, density_m2_per_ha: 11912.5 },
        },
      },
    },
  };
  const model = buildReportModel(building);
  const reasons = model.compactInfo?.reasons ?? [];
  const byKey = (key: string) => reasons.find((reason) => reason.key === key)!;

  const transport = byKey("transport");
  assert.equal(humanReasonSign(transport), "−");
  assert.equal(
    formatHumanReason(transport, building.breakdown),
    "− Магистраль в 40 м (транспорт, вес 27)",
  );

  const access = byKey("access");
  assert.equal(humanReasonSign(access), "+");
  const accessText = formatHumanReason(access, building.breakdown);
  assert.match(accessText, /^\+ Метро ≈ 6 мин, школа ≈ 3 мин \(доступность, вес 18\)$/);

  const home = byKey("home");
  assert.equal(humanReasonSign(home), "·");
  assert.equal(
    formatHumanReason(home, building.breakdown),
    "· Нет данных о годе постройки — фактор не участвует",
  );

  for (const reason of reasons) {
    const text = formatHumanReason(reason, building.breakdown);
    assert.doesNotMatch(text, /0\.00/, `${reason.key}: сырое 0.00 в основном виде`);
  }
});

const FACTOR_KEYS = [
  "transport",
  "industry",
  "access",
  "green",
  "home",
  "density",
  "wind",
] as const;

function buildingWithStatuses(
  statuses: Record<string, string>,
  index = 6.1,
): SelectedBuilding {
  const keys = FACTOR_KEYS;
  return {
    id: 2,
    index,
    address: "Тест",
    year: 2000,
    breakdown: {
      v: 2,
      i: index,
      f: keys.map((key) =>
        statuses[key] === "ok" || statuses[key] === "known_zero" ? 0.5 : 0,
      ),
      fl: [],
      v2: {
        index,
        flags: [],
        factors: Object.fromEntries(
          keys.map((key) => [
            key,
            {
              value:
                statuses[key] === "ok" || statuses[key] === "known_zero" ? 0.5 : 0,
              status: statuses[key],
            },
          ]),
        ),
      },
    },
  };
}

test("Достоверность: N известных считается по статусам ok/known_zero", () => {
  const allKnown = buildingWithStatuses({
    transport: "ok",
    industry: "known_zero",
    access: "ok",
    green: "known_zero",
    home: "ok",
    density: "ok",
    wind: "known_zero",
  });
  const full = buildReliability(allKnown);
  assert.equal(full.knownCount, 7);
  assert.equal(full.totalCount, 7);
  assert.equal(full.showScore, true);
  assert.equal(full.score, 6.1);
  assert.equal(full.missingFactors.length, 0);

  const partial = buildingWithStatuses({
    transport: "outside",
    industry: "unknown_status",
    access: "ok",
    green: "not_classified",
    home: "ok",
    density: "ok",
    wind: "known_zero",
  });
  const rel = buildReliability(partial);
  // known: access, home, density, wind; outside/unknown_status/not_classified — нет
  assert.equal(rel.knownCount, 4);
  assert.equal(rel.showScore, true);
  assert.equal(rel.missingFactors.length, 3);
  assert.deepEqual(
    rel.missingFactors.map((item) => item.key).sort(),
    ["green", "industry", "transport"],
  );

  const model = buildReportModel(partial);
  const transport = model.compactInfo?.reasons.find((r) => r.key === "transport");
  const green = model.compactInfo?.reasons.find((r) => r.key === "green");
  assert.ok(transport && green);
  assert.equal(transport.gap, true);
  assert.equal(transport.value, null);
  assert.equal(green.gap, true);
  assert.equal(green.value, null);
  assert.match(
    formatHumanReason(transport, partial.breakdown),
    /^· .*фактор не участвует$/,
  );
  assert.doesNotMatch(formatHumanReason(green, partial.breakdown), /0\.00/);
  assert.ok(model.reliability.missingFactors.some((item) => item.key === "green"));
});

test("Порог < 4 из 7: числовой балл скрыт, «Индекс не считаем: мало данных»", () => {
  assert.equal(MIN_KNOWN_FACTORS_FOR_INDEX, 4);

  const below = buildingWithStatuses({
    transport: "outside",
    industry: "not_classified",
    access: "ok",
    green: "not_classified",
    home: "not_classified",
    density: "ok",
    wind: "known_zero",
  });
  const rel = buildReliability(below);
  assert.equal(rel.knownCount, 3);
  assert.equal(rel.showScore, false);
  assert.equal(rel.score, null);

  const model = buildReportModel(below);
  assert.equal(model.verdict.title, "Индекс не считаем: мало данных");
  assert.match(model.verdict.text, /3 из 7/);
  // Факты-минусы остаются доступными.
  assert.ok(model.compactInfo?.reasons.some((reason) => reason.key === "transport"));

  const atThreshold = buildingWithStatuses({
    transport: "outside",
    industry: "not_classified",
    access: "ok",
    green: "known_zero",
    home: "not_classified",
    density: "ok",
    wind: "ok",
  });
  const rel4 = buildReliability(atThreshold);
  assert.equal(rel4.knownCount, 4);
  assert.equal(rel4.showScore, true);
  assert.equal(rel4.score, 6.1);
});

test("Строка достоверности: ≈ X, эвристика, N из 7, что не входит и дата", () => {
  assert.equal(
    formatReliabilityLine(6.1, 6, "15.12.2026"),
    "≈ 6.1 · авторская эвристика · учтено 6 из 7 · не входит: шум, воздух, солнце, парковка, ДТП, капремонт · данные на 15.12.2026",
  );
  const noDate = formatReliabilityLine(6.1, 6, "");
  assert.doesNotMatch(noDate, /данные на/);
  assert.doesNotMatch(noDate, /%/);
  assert.doesNotMatch(noDate, /вес/);

  const low = formatLowDataLine(3, "15.12.2026");
  assert.match(low, /^Индекс не считаем: мало данных · учтено 3 из 7/);
  assert.match(low, /данные на 15\.12\.2026/);
});
