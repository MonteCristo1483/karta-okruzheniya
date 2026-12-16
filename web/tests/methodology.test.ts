import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  FACTOR_ORDER,
  METHODOLOGY_FACTORS,
  METHODOLOGY_INTRO,
  METHODOLOGY_SOURCES,
  METHODOLOGY_STATUS_DETAIL,
  METHODOLOGY_STATUS_LABEL,
  NO_DATA_RULE,
  NORM_VS_HEURISTIC,
  NOT_INCLUDED,
  factorWeight,
} from "../app/methodology-content";
import {
  SCORING_V2_FACTOR_ORDER,
  SCORING_V2_WEIGHTS,
} from "../app/scoring.generated";

type ScoringConfig = {
  meta: { version: number };
  v2: { weights: Record<string, number>; signs: Record<string, string> };
};

function readJson<T>(relativePath: string): T {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), relativePath), "utf8"),
  ) as T;
}

test("Методика: статус, дисклеймер и копия config/methodology.json синхронны", () => {
  const root = readJson<{
    name: string;
    version: string;
    status: string;
    date: string;
    disclaimer: string;
  }>("../config/methodology.json");
  const web = readJson<typeof root>("config/methodology.json");
  assert.deepEqual(web, root, "web/config/methodology.json разошёлся с config/methodology.json");
  assert.equal(root.status, METHODOLOGY_STATUS_DETAIL);
  assert.match(METHODOLOGY_STATUS_LABEL, /авторская эвристика/i);
  assert.match(METHODOLOGY_STATUS_LABEL, /не международный стандарт/i);
  assert.match(METHODOLOGY_INTRO, /не международный стандарт/i);
  assert.match(METHODOLOGY_INTRO, /не оценка стоимости/i);
  assert.ok(root.disclaimer.length > 10);
});

test("Методика: 7 факторов v2 совпадают с config/scoring.json по порядку и весам", () => {
  const config = readJson<ScoringConfig>("../config/scoring.json");
  assert.deepEqual(
    METHODOLOGY_FACTORS.map((factor) => factor.key),
    [...SCORING_V2_FACTOR_ORDER],
  );
  assert.deepEqual(FACTOR_ORDER, SCORING_V2_FACTOR_ORDER);
  assert.equal(METHODOLOGY_FACTORS.length, 7);
  let sum = 0;
  for (const factor of METHODOLOGY_FACTORS) {
    assert.equal(
      factorWeight(factor.key),
      config.v2.weights[factor.key],
      `${factor.key}: вес не из config/scoring.json`,
    );
    assert.equal(SCORING_V2_WEIGHTS[factor.key], config.v2.weights[factor.key]);
    assert.ok(factor.measured.length > 10, `${factor.key}: пустое «что измеряется»`);
    assert.ok(factor.source.length > 5, `${factor.key}: пустой источник`);
    assert.ok(factor.basisText.length > 10, `${factor.key}: пустое «норматив/эвристика»`);
    sum += factorWeight(factor.key);
  }
  assert.equal(sum, 100);
  assert.equal(
    METHODOLOGY_FACTORS.find((factor) => factor.key === "green")?.basisKind,
    "heuristic",
    "зелень — эвристика, не норматив",
  );
  assert.equal(
    METHODOLOGY_FACTORS.find((factor) => factor.key === "industry")?.basisKind,
    "mixed",
    "у промышленности нормативная опора только радиусы СЗЗ",
  );
});

