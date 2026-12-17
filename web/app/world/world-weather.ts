// Погода и время суток для /world: чистый UI-модуль без React/MapLibre.
// Формула скоринга тут ни при чём — это пороги визуального состояния.
// Время Москвы считается как UTC+3 (Europe/Moscow, без DST), а не по
// часовому поясу устройства. Сеть — только Open-Meteo Forecast API (без ключа).

export type WeatherState =
  | "sunny"
  | "golden"
  | "overcast"
  | "clear-night"
  | "night-fog"
  | "rain";

export type WeatherTheme = "night" | "day";

export type WeatherSource = "live" | "cache" | "manual" | "fallback";

export type WeatherObservation = {
  weatherCode: number;
  cloudCover: number;
  isDay: boolean;
  sunrise: string | null;
  sunset: string | null;
  tempC: number | null;
};

export type WeatherInfo = {
  state: WeatherState;
  theme: WeatherTheme;
  label: string;
  accent: string;
  tempC: number | null;
  source: WeatherSource;
  manual: boolean;
  updatedAt: number | null;
  attribution: string;
};

export const WEATHER_STATES: readonly WeatherState[] = [
  "sunny",
  "golden",
  "overcast",
  "clear-night",
  "night-fog",
  "rain",
];

export const WEATHER_LABELS: Record<WeatherState, string> = {
  sunny: "ЯСНО",
  golden: "ЗОЛОТОЙ ЧАС",
  overcast: "ПАСМУРНО",
  "clear-night": "ЯСНАЯ НОЧЬ",
  "night-fog": "ТУМАН",
  rain: "ДОЖДЬ",
};

export const WEATHER_MENU_LABELS: Record<WeatherState, string> = {
  sunny: "Ясный день",
  golden: "Золотой час",
  overcast: "Пасмурно",
  "clear-night": "Ясная ночь",
  "night-fog": "Ночь-мгла",
  rain: "Дождь",
};

// Сигнальные цвета фундамента: ночь — холодный циан, день — тёплый янтарь.
export const WEATHER_ACCENTS: Record<WeatherState, string> = {
  sunny: "#d9904f",
  golden: "#e8a15a",
  overcast: "#b06a1e",
  "clear-night": "#7fe7ff",
  "night-fog": "#58d6d8",
  rain: "#c98a55",
};

export const OPEN_METEO_WEATHER_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=55.7558&longitude=37.6173&current=temperature_2m,weather_code,cloud_cover,is_day,precipitation,wind_speed_10m,wind_direction_10m&daily=sunrise,sunset,daylight_duration&timezone=Europe%2FMoscow&forecast_days=1";

export const WEATHER_ATTRIBUTION_LABEL = "Погода: Open-Meteo (CC BY 4.0)";
export const WEATHER_CACHE_KEY = "karta_world_weather_cache_v1";
export const WEATHER_MANUAL_KEY = "karta_world_weather_manual";

export const WEATHER_CACHE_TTL_MS = 12 * 60 * 1000;
export const WEATHER_TIMEOUT_MS = 4000;
export const GOLDEN_HOUR_WINDOW_MIN = 75;
export const SUNNY_MAX_CLOUD_COVER = 40;
export const NIGHT_FOG_CLOUD_COVER = 70;
export const MOSCOW_UTC_OFFSET_MIN = 180;
export const DEFAULT_WEATHER_STATE: WeatherState = "sunny";

const NIGHT_STATES: ReadonlySet<WeatherState> = new Set([
  "clear-night",
  "night-fog",
]);

export function isWeatherState(value: unknown): value is WeatherState {
  return (
    typeof value === "string" &&
    (WEATHER_STATES as readonly string[]).includes(value)
  );
}

export function weatherTheme(state: WeatherState): WeatherTheme {
  return NIGHT_STATES.has(state) ? "night" : "day";
}

export function weatherAccent(state: WeatherState): string {
  return WEATHER_ACCENTS[state];
}

function isRainCode(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  );
}

function isFogCode(code: number): boolean {
  return code === 45 || code === 48;
}

// ISO-строка Open-Meteo с timezone=Europe/Moscow: "2026-12-17T08:56".
// Переводим в абсолютный UTC-момент через фиксированное смещение Москвы.
export function parseMoscowLocalIsoToMs(
  iso: string | null | undefined,
): number | null {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    !Number.isFinite(second)
  ) {
    return null;
  }
  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second) -
    MOSCOW_UTC_OFFSET_MIN * 60_000;
  return Number.isFinite(utcMs) ? utcMs : null;
}

