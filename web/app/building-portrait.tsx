// Изометрический портрет дома для отчёта: чистый SVG без растровых картинок.
//
// Проекция — аксонометрия 2:1 (наклон ~26.6°, cos/sin = 2:1), две видимые
// стены (фасад + бок), плоская крыша с парапетом (двойной контур по верху
// стен + внутренняя линия). Высота стен — по этажам (этаж = 3 м), но не
// больше 16 рядов окон: дальше — штриховка и подпись «N этажей».
// Ширина фасада — от стабильной пропорции 1:1.4 (высота : ширина), т.к.
// footprint в SelectedBuilding нет.
//
// Зажжённые окна — детерминированно от id/этажа/колонки (FNV-подобный хеш),
// а не Math.random: при статическом экспорте иначе hydration mismatch.
import type { Silhouette } from "./report-model";

const VIEW = 640;
const PAD = 26;
const FLOOR_H = 3;
const MAX_ROWS = 16;
// Высота : ширина фасада. Ширина = H / RATIO.
const RATIO = 1.4;

const LIME = "#C0FE04";
const LINE = "#2A2A2A";
const MUTED = "#8A8A8A";
const WARM_A = "#D9A86C";
const WARM_B = "#F0C98A";
const DARK_WIN = "#0D0D0D";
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

export type BuildingPortraitProps = {
  /** id дома — только для детерминированных окон и уникальных svg-id. */
  id: number;
  floors: number;
  meters: number;
  heightSource: Silhouette["heightSource"];
  year?: number | null;
};

