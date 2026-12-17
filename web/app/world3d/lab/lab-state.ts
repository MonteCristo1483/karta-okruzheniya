// Чистые состояния и параметры look-dev лаборатории /world3d/lab (Lab-1a).
// Без React, three и рантайм-импорта движка: модуль читают юнит-тесты и
// клиентская обёртка (значения уходят в mountScene3d / setTimeOfDay / CSS).
//
// Lab-1a — три состояния мудборда «Тягучая ночь / Мгла»: night-fog (дефолт
// эксперимента), sunny и overcast. Остальные (golden/clear-night/rain) —
// Lab-1b/P3. Формула скоринга и данные не затрагиваются.

export type LabState = "night-fog" | "sunny" | "overcast";

/** Порядок кнопок под кадром: дефолт эксперимента — первым. */
export const LAB_STATES: readonly LabState[] = ["night-fog", "sunny", "overcast"];

/** Дефолт Lab-1a (эксперимент про «Тягучую ночь / Мглу»). */
export const LAB_DEFAULT_STATE: LabState = "night-fog";

export type LabStateMeta = {
  /** Человеческое имя для кнопки/aria. */
  name: string;
  /** HUD: левая строка сверху. */
  label: string;
  /** HUD: время справа сверху (декоративное, как в мудборде). */
  time: string;
  /** HUD: сигнал слева снизу. */
  signal: string;
};

