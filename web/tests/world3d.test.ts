import assert from "node:assert/strict";
import test from "node:test";
import {
  GOLDEN_HOUR_BEFORE_SUNSET_MIN,
  WEATHER_TIME_GOLDEN_FALLBACK_MIN,
  WEATHER_TIME_NIGHT_MIN,
  WEATHER_TIME_OVERCAST_MIN,
  WEATHER_TIME_RAIN_MIN,
  WEATHER_TIME_SUNNY_MIN,
  isValidSceneCenter,
  weatherTimeOfDay,
} from "../app/world3d/world3d-state";
import { sunriseSunset } from "../app/world/v3d/solar";

test("/world3d P2: weather → timeOfDay (день/ночь/золотой час)", () => {
  const noon = Date.UTC(2026, 11, 17, 9, 0); // 12:00 по Москве
  assert.equal(weatherTimeOfDay("sunny", noon), WEATHER_TIME_SUNNY_MIN);
  assert.equal(weatherTimeOfDay("sunny", noon), 720);
  assert.equal(weatherTimeOfDay("overcast", noon), WEATHER_TIME_OVERCAST_MIN);
  assert.equal(weatherTimeOfDay("rain", noon), WEATHER_TIME_RAIN_MIN);
  // Дневные состояния — действительно в дневном диапазоне 720..900.
  for (const state of ["sunny", "overcast", "rain"] as const) {
    const minutes = weatherTimeOfDay(state, noon);
    assert.ok(minutes >= 720 && minutes <= 900, `${state}: ${minutes}`);
  }
  // Ночь/туман — 02:30.
  assert.equal(weatherTimeOfDay("clear-night", noon), WEATHER_TIME_NIGHT_MIN);
  assert.equal(weatherTimeOfDay("night-fog", noon), WEATHER_TIME_NIGHT_MIN);
  assert.equal(weatherTimeOfDay("clear-night", noon), 150);

  // Золотой час — закат − 45 минут (по Москве, через solar.ts).
  const winterSunset = sunriseSunset(noon, 55.7558, 37.6173).sunsetMinutes;
  assert.ok(winterSunset !== null);
  const expectedWinter = winterSunset - GOLDEN_HOUR_BEFORE_SUNSET_MIN;
  assert.equal(weatherTimeOfDay("golden", noon), Math.round(expectedWinter));
  assert.ok(
    weatherTimeOfDay("golden", noon) > 720 &&
      weatherTimeOfDay("golden", noon) < winterSunset,
  );

  const summerNoon = Date.UTC(2026, 5, 21, 9, 6);
  const summerGolden = weatherTimeOfDay("golden", summerNoon);
  assert.ok(summerGolden > 1100 && summerGolden < 1320, String(summerGolden));

  // Некорректная дата не роняет маппинг — честный фолбэк 17:00.
  assert.equal(
    weatherTimeOfDay("golden", Number.NaN),
    WEATHER_TIME_GOLDEN_FALLBACK_MIN,
  );
  assert.equal(weatherTimeOfDay("golden", Number.NaN), 1020);
});

test("/world3d P2: валидация центра dossier.building.center", () => {
  assert.equal(isValidSceneCenter([37.54, 55.7492]), true);
  assert.equal(isValidSceneCenter([36.8, 56.0]), true);
  assert.equal(isValidSceneCenter(null), false);
  assert.equal(isValidSceneCenter(undefined), false);
  assert.equal(isValidSceneCenter([Number.NaN, 55.7]), false);
  assert.equal(isValidSceneCenter([37.5, Number.POSITIVE_INFINITY]), false);
});
