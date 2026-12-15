import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { buildReportModel } from "../app/report-model";
import {
  SCORING_INDEX_BASE,
  SCORING_INDEX_MAX,
  SCORING_INDEX_MIN,
  SCORING_V2_FACTOR_ORDER,
  SCORING_V2_SCALE,
  SCORING_V2_SIGNS,
  SCORING_V2_WEIGHTS,
  SCORING_VERSION,
} from "../app/scoring.generated";

type ScoringConfig = {
  meta: { version: number };
  index: { base: number; min: number; max: number };
  v2: {
    scale: number;
    weights: Record<string, number>;
    signs: Record<string, "penalty" | "bonus">;
  };
};

const REGENERATE_HINT =
  "scoring.generated.ts устарел относительно config/scoring.json — " +
  "запустите `npm run generate:scoring` в web/ и закоммитьте файл";

function readConfig(): ScoringConfig {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "../config/scoring.json"), "utf8"),
  ) as ScoringConfig;
}

test("scoring.generated.ts совпадает с config/scoring.json", () => {
  const config = readConfig();
  assert.equal(SCORING_VERSION, config.meta.version, REGENERATE_HINT);
  assert.equal(SCORING_INDEX_BASE, config.index.base, REGENERATE_HINT);
  assert.equal(SCORING_INDEX_MIN, config.index.min, REGENERATE_HINT);
  assert.equal(SCORING_INDEX_MAX, config.index.max, REGENERATE_HINT);
  assert.equal(SCORING_V2_SCALE, config.v2.scale, REGENERATE_HINT);
  assert.deepEqual(
    [...SCORING_V2_FACTOR_ORDER],
    Object.keys(config.v2.weights),
    REGENERATE_HINT,
  );
  assert.deepEqual(
    { ...SCORING_V2_WEIGHTS },
    config.v2.weights,
    REGENERATE_HINT,
  );
  const expectedSigns = Object.fromEntries(
    Object.entries(config.v2.signs).map(([key, sign]) => [
      key,
      sign === "penalty" ? -1 : 1,
    ]),
  );
  assert.deepEqual({ ...SCORING_V2_SIGNS }, expectedSigns, REGENERATE_HINT);
});

test("report-model использует веса и базу из сгенерированного источника", () => {
  const config = readConfig();
  const model = buildReportModel({
    id: 1,
    index: 5,
    address: "Тест",
    year: 2000,
    breakdown: {
      v: 2,
      i: 5,
      f: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
      fl: [],
      base: 5,
    },
  });
  assert.ok(model.compactInfo, "ожидался compactInfo для v2 breakdown");
  assert.equal(model.base, config.index.base);
  assert.equal(
    model.compactInfo.weightTotal,
    Object.values(config.v2.weights).reduce((sum, value) => sum + value, 0),
  );
  for (const reason of model.compactInfo.reasons) {
    assert.equal(
      reason.weight,
      config.v2.weights[reason.key],
      `${reason.key}: вес не из config/scoring.json`,
    );
  }
});
