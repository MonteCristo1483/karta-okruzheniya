import heroData from "./hero-presnya.json";

// /world/hero — H1: кадр из реальных зданий Пресни/Сити в композиции
// мудборда /world/mood. Один SVG viewBox 0 0 390 844; состояния погоды
// переключаются CSS-переменными на .hero-root[data-state]. Без WebGL,
// внешних картинок и сетевых запросов.

export type HeroState =
  | "sunny"
  | "golden"
  | "overcast"
  | "clear-night"
  | "night-fog"
  | "rain";

export const HERO_STATES: readonly HeroState[] = [
  "sunny",
  "golden",
  "overcast",
  "clear-night",
  "night-fog",
  "rain",
];

export const HERO_STATE_META: Record<
  HeroState,
  { name: string; label: string; time: string; signal: string }
> = {
  sunny: {
    name: "Ясный день",
    label: "ЯСНО // ДЕНЬ",
    time: "14:20",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
  golden: {
    name: "Золотой час",
    label: "ЗОЛОТО // ВЕЧЕР",
    time: "19:10",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
  overcast: {
    name: "Пасмурный день",
    label: "МГЛА // ДЕНЬ",
    time: "12:40",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
  "clear-night": {
    name: "Ночь ясная",
    label: "ЯСНО // НОЧЬ",
    time: "23:40",
    signal: "СИГНАЛ // ЦИАН",
  },
  "night-fog": {
    name: "Ночь-мгла",
    label: "МГЛА // НОЧЬ",
    time: "02:10",
    signal: "СИГНАЛ // ЦИАН",
  },
  rain: {
    name: "Дождь",
    label: "ДОЖДЬ // ДЕНЬ",
    time: "16:30",
    signal: "СИГНАЛ // ЯНТАРЬ",
  },
};

type RawBuilding = {
  id: number;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  f?: number;
  a?: string;
  home?: number;
};

type HeroData = {
  meta: {
    buildingCount: number;
    towerCount: number;
    towerMinHeight: number;
    source: string;
  };
  buildings: RawBuilding[];
  parks: Array<{ class: string; x: number; y: number; w: number; d: number; name?: string }>;
  river: number[][][];
};

const DATA = heroData as unknown as HeroData;

const W = 390;
const H = 844;
const TOWER_MIN = 200;

// Проекция «с противоположного берега»: x — вдоль берега (м), y — глубина
// (м, север дальше). В кадре: x экрана сжимается до 0.19 px/м, высота
// 1.18 px/м (354 м → ~418 px), база здания уходит вверх с глубиной.
const PX0 = 205;
const PX_SCALE = 0.19;
const BASE_Y = 600;
const DEPTH_SHIFT = 0.02;
const HEIGHT_SCALE = 1.18;
const WATER_TOP = 608;
const ROAD_TOP = 724;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function hashId(id: number): number {
  let h = (id ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function rnd(id: number, salt: number): number {
  let h = hashId(id + salt * 7919);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

type Projected = {
  b: RawBuilding;
  isTower: boolean;
  px: number;
  base: number;
  bw: number;
  hpx: number;
  top: number;
  far: boolean;
};

function project(b: RawBuilding): Projected {
  const isTower = b.h >= TOWER_MIN;
  const px = PX0 + b.x * PX_SCALE;
  const depth = clamp(b.y + 300, 0, 1300);
  const base = BASE_Y - depth * DEPTH_SHIFT;
  const bw = clamp(b.w * 0.3, isTower ? 13 : 4, isTower ? 40 : 34);
  const hpx = b.h * HEIGHT_SCALE;
  return {
    b,
    isTower,
    px,
    base,
    bw,
    hpx,
    top: base - hpx,
    far: b.y > 380,
  };
}

const PROJECTED: Projected[] = DATA.buildings.map(project);
const TOWER_RANK = new Map<number, number>();
[...PROJECTED]
  .filter((p) => p.isTower)
  .sort((a, b) => b.b.h - a.b.h || a.b.id - b.b.id)
  .forEach((p, index) => TOWER_RANK.set(p.b.id, index));

// Сортировка back-to-front: дальние (больший y) рисуются первыми.
const RENDER_ORDER: Projected[] = [...PROJECTED].sort(
  (a, b) => b.b.y - a.b.y || a.b.id - b.b.id,
);

const TOWER_STYLES: Array<"spire" | "taper" | "step" | "crown" | "slant"> = [
  "spire",
  "taper",
  "step",
  "crown",
  "taper",
  "step",
  "crown",
  "crown",
  "slant",
  "step",
  "spire",
  "crown",
  "taper",
  "step",
];

type Tier = [widthFactor: number, topFraction: number];

const TOWER_TIERS: Record<string, Tier[]> = {
  spire: [
    [1, 0.74],
    [0.6, 0.83],
    [0.36, 0.91],
    [0.2, 0.95],
    [0.06, 1],
  ],
  taper: [
    [1, 0.62],
    [0.86, 0.72],
    [0.68, 0.82],
    [0.48, 0.91],
    [0.28, 0.97],
    [0.1, 1],
  ],
  step: [
    [1, 0.54],
    [0.84, 0.66],
    [0.66, 0.78],
    [0.48, 0.88],
    [0.3, 0.95],
    [0.12, 1],
  ],
  crown: [
    [1, 0.82],
    [0.92, 0.88],
    [0.68, 0.92],
    [0.56, 0.98],
    [0.24, 1],
  ],
  slant: [
    [1, 0.68],
    [0.72, 0.84],
    [0.4, 0.95],
    [0.16, 1],
  ],
};

function tierPath(
  px: number,
  base: number,
  bw: number,
  hpx: number,
  tiers: Tier[],
): string {
  const left: Array<[number, number]> = [[px - bw / 2, base]];
  let prevY = base;
  let prevHalf = bw / 2;
  for (const [widthFactor, fraction] of tiers) {
    const half = Math.max(0.75, (bw * widthFactor) / 2);
    const y = base - hpx * fraction;
    if (half !== prevHalf) left.push([px - half, prevY]);
    left.push([px - half, y]);
    prevY = y;
    prevHalf = half;
  }
  const right = left
    .slice()
    .reverse()
    .map(([x, y]) => [2 * px - x, y] as [number, number]);
  const points = [...left, ...right];
  return `M ${points
    .map(([x, y]) => `${round2(clamp(x, -40, W + 40))} ${round2(y)}`)
    .join(" L ")} Z`;
}

function buildingPath(p: Projected): string {
  if (p.isTower) {
    const rank = TOWER_RANK.get(p.b.id) ?? 0;
    const style = TOWER_STYLES[rank % TOWER_STYLES.length];
    return tierPath(p.px, p.base, p.bw, p.hpx, TOWER_TIERS[style]);
  }
  if (p.hpx < 14) {
    return tierPath(p.px, p.base, p.bw, p.hpx, [
      [1, 0.82],
      [0.86, 1],
    ]);
  }
  const variant = Number(p.b.id) % 3;
  if (p.b.h >= 70) {
    return tierPath(p.px, p.base, p.bw, p.hpx, [
      [1, 0.58],
      [0.82, 0.74],
      [0.6, 0.86],
      [0.38, 0.95],
      [0.16, 1],
    ]);
  }
  if (variant === 0) {
    return tierPath(p.px, p.base, p.bw, p.hpx, [
      [1, 0.86],
      [0.76, 1],
    ]);
  }
  if (variant === 1) {
    return tierPath(p.px, p.base, p.bw, p.hpx, [
      [1, 0.76],
      [0.88, 0.9],
      [0.62, 1],
    ]);
  }
  return tierPath(p.px, p.base, p.bw, p.hpx, [
    [1, 0.9],
    [0.82, 1],
  ]);
}

// Окна: редкие тёплые кластеры 2.2×1.6 px по deterministic seed от id/высоты.
// Всего ≤ 28; первые 11 — базовые (видны во всех состояниях), остальные
// показываются только в ночных/дождевом состояниях (CSS прячет .hero-win--extra).
const WIN_W = 2.2;
const WIN_H = 1.6;
const WIN_GAP = 1.2;
const BASE_WINDOW_LIMIT = 11;
const MAX_WINDOWS = 28;

type HeroWindow = {
  id: string;
  x: number;
  y: number;
  opacity: number;
  extra: boolean;
};

type WarmBand = {
  id: string;
  x: number;
  w: number;
  h: number;
  extra: boolean;
};

const WINDOWS_BY_BUILDING = new Map<number, HeroWindow[]>();
const WARM_BANDS: WarmBand[] = [];

{
  const candidates = PROJECTED.filter((p) => p.bw >= 7 && p.hpx >= 26).sort(
    (a, b) => b.b.h - a.b.h || a.b.id - b.b.id,
  );
  let total = 0;
  for (const p of candidates) {
    if (total >= MAX_WINDOWS) break;
    const maxCount = p.bw >= 10 ? 3 : 2;
    const count = Math.min(maxCount, MAX_WINDOWS - total);
    if (count <= 0) break;
    const span = count * WIN_W + (count - 1) * WIN_GAP;
    const spare = Math.max(0, p.bw - span - 2);
    const startX = p.px - p.bw / 2 + 1 + (spare > 0 ? rnd(p.b.id, 1) * spare : 0);
    const fraction = 0.24 + rnd(p.b.id, 2) * 0.48;
    const y = p.base - p.hpx * fraction;
    if (y < p.top + 5) continue;
    const wins: HeroWindow[] = [];
    for (let i = 0; i < count; i += 1) {
      const globalIndex = total + i;
      wins.push({
        id: `${p.b.id}:${i}`,
        x: round2(startX + i * (WIN_W + WIN_GAP)),
        y: round2(y),
        opacity: round2(0.55 + rnd(p.b.id, 10 + i) * 0.32),
        extra: globalIndex >= BASE_WINDOW_LIMIT,
      });
    }
    WINDOWS_BY_BUILDING.set(p.b.id, wins);
    total += count;

    const cx = startX + span / 2;
    if (WARM_BANDS.length < 8 && cx > 16 && cx < 376) {
      WARM_BANDS.push({
        id: `band:${p.b.id}`,
        x: round2(cx),
        w: round2(clamp(span * 0.55, 3, 7)),
        h: round2(clamp(34 + p.b.h * 0.2, 36, 78)),
        extra: wins.every((w) => w.extra),
      });
    }
  }
}

// Отражения высоких зданий (башни + заметные высотки).
const REFLECTION_SHAPES = PROJECTED.filter((p) => p.b.h >= 100)
  .sort((a, b) => b.b.h - a.b.h || a.b.id - b.b.id)
  .map((p) => {
    const depth = round2(clamp(28 + p.hpx * 0.26, 36, 104));
    const halfTop = p.bw * 0.46;
    const halfBottom = halfTop * 0.72;
    const x0 = clamp(p.px - halfTop, -20, W + 20);
    const x1 = clamp(p.px + halfTop, -20, W + 20);
    const xb0 = clamp(p.px - halfBottom, -20, W + 20);
    const xb1 = clamp(p.px + halfBottom, -20, W + 20);
    return {
      id: p.b.id,
      minor: !p.isTower,
      d: `M ${round2(x0)} ${WATER_TOP} L ${round2(x1)} ${WATER_TOP} L ${round2(
        xb1,
      )} ${round2(WATER_TOP + depth)} L ${round2(xb0)} ${round2(WATER_TOP + depth)} Z`,
    };
  });

const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 97 + 31) % 386) + 2,
  y: ((i * 173 + 23) % 320) + 6,
  r: i % 5 === 0 ? 1.1 : 0.7,
  o: 0.45 + (i % 4) * 0.14,
}));

const RAIN_LINES = Array.from({ length: 30 }, (_, i) => ({
  x: ((i * 73 + 17) % 430) - 20,
  y: ((i * 127 + 41) % 780) + 4,
  len: 16 + ((i * 29) % 24),
  o: 0.3 + (i % 4) * 0.12,
}));

const PINE_LEFT_FAR =
  "M0 614 L0 438 L12 470 L26 418 L38 478 L52 440 L64 490 L80 452 L92 498 L108 464 L122 508 L136 478 L148 526 L160 574 L168 614 Z";
const PINE_RIGHT_FAR =
  "M390 614 L390 430 L378 464 L362 414 L350 476 L334 432 L322 488 L306 450 L292 496 L278 458 L264 504 L250 474 L238 528 L226 580 L218 614 Z";
const PINE_LEFT_MID =
  "M0 614 L0 506 L14 542 L30 498 L46 556 L62 516 L78 570 L96 534 L112 584 L130 556 L144 602 L158 614 Z";
const PINE_RIGHT_MID =
  "M390 614 L390 502 L376 544 L360 502 L346 562 L330 520 L314 572 L296 538 L280 586 L262 560 L248 604 L232 614 Z";
const PINE_LEFT_NEAR =
  "M0 614 L0 550 L12 588 L26 540 L40 600 L54 564 L66 614 Z";
const PINE_RIGHT_NEAR =
  "M390 614 L390 550 L378 588 L364 540 L350 600 L336 564 L324 614 Z";
const PINE_LIGHT_LEFT =
  "M26 418 L38 478 L52 440 L64 490 L56 458 L44 430 L34 456 Z";
const PINE_LIGHT_RIGHT =
  "M362 414 L350 476 L334 432 L322 488 L330 458 L342 428 L354 456 Z";

const CITIES_LEFT = (() => {
  // Береговая линия и дальность парков из basemap сохранены в hero-данных
  // (DATA.parks/DATA.river) для воспроизводимости; композиция хвои — как в
  // мудборде, по краям кадра.
  const leftParks = DATA.parks.filter((p) => p.x < 0).length;
  const rightParks = DATA.parks.filter((p) => p.x >= 0).length;
  return { leftParks, rightParks };
})();

function Defs() {
  return (
    <defs>
      <linearGradient id="hero-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-sky-0)" }} />
        <stop offset="0.32" style={{ stopColor: "var(--h-sky-1)" }} />
        <stop offset="0.52" style={{ stopColor: "var(--h-sky-2)" }} />
        <stop offset="0.68" style={{ stopColor: "var(--h-sky-3)" }} />
        <stop offset="1" style={{ stopColor: "var(--h-sky-4)" }} />
      </linearGradient>
      <linearGradient id="hero-haze" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-haze)" }} stopOpacity="0" />
        <stop offset="0.5" style={{ stopColor: "var(--h-haze)" }} stopOpacity="0.72" />
        <stop offset="1" style={{ stopColor: "var(--h-haze)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-fog" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-fog)" }} stopOpacity="0" />
        <stop offset="0.5" style={{ stopColor: "var(--h-fog)" }} stopOpacity="0.9" />
        <stop offset="1" style={{ stopColor: "var(--h-fog)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-land" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-land)" }} stopOpacity="0" />
        <stop offset="0.65" style={{ stopColor: "var(--h-land)" }} stopOpacity="0.9" />
        <stop offset="1" style={{ stopColor: "var(--h-land)" }} stopOpacity="1" />
      </linearGradient>
      <linearGradient id="hero-bld" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-bld-0)" }} />
        <stop offset="0.48" style={{ stopColor: "var(--h-bld-1)" }} />
        <stop offset="1" style={{ stopColor: "var(--h-bld-2)" }} />
      </linearGradient>
      <linearGradient id="hero-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-water-0)" }} />
        <stop offset="0.5" style={{ stopColor: "var(--h-water-1)" }} />
        <stop offset="1" style={{ stopColor: "var(--h-water-2)" }} />
      </linearGradient>
      <linearGradient id="hero-road" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-road-0)" }} />
        <stop offset="1" style={{ stopColor: "var(--h-road-1)" }} />
      </linearGradient>
      <linearGradient id="hero-refl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-refl-tower)" }} stopOpacity="0.58" />
        <stop offset="1" style={{ stopColor: "var(--h-refl-tower)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-refl-warm" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-refl-warm)" }} stopOpacity="0.62" />
        <stop offset="1" style={{ stopColor: "var(--h-refl-warm)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-refl-cyan" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-refl-cyan)" }} stopOpacity="0.55" />
        <stop offset="1" style={{ stopColor: "var(--h-refl-cyan)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-refl-mag" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-refl-mag)" }} stopOpacity="0.45" />
        <stop offset="1" style={{ stopColor: "var(--h-refl-mag)" }} stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hero-sunpath" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--h-sunpath-0)" }} stopOpacity="0.85" />
        <stop offset="0.55" style={{ stopColor: "var(--h-sunpath-1)" }} stopOpacity="0.35" />
        <stop offset="1" style={{ stopColor: "var(--h-sunpath-1)" }} stopOpacity="0" />
      </linearGradient>
      <radialGradient id="hero-sunglow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" style={{ stopColor: "var(--h-sun-core)" }} stopOpacity="0.95" />
        <stop offset="0.35" style={{ stopColor: "var(--h-sun-glow)" }} stopOpacity="0.45" />
        <stop offset="1" style={{ stopColor: "var(--h-sun-glow)" }} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="hero-lampglow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" style={{ stopColor: "var(--h-lamp)" }} stopOpacity="0.6" />
        <stop offset="1" style={{ stopColor: "var(--h-lamp)" }} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="hero-vig" cx="0.5" cy="0.44" r="0.8">
        <stop offset="0.5" style={{ stopColor: "var(--h-vig)" }} stopOpacity="0" />
        <stop offset="1" style={{ stopColor: "var(--h-vig)" }} stopOpacity="var(--h-vig-op)" />
      </radialGradient>
    </defs>
  );
}

