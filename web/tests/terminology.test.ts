import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { isResidentialFlag } from "../app/check/building-flags";
import {
  DISCLAIMER_TEXT,
  ENVIRONMENT_INDEX_TERM,
} from "../app/check/terminology";

test("Терминология SPEC §2: только «Индекс окружения» и точный дисклеймер", () => {
  assert.equal(ENVIRONMENT_INDEX_TERM, "Индекс окружения");
  assert.equal(
    DISCLAIMER_TEXT,
    "Справочная информация по открытым данным, не является замером или оценкой стоимости.",
  );
  assert.doesNotMatch(ENVIRONMENT_INDEX_TERM, /оценк/i);
});

test("is_home: отсутствующий флаг не считается жилым автоматически", () => {
  for (const value of [true, 1, "1", "true"]) {
    assert.equal(isResidentialFlag(value), true, `ожидалось жилое: ${String(value)}`);
  }
  for (const value of [false, 0, "0", "false", undefined, null, "", "нет"]) {
    assert.equal(isResidentialFlag(value), false, `ожидалось нежилое: ${String(value)}`);
  }
});

test("UI-исходники: нет запрещённых подписей и слова «замер» вне дисклеймера", () => {
  const files = [
    "app/check/terminal.tsx",
    "app/check/data-loader.ts",
    "app/check/synthetic.ts",
    "app/check/graphics.tsx",
    "app/check/poster-export.ts",
    "app/check/terminology.ts",
    "app/building-report.tsx",
    "app/building-sheet.tsx",
    "app/map.tsx",
    "app/layout.tsx",
    "app/methodology/page.tsx",
    "app/methodology-content.ts",
  ];
  for (const file of files) {
    const source = readFileSync(resolve(process.cwd(), file), "utf8");
    assert.doesNotMatch(source, /Оценка окружения/i, `${file}: «Оценка окружения»`);
    assert.doesNotMatch(
      source,
      /оценк[а-яё]*\s+(экологии|локации)/i,
      `${file}: запрещённая оценка`,
    );
    assert.doesNotMatch(source, /Подводные камни/i, `${file}: устаревший термин`);
    assert.doesNotMatch(
      source,
      /(?<![\p{L}])замер(?![\p{L}])/iu,
      `${file}: отдельное слово «замер»`,
    );
  }
});