export function toMoscowLocalParts(nowMs: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const shifted = new Date(nowMs + MOSCOW_UTC_OFFSET_MIN * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function isNearSunriseSunset(
  sunriseIso: string | null | undefined,
  sunsetIso: string | null | undefined,
  nowMs: number,
  windowMin: number = GOLDEN_HOUR_WINDOW_MIN,
): boolean {
  if (!Number.isFinite(nowMs) || windowMin < 0) return false;
  const windowMs = windowMin * 60_000;
  for (const iso of [sunriseIso, sunsetIso]) {
    const boundary = parseMoscowLocalIsoToMs(iso);
    if (boundary !== null && Math.abs(nowMs - boundary) <= windowMs) {
      return true;
    }
  }
  return false;
}

export type WeatherMappingInput = {
  weatherCode: number;
  cloudCover?: number | null;
  isDay: boolean | number;
  sunrise?: string | null;
  sunset?: string | null;
  nowMs?: number;
  goldenWindowMin?: number;
};

export function classifyWeatherState(input: WeatherMappingInput): WeatherState {
  const code = Number.isFinite(input.weatherCode)
    ? Math.round(input.weatherCode)
    : -1;
  const cloud =
    typeof input.cloudCover === "number" && Number.isFinite(input.cloudCover)
      ? input.cloudCover
      : null;
  const isDay = input.isDay === true || input.isDay === 1;
  const nowMs =
    typeof input.nowMs === "number" && Number.isFinite(input.nowMs)
      ? input.nowMs
      : Date.now();
  const nearBoundary = isNearSunriseSunset(
    input.sunrise ?? null,
    input.sunset ?? null,
    nowMs,
    input.goldenWindowMin ?? GOLDEN_HOUR_WINDOW_MIN,
  );

  if (!isDay) {
    if (isFogCode(code) || (cloud !== null && cloud >= NIGHT_FOG_CLOUD_COVER)) {
      return "night-fog";
    }
    return "clear-night";
  }

  if (isRainCode(code)) return "rain";

  if (
    (code === 0 || code === 1) &&
    cloud !== null &&
    cloud <= SUNNY_MAX_CLOUD_COVER
  ) {
    return nearBoundary ? "golden" : "sunny";
  }

  // 3/45/48, code 2 или высокий cloud_cover — северный overcast/мгла.
  // У рассвета/заката даже пасмурный день становится золотым часом.
  return nearBoundary ? "golden" : "overcast";
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function firstString(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = value[0];
  return typeof first === "string" && first.trim() ? first.trim() : null;
}

export function isWeatherObservation(
  value: unknown,
): value is WeatherObservation {
  if (!value || typeof value !== "object") return false;
  const obs = value as Record<string, unknown>;
  if (typeof obs.weatherCode !== "number" || !Number.isFinite(obs.weatherCode)) {
    return false;
  }
  if (typeof obs.cloudCover !== "number" || !Number.isFinite(obs.cloudCover)) {
    return false;
  }
  if (typeof obs.isDay !== "boolean") return false;
  if (obs.sunrise !== null && typeof obs.sunrise !== "string") return false;
  if (obs.sunset !== null && typeof obs.sunset !== "string") return false;
  if (
    obs.tempC !== null &&
    (typeof obs.tempC !== "number" || !Number.isFinite(obs.tempC))
  ) {
    return false;
  }
  return true;
}

export function parseWeatherObservation(
  payload: unknown,
): WeatherObservation | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as { current?: unknown; daily?: unknown };
  if (!root.current || typeof root.current !== "object") return null;
  const current = root.current as Record<string, unknown>;
  const weatherCode = numberOrNull(current.weather_code);
  const cloudCover = numberOrNull(current.cloud_cover);
  const isDayRaw = current.is_day;
  const isDay =
    typeof isDayRaw === "number"
      ? isDayRaw !== 0
      : typeof isDayRaw === "boolean"
        ? isDayRaw
        : null;
  if (weatherCode === null || cloudCover === null || isDay === null) {
    return null;
  }
  const daily =
    root.daily && typeof root.daily === "object"
      ? (root.daily as Record<string, unknown>)
      : {};
  return {
    weatherCode,
    cloudCover,
    isDay,
    sunrise: firstString(daily.sunrise),
    sunset: firstString(daily.sunset),
    tempC: numberOrNull(current.temperature_2m),
  };
}

export type WeatherCacheEntry = {
  v: 1;
  ts: number;
  obs: WeatherObservation;
};

export function serializeWeatherCache(
  obs: WeatherObservation,
  nowMs: number,
): string {
  const entry: WeatherCacheEntry = { v: 1, ts: nowMs, obs };
  return JSON.stringify(entry);
}

export function parseWeatherCache(
  raw: string | null | undefined,
  nowMs: number,
  ttlMs: number = WEATHER_CACHE_TTL_MS,
): WeatherObservation | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const entry = parsed as Partial<WeatherCacheEntry>;
    if (entry.v !== 1) return null;
    if (typeof entry.ts !== "number" || !Number.isFinite(entry.ts)) return null;
    const age = nowMs - entry.ts;
    if (age < 0 || age >= ttlMs) return null;
    if (!isWeatherObservation(entry.obs)) return null;
    return entry.obs;
  } catch {
    return null;
  }
}

