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
import { buildReportModel } from "../app/report-model";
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
