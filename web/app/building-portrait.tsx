// Изометрический портрет дома для отчёта: чистый SVG без растровых картинок.
//
// Геометрия — аксонометрия 2:1 (cos/sin = 2:1, наклон ~26.6°): видимые стены
// (левая светлее, правая темнее) и плоская крыша с парапетом, техобъёмом и
// антенной. Высота — по этажам (этаж = 3 м), но не больше 16 рядов окон:
// дальше — штриховка и подпись «N этажей». Ширина фасада — от пропорции
// 1:1.4 (высота : ширина), т.к. footprint в SelectedBuilding нет.
//
// Лаймовый контур идёт по внешнему силуэту и крыше, этажные линии — тонкие
// серые. Зажжённые окна — детерминированно от id/этажа/колонки
// (FNV-подобный хеш), а не Math.random: при статическом экспорте иначе
// будет hydration mismatch.
import type { Silhouette } from "./report-model";

const VIEW = 640;
const PAD = 26;
// Свободная зона под рисунок: сверху 40, снизу 560 (ниже — подпись).
const CONTENT_TOP = 40;
const CONTENT_BOTTOM = 560;
const FLOOR_H = 3;
const MAX_ROWS = 16;
// Высота : ширина фасада. Ширина = H / RATIO.
const RATIO = 1.4;

const LIME = "#C0FE04";
const FLOOR_LINE = "#2B2B2B";
const MUTED = "#8A8A8A";
const WARM_A = "#D9A86C";
const WARM_B = "#E8C07C";
const DARK_WIN = "#232323";
const WIN_FRAME = "#3A3A3A";
const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";

type Pt = [number, number];