export function parseManualWeather(
  raw: string | null | undefined,
): WeatherState | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "auto") return null;
  return isWeatherState(trimmed) ? trimmed : null;
}

export function buildWeatherInfo(
  state: WeatherState,
  tempC: number | null,
  source: WeatherSource,
  updatedAt: number | null,
): WeatherInfo {
  return {
    state,
    theme: weatherTheme(state),
    label: WEATHER_LABELS[state],
    accent: weatherAccent(state),
    tempC,
    source,
    manual: source === "manual",
    updatedAt,
    attribution: WEATHER_ATTRIBUTION_LABEL,
  };
}

export function weatherInfoFromObservation(
  obs: WeatherObservation,
  nowMs: number,
  source: WeatherSource,
): WeatherInfo {
  const state = classifyWeatherState({
    weatherCode: obs.weatherCode,
    cloudCover: obs.cloudCover,
    isDay: obs.isDay,
    sunrise: obs.sunrise,
    sunset: obs.sunset,
    nowMs,
  });
  return buildWeatherInfo(state, obs.tempC, source, nowMs);
}

export function manualWeatherInfo(
  state: WeatherState,
  tempC: number | null = null,
  updatedAt: number | null = null,
): WeatherInfo {
  return buildWeatherInfo(state, tempC, "manual", updatedAt);
}

export function fallbackWeatherInfo(): WeatherInfo {
  return buildWeatherInfo(DEFAULT_WEATHER_STATE, null, "fallback", null);
}

export function formatTemperature(tempC: number | null | undefined): string {
  if (typeof tempC !== "number" || !Number.isFinite(tempC)) return "";
  const rounded = Math.round(tempC);
  if (rounded < 0) return `−${Math.abs(rounded)}°`;
  if (rounded > 0) return `+${rounded}°`;
  return "0°";
}

export function formatWeatherChip(info: WeatherInfo): string {
  const temp = formatTemperature(info.tempC);
  const base = `ПОГОДА // ${info.label}`;
  if (info.manual) {
    return temp ? `${base} · ${temp} · РУЧН` : `${base} · РУЧН`;
  }
  return temp ? `${base} · ${temp}` : base;
}

// --- Доступ к хранилищу (браузер); вне браузера — безопасный no-op. ---

