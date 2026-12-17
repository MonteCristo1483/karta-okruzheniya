import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  GOLDEN_HOUR_WINDOW_MIN,
  OPEN_METEO_WEATHER_URL,
  WEATHER_ACCENTS,
  WEATHER_ATTRIBUTION_LABEL,
  WEATHER_CACHE_TTL_MS,
  WEATHER_LABELS,
  WEATHER_STATES,
  WORLD_SCENE_PALETTES,
  classifyWeatherState,
  fallbackWeatherInfo,
  formatTemperature,
  formatWeatherChip,
  getWorldScenePalette,
  manualWeatherInfo,
  parseManualWeather,
  parseMoscowLocalIsoToMs,
  parseWeatherCache,
  parseWeatherObservation,
  serializeWeatherCache,
  toMoscowLocalParts,
  weatherAccent,
  weatherInfoFromObservation,
  weatherTheme,
} from "../app/world/world-weather";

const SUNRISE = "2026-12-17T08:56";
const SUNSET = "2026-12-17T15:58";
// 12:00 по Москве = 09:00 UTC.
const NOON_MS = Date.UTC(2026, 11, 17, 9, 0);

function atMoscow(hour: number, minute: number): number {
  return Date.UTC(2026, 11, 17, hour - 3, minute);
}

test("/world погода: 6 состояний и подписи/темы", () => {
  assert.deepEqual(WEATHER_STATES, [
    "sunny",
    "golden",
    "overcast",
    "clear-night",
    "night-fog",
    "rain",
  ]);
  for (const state of WEATHER_STATES) {
    assert.equal(typeof WEATHER_LABELS[state], "string");
    assert.ok(WEATHER_LABELS[state].length > 0);
  }
  assert.equal(WEATHER_LABELS.sunny, "ЯСНО");
  assert.equal(WEATHER_LABELS.golden, "ЗОЛОТОЙ ЧАС");
  assert.equal(WEATHER_LABELS.overcast, "ПАСМУРНО");
  assert.equal(WEATHER_LABELS["clear-night"], "ЯСНАЯ НОЧЬ");
  assert.equal(WEATHER_LABELS["night-fog"], "ТУМАН");
  assert.equal(WEATHER_LABELS.rain, "ДОЖДЬ");

  for (const night of ["clear-night", "night-fog"] as const) {
    assert.equal(weatherTheme(night), "night");
  }
  for (const day of ["sunny", "golden", "overcast", "rain"] as const) {
    assert.equal(weatherTheme(day), "day");
  }
});

test("/world погода: маппинг дня — sunny/overcast/rain", () => {
  const base = {
    sunrise: SUNRISE,
    sunset: SUNSET,
    nowMs: NOON_MS,
  };
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 0, cloudCover: 10, isDay: 1 }),
    "sunny",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 1, cloudCover: 40, isDay: 1 }),
    "sunny",
  );
  // Пасмурно: 3/45/48, code 2 или высокий cloud_cover.
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 3, cloudCover: 80, isDay: 1 }),
    "overcast",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 45, cloudCover: 90, isDay: 1 }),
    "overcast",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 48, cloudCover: 90, isDay: 1 }),
    "overcast",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 0, cloudCover: 85, isDay: 1 }),
    "overcast",
  );
  // Дождь: 51–67 / 80–82 / 95–99.
  for (const code of [51, 53, 63, 67, 80, 81, 82, 95, 96, 99]) {
    assert.equal(
      classifyWeatherState({ ...base, weatherCode: code, cloudCover: 90, isDay: 1 }),
      "rain",
      `code ${code} → rain`,
    );
  }
});

test("/world погода: ночь — clear-night / night-fog", () => {
  const base = {
    sunrise: SUNRISE,
    sunset: SUNSET,
    nowMs: atMoscow(23, 0),
  };
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 0, cloudCover: 10, isDay: 0 }),
    "clear-night",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 1, cloudCover: 40, isDay: 0 }),
    "clear-night",
  );
  // Туман: code 45/48 или высокий cloud_cover.
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 45, cloudCover: 20, isDay: 0 }),
    "night-fog",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 48, cloudCover: 20, isDay: 0 }),
    "night-fog",
  );
  assert.equal(
    classifyWeatherState({ ...base, weatherCode: 0, cloudCover: 80, isDay: 0 }),
    "night-fog",
  );
});