test("Методика: честные формулировки про нормативы, 3-30-300, нет данных и что не входит", () => {
  const allText = [
    METHODOLOGY_INTRO,
    ...NORM_VS_HEURISTIC,
    ...METHODOLOGY_FACTORS.flatMap((factor) => [
      factor.measured,
      factor.source,
      factor.basisText,
    ]),
    NO_DATA_RULE,
    ...NOT_INCLUDED.flatMap((item) => [item.title, item.text]),
    ...METHODOLOGY_SOURCES.flatMap((source) => [
      source.name,
      source.use,
      source.license,
    ]),
  ].join("\n");

  assert.match(allText, /3-30-300/);
  assert.match(allText, /Konijnendijk/);
  assert.match(allText, /СанПиН 2\.2\.1\/2\.1\.1\.1200-03/);
  assert.match(allText, /эвристика/i);
  assert.match(NO_DATA_RULE, /не штрафуем/i);
  assert.match(NO_DATA_RULE, /не классифицировано/i);

  for (const title of ["Шум в дБ", "Воздух", "Инсоляция", "ДТП"]) {
    assert.ok(
      NOT_INCLUDED.some((item) => item.title.includes(title)),
      `нет пункта «${title}» в «что не входит»`,
    );
  }
  const sourcesText = METHODOLOGY_SOURCES.map((s) => `${s.name} ${s.license}`).join("\n");
  assert.match(sourcesText, /OpenStreetMap/);
  assert.match(sourcesText, /ODbL/);
  assert.match(sourcesText, /data\.mos\.ru/);
  assert.match(sourcesText, /CC BY 4\.0/);
  assert.match(sourcesText, /ГИС ЖКХ/);
  assert.match(sourcesText, /лицензия[^.]*не подтверждена/i);
});

test("UI-тексты: нет ложных атрибуций WHO/СанПиН/нормативов и старых «норм»", () => {
  const files = [
    "app/methodology/page.tsx",
    "app/methodology-content.ts",
    "app/check/data-loader.ts",
    "app/check/synthetic.ts",
    "app/check/terminal.tsx",
    "app/check/graphics.tsx",
    "app/building-report.tsx",
    "app/building-sheet.tsx",
  ];
  const forbidden: Array<[RegExp, string]> = [
    [/\(WHO\)|WHO\s*:/i, "зелень/порог приписан WHO"],
    [/Норматив озеленения/i, "зелень названа нормативом"],
    [/Норматив акустического/i, "шум назван нормативом"],
    [/Норматив санитарной зоны/i, "промзона названа нормативом"],
    [/Норматив дворового/i, "плотность/парковка названы нормативом"],
    [/при норме 25/i, "25 м²/авто названо нормой"],
    [/5 — норма 25/i, "25 м²/авто названо нормой"],
    [/(?<!не\s)норматив\s+ВОЗ/iu, "положительная ссылка на норматив ВОЗ"],
  ];
  for (const file of files) {
    const source = readFileSync(resolve(process.cwd(), file), "utf8");
    for (const [pattern, label] of forbidden) {
      assert.doesNotMatch(source, pattern, `${file}: ${label}`);
    }
  }
  const loader = readFileSync(resolve(process.cwd(), "app/check/data-loader.ts"), "utf8");
  assert.doesNotMatch(loader, /URBAN_NORMS/);
  assert.match(loader, /METHOD_GUIDELINES/);
  assert.match(loader, /Ориентир методики/);
});

test("Отчёт и карточка содержат ссылку на методику; ссылка учитывает basePath", () => {
  const report = readFileSync(resolve(process.cwd(), "app/building-report.tsx"), "utf8");
  const sheet = readFileSync(resolve(process.cwd(), "app/building-sheet.tsx"), "utf8");
  assert.match(report, /data-testid="report-methodology-link"/);
  assert.match(report, /methodologyHref\(\)/);
  assert.match(report, /Как считается индекс/);
  assert.match(sheet, /data-testid="sheet-methodology-link"/);
  assert.match(sheet, /methodologyHref\(\)/);
});

test("Паспорт терминала: «Почему такой балл» раскрывается и ведёт к методике", () => {
  const terminal = readFileSync(resolve(process.cwd(), "app/check/terminal.tsx"), "utf8");
  assert.match(terminal, /data-testid="passport-why-score"/);
  assert.match(terminal, /data-testid="passport-methodology-link"/);
  assert.match(terminal, /Почему такой балл/);
  assert.match(terminal, /methodologyHref\(\)/);
  assert.match(terminal, /Методика и источники/);
  assert.match(terminal, /buildReportModel\(dossier\.building\)/);
  assert.match(terminal, /formatHumanReason\(reason, breakdown\)/);
  assert.match(terminal, /Показать расчёт/);
});
