import assert from "node:assert/strict";
import test from "node:test";
import type { SearchEntry } from "../app/check/data-loader";
import {
  WORLD_SEARCH_RESULT_LIMIT,
  dedupeSearchResults,
  searchWorldResults,
} from "../app/world/world-search-utils";

function entry(id: number, address: string, norm: string): SearchEntry {
  return { id, address, norm, lon: 37.5, lat: 55.7 };
}

test("Поиск /world: дедуп только по полному нормализованному адресу", () => {
  const items = [
    entry(1, "Пресненская набережная, 12", "пресненская набережная 12"),
    entry(2, "Пресненская набережная, 12", "пресненская набережная 12"),
    entry(3, "Пресненская набережная, 12 к2", "пресненская набережная 12 к2"),
    entry(4, "Пресненская набережная, 12 с1", "пресненская набережная 12 с1"),
  ];

  const unique = dedupeSearchResults(items);
  assert.deepEqual(
    unique.map((item) => item.id),
    [1, 3, 4],
  );
});

test("Поиск /world: результаты режутся до лимита после дедупа, короткий запрос пуст", () => {
  const items: SearchEntry[] = [];
  for (let i = 0; i < 40; i++) {
    const address = `Тестовая улица, ${i + 1}`;
    items.push(entry(100 + i, address, `тестовая улица ${i + 1}`));
  }
  // Дубликат первого результата не должен съедать слот.
  items.unshift(entry(100, "Тестовая улица, 1", "тестовая улица 1"));

  const search = (all: SearchEntry[], query: string, limit = 8) => {
    assert.equal(query.trim().length >= 2 || query.trim() === "", true);
    return all.slice(0, limit);
  };

  const results = searchWorldResults(search, items, "Тестовая 1");
  assert.equal(results.length, WORLD_SEARCH_RESULT_LIMIT);
  assert.equal(results.filter((item) => item.norm === "тестовая улица 1").length, 1);
  assert.deepEqual(searchWorldResults(search, items, " Т "), []);
  assert.deepEqual(searchWorldResults(search, items, ""), []);
});