test("/world погода: golden около рассвета/заката (±75 мин)", () => {
  assert.equal(parseMoscowLocalIsoToMs(SUNRISE), atMoscow(8, 56));
  assert.equal(parseMoscowLocalIsoToMs(SUNSET), atMoscow(15, 58));
  assert.equal(parseMoscowLocalIsoToMs("bad"), null);
  assert.deepEqual(toMoscowLocalParts(NOON_MS), {
    year: 2026,
    month: 12,
    day: 17,
    hour: 12,
    minute: 0,
  });

  // За 30 минут до рассвета и через 60 минут после — golden для sunny.
  for (const nowMs of [atMoscow(8, 26), atMoscow(9, 56)]) {
    assert.equal(
      classifyWeatherState({
        weatherCode: 0,
        cloudCover: 10,
        isDay: 1,
        sunrise: SUNRISE,
        sunset: SUNSET,
        nowMs,
      }),
      "golden",
    );
  }
  // Пасмурный день у заката тоже golden.
  assert.equal(
    classifyWeatherState({
      weatherCode: 3,
      cloudCover: 85,
      isDay: 1,
      sunrise: SUNRISE,
      sunset: SUNSET,
      nowMs: atMoscow(15, 30),
    }),
    "golden",
  );
  // За пределами окна — уже не golden.
  const outside = atMoscow(8, 56) - (GOLDEN_HOUR_WINDOW_MIN + 5) * 60_000;
  assert.equal(
    classifyWeatherState({
      weatherCode: 0,
      cloudCover: 10,
      isDay: 1,
      sunrise: SUNRISE,
      sunset: SUNSET,
      nowMs: outside,
    }),
    "sunny",
  );
  // Дождь не превращается в golden.
  assert.equal(
    classifyWeatherState({
      weatherCode: 63,
      cloudCover: 95,
      isDay: 1,
      sunrise: SUNRISE,
      sunset: SUNSET,
      nowMs: atMoscow(8, 50),
    }),
    "rain",
  );
});

test("/world погода: парсинг ответа, фолбэк sunny и инфо", () => {
  const payload = {
    current: {
      temperature_2m: -1.2,
      weather_code: 0,
      cloud_cover: 5,
      is_day: 1,
    },
    daily: {
      sunrise: [SUNRISE],
      sunset: [SUNSET],
    },
  };
  const obs = parseWeatherObservation(payload);
  assert.ok(obs);
  assert.equal(obs.tempC, -1.2);
  assert.equal(obs.sunrise, SUNRISE);
  const info = weatherInfoFromObservation(obs, NOON_MS, "live");
  assert.equal(info.state, "sunny");
  assert.equal(info.source, "live");
  assert.equal(info.tempC, -1.2);
  assert.equal(info.attribution, WEATHER_ATTRIBUTION_LABEL);
  assert.match(WEATHER_ATTRIBUTION_LABEL, /Open-Meteo/);
  assert.match(WEATHER_ATTRIBUTION_LABEL, /CC BY 4\.0/);
  assert.equal(
    OPEN_METEO_WEATHER_URL.startsWith("https://api.open-meteo.com/v1/forecast?"),
    true,
  );
  assert.match(OPEN_METEO_WEATHER_URL, /timezone=Europe%2FMoscow/);

  // Невалидные ответы → null (и затем позитивный фолбэк sunny).
  assert.equal(parseWeatherObservation(null), null);
  assert.equal(parseWeatherObservation({}), null);
  assert.equal(parseWeatherObservation({ current: { weather_code: 0 } }), null);
  const fallback = fallbackWeatherInfo();
  assert.equal(fallback.state, "sunny");
  assert.equal(fallback.theme, "day");
  assert.equal(fallback.label, "ЯСНО");
  assert.equal(fallback.source, "fallback");
  assert.equal(fallback.manual, false);
  assert.equal(fallback.tempC, null);
});

