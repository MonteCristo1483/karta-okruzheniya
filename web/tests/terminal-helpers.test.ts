import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteParamIgnoreCase,
  getParamIgnoreCase,
  parseCompareParam,
  parseHouseId,
  walkTimes,
  walkTimesLabel,
  walkTimesNumber,
} from "../app/check/terminal-helpers";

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
