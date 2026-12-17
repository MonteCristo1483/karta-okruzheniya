// /world M2a2: детерминированные текстуры окон башен для fill-extrusion-pattern.
// Генерация — чистые функции над Uint8ClampedArray (без DOM), поэтому раскладка,
// seed и пиксели тестируются в node. В world-map.tsx результат уходит в
// map.addImage как { width, height, data } (формат ImageData).
//
// Ограничение MapLibre: fill-extrusion-pattern игнорирует fill-extrusion-color
// и feature-state. Поэтому базовый цвет фасада запекается в текстуру, а выбор
// дома передаётся явным сравнением id с selectedId в выражении pattern.

export type WorldFacadeLod = "far" | "near";
export type WorldFacadeBand = "mid" | "high" | "tall";
export type WorldFacadeVariant = "normal" | "selected";

export const WORLD_FACADE_NEAR_ZOOM = 15.6;
export const WORLD_FACADE_MIN_HEIGHT = 120;
export const WORLD_FACADE_BAND_HIGH_HEIGHT = 260;
export const WORLD_FACADE_BAND_TALL_HEIGHT = 420;

export const WORLD_FACADE_LODS: readonly WorldFacadeLod[] = ["far", "near"];
export const WORLD_FACADE_BANDS: readonly WorldFacadeBand[] = [
  "mid",
  "high",
  "tall",
];

// Базовые цвета согласованы со стопами buildingColor в world-map.tsx.
export const WORLD_FACADE_BASE: Record<WorldFacadeBand, string> = {
  mid: "#16263f",
  high: "#203655",
  tall: "#2d486c",
};
// Выбранный дом: отдельная серая база (как selected в buildingColor).
export const WORLD_FACADE_SELECTED_BASE = "#3a4046";

// Тёплые янтарные окна (#ffc978…#ffd79a), как в map.tsx.
const AMBER = ["#ffc978", "#ffce82", "#ffd38e", "#ffd79a"] as const;

export type WorldFacadeImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type WorldFacadeImageSpec = {
  name: string;
  lod: WorldFacadeLod;
  variant: WorldFacadeVariant;
  band: WorldFacadeBand | null;
  size: number;
  pixelRatio: number;
};

export type WorldFacadeCell = {
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  lit: boolean;
  tone: number;
  intensity: number;
};

export function worldFacadeLodForZoom(zoom: number): WorldFacadeLod {
  return zoom < WORLD_FACADE_NEAR_ZOOM ? "far" : "near";
}

export function worldFacadeBandForHeight(height: number): WorldFacadeBand {
  if (height < WORLD_FACADE_BAND_HIGH_HEIGHT) return "mid";
  if (height < WORLD_FACADE_BAND_TALL_HEIGHT) return "high";
  return "tall";
}

export function worldFacadeImageName(
  lod: WorldFacadeLod,
  variant: WorldFacadeVariant,
  band: WorldFacadeBand | null,
): string {
  if (variant === "selected") return `world-facade-selected-${lod}`;
  return `world-facade-${band ?? "mid"}-${lod}`;
}

export function worldFacadeTextureSize(
  lod: WorldFacadeLod,
  mobile: boolean,
): number {
  if (lod === "far") return 128;
  return mobile ? 192 : 256;
}

export function worldFacadePixelRatio(mobile: boolean): number {
  return mobile ? 1 : 1.25;
}

// 8 картинок: 3 высотных бенда × 2 LOD + выбранный дом × 2 LOD.
export function worldFacadeImageSpecs(mobile: boolean): WorldFacadeImageSpec[] {
  const specs: WorldFacadeImageSpec[] = [];
  for (const lod of WORLD_FACADE_LODS) {
    for (const band of WORLD_FACADE_BANDS) {
      specs.push({
        name: worldFacadeImageName(lod, "normal", band),
        lod,
        variant: "normal",
        band,
        size: worldFacadeTextureSize(lod, mobile),
        pixelRatio: worldFacadePixelRatio(mobile),
      });
    }
    specs.push({
      name: worldFacadeImageName(lod, "selected", null),
      lod,
      variant: "selected",
      band: null,
      size: worldFacadeTextureSize(lod, mobile),
      pixelRatio: worldFacadePixelRatio(mobile),
    });
  }
  return specs;
}