/** Детерминированное число 0..1 от трёх целых — только для выбора окон. */
function hash01(a: number, b: number, c: number): number {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ ((v >>> 16) & 0xffff), 0x01000193);
  };
  mix(a);
  mix(b);
  mix(c);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function pointsAttr(points: Pt[]): string {
  return points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function floorsWord(n: number): string {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return "этаж";
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return "этажа";
  return "этажей";
}

export type BuildingPortraitProps = {
  /** id дома — только для детерминированных окон и уникальных svg-id. */
  id: number;
  floors: number;
  meters: number;
  heightSource: Silhouette["heightSource"];
  year?: number | null;
  /** Адрес из данных — подпись внутри рисунка. */
  address?: string | null;
};

export default function BuildingPortrait({
  id,
  floors,
  meters,
  heightSource,
  year,
  address,
}: BuildingPortraitProps) {
  const safeFloors = Number.isFinite(floors) && floors > 0 ? Math.round(floors) : 3;
  const rows = Math.min(safeFloors, MAX_ROWS);
  const overflow = safeFloors > MAX_ROWS;
  const unknown = heightSource === "fallback" || !(meters > 0);

  // Мир: x — вдоль широкого фасада (0..W), y — вглубь (0..D), z — вверх.
  const H = rows * FLOOR_H;
  const W = H / RATIO;
  const D = W * 0.72;
  // Парапет плоской крыши: тонкий бортик по периметру.
  const parapetH = 0.55;
  const parapetT = clamp(W * 0.035, 0.2, 0.65);
  const Hr = H + parapetH;

  // Техобъём на крыше ~1/3 ширины, высотой в полэтажа; антенна ~40 px.
  const tech = {
    x0: W * 0.52,
    x1: W * 0.86,
    y0: D * 0.35,
    y1: D * 0.68,
    h: FLOOR_H * 0.5,
  };

  // Соседние объёмы: серые боксы слева и справа, слегка за домом.
  const neighbours = [
    {
      x0: -W * 0.5,
      x1: -W * 0.14,
      y0: D * 0.9,
      y1: D * 1.2,
      h: H * 0.4,
    },
    {
      x0: W * 1.42,
      x1: W * 1.8,
      y0: D * 0.15,
      y1: D * 0.56,
      h: H * 0.3,
    },
  ];

  const uid = `bp${Math.abs(Math.trunc(id)) || 0}`;

  // Сырая аксонометрия 2:1 — для расчёта границ и масштаба.
  const raw = (x: number, y: number, z: number): Pt => [
    x - y,
    -0.5 * (x + y) - z,
  ];

  const pts: Pt[] = [];
  const addRaw = (x: number, y: number, z: number) => pts.push(raw(x, y, z));
  for (const z of [0, Hr]) {
    addRaw(0, 0, z);
    addRaw(W, 0, z);
    addRaw(W, D, z);
    addRaw(0, D, z);
  }
  for (const box of neighbours) {
    for (const z of [0, box.h]) {
      addRaw(box.x0, box.y0, z);
      addRaw(box.x1, box.y0, z);
      addRaw(box.x1, box.y1, z);
      addRaw(box.x0, box.y1, z);
    }
  }
  for (const z of [H, H + tech.h]) {
    addRaw(tech.x0, tech.y0, z);
    addRaw(tech.x1, tech.y0, z);
    addRaw(tech.x1, tech.y1, z);
    addRaw(tech.x0, tech.y1, z);
  }

  // Пунктирное кольцо на полу: эллипс ~1.34 полудиагонали footprint.
  const ringCxRaw = W / 2 - D / 2;
  const ringCyRaw = -0.5 * (W / 2 + D / 2);
  const ringRxRaw = 1.34 * ((W + D) / 2);
  const ringRyRaw = ringRxRaw * 0.5;
  pts.push(
    [ringCxRaw - ringRxRaw, ringCyRaw],
    [ringCxRaw + ringRxRaw, ringCyRaw],
    [ringCxRaw, ringCyRaw - ringRyRaw],
    [ringCxRaw, ringCyRaw + ringRyRaw],
  );

  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  const maxY = Math.max(...pts.map((p) => p[1]));
  const availW = VIEW - 2 * PAD;
  const availH = CONTENT_BOTTOM - CONTENT_TOP;

  // Первый проход — чтобы перевести «40 px антенны» и подпись в мировые единицы.
  const k0 =
    0.985 *
    Math.min(availW / Math.max(1e-3, maxX - minX), availH / Math.max(1e-3, maxY - minY));
  const antennaBaseRawY =
    -0.5 * ((tech.x0 + tech.x1) / 2 + (tech.y0 + tech.y1) / 2) - (H + tech.h);
  const antennaTopRawY = antennaBaseRawY - 40 / k0;
  const roofTopRawY = -0.5 * (W + D) - Hr;
  const labelTopRawY = roofTopRawY - 18 / k0;
  const topY = Math.min(minY, antennaTopRawY, overflow ? labelTopRawY : minY);

  const k =
    0.985 *
    Math.min(
      availW / Math.max(1e-3, maxX - minX),
      availH / Math.max(1e-3, maxY - topY),
    );
  const ox = (VIEW / 2 - 12) - k * ((minX + maxX) / 2);
  const oy = (CONTENT_TOP + CONTENT_BOTTOM) / 2 - k * ((topY + maxY) / 2);
  const proj = (x: number, y: number, z: number): Pt => [
    ox + k * (x - y),
    oy + k * (-0.5 * (x + y) - z),
  ];

  // Стены: левая (x = 0) светлее, правая (y = 0) темнее.
  const leftWall = pointsAttr([
    proj(0, 0, 0),
    proj(0, D, 0),
    proj(0, D, H),
    proj(0, 0, H),
  ]);
  const rightWall = pointsAttr([
    proj(0, 0, 0),
    proj(W, 0, 0),
    proj(W, 0, H),
    proj(0, 0, H),
  ]);

  // Плоская крыша + парапет.
  const roofSurface = pointsAttr([
    proj(0, 0, H),
    proj(W, 0, H),
    proj(W, D, H),
    proj(0, D, H),
  ]);
  const parapetFront = pointsAttr([
    proj(0, 0, H),
    proj(W, 0, H),
    proj(W, 0, Hr),
    proj(0, 0, Hr),
  ]);
  const parapetSide = pointsAttr([
    proj(0, 0, H),
    proj(0, D, H),
    proj(0, D, Hr),
    proj(0, 0, Hr),
  ]);
  const rimOuter = [
    proj(0, 0, Hr),
    proj(W, 0, Hr),
    proj(W, D, Hr),
    proj(0, D, Hr),
  ];
  const rimInner = [
    proj(parapetT, parapetT, Hr),
    proj(W - parapetT, parapetT, Hr),
    proj(W - parapetT, D - parapetT, Hr),
    proj(parapetT, D - parapetT, Hr),
  ];
  const rimPath = `M${rimOuter
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z M${rimInner
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;

  // Техобъём на крыше.
  const techFront = pointsAttr([
    proj(tech.x0, tech.y0, H),
    proj(tech.x1, tech.y0, H),
    proj(tech.x1, tech.y0, H + tech.h),
    proj(tech.x0, tech.y0, H + tech.h),
  ]);
  const techSide = pointsAttr([
    proj(tech.x0, tech.y0, H),
    proj(tech.x0, tech.y1, H),
    proj(tech.x0, tech.y1, H + tech.h),
    proj(tech.x0, tech.y0, H + tech.h),
  ]);
  const techTop = pointsAttr([
    proj(tech.x0, tech.y0, H + tech.h),
    proj(tech.x1, tech.y0, H + tech.h),
    proj(tech.x1, tech.y1, H + tech.h),
    proj(tech.x0, tech.y1, H + tech.h),
  ]);
  const techOutline = [
    proj(tech.x0, tech.y0, H + tech.h),
    proj(tech.x1, tech.y0, H + tech.h),
    proj(tech.x1, tech.y1, H + tech.h),
    proj(tech.x0, tech.y1, H + tech.h),
  ];
  const techOutlinePath = `M${[
    ...techOutline,
    techOutline[0],
  ]
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")} M${proj(tech.x0, tech.y0, H + tech.h)
    .map((v) => v.toFixed(2))
    .join(" ")}L${proj(tech.x0, tech.y0, Hr)
    .map((v) => v.toFixed(2))
    .join(" ")} M${proj(tech.x1, tech.y0, H + tech.h)
    .map((v) => v.toFixed(2))
    .join(" ")}L${proj(tech.x1, tech.y0, Hr)
    .map((v) => v.toFixed(2))
    .join(" ")}`;

  // Антенна: от центра техобъёма вверх на 40 px + точка на конце.
  const antennaBase = proj(
    (tech.x0 + tech.x1) / 2,
    (tech.y0 + tech.y1) / 2,
    H + tech.h,
  );
  const antennaTop: Pt = [antennaBase[0], antennaBase[1] - 40];

  // Окна: ряды = этажи (при overflow верхний ряд уходит под штриховку).
  const winRows = overflow ? rows - 1 : rows;
  const facadeCols = clamp(Math.round(W / 2.9), 5, 7);
  const sideCols = clamp(Math.round(D / 3.2), 3, 4);
  const facadeMargin = W * 0.055;
  const facadeInner = W - facadeMargin * 2;
  const facadeSlot = facadeInner / facadeCols;
  const sideMargin = D * 0.1;
  const sideInner = D - sideMargin * 2;
  const sideSlot = sideInner / sideCols;

  const facadeWindows: { d: string; fill: string }[] = [];
  const sideWindows: { d: string; fill: string }[] = [];
  const winZ0 = FLOOR_H * 0.19;
  const winZ1 = FLOOR_H * 0.81;

  for (let f = 0; f < winRows; f++) {
    for (let c = 0; c < facadeCols; c++) {
      const winW = facadeSlot * 0.28;
      const x0 = facadeMargin + c * facadeSlot + (facadeSlot - winW) / 2;
      const z0 = f * FLOOR_H + winZ0;
      const z1 = f * FLOOR_H + winZ1;
      const lit = hash01(id, f * 10 + c, 2) < 0.43;
      const tone = hash01(id, f * 10 + c, 3);
      facadeWindows.push({
        d: pointsAttr([
          proj(x0, 0, z0),
          proj(x0 + winW, 0, z0),
          proj(x0 + winW, 0, z1),
          proj(x0, 0, z1),
        ]),
        fill: lit ? (tone > 0.5 ? WARM_B : WARM_A) : DARK_WIN,
      });
    }
    for (let c = 0; c < sideCols; c++) {
      const winD = sideSlot * 0.28;
      const y0 = sideMargin + c * sideSlot + (sideSlot - winD) / 2;
      const z0 = f * FLOOR_H + winZ0;
      const z1 = f * FLOOR_H + winZ1;
      const lit = hash01(id, f * 10 + c, 12) < 0.43;
      const tone = hash01(id, f * 10 + c, 13);
      sideWindows.push({
        d: pointsAttr([
          proj(0, y0, z0),
          proj(0, y0 + winD, z0),
          proj(0, y0 + winD, z1),
          proj(0, y0, z1),
        ]),
        fill: lit ? (tone > 0.5 ? WARM_B : WARM_A) : DARK_WIN,
      });
    }
  }

  // Этажные линии — тонкие серые, по обеим стенам.
  const floorLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let f = 1; f <= rows; f++) {
    const p1 = proj(0, 0, f * FLOOR_H);
    const p2 = proj(W, 0, f * FLOOR_H);
    const p3 = proj(0, D, f * FLOOR_H);
    floorLines.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] });
    floorLines.push({ x1: p1[0], y1: p1[1], x2: p3[0], y2: p3[1] });
  }

  // Штриховка верхнего ряда при overflow.
  const hatchRight = pointsAttr([
    proj(0, 0, H - FLOOR_H),
    proj(W, 0, H - FLOOR_H),
    proj(W, 0, H),
    proj(0, 0, H),
  ]);
  const hatchLeft = pointsAttr([
    proj(0, 0, H - FLOOR_H),
    proj(0, D, H - FLOOR_H),
    proj(0, D, H),
    proj(0, 0, H),
  ]);

  // Соседи: три видимые грани у каждого.
  const neighbourBoxes = neighbours.map((box) => ({
    left: pointsAttr([
      proj(box.x0, box.y0, 0),
      proj(box.x0, box.y1, 0),
      proj(box.x0, box.y1, box.h),
      proj(box.x0, box.y0, box.h),
    ]),
    front: pointsAttr([
      proj(box.x0, box.y0, 0),
      proj(box.x1, box.y0, 0),
      proj(box.x1, box.y0, box.h),
      proj(box.x0, box.y0, box.h),
    ]),
    top: pointsAttr([
      proj(box.x0, box.y0, box.h),
      proj(box.x1, box.y0, box.h),
      proj(box.x1, box.y1, box.h),
      proj(box.x0, box.y1, box.h),
    ]),
  }));

  // Лаймовый контур силуэта целиком.
  const silhouette = [
    proj(0, D, 0),
    proj(0, 0, 0),
    proj(W, 0, 0),
    proj(W, 0, Hr),
    proj(W, D, Hr),
    proj(0, D, Hr),
  ];
  const silhouettePath = `M${silhouette
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;
  // Верхняя кромка крыши — все четыре ребра, включая передние.
  const rimTopPath = `M${rimOuter
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;
  const ribNear = [proj(0, 0, 0), proj(0, 0, Hr)];

  const ringCenter = proj(W / 2, D / 2, 0);
  const ringRx = ringRxRaw * k;
  const ringRy = ringRyRaw * k;

  const labelPt = proj(W, D, Hr);

  const addr = (address ?? "").trim() || "адрес не указан";
  const addrShort = addr.length > 62 ? `${addr.slice(0, 61).trimEnd()}…` : addr;
  const meta = `${safeFloors} ${floorsWord(safeFloors)} · ${
    year === null || year === undefined ? "год не указан" : year
  }`;
  const ariaLabel = `${addrShort}, изометрический портрет: ${safeFloors} ${floorsWord(
    safeFloors,
  )}, ${Math.round(meters)} м${
    unknown ? ", высота оценочная" : ""
  }`;

  return (
    <div
      className="relative w-full overflow-hidden border bg-[#0A0A0A] min-h-[300px] md:min-h-[520px]"
      style={{ borderColor: "#262626" }}
    >
      {/* Угловые засечки — как на техническом чертеже. */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 h-[6px] w-[6px] border-l border-t"
        style={{ borderColor: "#404040" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-0 top-0 h-[6px] w-[6px] border-r border-t"
        style={{ borderColor: "#404040" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-[6px] w-[6px] border-b border-l"
        style={{ borderColor: "#404040" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-0 right-0 h-[6px] w-[6px] border-b border-r"
        style={{ borderColor: "#404040" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute left-[9px] top-[7px] text-[9px] uppercase"
        style={{ color: LIME, opacity: 0.7, fontFamily: MONO, letterSpacing: "0.18em" }}
      >
        Объект / 01
      </span>

      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        role="img"
        aria-label={ariaLabel}
        className="block h-auto w-full"
      >
        <defs>
          <linearGradient id={`${uid}-left`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#242424" />
            <stop offset="1" stopColor="#171717" />
          </linearGradient>
          <linearGradient id={`${uid}-right`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1A1A1A" />
            <stop offset="1" stopColor="#101010" />
          </linearGradient>
          <linearGradient id={`${uid}-roof`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#262626" />
            <stop offset="1" stopColor="#1C1C1C" />
          </linearGradient>
          <linearGradient id={`${uid}-parapet`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#242424" />
            <stop offset="1" stopColor="#1A1A1A" />
          </linearGradient>
          <radialGradient id={`${uid}-ring`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={LIME} stopOpacity="0.1" />
            <stop offset="1" stopColor={LIME} stopOpacity="0" />
          </radialGradient>
          <pattern
            id={`${uid}-hatch`}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="7" stroke="#3D3D3D" strokeWidth="1.2" />
          </pattern>
          <filter id={`${uid}-glow`} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="3.2"
              floodColor={LIME}
              floodOpacity="0.42"
            />
          </filter>
        </defs>

        <rect width={VIEW} height={VIEW} fill="#0A0A0A" />

        {/* Пол: слабая подсветка под кольцом. */}
        <ellipse
          cx={ringCenter[0]}
          cy={ringCenter[1]}
          rx={ringRx}
          ry={ringRy}
          fill={`url(#${uid}-ring)`}
        />

        {/* Соседняя застройка — без лайма, за домом. */}
        {neighbourBoxes.map((box, i) => (
          <g key={`nb-${i}`}>
            <polygon
              points={box.front}
              fill={i === 0 ? "#151515" : "#191919"}
              stroke="#242424"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={box.left}
              fill={i === 0 ? "#111111" : "#151515"}
              stroke="#242424"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={box.top}
              fill={i === 0 ? "#1A1A1A" : "#1E1E1E"}
              stroke="#242424"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}

        {/* Пунктирное кольцо — поверх соседей, но под домом. */}
        <ellipse
          cx={ringCenter[0]}
          cy={ringCenter[1]}
          rx={ringRx}
          ry={ringRy}
          fill="none"
          stroke={LIME}
          strokeOpacity="0.75"
          strokeWidth="1.5"
          strokeDasharray="10 8"
          vectorEffect="non-scaling-stroke"
        />

        {/* Стены */}
        <polygon points={leftWall} fill={`url(#${uid}-left)`} />
        <polygon points={rightWall} fill={`url(#${uid}-right)`} />

        {/* Этажные линии — серые, не лайм. */}
        {floorLines.map((line, i) => (
          <line
            key={`fl-${i}`}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke={FLOOR_LINE}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* Окна */}
        {facadeWindows.map((win, i) => (
          <polygon
            key={`fw-${i}`}
            points={win.d}
            fill={win.fill}
            stroke={WIN_FRAME}
            strokeWidth="0.8"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {sideWindows.map((win, i) => (
          <polygon
            key={`sw-${i}`}
            points={win.d}
            fill={win.fill}
            stroke={WIN_FRAME}
            strokeWidth="0.8"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* Штриховка верхнего ряда вместо окон. */}
        {overflow && (
          <>
            <polygon points={hatchRight} fill={`url(#${uid}-hatch)`} opacity="0.85" />
            <polygon points={hatchLeft} fill={`url(#${uid}-hatch)`} opacity="0.7" />
          </>
        )}

        {/* Крыша */}
        <polygon points={roofSurface} fill={`url(#${uid}-roof)`} />
        <polygon points={techFront} fill="#272727" />
        <polygon points={techSide} fill="#1E1E1E" />
        <polygon points={techTop} fill="#2C2C2C" />
        <polygon points={parapetFront} fill={`url(#${uid}-parapet)`} />
        <polygon points={parapetSide} fill="#1B1B1B" />
        <path
          d={rimPath}
          fill="#202020"
          fillRule="evenodd"
          stroke="none"
        />
        <path
          d={`M${rimInner
            .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
            .join("L")}Z`}
          fill="none"
          stroke="#3A3A3A"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />

        {/* Лаймовый контур: силуэт, рёбра, крыша, техобъём, антенна. */}
        <g filter={`url(#${uid}-glow)`}>
          <path
            d={silhouettePath}
            fill="none"
            stroke={LIME}
            strokeWidth="2.2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={ribNear[0][0]}
            y1={ribNear[0][1]}
            x2={ribNear[1][0]}
            y2={ribNear[1][1]}
            stroke={LIME}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={rimTopPath}
            fill="none"
            stroke={LIME}
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={techOutlinePath}
            fill="none"
            stroke={LIME}
            strokeWidth="1.4"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={antennaBase[0]}
            y1={antennaBase[1]}
            x2={antennaTop[0]}
            y2={antennaTop[1]}
            stroke={LIME}
            strokeWidth="1.2"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx={antennaTop[0]}
            cy={antennaTop[1]}
            r="2.2"
            fill={LIME}
          />
        </g>

        {/* Подпись переполнения этажей над крышей. */}
        {overflow && (
          <text
            x={labelPt[0]}
            y={labelPt[1] - 14}
            textAnchor="middle"
            fontFamily={MONO}
            fontSize="10.5"
            letterSpacing="0.06em"
            fill={LIME}
            fillOpacity="0.8"
          >
            {safeFloors} {floorsWord(safeFloors)}
          </text>
        )}

        {/* Подпись внизу слева: адрес, этажи, год. */}
        <text
          x="22"
          y="590"
          fontFamily={MONO}
          fontSize="11"
          letterSpacing="0.04em"
          fill={MUTED}
        >
          {addrShort}
        </text>
        <text
          x="22"
          y="611"
          fontFamily={MONO}
          fontSize="9.5"
          letterSpacing="0.08em"
          fill={MUTED}
          fillOpacity="0.85"
        >
          {meta}
        </text>

        {/* Честная оговорка, когда высоты/этажей нет — мелко, не в фокус. */}
        {unknown && (
          <text
            x={VIEW - 22}
            y="620"
            textAnchor="end"
            fontFamily={MONO}
            fontSize="8.5"
            letterSpacing="0.04em"
            fill="#6B6B6B"
          >
            схематичный портрет, высота оценочная
          </text>
        )}
      </svg>
    </div>
  );
}
