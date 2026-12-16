import assert from "node:assert/strict";
import test from "node:test";
import {
  mapHrefForBuilding,
  methodologyHref,
  terminalHrefForBuilding,
} from "../app/cross-links";

test("ссылка на карту передаёт выбранный дом и учитывает basePath", () => {
  assert.equal(
    mapHrefForBuilding(1180386050),
    "/karta-okruzheniya/map/?building=1180386050",
  );
  assert.equal(mapHrefForBuilding(null), "/karta-okruzheniya/map/");
  assert.equal(mapHrefForBuilding(undefined), "/karta-okruzheniya/map/");
});

test("ссылка на инженерный разбор открывает терминал с ?b=<id> и basePath", () => {
  assert.equal(terminalHrefForBuilding(56131648), "/karta-okruzheniya/?b=56131648");
  assert.equal(terminalHrefForBuilding(null), "/karta-okruzheniya/");
  assert.equal(terminalHrefForBuilding(undefined), "/karta-okruzheniya/");
});

test("ссылка на методику учитывает basePath", () => {
  assert.equal(methodologyHref(), "/karta-okruzheniya/methodology/");
});