test("/world погода: кэш 12 минут, формат, ручной режим", () => {
  const obs = {
    weatherCode: 3,
    cloudCover: 90,
    isDay: true,
    sunrise: SUNRISE,
    sunset: SUNSET,
    tempC: 2.4,
  };
  const raw = serializeWeatherCache(obs, NOON_MS);
  assert.deepEqual(parseWeatherCache(raw, NOON_MS + 60_000), obs);
  assert.equal(
    parseWeatherCache(raw, NOON_MS + WEATHER_CACHE_TTL_MS),
    null,
    "истёкший кэш не используется",
  );
  assert.equal(parseWeatherCache(raw, NOON_MS - 60_000), null);
  assert.equal(parseWeatherCache("not json", NOON_MS), null);
  assert.equal(parseWeatherCache('{"v":2}', NOON_MS), null);
  assert.deepEqual(
    parseWeatherCache(raw, NOON_MS + WEATHER_CACHE_TTL_MS - 1),
    obs,
  );

  assert.equal(parseManualWeather("overcast"), "overcast");
  assert.equal(parseManualWeather("clear-night"), "clear-night");
  assert.equal(parseManualWeather("auto"), null);
  assert.equal(parseManualWeather(null), null);
  assert.equal(parseManualWeather("lime"), null);

  const manual = manualWeatherInfo("clear-night");
  assert.equal(manual.state, "clear-night");
  assert.equal(manual.theme, "night");
  assert.equal(manual.source, "manual");
  assert.equal(manual.manual, true);

  assert.equal(formatTemperature(-1.4), "−1°");
  assert.equal(formatTemperature(21.4), "+21°");
  assert.equal(formatTemperature(0), "0°");
  assert.equal(formatTemperature(null), "");
  assert.equal(formatWeatherChip(infoFromState("sunny", -1)), "ПОГОДА // ЯСНО · −1°");
  assert.equal(
    formatWeatherChip(manualWeatherInfo("overcast")),
    "ПОГОДА // ПАСМУРНО · РУЧН",
  );
});

function infoFromState(state: "sunny", tempC: number) {
  return {
    state,
    theme: weatherTheme(state),
    label: WEATHER_LABELS[state],
    accent: weatherAccent(state),
    tempC,
    source: "live" as const,
    manual: false,
    updatedAt: NOON_MS,
    attribution: WEATHER_ATTRIBUTION_LABEL,
  };
}

test("/world погода: палитры/акценты без лайма, день светлее ночи", () => {
  // Ночь — холодный циан, день — тёплый янтарь/терракота.
  assert.equal(WEATHER_ACCENTS["clear-night"], "#7fe7ff");
  assert.equal(WEATHER_ACCENTS["night-fog"], "#58d6d8");
  const isCyan = (hex: string) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    return b > r && g > r;
  };
  assert.equal(isCyan(WEATHER_ACCENTS["clear-night"]), true);
  assert.equal(isCyan(WEATHER_ACCENTS["night-fog"]), true);
  for (const day of ["sunny", "golden", "overcast", "rain"] as const) {
    const hex = WEATHER_ACCENTS[day];
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    assert.ok(r > b && r >= g, `${day} accent тёплый: ${hex}`);
    assert.equal(isCyan(hex), false);
    assert.equal(weatherAccent(day), hex);
  }

  const allAccents = JSON.stringify(WEATHER_ACCENTS).toLowerCase();
  assert.equal(allAccents.includes("#c0fe04"), false);

  for (const state of WEATHER_STATES) {
    const palette = getWorldScenePalette(state);
    assert.ok(palette, `${state} palette`);
    assert.ok(palette.buildingStops.length >= 3);
    assert.ok(palette.roofStops.length >= 2);
    assert.ok(palette.sky && palette.light);
    assert.equal(
      JSON.stringify(WORLD_SCENE_PALETTES[state]).toLowerCase().includes("#c0fe04"),
      false,
    );
  }

  const luminance = (hex: string) => {
    const c = hex.slice(1);
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  assert.ok(
    luminance(WORLD_SCENE_PALETTES.sunny.bg) >
      luminance(WORLD_SCENE_PALETTES["clear-night"].bg),
    "ясный день светлее ночи",
  );
  assert.ok(
    luminance(WORLD_SCENE_PALETTES.sunny.bg) >
      luminance(WORLD_SCENE_PALETTES["night-fog"].bg),
  );
  assert.ok(
    luminance(WORLD_SCENE_PALETTES.overcast.bg) >
      luminance(WORLD_SCENE_PALETTES["clear-night"].bg),
  );
  assert.ok(
    luminance(WORLD_SCENE_PALETTES.sunny.sky.skyColor) >
      luminance(WORLD_SCENE_PALETTES["clear-night"].sky.skyColor),
  );
});

test("/world погода: исходники /world без лайма и blur-стекла", () => {
  const files = [
    "world.css",
    "world-map.tsx",
    "world-shell.tsx",
    "world-sheet.tsx",
    "world-weather.ts",
  ];
  for (const file of files) {
    const source = readFileSync(
      new URL(`../app/world/${file}`, import.meta.url),
      "utf8",
    );
    assert.equal(
      /#?c0fe04|--w-acid|\bacid\b|\blime\b/i.test(source),
      false,
      `${file}: лайм/acid удалён`,
    );
    if (file.endsWith(".css")) {
      assert.equal(
        /backdrop-filter/i.test(source),
        false,
        `${file}: без backdrop-filter/blur`,
      );
    }
  }
});