export function worldFacadeSeed(
  lod: WorldFacadeLod,
  variant: WorldFacadeVariant,
  band: WorldFacadeBand | null,
): number {
  const key =
    variant === "selected"
      ? `selected|${lod}`
      : `normal|${band ?? "mid"}|${lod}`;
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * Math.min(1, Math.max(0, t)));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fillRect(
  data: Uint8ClampedArray,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
): void {
  const x0 = clamp(Math.round(x), 0, size);
  const y0 = clamp(Math.round(y), 0, size);
  const x1 = clamp(Math.round(x + w), 0, size);
  const y1 = clamp(Math.round(y + h), 0, size);
  for (let py = y0; py < y1; py++) {
    let offset = (py * size + x0) * 4;
    for (let px = x0; px < x1; px++) {
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = 255;
      offset += 4;
    }
  }
}

// Раскладка окон детерминирована (seed из lod/variant/band):
// — кластеры 2–3 окон: колонки сгруппированы в «квартиры», у группы свой
//   сдвиг вероятности;
// — часть этажей целиком тёмная;
// — плотность горящих ~30–40% у обычных башен (не LED-сетка) и выше у selected.
export function worldFacadeCells(
  lod: WorldFacadeLod,
  variant: WorldFacadeVariant,
  band: WorldFacadeBand | null,
  size: number,
): WorldFacadeCell[] {
  const selected = variant === "selected";
  const far = lod === "far";
  const rnd = makeRng(worldFacadeSeed(lod, variant, band));

  const cols = far ? 7 : size >= 256 ? 13 : 10;
  const rows = far ? 8 : size >= 256 ? 11 : 9;
  const cellW = size / cols;
  const cellH = size / rows;
  const winW = clamp(Math.round(cellW * (far ? 0.34 : 0.3)), 4, 9);
  const winH = clamp(Math.round(cellH * (far ? 0.42 : 0.44)), 5, 12);

  // Тёмные этажи: у обычных 1..~30% рядов, у выбранного — почти все горят.
  const rowDark = Array.from(
    { length: rows },
    () => (!selected && rnd() < 0.32),
  );
  if (!selected) {
    const darkRows = rowDark
      .map((dark, index) => (dark ? index : -1))
      .filter((index) => index >= 0);
    const maxDark = Math.max(1, Math.floor(rows * 0.3));
    for (let i = maxDark; i < darkRows.length; i++) {
      rowDark[darkRows[i]] = false;
    }
    if (darkRows.length === 0) {
      rowDark[Math.floor(rnd() * rows)] = true;
    }
  }

  // Группы колонок 2–3 = кластеры окон.
  const groupOfCol: number[] = [];
  let groupCount = 0;
  let groupLeft = 0;
  for (let c = 0; c < cols; c++) {
    if (groupLeft <= 0) {
      groupLeft = 2 + Math.floor(rnd() * 2);
      groupCount++;
    }
    groupOfCol[c] = groupCount - 1;
    groupLeft--;
  }

  type Draft = WorldFacadeCell & { score: number };
  const drafts: Draft[] = [];

  for (let r = 0; r < rows; r++) {
    const groupBoosts = Array.from({ length: groupCount }, () => {
      const g = rnd();
      return g < 0.34 ? 0.34 : g < 0.68 ? 0.1 : -0.16;
    });
    const rowBoost = rowDark[r]
      ? -10
      : (rnd() - 0.5) * 0.18;
    for (let c = 0; c < cols; c++) {
      const jitterX = Math.round((rnd() - 0.5) * 2);
      const jitterY = Math.round((rnd() - 0.5) * 2);
      const baseX = c * cellW + (cellW - winW) / 2 + jitterX;
      const baseY = r * cellH + (cellH - winH) / 2 + jitterY;
      const x = clamp(Math.round(baseX), 1, Math.max(1, size - winW - 1));
      const y = clamp(Math.round(baseY), 1, Math.max(1, size - winH - 1));
      const score =
        rnd() + groupBoosts[groupOfCol[c]] + rowBoost + (rnd() < 0.04 ? -0.5 : 0);
      drafts.push({
        row: r,
        col: c,
        x,
        y,
        w: winW,
        h: winH,
        lit: false,
        tone: Math.floor(rnd() * AMBER.length),
        intensity: 0,
        score,
      });
    }
  }

  const litRatio = selected ? (far ? 0.52 : 0.56) : far ? 0.34 : 0.38;
  const litCount = Math.max(
    1,
    Math.min(drafts.length, Math.round(drafts.length * litRatio)),
  );
  const ranked = drafts
    .map((draft, index) => ({ draft, index }))
    .sort((a, b) => b.draft.score - a.draft.score || a.index - b.index);
  const litSet = new Set<number>();
  for (let i = 0; i < litCount; i++) litSet.add(ranked[i].index);

  let minLit = Infinity;
  let maxLit = -Infinity;
  for (const item of ranked.slice(0, litCount)) {
    minLit = Math.min(minLit, item.draft.score);
    maxLit = Math.max(maxLit, item.draft.score);
  }
  const span = Math.max(0.001, maxLit - minLit);

  return drafts.map((draft, index) => {
    const lit = litSet.has(index);
    const intensity = lit
      ? clamp((draft.score - minLit) / span, 0, 1)
      : 0;
    return {
      row: draft.row,
      col: draft.col,
      x: draft.x,
      y: draft.y,
      w: draft.w,
      h: draft.h,
      lit,
      tone: draft.tone,
      intensity,
    };
  });
}