export default function BuildingPortrait({
  id,
  floors,
  meters,
  heightSource,
}: BuildingPortraitProps) {
  const safeFloors = Number.isFinite(floors) && floors > 0 ? Math.round(floors) : 3;
  const rows = Math.min(safeFloors, MAX_ROWS);
  const overflow = safeFloors > MAX_ROWS;
  const unknown = heightSource === "fallback" || !(meters > 0);

  // Мир: x — вдоль фасада (0..W), y — вглубь (0..D), z — вверх.
  const H = rows * FLOOR_H;
  const W = H / RATIO;
  const D = W * 0.74;
  // Парапет плоской крыши.
  const parapetH = Math.max(0.55, Math.min(1.15, W * 0.09));
  const parapetT = Math.max(0.2, Math.min(0.8, W * 0.04));
  const Ht = H + parapetH;

  // Сырая (неотмасштабированная) аксонометрия 2:1.
  const raw = (x: number, y: number, z: number): Pt => [
    x - y,
    -0.5 * (x + y) - z,
  ];
  const keyWorld: [number, number, number][] = [
    [0, 0, 0], // передний нижний
    [W, 0, 0], // правый нижний
    [W, 0, Ht], // правый верх парапета
    [W, D, Ht], // дальний правый верх
    [0, D, Ht], // дальний левый верх
    [0, D, 0], // дальний левый низ
  ];
  // Козырёк выступает вперёд (y < 0) — учитываем в границах.
  if (unknown) keyWorld.push([W, -0.55, 0]);
  const rawPts = keyWorld.map(([x, y, z]) => raw(x, y, z));
  const minX = Math.min(...rawPts.map((p) => p[0]));
  const maxX = Math.max(...rawPts.map((p) => p[0]));
  const minY = Math.min(...rawPts.map((p) => p[1]));
  const maxY = Math.max(...rawPts.map((p) => p[1]));
  const spanX = Math.max(1e-3, maxX - minX);
  const spanY = Math.max(1e-3, maxY - minY);

  // 0.97 — запас под ореол/тень на «полу».
  const k = 0.97 * Math.min((VIEW - 2 * PAD) / spanX, (VIEW - 2 * PAD) / spanY);
  const ox = VIEW / 2 - k * ((minX + maxX) / 2);
  const oy = 310 - k * ((minY + maxY) / 2);
  const proj = (x: number, y: number, z: number): Pt => [
    ox + k * (x - y),
    oy + k * (-0.5 * (x + y) - z),
  ];

  const uid = `bp${Math.abs(Math.trunc(id)) || 0}`;

  // Стены.
  const facade = pointsAttr([
    proj(0, 0, 0),
    proj(W, 0, 0),
    proj(W, 0, H),
    proj(0, 0, H),
  ]);
  const side = pointsAttr([
    proj(0, 0, 0),
    proj(0, D, 0),
    proj(0, D, H),
    proj(0, 0, H),
  ]);

  // Плоская крыша: поверхность на H, парапет до Ht.
  const roofBase = pointsAttr([
    proj(0, 0, H),
    proj(W, 0, H),
    proj(W, D, H),
    proj(0, D, H),
  ]);
  const parapetFront = pointsAttr([
    proj(0, 0, H),
    proj(W, 0, H),
    proj(W, 0, Ht),
    proj(0, 0, Ht),
  ]);
  const parapetSide = pointsAttr([
    proj(0, 0, H),
    proj(0, D, H),
    proj(0, D, Ht),
    proj(0, 0, Ht),
  ]);
  // Верхняя кромка парапета — рамка (внешний контур минус внутренний).
  const rimOuter = [
    proj(0, 0, Ht),
    proj(W, 0, Ht),
    proj(W, D, Ht),
    proj(0, D, Ht),
  ];
  const rimInner = [
    proj(parapetT, parapetT, Ht),
    proj(W - parapetT, parapetT, Ht),
    proj(W - parapetT, D - parapetT, Ht),
    proj(parapetT, D - parapetT, Ht),
  ];
  const rimPath = `M${rimOuter
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z M${rimInner
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;
  const rimInnerPath = `M${rimInner
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;

  // Контур силуэта — лайм (плоская крыша: правый и задний верхние рёбра).
  const outline = [
    proj(0, 0, 0),
    proj(W, 0, 0),
    proj(W, 0, Ht),
    proj(W, D, Ht),
    proj(0, D, Ht),
    proj(0, D, 0),
  ];
  const outlinePath = `M${outline
    .map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`)
    .join("L")}Z`;

  // Окна: ряды = этажи, но верхний ряд уходит под штриховку при overflow.
  const winRows = overflow ? rows - 1 : rows;
  const facadeCols = Math.max(2, Math.min(7, Math.round(W / 2.9)));
  const fMargin = W * 0.07;
  const fSlot = (W - fMargin * 2) / facadeCols;
  const sideCols = Math.max(1, Math.min(5, Math.round(D / 3.2)));
  const sMargin = D * 0.12;
  const sSlot = (D - sMargin * 2) / sideCols;

  const facadeWindows: { d: string; fill: string }[] = [];
  const sideWindows: { d: string; fill: string }[] = [];

  const doorCol = Math.min(
    facadeCols - 1,
    Math.floor(hash01(id, 91, 4) * facadeCols),
  );

  for (let f = 0; f < winRows; f++) {
    const ground = f === 0;
    const litChance = ground ? 0.64 : 0.42;
    // У фолбэк-дома витрины низкие (≤ 0.55 высоты этажа), чтобы первый этаж
    // не превращал силуэт в куб с огромными окнами.
    const gz0 = unknown ? 0.55 : 0.55;
    const gz1 = unknown ? FLOOR_H * 0.55 : 2.6;
    for (let c = 0; c < facadeCols; c++) {
      if (ground && c === doorCol) continue;
      const z0 = f * FLOOR_H + (ground ? gz0 : 0.9);
      const z1 = f * FLOOR_H + (ground ? gz1 : 2.4);
      const ww = fSlot * (ground ? 0.72 : 0.56);
      const x0 = fMargin + c * fSlot + (fSlot - ww) / 2;
      const x1 = x0 + ww;
      const lit = hash01(id, f * 10 + c, 2) < litChance;
      const tone = hash01(id, f * 10 + c, 3);
      facadeWindows.push({
        d: pointsAttr([
          proj(x0, 0, z0),
          proj(x1, 0, z0),
          proj(x1, 0, z1),
          proj(x0, 0, z1),
        ]),
        fill: lit ? (tone > 0.5 ? WARM_B : WARM_A) : DARK_WIN,
      });
    }
    for (let c = 0; c < sideCols; c++) {
      const z0 = f * FLOOR_H + (ground ? gz0 + 0.05 : 0.95);
      const z1 = f * FLOOR_H + (ground ? (unknown ? FLOOR_H * 0.52 : 2.5) : 2.3);
      const ww = sSlot * 0.56;
      const y0 = sMargin + c * sSlot + (sSlot - ww) / 2;
      const y1 = y0 + ww;
      const lit = hash01(id, f * 10 + c, 12) < litChance;
      const tone = hash01(id, f * 10 + c, 13);
      sideWindows.push({
        d: pointsAttr([
          proj(0, y0, z0),
          proj(0, y1, z0),
          proj(0, y1, z1),
          proj(0, y0, z1),
        ]),
        fill: lit ? (tone > 0.5 ? WARM_B : WARM_A) : DARK_WIN,
      });
    }
  }

  // Вход первого этажа на фасаде.
  const doorW = fSlot * 0.66;
  const doorX0 = fMargin + doorCol * fSlot + (fSlot - doorW) / 2;
  const doorX1 = doorX0 + doorW;
  const doorH = unknown ? 2.0 : 2.3;
  const door = pointsAttr([
    proj(doorX0, 0, 0),
    proj(doorX1, 0, 0),
    proj(doorX1, 0, doorH),
    proj(doorX0, 0, doorH),
  ]);

  // Фолбэк: цоколь-отступ снизу.
  const plinthH = unknown ? Math.min(0.5, FLOOR_H * 0.17) : 0;
  const plinthFacade = unknown
    ? pointsAttr([
        proj(0, 0, 0),
        proj(W, 0, 0),
        proj(W, 0, plinthH),
        proj(0, 0, plinthH),
      ])
    : "";
  const plinthSide = unknown
    ? pointsAttr([
        proj(0, 0, 0),
        proj(0, D, 0),
        proj(0, D, plinthH),
        proj(0, 0, plinthH),
      ])
    : "";

  // Фолбэк: козырёк над входом (выступает вперёд, y < 0).
  const canopyZ = Math.max(doorH + 0.1, 2.1);
  const canX0 = doorX0 - 0.18;
  const canX1 = doorX1 + 0.18;
  const canDepth = 0.55;
  const canopyTop = unknown
    ? pointsAttr([
        proj(canX0, 0, canopyZ),
        proj(canX1, 0, canopyZ),
        proj(canX1, -canDepth, canopyZ),
        proj(canX0, -canDepth, canopyZ),
      ])
    : "";
  const canopyEdge = unknown
    ? pointsAttr([
        proj(canX0, -canDepth, canopyZ),
        proj(canX1, -canDepth, canopyZ),
        proj(canX1, -canDepth, canopyZ - 0.12),
        proj(canX0, -canDepth, canopyZ - 0.12),
      ])
    : "";

  // Штриховка верхнего ряда при overflow.
  const hatchFacade = pointsAttr([
    proj(0, 0, H - FLOOR_H),
    proj(W, 0, H - FLOOR_H),
    proj(W, 0, H),
    proj(0, 0, H),
  ]);
  const hatchSide = pointsAttr([
    proj(0, 0, H - FLOOR_H),
    proj(0, D, H - FLOOR_H),
    proj(0, D, H),
    proj(0, 0, H),
  ]);

  // Ореол/тень на полу.
  const floorCenter = proj(W / 2, D / 2, 0);
  const glowRx = k * spanX * 0.5;
  const glowRy = k * spanX * 0.17;

  // Подпись overflow над крышей.
  const labelPt = proj(W / 2, D / 2, Ht);

  const ariaLabel = `Схематичный портрет дома, ${safeFloors} ${
    safeFloors === 1 ? "этаж" : safeFloors < 5 ? "этажа" : "этажей"
  }, ${Math.round(meters)} м`;

  return (
    <div className="flex min-h-[300px] w-full items-center justify-center md:aspect-square md:min-h-[560px] md:max-h-[calc(100dvh-8rem)]">
      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        role="img"
        aria-label={ariaLabel}
        className="h-auto w-full md:h-full md:w-full"
      >
        <defs>
          <linearGradient id={`${uid}-front`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1E1E1E" />
            <stop offset="1" stopColor="#121212" />
          </linearGradient>
          <linearGradient id={`${uid}-side`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#242424" />
            <stop offset="1" stopColor="#171717" />
          </linearGradient>
          <linearGradient id={`${uid}-roof`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#343434" />
            <stop offset="1" stopColor="#262626" />
          </linearGradient>
          <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#404040" />
            <stop offset="1" stopColor="#333333" />
          </linearGradient>
          <linearGradient id={`${uid}-parapet`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2C2C2C" />
            <stop offset="1" stopColor="#1F1F1F" />
          </linearGradient>
          <radialGradient id={`${uid}-glow`}>
            <stop offset="0" stopColor={LIME} stopOpacity="0.16" />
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
        </defs>

        {/* Ореол и тень на полу */}
        <ellipse
          cx={floorCenter[0]}
          cy={floorCenter[1] + glowRy * 0.35}
          rx={glowRx}
          ry={glowRy}
          fill={`url(#${uid}-glow)`}
        />
        <ellipse
          cx={floorCenter[0]}
          cy={floorCenter[1] + glowRy * 0.4}
          rx={glowRx * 0.78}
          ry={glowRy * 0.7}
          fill="none"
          stroke={LIME}
          strokeOpacity="0.16"
          strokeWidth="1"
        />

        {/* Стены */}
        <polygon points={facade} fill={`url(#${uid}-front)`} />
        <polygon points={side} fill={`url(#${uid}-side)`} />

        {/* Цоколь (фолбэк) */}
        {unknown && (
          <>
            <polygon points={plinthFacade} fill="#0F0F0F" />
            <polygon points={plinthSide} fill="#0B0B0B" />
            <line
              x1={proj(0, 0, plinthH)[0]}
              y1={proj(0, 0, plinthH)[1]}
              x2={proj(W, 0, plinthH)[0]}
              y2={proj(W, 0, plinthH)[1]}
              stroke="#3A3A3A"
              strokeWidth="1"
            />
            <line
              x1={proj(0, 0, plinthH)[0]}
              y1={proj(0, 0, plinthH)[1]}
              x2={proj(0, D, plinthH)[0]}
              y2={proj(0, D, plinthH)[1]}
              stroke="#3A3A3A"
              strokeWidth="1"
            />
          </>
        )}

        {/* Крыша: поверхность на H, парапет и его верхняя кромка */}
        <polygon points={roofBase} fill={`url(#${uid}-roof)`} />
        <polygon points={parapetFront} fill={`url(#${uid}-parapet)`} />
        <polygon points={parapetSide} fill={`url(#${uid}-parapet)`} />
        <path
          d={rimPath}
          fill={`url(#${uid}-rim)`}
          fillRule="evenodd"
          stroke="none"
        />
        <path
          d={rimInnerPath}
          fill="none"
          stroke="#4A4A4A"
          strokeWidth="1"
          strokeOpacity="0.8"
        />

        {/* Окна */}
        {facadeWindows.map((win, i) => (
          <polygon
            key={`fw-${i}`}
            points={win.d}
            fill={win.fill}
            stroke={win.fill === DARK_WIN ? LINE : "none"}
            strokeWidth="0.6"
          />
        ))}
        {sideWindows.map((win, i) => (
          <polygon
            key={`sw-${i}`}
            points={win.d}
            fill={win.fill}
            stroke={win.fill === DARK_WIN ? LINE : "none"}
            strokeWidth="0.6"
          />
        ))}

        {/* Вход первого этажа + козырёк (фолбэк) */}
        <polygon
          points={door}
          fill={WARM_A}
          fillOpacity="0.85"
          stroke={LIME}
          strokeOpacity="0.55"
          strokeWidth="1"
        />
        {unknown && (
          <>
            <polygon points={canopyTop} fill="#2C2C2C" stroke={LINE} strokeWidth="0.8" />
            <polygon points={canopyEdge} fill="#1A1A1A" />
          </>
        )}

        {/* Штриховка «дальше N этажей» */}
        {overflow && (
          <>
            <polygon points={hatchFacade} fill={`url(#${uid}-hatch)`} opacity="0.9" />
            <polygon points={hatchSide} fill={`url(#${uid}-hatch)`} opacity="0.75" />
          </>
        )}

        {/* Рёбра: передний угол, верх стен (двойной контур) */}
        <line
          x1={proj(0, 0, 0)[0]}
          y1={proj(0, 0, 0)[1]}
          x2={proj(0, 0, Ht)[0]}
          y2={proj(0, 0, Ht)[1]}
          stroke={LIME}
          strokeWidth="1.4"
          strokeOpacity="0.9"
        />
        <line
          x1={proj(0, 0, H)[0]}
          y1={proj(0, 0, H)[1]}
          x2={proj(W, 0, H)[0]}
          y2={proj(W, 0, H)[1]}
          stroke="#3A3A3A"
          strokeWidth="1"
        />
        <line
          x1={proj(0, 0, H)[0]}
          y1={proj(0, 0, H)[1]}
          x2={proj(0, D, H)[0]}
          y2={proj(0, D, H)[1]}
          stroke="#3A3A3A"
          strokeWidth="1"
        />

        {/* Лаймовый контур силуэта */}
        <path
          d={outlinePath}
          fill="none"
          stroke={LIME}
          strokeWidth="1.6"
          strokeLinejoin="miter"
        />

        {/* Подпись overflow */}
        {overflow && (
          <text
            x={labelPt[0]}
            y={labelPt[1] - 10}
            textAnchor="middle"
            fontFamily={MONO}
            fontSize="12"
            fill={LIME}
            fillOpacity="0.8"
          >
            {safeFloors} этажей
          </text>
        )}

        {/* Честная подпись, когда высоты/этажей нет */}
        {unknown && (
          <text
            x={VIEW / 2}
            y={VIEW - 12}
            textAnchor="middle"
            fontFamily={MONO}
            fontSize="11"
            fill={MUTED}
          >
            схематичный портрет, высота оценочная
          </text>
        )}
      </svg>
    </div>
  );
}
