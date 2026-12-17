// Чистые помощники /world3d P2: состояние погоды → время суток для сцены v3d.
// Без React и без рантайм-импорта тяжёлых модулей (three/data-loader).
// v3d умеет только солнечное освещение по времени (без тумана/осадков) —
// это ограничение P2, look-dev/атмосфера — P3.
import { sunriseSunset } from "../world/v3d/solar";
import type { WeatherState } from "../world/world-weather";

/** Ясный день — полдень по Москве. */
export const WEATHER_TIME_SUNNY_MIN = 720;
/** Пасмурно — днём, солнце чуть ниже (мягче тени). */
export const WEATHER_TIME_OVERCAST_MIN = 780;
/** Дождь — вторая половина дня, низкое солнце. */
export const WEATHER_TIME_RAIN_MIN = 840;
/** Ясная ночь / туман — 02:30, глубокая ночь. */
export const WEATHER_TIME_NIGHT_MIN = 150;
/** Золотой час — за 45 минут до заката. */
export const GOLDEN_HOUR_BEFORE_SUNSET_MIN = 45;
/** Фолбэк для golden, если закат не посчитался (17:00). */
export const WEATHER_TIME_GOLDEN_FALLBACK_MIN = 1020;

// Точка Open-Meteo в world-weather.ts (Москва, центр).
export const MOSCOW_WEATHER_LAT = 55.7558;
export const MOSCOW_WEATHER_LON = 37.6173;

const MINUTES_PER_DAY = 1440;

function normalizeMinutes(minutes: number): number {
  const wrapped = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return Math.round(wrapped) % MINUTES_PER_DAY;
}

/**
 * Маппинг погодного состояния на минуты от московской полуночи для
 * `Scene3dHandle.setTimeOfDay`. `nowMs` нужен только для golden (закат
 * текущей московской даты через solar.ts).
 */
export function weatherTimeOfDay(
  state: WeatherState,
  nowMs: number = Date.now(),
): number {
  switch (state) {
    case "golden": {
      try {
        const times = sunriseSunset(
          nowMs,
          MOSCOW_WEATHER_LAT,
          MOSCOW_WEATHER_LON,
        );
        if (times.sunsetMinutes !== null) {
          return normalizeMinutes(
            times.sunsetMinutes - GOLDEN_HOUR_BEFORE_SUNSET_MIN,
          );
        }
      } catch {
        // Некорректная дата/координаты — честный фолбэк ниже.
      }
      return WEATHER_TIME_GOLDEN_FALLBACK_MIN;
    }
    case "overcast":
      return WEATHER_TIME_OVERCAST_MIN;
    case "rain":
      return WEATHER_TIME_RAIN_MIN;
    case "clear-night":
    case "night-fog":
      return WEATHER_TIME_NIGHT_MIN;
    case "sunny":
    default:
      return WEATHER_TIME_SUNNY_MIN;
  }
}

/** Координаты из dossier.building.center ([lon, lat]) пригодны для камеры. */
export function isValidSceneCenter(
  center: [number, number] | null | undefined,
): center is [number, number] {
  if (!center || center.length < 2) return false;
  const [lon, lat] = center;
  return Number.isFinite(lon) && Number.isFinite(lat);
}