export function worldFacadeImage(
  lod: WorldFacadeLod,
  variant: WorldFacadeVariant,
  band: WorldFacadeBand | null,
  size: number,
): WorldFacadeImage {
  const baseHex =
    variant === "selected"
      ? WORLD_FACADE_SELECTED_BASE
      : WORLD_FACADE_BASE[band ?? "mid"];
  const [br, bg, bb] = parseHex(baseHex);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = br;
    data[i * 4 + 1] = bg;
    data[i * 4 + 2] = bb;
    data[i * 4 + 3] = 255;
  }

  const cells = worldFacadeCells(lod, variant, band, size);
  const selected = variant === "selected";
  for (const cell of cells) {
    if (!cell.lit) continue;
    const [ar, ag, ab] = parseHex(AMBER[cell.tone % AMBER.length]);
    const t =
      (selected ? 0.64 : 0.52) +
      cell.intensity * (selected ? 0.32 : 0.4);
    fillRect(
      data,
      size,
      cell.x,
      cell.y,
      cell.w,
      cell.h,
      mixChannel(br, ar, t),
      mixChannel(bg, ag, t),
      mixChannel(bb, ab, t),
    );
    // На near и у выбранного — светлая верхняя кромка окна (мягкий блик).
    if ((lod === "near" || selected) && cell.intensity > 0.35) {
      const [hr, hg, hb] = parseHex("#ffd79a");
      const t2 = Math.min(0.98, t + 0.12);
      fillRect(
        data,
        size,
        cell.x,
        cell.y,
        cell.w,
        Math.max(1, Math.round(cell.h * 0.14)),
        mixChannel(br, hr, t2),
        mixChannel(bg, hg, t2),
        mixChannel(bb, hb, t2),
      );
    }
  }

  return { width: size, height: size, data };
}

// Выражение fill-extrusion-pattern: step по height для бендов + явная
// selected-ветка (feature-state в pattern не работает).
export function worldFacadePatternExpr(
  lod: WorldFacadeLod,
  selectedId: number | null,
): unknown {
  const bandStep = [
    "step",
    ["coalesce", ["get", "height"], 0],
    worldFacadeImageName(lod, "normal", "mid"),
    WORLD_FACADE_BAND_HIGH_HEIGHT,
    worldFacadeImageName(lod, "normal", "high"),
    WORLD_FACADE_BAND_TALL_HEIGHT,
    worldFacadeImageName(lod, "normal", "tall"),
  ];
  if (selectedId === null) return bandStep;
  return [
    "case",
    ["==", ["coalesce", ["to-number", ["get", "id"]], ["id"]], selectedId],
    worldFacadeImageName(lod, "selected", null),
    bandStep,
  ];
}
