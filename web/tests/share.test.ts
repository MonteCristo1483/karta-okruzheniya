import assert from "node:assert/strict";
import test from "node:test";
import { shareUrlForBuilding, shareUrlForCompare } from "../app/share";

test("share URL дома — канонический /r/?b=<id> с basePath", () => {
  assert.equal(
    shareUrlForBuilding(1180386050),
    "https://montecristo1483.github.io/karta-okruzheniya/r/?b=1180386050",
  );
});

test("share URL сравнения — /r/?cmp=<A>,<B> с basePath и порядком A,B", () => {
  assert.equal(
    shareUrlForCompare(1180386050, 56131648),
    "https://montecristo1483.github.io/karta-okruzheniya/r/?cmp=1180386050,56131648",
  );
  assert.notEqual(
    shareUrlForCompare(1180386050, 56131648),
    shareUrlForCompare(56131648, 1180386050),
  );
});
