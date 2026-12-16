import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCompareConclusion,
  buildConclusion,
} from "../app/conclusion";
import {
  buildComparePosterModel,
  buildSinglePosterModel,
} from "../app/check/poster-export";
import { compareDossiers } from "../app/check/data-loader";
import type { BuildingDossier } from "../app/check/data-loader";
import { buildReliability, buildReportModel } from "../app/report-model";

const KEYS = ["transport", "industry", "access", "green", "home", "density", "wind"] as const;

const LABELS: Record<string, string> = {
  transport: "Транспорт",
  industry: "Промышленность",
  access: "Доступность",
  green: "Зелень",
  home: "Дом",
  density: "Плотность",
  wind: "Ветер",
};

function breakdown(
  index: number | null,
  knownCount: number,
  extra: {
    transport?: {
      value?: number | null;
      status?: string;
      distance_m?: number | null;
      class?: string | null;
    };
  } = {},
) {
  const factors = Object.fromEntries(
    KEYS.map((key, i) => [
      key,
      i < knownCount
        ? { value: 0.5, status: "ok" }
        : { value: null, status: "not_classified" },
    ]),
  ) as Record<string, Record<string, unknown>>;
  if (extra.transport) factors.transport = { ...factors.transport, ...extra.transport };
  return {
    v: 2,
    i: index,
    f: KEYS.map((_, i) => (i < knownCount ? 0.5 : null)),
    fl: [],
    v2: {
      index,
      flags: [],
      factors,
    },
  };
}

function factorsFor(knownCount: number) {
  return KEYS.map((key, i) => {
    const known = i < knownCount;
    const value = known ? 0.5 : null;
    const level = !known ? null : value! >= 0.55 ? "high" : value! <= 0.25 ? "low" : "mid";
    return {
      key,
      label: LABELS[key] ?? key,
      weight: 10,
      directionText: "чем больше — тем лучше",
      value,
      level,
      good: level === "high",
      missing: known ? null : "нет данных",
    };
  });
}

function dossier(
  id: number,
  opts: {
    address?: string | null;
    index?: number | null;
    knownCount?: number;
    year?: number | null;
    yearSource?: BuildingDossier["building"]["yearSource"];
    extraBreakdown?: Parameters<typeof breakdown>[2];
  } = {},
): BuildingDossier {
  const address = opts.address === undefined ? `Дом ${id}` : opts.address;
  const index = opts.index === undefined ? 6.4 : opts.index;
  const knownCount = opts.knownCount ?? 7;
  const b = breakdown(index, knownCount, opts.extraBreakdown);
  return {
    building: {
      id,
      index,
      address,
      year: opts.year === undefined ? 1970 : opts.year,
      yearSource: opts.yearSource === undefined ? "gis_building_year" : opts.yearSource,
      breakdown: index === null ? null : b,
    },
    district: { id: 1, name: "Пресненский", bbox: [0, 0, 1, 1] },
    districtName: "Пресненский",
    overallPercentile: 60,
    districtHomes: 100,
    factors: factorsFor(index === null ? 0 : knownCount),
    greenNear: null,
    synthetic: null,
  } as unknown as BuildingDossier;
}

test("Заключение дома: балл, вердикт и строка достоверности совпадают с report-model", () => {
  const d = dossier(1, { address: "Пресненская набережная, 12", index: 6.4, knownCount: 7 });
  const conclusion = buildConclusion(d);
  const model = buildReportModel(d.building);
  const reliability = buildReliability(d.building);

  assert.equal(conclusion.id, 1);
  assert.equal(conclusion.address, "Пресненская набережная, 12");
  assert.equal(conclusion.districtName, "Пресненский");
  assert.match(conclusion.yearLine, /1970.*ГИС ЖКХ/);
  assert.equal(conclusion.showScore, true);
  assert.equal(conclusion.score, reliability.score);
  assert.equal(conclusion.score, 6.4);
  assert.equal(conclusion.verdictTitle, model.verdict.title);
  assert.equal(conclusion.verdictText, model.verdict.text);
  assert.match(conclusion.reliabilityLine, /≈ 6\.4 · авторская эвристика · учтено 7 из 7/);
  assert.match(conclusion.reliabilityLine, /не входит: шум, воздух, солнце, парковка, ДТП, капремонт/);
  assert.equal(conclusion.percentile, 60);
});

test("Заключение дома: при известных < 4 факторах балл не показываем (порог B2)", () => {
  const d = dossier(2, { index: 6.4, knownCount: 3 });
  const conclusion = buildConclusion(d);

  assert.equal(conclusion.showScore, false);
  assert.equal(conclusion.score, null);
  assert.equal(conclusion.verdictTitle, "Индекс не считаем: мало данных");
  assert.match(conclusion.reliabilityLine, /^Индекс не считаем: мало данных · учтено 3 из 7/);
  assert.ok(conclusion.unknown.length >= 4);
  assert.ok(
    conclusion.unknown.every((item) => /фактор не участвует|нет /.test(item.text)),
  );
});