function Windows({ id }: { id: number }) {
  const wins = WINDOWS_BY_BUILDING.get(id);
  if (!wins || wins.length === 0) return null;
  return (
    <>
      {wins.map((w) => (
        <rect
          key={w.id}
          className={w.extra ? "hero-win hero-win--extra" : "hero-win"}
          x={w.x}
          y={w.y}
          width={WIN_W}
          height={WIN_H}
          opacity={w.opacity}
        />
      ))}
    </>
  );
}

function Building({ p }: { p: Projected }) {
  const d = buildingPath(p);
  const depthOpacity = p.far ? round2(0.6 + 0.35 * clamp(1 - (p.b.y - 380) / 700, 0, 1)) : 1;
  if (p.isTower) {
    const rank = TOWER_RANK.get(p.b.id) ?? 0;
    const edgeHeight = p.hpx * 0.66;
    const edgeY = p.top + p.hpx * 0.1;
    return (
      <g>
        <path
          className="hero-bld"
          d={d}
          opacity={depthOpacity}
        />
        <rect
          className="hero-edge"
          x={round2(p.px - p.bw * 0.17)}
          y={round2(edgeY)}
          width={round2(Math.max(1.1, p.bw * 0.07))}
          height={round2(edgeHeight)}
        />
        <rect
          className="hero-edge-warm"
          x={round2(p.px + p.bw * 0.27)}
          y={round2(edgeY)}
          width={round2(Math.max(0.9, p.bw * 0.04))}
          height={round2(edgeHeight)}
        />
        {rank < 3 ? (
          <rect
            className="hero-edge"
            x={round2(p.px + p.bw * 0.06)}
            y={round2(p.top + p.hpx * 0.04)}
            width={round2(Math.max(0.8, p.bw * 0.03))}
            height={round2(p.hpx * 0.24)}
          />
        ) : null}
        <Windows id={p.b.id} />
      </g>
    );
  }
  return (
    <g>
      <path
        className={p.far ? "hero-bld hero-bld--far" : "hero-bld"}
        d={d}
        opacity={p.far ? depthOpacity : 1}
      />
      <Windows id={p.b.id} />
    </g>
  );
}

