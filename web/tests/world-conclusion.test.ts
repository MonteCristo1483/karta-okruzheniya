import assert from "node:assert/strict";
import test from "node:test";
import {
  WORLD_LOAD_ERROR_FALLBACK_TEXT,
  WORLD_LOAD_ERROR_TITLE,
  WORLD_NON_RESIDENTIAL_TEXT,
  WORLD_NON_RESIDENTIAL_TITLE,
  WORLD_NOT_FOUND_TEXT,
  WORLD_NOT_FOUND_TITLE,
  WORLD_NO_ID_ISSUE,
  describeWorldLoadError,
  parseWorldBuildingId,
  worldReportHref,
} from "../app/world/world-conclusion";

function buildingError(kind: string, message: string): Error {
  const error = new Error(message);
  error.name = "BuildingLoadError";
  (error as Error & { kind: string }).kind = kind;
  return error;
}

test("Шторка /world: ошибка non-residential — честный текст без повтора", () => {
  const issue = describeWorldLoadError(
    buildingError("non-residential", "Нежилое"),
  );
  assert.equal(issue.kind, "non-residential");
  assert.equal(issue.title, WORLD_NON_RESIDENTIAL_TITLE);
  assert.equal(issue.title, "Нежилое здание");
  assert.equal(issue.text, WORLD_NON_RESIDENTIAL_TEXT);
  assert.equal(
    issue.text,
    "Индекс окружения и разбор считаются только для жилых домов.",
  );
  assert.equal(issue.retry, false);
});

test("Шторка /world: not-found не утверждает, что дом точно нежилой", () => {
  const issue = describeWorldLoadError(buildingError("not-found", "Дом не найден"));
  assert.equal(issue.kind, "not-found");
  assert.equal(issue.title, WORLD_NOT_FOUND_TITLE);
  assert.equal(issue.title, "Дом не найден в открытых данных");
  assert.equal(issue.text, WORLD_NOT_FOUND_TEXT);
  assert.equal(
    issue.text,
    "Возможно, здание нежилое или по нему нет индекса. Разбор доступен для жилых домов с индексом окружения.",
  );
  assert.equal(issue.retry, false);
});

test("Шторка /world: сетевая/прочая ошибка — заголовок, текст и «Повторить»", () => {
  const network = describeWorldLoadError(new Error("Таймаут загрузки"));
  assert.equal(network.kind, "load-error");
  assert.equal(network.title, WORLD_LOAD_ERROR_TITLE);
  assert.equal(network.title, "Не удалось загрузить разбор");
  assert.equal(network.text, "Таймаут загрузки");
  assert.equal(network.retry, true);

  const unknown = describeWorldLoadError("boom");
  assert.equal(unknown.text, WORLD_LOAD_ERROR_FALLBACK_TEXT);
  assert.equal(unknown.retry, true);

  assert.equal(WORLD_NO_ID_ISSUE.retry, false);
});

test("Шторка /world: deep-link ?b= и ссылка на полный разбор с basePath", () => {
  assert.equal(parseWorldBuildingId("28121119"), 28121119);
  assert.equal(parseWorldBuildingId(" 28121119 "), 28121119);
  assert.equal(parseWorldBuildingId(null), null);
  assert.equal(parseWorldBuildingId(""), null);
  assert.equal(parseWorldBuildingId("0"), null);
  assert.equal(parseWorldBuildingId("12abc"), null);
  assert.equal(parseWorldBuildingId("-5"), null);

  assert.equal(worldReportHref(28121119), "/karta-okruzheniya/r/?b=28121119");
  assert.equal(worldReportHref(null), "/karta-okruzheniya/");
  assert.equal(worldReportHref(undefined), "/karta-okruzheniya/");
});