function readLocalStorage(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalStorage(key: string, value: string): boolean {
  try {
    if (typeof window === "undefined") return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readSessionStorage(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionStorage(key: string, value: string): boolean {
  try {
    if (typeof window === "undefined") return false;
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readWeatherCache(
  nowMs: number,
  ttlMs: number = WEATHER_CACHE_TTL_MS,
): WeatherObservation | null {
  const raw = readLocalStorage(WEATHER_CACHE_KEY) ?? readSessionStorage(WEATHER_CACHE_KEY);
  return parseWeatherCache(raw, nowMs, ttlMs);
}

export function writeWeatherCache(
  obs: WeatherObservation,
  nowMs: number,
): void {
  const raw = serializeWeatherCache(obs, nowMs);
  if (!writeLocalStorage(WEATHER_CACHE_KEY, raw)) {
    writeSessionStorage(WEATHER_CACHE_KEY, raw);
  }
}

export function readManualWeather(): WeatherState | null {
  return parseManualWeather(readLocalStorage(WEATHER_MANUAL_KEY));
}

export function writeManualWeather(state: WeatherState | "auto"): void {
  writeLocalStorage(WEATHER_MANUAL_KEY, state);
}

// Один запрос Open-Meteo на окно/сессию при отсутствии ручного выбора и
// свежего кэша. Ошибка/таймаут/офлайн/невалидный ответ → sunny (позитивный
// дефолт), без console.error. Ручной выбор автосинхронизация не перезаписывает.
export async function loadMoscowWeather(
  nowMs: number = Date.now(),
): Promise<WeatherInfo> {
  const manual = readManualWeather();
  if (manual) return manualWeatherInfo(manual);

  const cached = readWeatherCache(nowMs);
  if (cached) return weatherInfoFromObservation(cached, nowMs, "cache");

  try {
    if (typeof fetch !== "function") return fallbackWeatherInfo();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);
    let payload: unknown;
    try {
      const response = await fetch(OPEN_METEO_WEATHER_URL, {
        signal: controller.signal,
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`weather http ${response.status}`);
      payload = await response.json();
    } finally {
      clearTimeout(timer);
    }
    const obs = parseWeatherObservation(payload);
    if (!obs) return fallbackWeatherInfo();
    writeWeatherCache(obs, nowMs);
    return weatherInfoFromObservation(obs, nowMs, "live");
  } catch {
    return fallbackWeatherInfo();
  }
}

// --- Палитры сцены /world для 6 состояний (2 базовые темы + вариации). ---

export type WorldScenePalette = {
  bg: string;
  landuse: string;
  greenWood: string;
  greenPark: string;
  water: string;
  waterOutline: string;
  waterway: string;
  roadGlow: string;
  roadGlowOpacity: number;
  roadMinor: string;
  roadMinorOpacity: number;
  roadMajor: string;
  roadMajorOpacity: number;
  roadCore: string;
  roadCoreOpacity: number;
  riverReflection: string;
  riverReflectionOpacity: number;
  buildingStops: ReadonlyArray<readonly [number, string]>;
  roofStops: ReadonlyArray<readonly [number, string]>;
  selectedBuilding: string;
  selectedRoof: string;
  outline: string;
  sky: {
    skyColor: string;
    horizonColor: string;
    fogColor: string;
    skyHorizonBlend: number;
    horizonFogBlend: number;
    fogGroundBlend: number;
    atmosphereBlend: number;
  };
  light: {
    color: string;
    intensity: number;
    position: [number, number, number];
  };
};

const SUNNY_PALETTE: WorldScenePalette = {
  bg: "#cdd6d1",
  landuse: "#c2ccc3",
  greenWood: "#3f6a4a",
  greenPark: "#4f7a52",
  water: "#7fa3b0",
  waterOutline: "#9bbac4",
  waterway: "#7fa3b0",
  roadGlow: "#f2c37a",
  roadGlowOpacity: 0.16,
  roadMinor: "#b9a98e",
  roadMinorOpacity: 0.55,
  roadMajor: "#e0b579",
  roadMajorOpacity: 0.75,
  roadCore: "#f2c37a",
  roadCoreOpacity: 0.55,
  riverReflection: "#f2c37a",
  riverReflectionOpacity: 0.18,
  buildingStops: [
    [0, "#9aa39d"],
    [30, "#9fa9a4"],
    [120, "#a8b8bb"],
    [260, "#b6c6c9"],
    [420, "#c6d4d6"],
  ],
  roofStops: [
    [120, "#d99a5f"],
    [240, "#eab071"],
    [420, "#f2c37a"],
  ],
  selectedBuilding: "#6b5a45",
  selectedRoof: "#fff4df",
  outline: WEATHER_ACCENTS.sunny,
  sky: {
    skyColor: "#a9c4d2",
    horizonColor: "#e8e3d2",
    fogColor: "#dfe7e2",
    skyHorizonBlend: 0.5,
    horizonFogBlend: 0.55,
    fogGroundBlend: 0.62,
    atmosphereBlend: 0.36,
  },
  light: {
    color: "#fff1d6",
    intensity: 0.85,
    position: [1.2, 215, 32],
  },
};

const GOLDEN_PALETTE: WorldScenePalette = {
  bg: "#d3c2ad",
  landuse: "#c8b69f",
  greenWood: "#3e5840",
  greenPark: "#5f7045",
  water: "#8d9a96",
  waterOutline: "#a9aaa0",
  waterway: "#8d9a96",
  roadGlow: "#f2a45c",
  roadGlowOpacity: 0.24,
  roadMinor: "#b9997a",
  roadMinorOpacity: 0.55,
  roadMajor: "#e6a768",
  roadMajorOpacity: 0.78,
  roadCore: "#f6c48a",
  roadCoreOpacity: 0.62,
  riverReflection: "#f2b06a",
  riverReflectionOpacity: 0.32,
  buildingStops: [
    [0, "#9c8f82"],
    [30, "#a59688"],
    [120, "#b09b86"],
    [260, "#c0a98f"],
    [420, "#d0b79a"],
  ],
  roofStops: [
    [120, "#d99455"],
    [240, "#eab06d"],
    [420, "#f5c98a"],
  ],
  selectedBuilding: "#6b4c36",
  selectedRoof: "#fff0d6",
  outline: WEATHER_ACCENTS.golden,
  sky: {
    skyColor: "#c9b8ad",
    horizonColor: "#f0c78f",
    fogColor: "#e8c9a0",
    skyHorizonBlend: 0.48,
    horizonFogBlend: 0.52,
    fogGroundBlend: 0.58,
    atmosphereBlend: 0.42,
  },
  light: {
    color: "#ffbf80",
    intensity: 0.78,
    position: [1.4, 245, 18],
  },
};

const OVERCAST_PALETTE: WorldScenePalette = {
  bg: "#b9c0b8",
  landuse: "#adb5ac",
  greenWood: "#2f4038",
  greenPark: "#3b4f43",
  water: "#6d8b93",
  waterOutline: "#849ea4",
  waterway: "#6d8b93",
  roadGlow: "#b06a1e",
  roadGlowOpacity: 0.12,
  roadMinor: "#8b948e",
  roadMinorOpacity: 0.5,
  roadMajor: "#c1b7a4",
  roadMajorOpacity: 0.7,
  roadCore: "#d8cdb8",
  roadCoreOpacity: 0.5,
  riverReflection: "#b06a1e",
  riverReflectionOpacity: 0.08,
  buildingStops: [
    [0, "#6f7872"],
    [30, "#77817b"],
    [120, "#808b86"],
    [260, "#8b9691"],
    [420, "#97a19c"],
  ],
  roofStops: [
    [120, "#9d9384"],
    [240, "#b3a692"],
    [420, "#c7b8a1"],
  ],
  selectedBuilding: "#4f5048",
  selectedRoof: "#e6dcc8",
  outline: WEATHER_ACCENTS.overcast,
  sky: {
    skyColor: "#c9cdc4",
    horizonColor: "#aeb6ad",
    fogColor: "#b9c0b8",
    skyHorizonBlend: 0.55,
    horizonFogBlend: 0.62,
    fogGroundBlend: 0.78,
    atmosphereBlend: 0.56,
  },
  light: {
    color: "#e9ebe4",
    intensity: 0.45,
    position: [1.3, 250, 55],
  },
};

const RAIN_PALETTE: WorldScenePalette = {
  bg: "#8f9ba1",
  landuse: "#859197",
  greenWood: "#3a5247",
  greenPark: "#456052",
  water: "#5f7782",
  waterOutline: "#7a929c",
  waterway: "#5f7782",
  roadGlow: "#c9d3d8",
  roadGlowOpacity: 0.08,
  roadMinor: "#9aa7ae",
  roadMinorOpacity: 0.45,
  roadMajor: "#c3ced3",
  roadMajorOpacity: 0.7,
  roadCore: "#e3eaed",
  roadCoreOpacity: 0.55,
  riverReflection: "#dfe8ec",
  riverReflectionOpacity: 0.2,
  buildingStops: [
    [0, "#6b7880"],
    [30, "#74828a"],
    [120, "#7e8d95"],
    [260, "#8998a0"],
    [420, "#95a4ab"],
  ],
  roofStops: [
    [120, "#8b979d"],
    [240, "#a4b0b6"],
    [420, "#bdc9ce"],
  ],
  selectedBuilding: "#4c555a",
  selectedRoof: "#e6ecef",
  outline: WEATHER_ACCENTS.rain,
  sky: {
    skyColor: "#9aa7ad",
    horizonColor: "#b7c1c5",
    fogColor: "#aeb9be",
    skyHorizonBlend: 0.55,
    horizonFogBlend: 0.65,
    fogGroundBlend: 0.82,
    atmosphereBlend: 0.6,
  },
  light: {
    color: "#dfe6e8",
    intensity: 0.35,
    position: [1.3, 230, 48],
  },
};

const CLEAR_NIGHT_PALETTE: WorldScenePalette = {
  bg: "#04080f",
  landuse: "#08111d",
  greenWood: "#0a1c20",
  greenPark: "#0b2022",
  water: "#07182c",
  waterOutline: "#12304a",
  waterway: "#12304a",
  roadGlow: "#ff9c4a",
  roadGlowOpacity: 0.3,
  roadMinor: "#c98b54",
  roadMinorOpacity: 0.28,
  roadMajor: "#ffc27a",
  roadMajorOpacity: 0.68,
  roadCore: "#ffe3b8",
  roadCoreOpacity: 0.62,
  riverReflection: "#ffb46a",
  riverReflectionOpacity: 0.13,
  buildingStops: [
    [0, "#0b1322"],
    [30, "#101c30"],
    [120, "#16263f"],
    [260, "#203655"],
    [420, "#2d486c"],
  ],
  roofStops: [
    [120, "#b8793f"],
    [240, "#f0b273"],
    [420, "#ffe0b0"],
  ],
  selectedBuilding: "#3a4046",
  selectedRoof: "#faf4ea",
  outline: WEATHER_ACCENTS["clear-night"],
  sky: {
    skyColor: "#030710",
    horizonColor: "#0e2038",
    fogColor: "#0c1b2e",
    skyHorizonBlend: 0.5,
    horizonFogBlend: 0.5,
    fogGroundBlend: 0.78,
    atmosphereBlend: 0.48,
  },
  light: {
    color: "#ffd0a0",
    intensity: 0.6,
    position: [1.4, 235, 38],
  },
};

const NIGHT_FOG_PALETTE: WorldScenePalette = {
  bg: "#050a0e",
  landuse: "#0a1116",
  greenWood: "#0c1819",
  greenPark: "#0d1c1d",
  water: "#081720",
  waterOutline: "#142b36",
  waterway: "#142b36",
  roadGlow: "#ff9c4a",
  roadGlowOpacity: 0.22,
  roadMinor: "#b88558",
  roadMinorOpacity: 0.24,
  roadMajor: "#f0b473",
  roadMajorOpacity: 0.58,
  roadCore: "#f7d2a6",
  roadCoreOpacity: 0.52,
  riverReflection: "#e6a25e",
  riverReflectionOpacity: 0.1,
  buildingStops: [
    [0, "#0d141a"],
    [30, "#121c24"],
    [120, "#18262f"],
    [260, "#20343f"],
    [420, "#2a4350"],
  ],
  roofStops: [
    [120, "#8a6a4a"],
    [240, "#b88a60"],
    [420, "#d6ac80"],
  ],
  selectedBuilding: "#2e383f",
  selectedRoof: "#e6ded2",
  outline: WEATHER_ACCENTS["night-fog"],
  sky: {
    skyColor: "#0b1216",
    horizonColor: "#1f2c32",
    fogColor: "#2a373d",
    skyHorizonBlend: 0.6,
    horizonFogBlend: 0.72,
    fogGroundBlend: 0.92,
    atmosphereBlend: 0.66,
  },
  light: {
    color: "#c9b9a5",
    intensity: 0.4,
    position: [1.4, 240, 40],
  },
};

export const WORLD_SCENE_PALETTES: Record<WeatherState, WorldScenePalette> = {
  sunny: SUNNY_PALETTE,
  golden: GOLDEN_PALETTE,
  overcast: OVERCAST_PALETTE,
  "clear-night": CLEAR_NIGHT_PALETTE,
  "night-fog": NIGHT_FOG_PALETTE,
  rain: RAIN_PALETTE,
};

export function getWorldScenePalette(
  state: WeatherState,
): WorldScenePalette {
  return WORLD_SCENE_PALETTES[state] ?? SUNNY_PALETTE;
}