/** HUD-мета состояний Lab-1a — формулировки и время из мудборда /world/mood. */
export const LAB_STATE_META: Record<LabState, LabStateMeta> = {
  "night-fog": {
    name: "Ночь-мгла",
    label: "МГЛА // НОЧЬ",
    time: "02:14",
    signal: "СИГНАЛ // ЦИАН",
  },
  sunny: {
    name: "Ясный день",
    label: "ЯСНО // ДЕНЬ",
    time: "10:20",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
  overcast: {
    name: "Пасмурный день",
    label: "МГЛА // ДЕНЬ",
    time: "07:40",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
};

/**
 * Минуты от московской полуночи для `Scene3dHandle.setTimeOfDay`:
 * night-fog — 02:30 (глубокая ночь, как в P2/weather), sunny — 12:00,
 * overcast — 13:00 (мягче тени). Числа те же, что у weather-маппинга P2.
 */
export const LAB_TIME_OF_DAY: Record<LabState, number> = {
  "night-fog": 150,
  sunny: 720,
  overcast: 780,
};

/** Минуты таймлайна для состояния (для setTimeOfDay). */
export function labTimeOfDay(state: LabState): number {
  return LAB_TIME_OF_DAY[state];
}

export function isLabState(value: string | null | undefined): value is LabState {
  return typeof value === "string" && (LAB_STATES as readonly string[]).includes(value);
}

/** `?state=<state>`; пустое/чужое значение — дефолт night-fog (не ошибка). */
export function readLabState(search: string): LabState {
  const raw = new URLSearchParams(search).get("state");
  return isLabState(raw) ? raw : LAB_DEFAULT_STATE;
}

/** Центр Москва-Сити/Пресни ([lon, lat]) — тот же, что у /world3d P2. */
export const LAB_CITY_CENTER: [number, number] = [37.54, 55.7492];

/**
 * Палитра движка для lab: `clair2` — тихие тёплые серые массы без пёстрых
 * красок P2; настроенческий uMoodTint переводит их в силуэт/стекло/overcast.
 */
export const LAB_PALETTE_VARIANT = "clair2" as const;

/**
 * Вид кадра (Lab-1a): сдвиг цели от CITY_X/CITY_Z в метрах и высота кадра, м.
 * Ортокамера при низком подъёме видит глубокую полосу города (глубина кадра
 * = H / sin(elev)), поэтому кадр намеренно узкий: 1900 м даёт ширину
 * ~878 м на 390×844 — группа башен Сити занимает центр/право (26–86%
 * ширины), слева остаётся воздух под туман. Сдвиг x — вправо от центра
 * (цель западнее Сити), z — цель чуть южнее, со стороны набережной.
 */
export const LAB_VIEW = {
  offsetX: -195,
  offsetZ: 100,
  height: 1900,
} as const;

/**
 * Ракурс ортокамеры: низкий подъём 9°, азимут 0° (взгляд с юга/набережной
 * на север). targetY 346 м поднимает точку взгляда — линия основания башен
 * уходит в нижнюю треть (~68% высоты кадра), над ней остаётся небо под
 * CSS-градиент. distance — отступ ортокамеры.
 */
export const LAB_CAMERA = {
  elevationDeg: 9,
  azimuthDeg: 0,
  targetY: 346,
  distance: 12000,
} as const;

/**
 * Пороги LOD движка для lab: при высоте кадра 1900 м heightMix ≈ 1, стены и
 * окна не схлопываются в плоский план (P2-дефолт 2000/700 дал бы 0 — план).
 */
export const LAB_LOD_HEIGHTS = { far: 4500, near: 1800 } as const;

/**
 * Окно тайлов, которое остаётся в кадре (смещения от CITY_X/CITY_Z, м).
 * Ортокамера на 9° проецирует тайлы далеко на север в небо; поэтому меши
 * `tile-*` вне окна скрываются — горизонт получается чистым, небо видно под
 * CSS-градиент. Окно покрывает ядро группы Сити (тайлы z14 ~1,4×2,4 км).
 */
export const LAB_TILE_WINDOW = {
  minX: -520,
  maxX: 400,
  minZ: -450,
  maxZ: 450,
} as const;

/**
 * Вертикальный масштаб силуэта: меши `tile-*`/`tile-outline-*` тянутся по y,
 * чтобы башни Сити читались как в мудборде (374 м → ~748 «м» кадра).
 * Вода/зелень/дороги/деревья не масштабируются.
 */
export const LAB_HEIGHT_SCALE = 2.0;

/** Что Lab-1a меняет в материалах движка (без пересборки тайлов). */
export type LabLook = {
  /** Множитель цвета зданий (uMoodTint/uMoodTintMix). */
  tint: string;
  tintMix: number;
  /** Цвета материалов воды/зелени/дорог/деревьев (Lambert под светом). */
  water: string;
  green: string;
  road: string;
  tree: string;
  /** Контур домов: у P2 это чернила 1px; в lab днём приглушаем, чтобы не «раскраска». */
  outline: string;
  outlineOpacity: number;
  /** Множитель базового свечения окон (uWindowGlow) — ночью приглушаем. */
  windowGlow: number;
};

/**
 * Настроенческие краски Lab-1a. Шейдер зданий — множитель к базе (ночью
 * холодный тёмный силуэт, днём glass-тон); вода/зелень/дороги/деревья —
 * цвета Lambert-материалов (свет берёт из applyTimeOfDay).
 */
export const LAB_LOOK: Record<LabState, LabLook> = {
  "night-fog": {
    tint: "#263a47",
    tintMix: 1,
    water: "#5c9cc0",
    green: "#39554f",
    road: "#4f6670",
    tree: "#8fa8ad",
    outline: "#0b1218",
    outlineOpacity: 0.75,
    windowGlow: 0.55,
  },
  sunny: {
    tint: "#7f9aaa",
    tintMix: 0.85,
    water: "#7fa3b0",
    green: "#4f7a52",
    road: "#f5f2ea",
    tree: "#ffffff",
    outline: "#4e616b",
    outlineOpacity: 0.32,
    windowGlow: 0.3,
  },
  overcast: {
    tint: "#5d6b66",
    tintMix: 0.9,
    water: "#7e8c89",
    green: "#2f4038",
    road: "#d9d9d2",
    tree: "#9aa8a0",
    outline: "#4b5552",
    outlineOpacity: 0.34,
    windowGlow: 0.35,
  },
};

/** HUD состояния одним объектом (label/time/signal/name). */
export function labHud(state: LabState): LabStateMeta {
  return LAB_STATE_META[state];
}