test("Заключение дома: главные минусы — фактами с расстояниями, чеки и сильные стороны на месте", () => {
  const d = dossier(3, {
    index: 5.2,
    extraBreakdown: {
      transport: { value: 0.8, status: "ok", distance_m: 120, class: "trunk" },
    },
  });
  // Подменяем значение первого фактора на «плохое» (чем больше — тем хуже транспорт).
  const b = d.building.breakdown!;
  if (Array.isArray(b.f)) b.f[0] = 0.8;
  if (b.v2?.factors?.transport) b.v2.factors.transport.value = 0.8;

  const conclusion = buildConclusion(d);
  assert.equal(conclusion.mainMinuses.length > 0, true);
  const transport = conclusion.mainMinuses.find((item) => item.key === "transport");
  assert.ok(transport, "ожидался минус по транспорту");
  assert.equal(transport.text, "Магистраль в 120 м");
  assert.equal(conclusion.checks.length, 3);
  assert.ok(conclusion.checks.every((check) => check.text.length > 10));
  assert.ok(conclusion.balance.length > 0);
  assert.ok(conclusion.whyScore.length === 7);
  assert.match(conclusion.whyScore[0].text, /^[+−·] /);
});

test("Заключение сравнения: «Чем дома отличаются», без победителя и дельт", () => {
  const a = dossier(10, { address: "Дом А", index: 7.2 });
  const b = dossier(20, { address: "Дом Б", index: null, knownCount: 0 });
  const comparison = compareDossiers(a, b);
  const model = buildCompareConclusion(a, b, comparison);

  assert.equal(model.headline, "Чем дома отличаются");
  assert.equal("winner" in model, false);
  assert.equal("scoreDelta" in model, false);
  assert.equal("deltaText" in model, false);
  assert.equal(model.a.address, "Дом А");
  assert.equal(model.b.address, "Дом Б");
  assert.equal(model.a.score, 7.2);
  assert.equal(model.b.score, null);
  assert.equal(model.b.showScore, false);
  assert.match(model.a.reliabilityLine, /авторская эвристика · учтено 7 из 7/);
  assert.match(model.b.reliabilityLine, /^Индекс не считаем: мало данных/);
  assert.equal(model.coverageNote, `Сравниваем по ${comparison.commonCount} общим факторам из 7`);
  assert.equal(model.factors.length, 7);
  for (const factor of model.factors) {
    assert.equal("delta" in factor, false, "дельта не показывается в заключении сравнения");
  }
});

test("PNG одного дома строится из того же заключения: балл, достоверность, минусы, проверки, ссылка и OSM", () => {
  const d = dossier(4, { address: "Улица Фадеева, 4", index: 6.4 });
  const conclusion = buildConclusion(d);
  const poster = buildSinglePosterModel(d, "15.12.2026");

  assert.equal(poster.id, conclusion.id);
  assert.equal(poster.address, conclusion.address);
  assert.equal(poster.index, conclusion.score);
  assert.equal(poster.verdict, conclusion.verdictTitle);
  assert.match(poster.reliabilityLine, /авторская эвристика · учтено 7 из 7/);
  assert.match(poster.reliabilityLine, /данные на 15\.12\.2026/);
  assert.deepEqual(poster.mainMinuses, conclusion.mainMinuses.map((m) => m.text));
  assert.deepEqual(poster.checks, conclusion.checks.map((c) => c.text));
  assert.equal(poster.fileName, "dossier-4.png");
  assert.match(poster.link, /\/r\/\?b=4$/);
  assert.match(poster.attribution, /© OpenStreetMap contributors/);
  assert.deepEqual(poster.conclusion, conclusion);
});

test("PNG сравнения строится из того же заключения и без ложных дельт", () => {
  const a = dossier(10, { address: "Дом А", index: 7.2 });
  const b = dossier(20, { address: "Дом Б", index: null, knownCount: 0 });
  const comparison = compareDossiers(a, b);
  const model = buildComparePosterModel(a, b, comparison, "15.12.2026");

  assert.equal("winnerLabel" in model, false);
  assert.equal("deltaText" in model, false);
  assert.equal(model.columns[0].address, "Дом А");
  assert.equal(model.columns[0].index, 7.2);
  assert.equal(model.columns[1].address, "Дом Б");
  assert.equal(model.columns[1].index, null);
  assert.match(model.columns[0].reliabilityLine, /авторская эвристика · учтено 7 из 7/);
  assert.match(model.columns[1].reliabilityLine, /^Индекс не считаем: мало данных/);
  assert.deepEqual(
    model.columns[0].mainMinuses,
    model.conclusion.a.mainMinuses.map((m) => m.text),
  );
  assert.deepEqual(
    model.columns[1].checks,
    model.conclusion.b.checks.map((c) => c.text),
  );
  assert.match(model.link, /\/r\/\?cmp=10,20$/);
  assert.match(model.attribution, /© OpenStreetMap contributors/);
  assert.equal(model.fileName, "karta-sravnenie-10-20.png");
});