export default function HeroScene() {
  return (
    <svg
      className="hero-scene"
      data-testid="hero-scene"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Москва-Сити и Пресня с противоположного берега Москвы-реки: силуэты башен, вода, набережная и хвоя по краям"
    >
      <Defs />

      {/* Небо */}
      <rect width={W} height={H} fill="url(#hero-sky)" />

      {/* Звёзды и луна — только ясная ночь */}
      <g className="hero-stars">
        {STARS.map((s, i) => (
          <circle
            key={i}
            className="hero-star"
            cx={s.x}
            cy={s.y}
            r={s.r}
            opacity={s.o}
          />
        ))}
      </g>
      <g className="hero-moon">
        <circle cx="304" cy="140" r="34" fill="url(#hero-sunglow)" />
        <circle cx="304" cy="140" r="10" className="hero-moon-core" />
      </g>

      {/* Солнце: высокое дневное и низкое золотое */}
      <g className="hero-sun-sunny">
        <circle cx="302" cy="148" r="128" fill="url(#hero-sunglow)" />
        <circle cx="302" cy="148" r="19" className="hero-sun-core" />
      </g>
      <g className="hero-sun-golden">
        <circle cx="252" cy="430" r="150" fill="url(#hero-sunglow)" />
        <circle cx="252" cy="430" r="20" className="hero-sun-core" />
      </g>

      {/* Мягкие облака (sunny/golden) и тяжёлая облачность (overcast/rain/ночь) */}
      <g className="hero-clouds-soft">
        <ellipse className="hero-cloud" cx="82" cy="116" rx="58" ry="11" opacity="0.55" />
        <ellipse className="hero-cloud" cx="138" cy="102" rx="34" ry="8" opacity="0.42" />
        <ellipse className="hero-cloud" cx="58" cy="244" rx="48" ry="8" opacity="0.32" />
        <ellipse className="hero-cloud" cx="250" cy="218" rx="70" ry="9" opacity="0.34" />
        <ellipse className="hero-cloud" cx="318" cy="244" rx="44" ry="7" opacity="0.28" />
      </g>
      <g className="hero-clouds-heavy">
        <ellipse className="hero-cloud" cx="70" cy="96" rx="140" ry="22" opacity="0.35" />
        <ellipse className="hero-cloud" cx="300" cy="150" rx="170" ry="26" opacity="0.3" />
        <ellipse className="hero-cloud" cx="150" cy="230" rx="200" ry="22" opacity="0.28" />
        <ellipse className="hero-cloud" cx="340" cy="300" rx="150" ry="18" opacity="0.24" />
        <ellipse className="hero-cloud" cx="60" cy="340" rx="130" ry="16" opacity="0.2" />
      </g>

      {/* Дымка у горизонта за башнями */}
      <rect
        className="hero-haze"
        x="0"
        y="280"
        width={W}
        height="330"
        fill="url(#hero-haze)"
      />
      <rect
        className="hero-fog-band hero-fog-band--high"
        x="0"
        y="210"
        width={W}
        height="170"
        fill="url(#hero-fog)"
      />

      {/* Земля/берег за зданиями: базы дальних силуэтов не висят в небе */}
      <rect x="0" y="536" width={W} height="76" fill="url(#hero-land)" />

      {/* Здания Пресни и Сити, back-to-front по глубине */}
      <g fill="url(#hero-bld)">
        {RENDER_ORDER.map((p) => (
          <Building key={p.b.id} p={p} />
        ))}
      </g>

      {/* Туман между слоями: верхние полосы растворяют низ/середину башен */}
      <rect
        className="hero-fog-band hero-fog-band--mid"
        x="0"
        y="390"
        width={W}
        height="140"
        fill="url(#hero-fog)"
      />
      <rect
        className="hero-fog-band hero-fog-band--low"
        x="0"
        y="500"
        width={W}
        height="110"
        fill="url(#hero-fog)"
      />

      {/* Редкие неоновые вывески вдали (только ночью, очень сдержанно) */}
      <g className="hero-neon">
        <rect x="44" y="548" width="22" height="12" className="hero-neon-glow hero-neon-cyan" />
        <rect x="48" y="555" width="14" height="3" className="hero-neon-cyan" />
        <rect x="322" y="536" width="9" height="3" className="hero-neon-mag" />
      </g>

      {/* Хвоя/парки по краям (как в мудборде) */}
      <g>
        <path className="hero-pine hero-pine--far" d={PINE_LEFT_FAR} />
        <path className="hero-pine hero-pine--far" d={PINE_RIGHT_FAR} />
        <path className="hero-pine hero-pine--mid" d={PINE_LEFT_MID} />
        <path className="hero-pine hero-pine--mid" d={PINE_RIGHT_MID} />
        <path className="hero-pine hero-pine--near" d={PINE_LEFT_NEAR} />
        <path className="hero-pine hero-pine--near" d={PINE_RIGHT_NEAR} />
        <path className="hero-pine-light" d={PINE_LIGHT_LEFT} />
        <path className="hero-pine-light" d={PINE_LIGHT_RIGHT} />
      </g>

      {/* Набережная и вода */}
      <rect x="0" y="599" width={W} height="9" className="hero-quay" />
      <rect x="0" y="599" width={W} height="1.4" className="hero-quay-hi" />
      <rect x="0" y={WATER_TOP} width={W} height={ROAD_TOP - WATER_TOP} fill="url(#hero-water)" />
      <rect x="0" y={WATER_TOP} width={W} height="1.4" className="hero-water-line" />

      {/* Отражения башен и высоток */}
      <g className="hero-reflections">
        {REFLECTION_SHAPES.map((shape) => (
          <path
            key={shape.id}
            className={
              shape.minor
                ? "hero-refl-shape hero-refl-shape--minor"
                : "hero-refl-shape"
            }
            d={shape.d}
            fill="url(#hero-refl)"
          />
        ))}
        {WARM_BANDS.map((band) => (
          <rect
            key={band.id}
            className={
              band.extra
                ? "hero-warm-band hero-warm-extra"
                : "hero-warm-band"
            }
            x={round2(band.x - band.w / 2)}
            y={WATER_TOP}
            width={band.w}
            height={band.h}
            fill="url(#hero-refl-warm)"
          />
        ))}
        {/* Неоновые отблески в воде */}
        <g className="hero-neon">
          <rect x="47" y={WATER_TOP} width="14" height="58" fill="url(#hero-refl-cyan)" />
          <rect x="322" y={WATER_TOP} width="9" height="42" fill="url(#hero-refl-mag)" />
        </g>
      </g>

      {/* Солнечная дорожка и блики на реке (дневная и золотая) */}
      <g className="hero-sunpath hero-sunpath--sunny">
        <path d="M 280 608 L 314 608 L 358 724 L 236 724 Z" fill="url(#hero-sunpath)" />
        <g className="hero-sparkles">
          <ellipse className="hero-spark" cx="299" cy="619" rx="14" ry="1.6" opacity="0.85" />
          <ellipse className="hero-spark" cx="300" cy="633" rx="18" ry="1.8" opacity="0.75" />
          <ellipse className="hero-spark" cx="301" cy="649" rx="22" ry="2" opacity="0.65" />
          <ellipse className="hero-spark" cx="302" cy="668" rx="28" ry="2.2" opacity="0.55" />
          <ellipse className="hero-spark" cx="303" cy="690" rx="34" ry="2.4" opacity="0.45" />
        </g>
      </g>
      <g className="hero-sunpath hero-sunpath--golden">
        <path d="M 232 608 L 266 608 L 310 724 L 190 724 Z" fill="url(#hero-sunpath)" />
        <g className="hero-sparkles">
          <ellipse className="hero-spark" cx="251" cy="619" rx="14" ry="1.6" opacity="0.85" />
          <ellipse className="hero-spark" cx="252" cy="633" rx="18" ry="1.8" opacity="0.75" />
          <ellipse className="hero-spark" cx="253" cy="649" rx="22" ry="2" opacity="0.65" />
          <ellipse className="hero-spark" cx="254" cy="668" rx="28" ry="2.2" opacity="0.55" />
          <ellipse className="hero-spark" cx="255" cy="690" rx="34" ry="2.4" opacity="0.45" />
        </g>
      </g>

      {/* Мост и фонари на мосту */}
      <rect x="0" y="646" width={W} height="2" className="hero-bridge" />
      <rect x="0" y="644" width={W} height="1" className="hero-bridge" opacity="0.55" />
      <g className="hero-bridge-lamps">
        <circle className="hero-lamp-dot" cx="104" cy="645" r="1.7" />
        <circle className="hero-lamp-dot" cx="168" cy="645" r="1.7" />
        <circle className="hero-lamp-dot" cx="242" cy="645" r="1.7" />
        <circle className="hero-lamp-dot" cx="308" cy="645" r="1.7" />
      </g>

      {/* Горизонтальные блики/рябь на воде */}
      <g className="hero-water-lines">
        <rect x="24" y="664" width="58" height="1.4" className="hero-water-line" />
        <rect x="110" y="682" width="74" height="1.2" className="hero-water-line" />
        <rect x="208" y="702" width="86" height="1.4" className="hero-water-line" />
        <rect x="58" y="712" width="52" height="1.2" className="hero-water-line" />
        <rect x="288" y="658" width="48" height="1.2" className="hero-water-line" />
      </g>

      {/* Набережная/мокрый асфальт внизу */}
      <rect x="0" y={ROAD_TOP - 2} width={W} height="2" className="hero-quay-hi" />
      <rect x="0" y={ROAD_TOP} width={W} height={H - ROAD_TOP} fill="url(#hero-road)" />

      {/* Длинные тени, лужи, мокрые блики */}
      <g className="hero-shadows">
        <path d="M 188 724 L 238 724 L 122 844 L 44 844 Z" className="hero-shadow" />
        <path d="M 92 724 L 126 724 L 58 844 L 0 844 L 0 814 Z" className="hero-shadow" />
        <path d="M 246 724 L 330 724 L 390 786 L 390 844 L 328 844 Z" className="hero-shadow-light" />
      </g>
      <g className="hero-puddles">
        <ellipse cx="94" cy="782" rx="54" ry="6" className="hero-puddle" />
        <ellipse cx="92" cy="781" rx="30" ry="3" className="hero-puddle-warm" />
        <ellipse cx="300" cy="814" rx="58" ry="6" className="hero-puddle" />
        <ellipse cx="302" cy="813" rx="32" ry="3" className="hero-puddle-warm" />
        <rect x="34" y="752" width="122" height="3" className="hero-road-streak" />
        <rect x="214" y="786" width="140" height="2" className="hero-road-streak" />
        <rect x="62" y="818" width="92" height="2" className="hero-road-streak" />
        <rect x="0" y="768" width={W} height="1" className="hero-road-streak" opacity="0.5" />
      </g>

      {/* Фонарь на набережной */}
      <g className="hero-lamp">
        <rect x="343" y="552" width="1.6" height="174" className="hero-post" />
        <rect x="329" y="552" width="15" height="2" className="hero-post" />
        <ellipse cx="331" cy="557" rx="46" ry="28" fill="url(#hero-lampglow)" className="hero-lamp-cone" />
        <ellipse cx="331" cy="555" rx="7" ry="2.2" className="hero-lamp-dot" />
      </g>

      {/* Дождевые штрихи — только rain */}
      <g className="hero-rain">
        {RAIN_LINES.map((line, i) => (
          <line
            key={i}
            className="hero-rain-line"
            x1={line.x}
            y1={line.y}
            x2={line.x - line.len * 0.35}
            y2={line.y + line.len}
            opacity={line.o}
          />
        ))}
      </g>

      {/* Виньетка */}
      <rect width={W} height={H} fill="url(#hero-vig)" pointerEvents="none" />
    </svg>
  );
}

// Неиспользуемая ссылка на parks/river оставлена для трассировки данных:
// river — 9 сегментов Москвы-реки в локальных метрах, parks — 5 массивов.
export const HERO_DATA_STATS = {
  buildings: DATA.meta.buildingCount,
  towers: DATA.meta.towerCount,
  parks: DATA.parks.length,
  riverSegments: DATA.river.length,
  leftParks: CITIES_LEFT.leftParks,
  rightParks: CITIES_LEFT.rightParks,
};
