"use client";

// Векторные приборы /check в каноне Marathon 2026: прицельные сетки,
// диагональная штриховка, засечки и кислотные акценты. Каждый прибор — SVG
// без внешних зависимостей, данные приходят из synthetic.ts.
//
// 01 SectorRadarSVG        — радар 360°: стены и трассы по сторонам света.
// 02 SolarCrossSectionSVG  — разрез: этажи, сосед, теневой колодец и прицел этажа.
// 03 CourtyardMatrixSVG    — 24 парковочных слота + шкала давления двора.
// 04 SitePlanSVG           — генплан участка 250×250 м в реальной геометрии.
// 05 DetourVisualSVG       — геометрическая прямая vs фактический граф улиц.
// 06 VsTugOfWarSVG         — двусторонние шкалы A vs B.

import { useId } from "react";
import type { FacadeDir, SyntheticIndices } from "./synthetic";

const INK = "#111210";
const PAPER = "#F3F1EC";
const ACID = "#C2FF00";
const RED = "#FF3300";
const MUTE = "#6E6C64";
const GREEN = "#5F8C00";

const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";

const DIR_ANGLE: Record<FacadeDir, number> = { N: 0, E: 90, S: 180, W: 270 };
const DIR_ORDER: FacadeDir[] = ["N", "E", "S", "W"];
const SUN_TAN = Math.tan((19 * Math.PI) / 180);

type Pt = [number, number];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Точка на окружности: 0° — север, по часовой стрелке. */
function polar(cx: number, cy: number, r: number, deg: number): Pt {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function wedgePath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

/** Контур дома [lon, lat] → path в локальных метрах, север сверху. */
function footprintPath(
  footprint: [number, number][][] | null | undefined,
  cx: number,
  cy: number,
  maxSize: number,
): string | null {
  const rings = (footprint ?? []).filter((ring) => ring.length >= 4);
  if (!rings.length) return null;
  let lonMin = Infinity;
  let lonMax = -Infinity;
  let latMin = Infinity;
  let latMax = -Infinity;
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (lon < lonMin) lonMin = lon;
      if (lon > lonMax) lonMax = lon;
      if (lat < latMin) latMin = lat;
      if (lat > latMax) latMax = lat;
    }
  }
  if (!Number.isFinite(lonMin) || !Number.isFinite(latMin)) return null;
  const lon0 = (lonMin + lonMax) / 2;
  const lat0 = (latMin + latMax) / 2;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 111320;
  const local = rings.map((ring) =>
    ring.map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky] as Pt),
  );
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ring of local) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (!(w > 1) || !(h > 1)) return null;
  const scale = maxSize / Math.max(w, h);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  return local
    .map((ring) => {
      const points = ring.map(([x, y]) => {
        const px = cx + (x - midX) * scale;
        const py = cy - (y - midY) * scale;
        return `${px.toFixed(2)},${py.toFixed(2)}`;
      });
      return `M ${points.join(" L ")} Z`;
    })
    .join(" ");
}

function fmtMeters(value: number): string {
  return `${Math.round(value)}`;
}

// --- 01. Радар 360° --------------------------------------------------------

const RADAR = 260;
const R_C = 130;
const R_MAX = 116;
const radarR = (meters: number) => 20 + (96 * clamp(meters, 0, 120)) / 120;

type RadarBarrier = { d: number; label: string; road: boolean };

function primaryBarrier(sector: SyntheticIndices["facade"][number]): RadarBarrier | null {
  const wall = sector.neighborM;
  const road = sector.noisyOccluded ? null : sector.noisyM;
  const label = (meters: number) => (meters > 120 ? "120m+" : `${fmtMeters(meters)}m`);
  if (sector.status === "CRITICAL") {
    if (wall !== null && wall < 30) return { d: wall, label: `${label(wall)} WALL`, road: false };
    if (road !== null) return { d: road, label: `${label(road)} ROAD`, road: true };
  }
  if (wall !== null) return { d: wall, label: label(wall), road: false };
  if (road !== null) return { d: road, label: label(road), road: true };
  return null;
}

export function SectorRadarSVG({
  synthetic,
  footprint,
}: {
  synthetic: SyntheticIndices;
  footprint?: [number, number][][] | null;
}) {
  const rawId = useId();
  const uid = `radar-${rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "g"}`;
  const house = footprintPath(footprint, R_C, R_C, 34);
  const best = synthetic.facade.find((sector) => sector.dir === synthetic.bestDir)?.label ?? "—";
  const critical = synthetic.facade.filter((sector) => sector.status === "CRITICAL").map((s) => s.label);
  const avoid = critical.length
    ? critical
    : synthetic.facade.filter((sector) => sector.dir === synthetic.worstDir).map((s) => s.label);

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${RADAR} ${RADAR}`}
        role="img"
        aria-label={`Радар 360 градусов: куда брать окна — ${best}; избегать — ${avoid.join(", ") || "нет"}`}
        className="mx-auto block h-auto w-full max-w-[320px]"
      >
        <defs>
          <pattern id={`${uid}-dots`} width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="rgba(17,18,16,0.16)" />
          </pattern>
          <pattern
            id={`${uid}-hatch`}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="5" stroke={RED} strokeWidth="1.2" />
          </pattern>
          <clipPath id={`${uid}-clip`}>
            <circle cx={R_C} cy={R_C} r={R_MAX} />
          </clipPath>
        </defs>

        {/* Поле прибора: миллиметровка + концентрические дистанции. */}
        <circle cx={R_C} cy={R_C} r={R_MAX} fill={PAPER} stroke="rgba(17,18,16,0.35)" strokeWidth={1} />
        <rect
          x={R_C - R_MAX}
          y={R_C - R_MAX}
          width={R_MAX * 2}
          height={R_MAX * 2}
          fill={`url(#${uid}-dots)`}
          clipPath={`url(#${uid}-clip)`}
        />
        {[30, 60, 120].map((meters) => {
          const r = radarR(meters);
          return (
            <g key={meters}>
              <circle
                cx={R_C}
                cy={R_C}
                r={r}
                fill="none"
                stroke="rgba(17,18,16,0.20)"
                strokeWidth={0.8}
                strokeDasharray="2 4"
              />
              <text
                x={R_C + r * 0.707 + 3}
                y={R_C - r * 0.707 + 2}
                fontSize={7.5}
                fontFamily={MONO}
                fill={MUTE}
              >
                {meters}
              </text>
            </g>
          );
        })}

        {/* Перекрестие и засечки через 10 px. */}
        {DIR_ORDER.map((dir) => {
          const angle = DIR_ANGLE[dir];
          const [x, y] = polar(R_C, R_C, R_MAX, angle);
          const [tx, ty] = polar(R_C, R_C, R_MAX + 6, angle);
          return (
            <g key={dir}>
              <line
                x1={R_C}
                y1={R_C}
                x2={x}
                y2={y}
                stroke="rgba(17,18,16,0.26)"
                strokeWidth={0.8}
                strokeDasharray="1 4"
              />
              <text
                x={tx}
                y={ty + 2.6}
                textAnchor="middle"
                fontSize={8}
                fontWeight={700}
                fontFamily={MONO}
                fill={INK}
              >
                {dir}
              </text>
            </g>
          );
        })}
        {[40, 60, 80, 100].map((r) =>
          DIR_ORDER.map((dir) => {
            const angle = DIR_ANGLE[dir];
            const [x0, y0] = polar(R_C, R_C, r, angle - 1.4);
            const [x1, y1] = polar(R_C, R_C, r, angle + 1.4);
            return (
              <line key={`${r}-${dir}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="rgba(17,18,16,0.28)" />
            );
          }),
        )}

        {/* Секторы: преграды стен и трасс на реальной дистанции. */}
        {synthetic.facade.map((sector) => {
          const angle = DIR_ANGLE[sector.dir];
          const barrier = primaryBarrier(sector);

          if (sector.status === "OPTIMAL") {
            const r = barrier ? Math.max(radarR(barrier.d), 74) : R_MAX;
            const label = barrier ? barrier.label : "120m+";
            const [ax, ay] = polar(R_C, R_C, r + 9, angle);
            const [p1x, p1y] = polar(R_C, R_C, r + 4, angle - 5);
            const [p2x, p2y] = polar(R_C, R_C, r + 4, angle + 5);
            const [nx, ny] = polar(R_C, R_C, Math.max(32, r - 22), angle);
            return (
              <g key={sector.dir}>
                <path d={wedgePath(R_C, R_C, r, angle - 23, angle + 23)} fill={ACID} opacity={0.14} />
                <path
                  d={arcPath(R_C, R_C, r, angle - 25, angle + 25)}
                  fill="none"
                  stroke={ACID}
                  strokeWidth={5.5}
                  strokeLinecap="round"
                />
                <line x1={R_C} y1={R_C} x2={ax} y2={ay} stroke={ACID} strokeWidth={1.4} />
                <polygon points={`${ax},${ay} ${p1x},${p1y} ${p2x},${p2y}`} fill={ACID} />
                <text
                  x={nx}
                  y={ny + 4.5}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={700}
                  fontFamily={MONO}
                  fill={INK}
                  stroke={PAPER}
                  strokeWidth={2.6}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {label}
                </text>
              </g>
            );
          }

          if (sector.status === "CRITICAL" && barrier) {
            const r = radarR(barrier.d);
            const [lx, ly] = polar(R_C, R_C, clamp(r + 20, 42, 104), angle);
            return (
              <g key={sector.dir}>
                <path
                  d={arcPath(R_C, R_C, r, angle - 28, angle + 28)}
                  fill="none"
                  stroke={RED}
                  strokeWidth={12}
                  opacity={0.16}
                />
                <path
                  d={arcPath(R_C, R_C, r, angle - 28, angle + 28)}
                  fill="none"
                  stroke={`url(#${uid}-hatch)`}
                  strokeWidth={12}
                />
                <path
                  d={arcPath(R_C, R_C, r, angle - 28, angle + 28)}
                  fill="none"
                  stroke={RED}
                  strokeWidth={1.2}
                />
                <text
                  x={lx}
                  y={ly + 3.5}
                  textAnchor="middle"
                  fontSize={8}
                  fontWeight={700}
                  fontFamily={MONO}
                  fill={RED}
                  stroke={PAPER}
                  strokeWidth={2.6}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {barrier.label}
                </text>
              </g>
            );
          }

          if (!barrier) return null;
          const r = radarR(barrier.d);
          const [lx, ly] = polar(R_C, R_C, clamp(r + 16, 34, 100), angle);
          return (
            <g key={sector.dir}>
              <path
                d={arcPath(R_C, R_C, r, angle - 24, angle + 24)}
                fill="none"
                stroke={barrier.road ? RED : INK}
                strokeWidth={2}
                strokeDasharray={barrier.road ? "2 3" : "5 3"}
                opacity={0.8}
              />
              <text
                x={lx}
                y={ly + 3}
                textAnchor="middle"
                fontSize={7.5}
                fontFamily={MONO}
                fill={MUTE}
                stroke={PAPER}
                strokeWidth={2.2}
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {barrier.label}
              </text>
            </g>
          );
        })}

        {/* Дом в центре: реальный контур или стилизованный блок. */}
        {house ? (
          <path d={house} fill={INK} stroke={PAPER} strokeWidth={0.9} fillRule="evenodd" />
        ) : (
          <g>
            <rect x={R_C - 13} y={R_C - 10} width={26} height={20} fill={INK} stroke={PAPER} strokeWidth={0.9} />
            <path d={`M ${R_C - 13} ${R_C - 4} H ${R_C + 13}`} stroke={PAPER} strokeWidth={0.5} opacity={0.5} />
          </g>
        )}
        <circle cx={R_C} cy={R_C} r={2.4} fill={ACID} stroke={INK} strokeWidth={0.8} />

        {/* Засечки-уголки, как на чертеже. */}
        <g stroke={MUTE} strokeWidth={0.8} fill="none" opacity={0.75}>
          <path d="M4 14 V4 H14" />
          <path d={`M ${RADAR - 14} 4 H ${RADAR - 4} V14`} />
          <path d={`M4 ${RADAR - 14} V ${RADAR - 4} H14`} />
          <path d={`M ${RADAR - 14} ${RADAR - 4} H ${RADAR - 4} V ${RADAR - 14}`} />
        </g>
      </svg>

      <div
        className="mt-1.5 grid gap-0.5 border-t pt-1.5 text-[8.5px] uppercase leading-snug tracking-[0.05em] sm:text-[9.5px]"
        style={{ borderColor: "rgba(17,18,16,0.14)", fontFamily: MONO }}
      >
        <div className="truncate">
          КУДА БРАТЬ ОКНА: <b>{best.toUpperCase()}</b>
        </div>
        <div className="truncate" style={{ color: RED }}>
          ИЗБЕГАТЬ: <b>{avoid.length ? avoid.join(", ").toUpperCase() : "НЕТ"}</b>
        </div>
      </div>
    </div>
  );
}

// --- 02. Разрез: солнце и этажи --------------------------------------------

export function SolarCrossSectionSVG({
  synthetic,
  targetFloor = null,
}: {
  synthetic: SyntheticIndices;
  targetFloor?: number | null;
}) {
  const rawId = useId();
  const uid = `solar-${rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "g"}`;
  const solar = synthetic.solar;
  const shadowSector = solar.shadowDir
    ? synthetic.facade.find((sector) => sector.dir === solar.shadowDir) ?? null
    : null;
  const nearest = [...synthetic.facade]
    .filter((sector) => sector.neighborM !== null)
    .sort((a, b) => (a.neighborM ?? 0) - (b.neighborM ?? 0))[0] ?? null;
  const context = shadowSector ?? nearest;
  const dist = context?.neighborM ?? solar.minWallDistM ?? 0;
  const neighborH = context?.neighborHeightM ?? (solar.shadowM > 0 ? solar.shadowM + dist * SUN_TAN : 0);
  // Не зажимаем этаж пользователя в «3 эт. из 3»: высота OSM может быть
  // стилобатом, поэтому минимум 16 этажей (как в FloorStepper).
  const floors = Math.max(
    1,
    Math.round(solar.floors),
    Math.round(solar.buildingFloors),
    targetFloor !== null && Number.isFinite(targetFloor) ? Math.round(targetFloor) : 0,
    16,
  );
  const towerH = Math.max(12, solar.heightM);
  const maxH = Math.max(towerH, neighborH, solar.shadowM + 4, 18);
  const ground = 172;
  const unit = 128 / maxH;
  const towerPx = Math.max(22, towerH * unit);
  const towerTop = ground - towerPx;
  const neighborPx = neighborH > 0 ? Math.max(18, neighborH * unit) : 0;
  const neighborRoof = ground - neighborPx;
  const gapPx = 26 + (70 * clamp(dist, 0, 60)) / 60;
  const towerX = 28;
  const towerW = 44;
  const towerRight = towerX + towerW;
  const neighborW = 54;
  const neighborX = Math.min(220, towerRight + gapPx);
  const shadowPx = Math.min(towerPx, solar.shadowM * unit);
  const shadowY = ground - shadowPx;
  const threshold = solar.recommendedFloor;
  const impossible = threshold !== null && threshold > floors;
  const litFrom = threshold === null ? 1 : Math.min(threshold, floors + 1);
  const floorPx = towerPx / floors;
  const litTop = ground - (litFrom - 1) * floorPx;
  const callout =
    threshold === null
      ? "ЛЮБОЙ ЭТАЖ — КОЛОДЦА НЕТ"
      : impossible
        ? `ТЕНЬ НА ВСЕХ ${floors} ЭТАЖАХ`
        : `БРАТЬ С ${threshold} ЭТАЖА`;
  const target =
    targetFloor !== null && Number.isFinite(targetFloor)
      ? clamp(Math.round(targetFloor), 1, floors)
      : null;
  const targetY = target === null ? null : ground - target * floorPx;
  const targetLit = target === null ? true : threshold === null || target >= threshold;
  const targetTone = targetLit ? ACID : RED;
  const targetVerdict =
    target === null
      ? ""
      : targetLit
        ? `${target} ЭТ. — ВЫШЕ ГРАНИЦЫ ТЕНИ (ПРЯМОЕ СОЛНЦЕ)`
        : `${target} ЭТ. — В ТЕНЕВОМ КОЛОДЦЕ (ДЕФИЦИТ СВЕТА)`;

  return (
    <svg
      viewBox="0 0 280 200"
      role="img"
      aria-label={`Разрез: дом ${floors} этажей, сосед ${Math.round(dist)} метров, ${callout}${target !== null ? `, этаж ${target}: ${targetVerdict}` : ""}`}
      className="mx-auto block h-auto w-full max-w-[340px]"
    >
      <defs>
        <pattern
          id={`${uid}-shadow`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(17,18,16,0.42)" strokeWidth="1" />
        </pattern>
        <pattern
          id={`${uid}-tower`}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="5" stroke="rgba(255,51,0,0.55)" strokeWidth="1" />
        </pattern>
        <pattern
          id={`${uid}-ground`}
          width="7"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(17,18,16,0.35)" strokeWidth="0.8" />
        </pattern>
      </defs>

      {/* Теневой колодец между домом и соседом. */}
      {neighborPx > 0 && shadowPx > 0 && (
        <g>
          <path
            d={`M ${towerRight} ${ground} L ${towerRight} ${shadowY} L ${neighborX} ${neighborRoof} L ${neighborX} ${ground} Z`}
            fill="rgba(17,18,16,0.05)"
            stroke="none"
          />
          <path
            d={`M ${towerRight} ${ground} L ${towerRight} ${shadowY} L ${neighborX} ${neighborRoof} L ${neighborX} ${ground} Z`}
            fill={`url(#${uid}-shadow)`}
            stroke="none"
          />
          <text
            x={(towerRight + neighborX) / 2}
            y={ground - Math.max(8, shadowPx * 0.42)}
            textAnchor="middle"
            fontSize={7.5}
            fontFamily={MONO}
            fill="rgba(17,18,16,0.75)"
            letterSpacing={0.6}
            stroke={PAPER}
            strokeWidth={2}
            paintOrder="stroke"
          >
            SHADOW ZONE
          </text>
        </g>
      )}

      {/* Наш дом: тёмная башня и линейка этажей. */}
      <rect x={towerX} y={towerTop} width={towerW} height={towerPx} fill={INK} />
      <rect x={towerX} y={towerTop} width={towerW} height={towerPx} fill={`url(#${uid}-tower)`} opacity={0.45} />
      {Array.from({ length: floors }).map((_, index) => {
        const floor = index + 1;
        const y = ground - floor * floorPx;
        const lit = floor >= litFrom;
        return (
          <g key={floor}>
            <line
              x1={towerX}
              y1={y}
              x2={towerRight}
              y2={y}
              stroke="rgba(243,241,236,0.34)"
              strokeWidth={0.6}
            />
            {lit && (
              <rect
                x={towerX + 0.6}
                y={y + Math.min(1, floorPx * 0.18)}
                width={towerW - 1.2}
                height={Math.max(1, floorPx - Math.min(2, floorPx * 0.36))}
                fill={ACID}
                opacity={0.9}
              />
            )}
          </g>
        );
      })}
      <rect x={towerX} y={towerTop} width={towerW} height={towerPx} fill="none" stroke={INK} strokeWidth={1.2} />
      {threshold !== null && !impossible && (
        <line
          x1={8}
          y1={litTop}
          x2={towerX + towerW}
          y2={litTop}
          stroke={GREEN}
          strokeWidth={1}
          strokeDasharray="3 2"
        />
      )}
      <line x1={22} y1={ground} x2={22} y2={towerTop} stroke={MUTE} strokeWidth={0.7} />
      {Array.from({ length: Math.min(floors, 24) }).map((_, index) => {
        const floor = Math.round(((index + 1) / Math.min(floors, 24)) * floors);
        const y = ground - (floor / floors) * towerPx;
        return <line key={`t${floor}`} x1={19} y1={y} x2={25} y2={y} stroke={MUTE} strokeWidth={0.6} />;
      })}
      <text x={17} y={ground - 2} textAnchor="end" fontSize={7.5} fontFamily={MONO} fill={MUTE}>
        1F
      </text>
      <text x={17} y={towerTop + 6} textAnchor="end" fontSize={7.5} fontFamily={MONO} fill={MUTE}>
        {floors}F
      </text>

      {/* Сосед и солнечной луч. */}
      {neighborPx > 0 && (
        <g>
          <rect
            x={neighborX}
            y={neighborRoof}
            width={neighborW}
            height={neighborPx}
            fill="#DCD9D0"
            stroke={INK}
            strokeWidth={0.9}
          />
          {Array.from({ length: Math.max(1, Math.floor(neighborPx / 9)) }).map((_, index) => {
            const y = neighborRoof + (index + 1) * 9;
            return y < ground ? (
              <line
                key={`n${index}`}
                x1={neighborX + 1}
                y1={y}
                x2={neighborX + neighborW - 1}
                y2={y}
                stroke="rgba(17,18,16,0.24)"
                strokeWidth={0.6}
              />
            ) : null;
          })}
          {Array.from({ length: 5 }).map((_, index) => (
            <line
              key={`v${index}`}
              x1={neighborX + 6 + index * 10}
              y1={neighborRoof + 1}
              x2={neighborX + 6 + index * 10}
              y2={ground - 1}
              stroke="rgba(17,18,16,0.18)"
              strokeWidth={0.5}
            />
          ))}
          <text
            x={neighborX + neighborW / 2}
            y={Math.max(10, neighborRoof - 4)}
            textAnchor="middle"
            fontSize={7.5}
            fontFamily={MONO}
            fill={MUTE}
            stroke={PAPER}
            strokeWidth={2}
            paintOrder="stroke"
          >
            {context?.label ? `СОСЕД · ${context.label.toUpperCase()} · ${Math.round(neighborH)} М` : `СОСЕД · ${Math.round(neighborH)} М`}
          </text>
          <line
            x1={neighborX + neighborW / 2}
            y1={neighborRoof}
            x2={Math.min(274, neighborX + neighborW / 2 + 72)}
            y2={Math.max(8, neighborRoof - 72 * SUN_TAN)}
            stroke={ACID}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <polygon
            points={`${neighborX + neighborW / 2},${neighborRoof} ${neighborX + neighborW / 2 + 7},${neighborRoof - 3} ${neighborX + neighborW / 2 + 6},${neighborRoof + 4}`}
            fill={ACID}
            stroke={INK}
            strokeWidth={0.4}
          />
          <circle
            cx={Math.min(274, neighborX + neighborW / 2 + 72)}
            cy={Math.max(8, neighborRoof - 72 * SUN_TAN)}
            r={4.5}
            fill={ACID}
            stroke={INK}
            strokeWidth={0.7}
          />
          <text
            x={Math.min(274, neighborX + neighborW / 2 + 72)}
            y={Math.max(8, neighborRoof - 72 * SUN_TAN) + 11}
            textAnchor="middle"
            fontSize={5.8}
            fontFamily={MONO}
            fill={MUTE}
          >
            19°
          </text>
        </g>
      )}

      {/* Размерная стрелка «← 8 м →». */}
      {neighborPx > 0 && (
        <g stroke={INK} strokeWidth={0.8} fill="none">
          <line x1={towerRight} y1={190} x2={neighborX} y2={190} />
          <line x1={towerRight} y1={185} x2={towerRight} y2={195} />
          <line x1={neighborX} y1={185} x2={neighborX} y2={195} />
          <text
            x={(towerRight + neighborX) / 2}
            y={186}
            textAnchor="middle"
            fontSize={7.5}
            fontFamily={MONO}
            fill={INK}
            stroke={PAPER}
            strokeWidth={2.4}
            paintOrder="stroke"
          >
            ← {Math.round(dist)} м →
          </text>
        </g>
      )}

      {/* Земля и засечки. */}
      <line x1={8} y1={ground} x2={272} y2={ground} stroke={INK} strokeWidth={1.4} />
      <rect x={8} y={ground + 1} width={264} height={5} fill={`url(#${uid}-ground)`} opacity={0.5} />

      {/* Прицел выбранного этажа: линия через весь чертёж и вердикт. */}
      {target !== null && targetY !== null && (
        <g>
          <line
            x1={8}
            y1={targetY}
            x2={272}
            y2={targetY}
            stroke={targetTone}
            strokeWidth={1.8}
            strokeDasharray="6 2.5"
          />
          <line x1={8} y1={targetY - 6} x2={8} y2={targetY + 6} stroke={targetTone} strokeWidth={2} />
          <rect x={8} y={targetY - 14} width={70} height={11} fill={targetTone} />
          <text
            x={12}
            y={targetY - 5.4}
            fontSize={6.4}
            fontWeight={700}
            fontFamily={MONO}
            fill={targetLit ? INK : PAPER}
          >
            TARGET // {target}F
          </text>
          <rect
            x={272 - (targetVerdict.length * 3.15 + 8)}
            y={targetY - 15}
            width={targetVerdict.length * 3.15 + 8}
            height={10}
            fill={targetTone}
          />
          <text
            x={268}
            y={targetY - 7.2}
            textAnchor="end"
            fontSize={5.6}
            fontWeight={700}
            fontFamily={MONO}
            fill={targetLit ? INK : PAPER}
          >
            {targetVerdict}
          </text>
        </g>
      )}

      <text
        x={8}
        y={16}
        fontSize={9}
        fontFamily={MONO}
        fill={GREEN}
        fontWeight={700}
        stroke={PAPER}
        strokeWidth={2.2}
        paintOrder="stroke"
      >
        {callout}
      </text>
      <text x={8} y={27} fontSize={7} fontFamily={MONO} fill={MUTE}>
        МОСКВА · СОЛНЦЕ 19° · {floors} ЭТ · {Math.round(towerH)} М
      </text>

      <g stroke={MUTE} strokeWidth={0.7} fill="none" opacity={0.7}>
        <path d="M4 12 V4 H12" />
        <path d="M268 4 H276 V12" />
        <path d="M4 188 V196 H12" />
        <path d="M268 196 H276 V188" />
      </g>
    </svg>
  );
}

// --- 03. Матрица двора и парковки ------------------------------------------

export function CourtyardMatrixSVG({ swarm }: { swarm: SyntheticIndices["swarm"] }) {
  const pressure = clamp(Math.round(swarm.pressure), 1, 10);
  const occupied = Math.round(24 * (1 - pressure / 10));
  const tone = pressure <= 3 ? RED : pressure <= 6 ? INK : GREEN;
  const cars = swarm.cars.toLocaleString("ru-RU");
  const perCar = swarm.m2PerCar;
  const perCarTone = perCar === null ? MUTE : perCar < 10 ? RED : perCar < 25 ? INK : GREEN;

  return (
    <svg
      viewBox="0 0 260 224"
      role="img"
      aria-label={`Двор 200 метров: давление ${pressure} из 10, ${cars} авто, ${perCar ?? "—"} квадратных метров на машину`}
      className="mx-auto block h-auto w-full max-w-[340px]"
    >
      {/* 24 слота: красный занят, кислотный свободен. */}
      {Array.from({ length: 24 }).map((_, index) => {
        const col = index % 6;
        const row = Math.floor(index / 6);
        const x = 27 + col * 35;
        const y = 14 + row * 22;
        const busy = index < occupied;
        return (
          <g key={index}>
            <rect
              x={x}
              y={y}
              width={30}
              height={16}
              rx={1}
              fill={busy ? RED : "rgba(194,255,0,0.18)"}
              stroke={busy ? RED : GREEN}
              strokeWidth={0.7}
            />
            {busy ? (
              <g>
                <rect x={x + 6} y={y + 4} width={18} height={8} rx={2} fill={PAPER} opacity={0.92} />
                <circle cx={x + 10} cy={y + 12.5} r={1.4} fill={INK} />
                <circle cx={x + 20} cy={y + 12.5} r={1.4} fill={INK} />
              </g>
            ) : (
              <text
                x={x + 15}
                y={y + 11}
                textAnchor="middle"
                fontSize={7}
                fontWeight={700}
                fontFamily={MONO}
                fill={GREEN}
              >
                P
              </text>
            )}
          </g>
        );
      })}

      {/* Сегментный прибор давления 1/10 … 10/10. */}
      {Array.from({ length: 10 }).map((_, index) => {
        const a0 = 270 + index * 18;
        const lit = index < pressure;
        return (
          <path
            key={index}
            d={arcPath(64, 168, 36, a0, a0 + 15)}
            fill="none"
            stroke={lit ? tone : "rgba(17,18,16,0.12)"}
            strokeWidth={7}
          />
        );
      })}
      <text
        x={64}
        y={168}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={17}
        fontWeight={700}
        fontFamily={DISPLAY}
        fill={tone}
      >
        {pressure}/10
      </text>
      <text x={64} y={190} textAnchor="middle" fontSize={6} fontFamily={MONO} fill={MUTE}>
        ДАВЛЕНИЕ ДВОРА
      </text>

      <line x1={132} y1={124} x2={132} y2={186} stroke="rgba(17,18,16,0.14)" strokeWidth={0.8} />

      {/* Две крупные метрики. */}
      <text
        x={252}
        y={136}
        textAnchor="end"
        fontSize={19}
        fontWeight={700}
        fontFamily={DISPLAY}
        fill={INK}
      >
        ~{cars}
      </text>
      <text x={252} y={146} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        АВТО В РАДИУСЕ 200 М
      </text>
      <text
        x={252}
        y={174}
        textAnchor="end"
        fontSize={19}
        fontWeight={700}
        fontFamily={DISPLAY}
        fill={perCarTone}
      >
        {perCar ?? "—"} м²
      </text>
      <text x={252} y={184} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        ДВОРА НА МАШИНУ · НОРМА 25
      </text>

      {/* Легенда. */}
      <rect x={27} y={204} width={8} height={8} fill={RED} />
      <text x={39} y={211} fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        ЗАНЯТО
      </text>
      <rect x={84} y={204} width={8} height={8} fill="rgba(194,255,0,0.18)" stroke={GREEN} strokeWidth={0.6} />
      <text x={96} y={211} fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        СВОБОДНО
      </text>
      <text x={252} y={211} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        24 СЛОТА · 200 М
      </text>

      <g stroke={MUTE} strokeWidth={0.7} fill="none" opacity={0.7}>
        <path d="M4 12 V4 H12" />
        <path d="M248 4 H256 V12" />
        <path d="M4 212 V220 H12" />
        <path d="M248 220 H256 V212" />
      </g>
    </svg>
  );
}

// --- 04. Генплан участка 250×250 м -----------------------------------------

const PLAN = 300;
const PLAN_C = 150;
const PLAN_HALF = 125;

const planX = (dx: number) => PLAN_C + dx;
const planY = (dy: number) => PLAN_C - dy;

function planPath(rings: [number, number][][]): string {
  return rings
    .map(
      (ring) =>
        `M ${ring
          .map(([x, y]) => `${planX(x).toFixed(1)} ${planY(y).toFixed(1)}`)
          .join(" L ")} Z`,
    )
    .join(" ");
}

function planCenter(rings: [number, number][][]): Pt | null {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      sx += x;
      sy += y;
      count += 1;
    }
  }
  return count ? [sx / count, sy / count] : null;
}

export function SitePlanSVG({ site }: { site: SyntheticIndices["site"] }) {
  const rawId = useId();
  const uid = `plan-${rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "g"}`;
  const grid = [-120, -90, -60, -30, 0, 30, 60, 90, 120];
  const axisLabels = [-120, -60, 0, 60, 120];
  const footprints = site.footprints;
  const close = footprints.filter((item) => item.minDistM < 30).length;
  const route = site.routeLine;
  const constructionZones = site.redzones.filter(
    (zone) => zone.polygon && zone.kind === "construction",
  ).length;
  const routePath = route
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${planX(x).toFixed(1)} ${planY(y).toFixed(1)}`)
    .join(" ");
  const routeEnd = route.length ? route[route.length - 1] : null;
  const routePrev = route.length > 1 ? route[route.length - 2] : null;
  let routeM = 0;
  for (let i = 1; i < route.length; i++) {
    routeM += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
  }
  const routeAngle =
    routeEnd && routePrev
      ? (Math.atan2(-(routeEnd[1] - routePrev[1]), routeEnd[0] - routePrev[0]) * 180) / Math.PI
      : 0;
  const labels = [...footprints].sort((a, b) => a.minDistM - b.minDistM).slice(0, 12);
  const hasData = site.targetRings.length > 0 || footprints.length > 0;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${PLAN} ${PLAN}`}
        role="img"
        aria-label={`Генплан участка 250 на 250 метров: ${footprints.length} соседних корпусов, ${close} ближе 30 метров, ${site.redzones.length} линий трасс и полигонов строек, ${constructionZones} строек, ${site.crashes.length} наездов на пешеходов, пеший маршрут ${route.length ? "построен" : "нет"}`}
        className="mx-auto block h-auto w-full max-w-[340px]"
      >
        <defs>
          <clipPath id={`${uid}-clip`}>
            <rect x={PLAN_C - PLAN_HALF} y={PLAN_C - PLAN_HALF} width={PLAN_HALF * 2} height={PLAN_HALF * 2} />
          </clipPath>
          <pattern id={`${uid}-dots`} width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.7" fill="rgba(17,18,16,0.16)" />
          </pattern>
          <pattern
            id={`${uid}-hatch`}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill="rgba(255,196,0,0.30)" />
            <line x1="0" y1="0" x2="0" y2="7" stroke={RED} strokeWidth="1.3" />
          </pattern>
        </defs>

        {/* Поле генплана: бумага, миллиметровка и координатная сетка в метрах. */}
        <rect x={PLAN_C - PLAN_HALF} y={PLAN_C - PLAN_HALF} width={PLAN_HALF * 2} height={PLAN_HALF * 2} fill={PAPER} stroke={INK} strokeWidth={1.2} />
        <rect
          x={PLAN_C - PLAN_HALF}
          y={PLAN_C - PLAN_HALF}
          width={PLAN_HALF * 2}
          height={PLAN_HALF * 2}
          fill={`url(#${uid}-dots)`}
        />
        <g clipPath={`url(#${uid}-clip)`}>
          {grid.map((value) => (
            <g key={`g${value}`}>
              <line
                x1={planX(value)}
                y1={PLAN_C - PLAN_HALF}
                x2={planX(value)}
                y2={PLAN_C + PLAN_HALF}
                stroke={value === 0 ? "rgba(17,18,16,0.28)" : "rgba(17,18,16,0.12)"}
                strokeWidth={value === 0 ? 0.9 : 0.6}
              />
              <line
                x1={PLAN_C - PLAN_HALF}
                y1={planY(value)}
                x2={PLAN_C + PLAN_HALF}
                y2={planY(value)}
                stroke={value === 0 ? "rgba(17,18,16,0.28)" : "rgba(17,18,16,0.12)"}
                strokeWidth={value === 0 ? 0.9 : 0.6}
              />
            </g>
          ))}

          {/* Трассы, ж/д и стройки: красный штрих по реальной геометрии.
              Полигоны строек — жёлто-красная диагональная штриховка. */}
          {site.redzones.map((zone, index) =>
            zone.polygon ? (
              <path
                key={`z${index}`}
                d={planPath(zone.lines)}
                fill={
                  zone.kind === "construction"
                    ? `url(#${uid}-hatch)`
                    : "rgba(255,51,0,0.10)"
                }
                stroke={RED}
                strokeWidth={zone.kind === "construction" ? 1.2 : 1}
                strokeDasharray={zone.kind === "industrial" ? "3 2" : undefined}
                fillRule="evenodd"
                opacity={0.9}
              />
            ) : (
              <path
                key={`z${index}`}
                d={planPath(zone.lines)}
                fill="none"
                stroke={RED}
                strokeWidth={zone.kind === "road" ? 2.2 : 1.6}
                strokeDasharray={
                  zone.kind === "rail"
                    ? "2 2"
                    : zone.kind === "road"
                      ? "6 2.5"
                      : "1 3"
                }
                opacity={0.85}
              />
            ),
          )}

          {/* Соседние корпуса: реальные полигоны, подпись высоты, красная обводка <30 м. */}
          {footprints.map((item, index) => (
            <path
              key={`f${index}`}
              d={planPath(item.rings)}
              fill={item.minDistM < 30 ? "rgba(255,51,0,0.14)" : "#DCD9D0"}
              stroke={item.minDistM < 30 ? RED : "rgba(17,18,16,0.55)"}
              strokeWidth={item.minDistM < 30 ? 1.1 : 0.7}
              fillRule="evenodd"
            />
          ))}

          {/* Пеший маршрут до транспорта: тёмная подложка + кислотный граф. */}
          {route.length > 1 && (
            <g>
              <path d={routePath} fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
              <path d={routePath} fill="none" stroke={ACID} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
              {routeEnd && (
                <polygon
                  points={`${planX(routeEnd[0])},${planY(routeEnd[1])} ${planX(routeEnd[0]) - 9},${planY(routeEnd[1]) - 4} ${planX(routeEnd[0]) - 9},${planY(routeEnd[1]) + 4}`}
                  transform={`rotate(${routeAngle} ${planX(routeEnd[0])} ${planY(routeEnd[1])})`}
                  fill={ACID}
                  stroke={INK}
                  strokeWidth={0.8}
                />
              )}
            </g>
          )}

          {/* Исследуемый дом: реальный полигон в центре. */}
          {site.targetRings.length > 0 ? (
            <path
              d={planPath(site.targetRings)}
              fill={ACID}
              stroke={INK}
              strokeWidth={1.4}
              fillRule="evenodd"
            />
          ) : (
            <rect x={PLAN_C - 10} y={PLAN_C - 8} width={20} height={16} fill={ACID} stroke={INK} strokeWidth={1.2} />
          )}

          {/* Реальные наезды на пешеходов ГИБДД в радиусе 140 м: ⊗-прицелы. */}
          {site.crashes.map(([dx, dy, severity], index) => {
            const x = planX(dx);
            const y = planY(dy);
            const r = severity >= 3 ? 4.4 : severity >= 2 ? 3.6 : 3;
            return (
              <g key={`cr${index}`}>
                <circle cx={x} cy={y} r={r + 1.4} fill={PAPER} opacity={0.9} />
                <circle
                  cx={x}
                  cy={y}
                  r={r}
                  fill={severity >= 3 ? RED : "none"}
                  stroke={RED}
                  strokeWidth={1.3}
                />
                <path
                  d={`M ${x - r * 0.62} ${y - r * 0.62} L ${x + r * 0.62} ${y + r * 0.62} M ${x + r * 0.62} ${y - r * 0.62} L ${x - r * 0.62} ${y + r * 0.62}`}
                  stroke={severity >= 3 ? PAPER : RED}
                  strokeWidth={1.15}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </g>

        {/* Подписи высоты соседей. */}
        {labels.map((item, index) => {
          const center = planCenter(item.rings);
          if (!center) return null;
          if (Math.abs(center[0]) > 118 || Math.abs(center[1]) > 118) return null;
          return (
            <text
              key={`l${index}`}
              x={planX(center[0])}
              y={planY(center[1]) + 2.4}
              textAnchor="middle"
              fontSize={5.8}
              fontWeight={700}
              fontFamily={MONO}
              fill={item.minDistM < 30 ? RED : INK}
              stroke={PAPER}
              strokeWidth={1.8}
              paintOrder="stroke"
              strokeLinejoin="round"
            >
              {item.height}m
            </text>
          );
        })}

        {/* Координатная линейка -120m … +120m. */}
        {axisLabels.map((value) => (
          <g key={`a${value}`}>
            <text
              x={planX(value)}
              y={PLAN_C + PLAN_HALF + 10}
              textAnchor="middle"
              fontSize={5.6}
              fontFamily={MONO}
              fill={MUTE}
            >
              {value > 0 ? `+${value}m` : `${value}m`}
            </text>
            {value !== 0 && (
              <text
                x={PLAN_C - PLAN_HALF - 4}
                y={planY(value) + 2}
                textAnchor="end"
                fontSize={5.6}
                fontFamily={MONO}
                fill={MUTE}
              >
                {value > 0 ? `+${value}` : value}
              </text>
            )}
          </g>
        ))}

        {/* Север и масштабная линейка 50 м. */}
        <g fontFamily={MONO} fill={MUTE}>
          <text x={PLAN_C + PLAN_HALF - 8} y={PLAN_C - PLAN_HALF + 12} textAnchor="end" fontSize={6.4} fontWeight={700}>
            N ↑
          </text>
          <line x1={PLAN_C - PLAN_HALF + 8} y1={PLAN_C + PLAN_HALF - 8} x2={PLAN_C - PLAN_HALF + 58} y2={PLAN_C + PLAN_HALF - 8} stroke={INK} strokeWidth={1.4} />
          <line x1={PLAN_C - PLAN_HALF + 8} y1={PLAN_C + PLAN_HALF - 11} x2={PLAN_C - PLAN_HALF + 8} y2={PLAN_C + PLAN_HALF - 5} stroke={INK} strokeWidth={1} />
          <line x1={PLAN_C - PLAN_HALF + 58} y1={PLAN_C + PLAN_HALF - 11} x2={PLAN_C - PLAN_HALF + 58} y2={PLAN_C + PLAN_HALF - 5} stroke={INK} strokeWidth={1} />
          <text x={PLAN_C - PLAN_HALF + 33} y={PLAN_C + PLAN_HALF - 12} textAnchor="middle" fontSize={5.6}>
            50 М
          </text>
        </g>

        {!hasData && (
          <text x={PLAN_C} y={PLAN_C + 32} textAnchor="middle" fontSize={7} fontFamily={MONO} fill={MUTE}>
            ГЕОМЕТРИЯ ДВОРА НЕ ЗАГРУЖЕНА
          </text>
        )}

        <g stroke={MUTE} strokeWidth={0.7} fill="none" opacity={0.7}>
          <path d="M4 14 V4 H14" />
          <path d={`M ${PLAN - 14} 4 H ${PLAN - 4} V14`} />
          <path d={`M4 ${PLAN - 14} V ${PLAN - 4} H14`} />
          <path d={`M ${PLAN - 14} ${PLAN - 4} H ${PLAN - 4} V ${PLAN - 14}`} />
        </g>
      </svg>

      <div
        className="mt-1.5 grid gap-0.5 border-t pt-1.5 text-[8px] uppercase leading-snug tracking-[0.05em] sm:text-[9px]"
        style={{ borderColor: "rgba(17,18,16,0.14)", fontFamily: MONO }}
      >
        <div className="truncate">
          КОРПУСОВ: <b>{footprints.length}</b> · БЛИЖЕ 30 М:{" "}
          <b style={{ color: close ? RED : INK }}>{close}</b>
        </div>
        <div className="truncate">
          ТРАССЫ / СТРОЙКИ: <b>{site.redzones.length}</b> · ГРАФ ДО ТРАНСПОРТА:{" "}
          <b>{route.length > 1 ? `${Math.round(routeM)} М` : "НЕТ"}</b>
        </div>
        <div className="truncate">
          <span style={{ color: RED }}>⊗ ДТП С ПЕШЕХОДОМ · ГИБДД: <b>{site.crashes.length}</b></span>{" "}
          · ШТРИХОВКА — СТРОЙКА: <b>{constructionZones}</b>
        </div>
      </div>
    </div>
  );
}

// --- 05. Крюк пешком -------------------------------------------------------

export function DetourVisualSVG({ detour }: { detour: SyntheticIndices["detour"] }) {
  const row = detour.rows.length
    ? [...detour.rows].sort((a, b) => b.ratio - a.ratio)[0]
    : null;
  const ratio = row?.ratio ?? 1;
  const tone = ratio >= 1.5 ? RED : INK;

  if (!row) {
    return (
      <svg
        viewBox="0 0 280 104"
        role="img"
        aria-label="Маршруты для дома не рассчитаны"
        className="mx-auto block h-auto w-full max-w-[340px]"
      >
        <line
          x1={14}
          y1={54}
          x2={266}
          y2={54}
          stroke="rgba(17,18,16,0.3)"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
        <text x={140} y={44} textAnchor="middle" fontSize={8} fontFamily={MONO} fill={MUTE}>
          МАРШРУТЫ НЕ РАССЧИТАНЫ
        </text>
      </svg>
    );
  }

  const maxM = Math.max(row.straightM, row.walkM, 1);
  const straightW = 16 + (216 * row.straightM) / maxM;
  const walkW = 16 + (216 * row.walkM) / maxM;
  const zig = Array.from({ length: 18 }).map((_, index) => {
    const x = 14 + ((walkW - 14) * index) / 17;
    const y = 86 + (index % 2 === 0 ? 5 : -5);
    return [x, y] as Pt;
  });
  const zigPath = zig.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

  return (
    <svg
      viewBox="0 0 280 106"
      role="img"
      aria-label={`${row.label}: геометрическая прямая ${Math.round(row.straightM)} метров, фактический пеший маршрут ${Math.round(row.walkM)} метров, крюк ${ratio.toFixed(1)}`}
      className="mx-auto block h-auto w-full max-w-[340px]"
    >
      <text x={266} y={16} textAnchor="end" fontSize={15} fontWeight={700} fontFamily={DISPLAY} fill={tone}>
        ×{ratio.toFixed(1)}
      </text>
      <text x={266} y={24} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        КРЮК ПЕШКОМ
      </text>

      <text x={14} y={40} fontSize={6.2} fontFamily={MONO} fill={MUTE} letterSpacing={0.2}>
        ГЕОМЕТРИЧЕСКАЯ ПРЯМАЯ (ПО ВОЗДУХУ)
      </text>
      <text x={266} y={40} textAnchor="end" fontSize={7.5} fontWeight={700} fontFamily={MONO} fill={INK}>
        {Math.round(row.straightM).toLocaleString("ru-RU")} М
      </text>
      <line
        x1={14}
        y1={52}
        x2={14 + straightW}
        y2={52}
        stroke={INK}
        strokeWidth={1.4}
        strokeDasharray="3 3"
      />
      <circle cx={14} cy={52} r={2} fill={INK} />
      <circle cx={14 + straightW} cy={52} r={2.6} fill={PAPER} stroke={INK} strokeWidth={1} />

      <text x={14} y={72} fontSize={6.2} fontFamily={MONO} fill={MUTE} letterSpacing={0.2}>
        ФАКТИЧЕСКИЙ ПЕШИЙ МАРШРУТ (ГРАФ)
      </text>
      <text x={266} y={72} textAnchor="end" fontSize={7.5} fontWeight={700} fontFamily={MONO} fill={tone}>
        {Math.round(row.walkM).toLocaleString("ru-RU")} М · ×{ratio.toFixed(1)}
      </text>
      <path d={zigPath} fill="none" stroke={tone} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={14} cy={86} r={2} fill={tone} />
      <polygon points={`${walkW + 14},86 ${walkW + 6},82 ${walkW + 6},90`} fill={tone} />

      <line x1={14} y1={100} x2={266} y2={100} stroke="rgba(17,18,16,0.18)" strokeWidth={0.7} />
      {Array.from({ length: 13 }).map((_, index) => (
        <line
          key={index}
          x1={14 + index * 21}
          y1={100}
          x2={14 + index * 21}
          y2={96}
          stroke="rgba(17,18,16,0.28)"
          strokeWidth={0.7}
        />
      ))}
      <text x={14} y={96} fontSize={5.5} fontFamily={MONO} fill={MUTE}>
        0
      </text>
      <text x={266} y={96} textAnchor="end" fontSize={5.5} fontFamily={MONO} fill={MUTE}>
        {Math.round(maxM).toLocaleString("ru-RU")} М
      </text>
    </svg>
  );
}

// --- 05. Перетягивание A vs B ---------------------------------------------

export type TugRow = {
  key: string;
  label: string;
  aMain: string;
  bMain: string;
  aNum: number | null;
  bNum: number | null;
  favor: "A" | "B" | "tie" | null;
};

export function VsTugOfWarSVG({ rows }: { rows: TugRow[] }) {
  return (
    <div>
      {rows.map((row) => {
        const max = Math.max(Math.abs(row.aNum ?? 0), Math.abs(row.bNum ?? 0), 0.0001);
        const aW =
          row.aNum === null ? 0 : 0.12 + 0.88 * clamp(Math.abs(row.aNum) / max, 0, 1);
        const bW =
          row.bNum === null ? 0 : 0.12 + 0.88 * clamp(Math.abs(row.bNum) / max, 0, 1);
        const aFill = row.favor === "A" ? ACID : row.favor === "B" ? "rgba(17,18,16,0.18)" : "rgba(17,18,16,0.32)";
        const bFill = row.favor === "B" ? ACID : row.favor === "A" ? "rgba(17,18,16,0.18)" : "rgba(17,18,16,0.32)";
        const aStroke = row.favor === "A" ? INK : "none";
        const bStroke = row.favor === "B" ? INK : "none";

        return (
          <div
            key={row.key}
            className="border-b py-2.5 last:border-b-0"
            style={{ borderColor: "rgba(17,18,16,0.14)" }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] leading-snug md:text-[12px]">{row.label}</span>
              {row.favor !== null && row.favor !== "tie" && (
                <span
                  className="shrink-0 px-1 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em]"
                  style={{ background: row.favor === "A" ? ACID : INK, color: row.favor === "A" ? INK : PAPER, fontFamily: MONO }}
                >
                  ДОМ {row.favor}
                </span>
              )}
            </div>
            <div className="mt-1 grid grid-cols-[54px_minmax(0,1fr)_54px] items-center gap-2">
              <span
                className="truncate text-right text-[13px] font-semibold leading-none md:text-[14px]"
                style={{ fontFamily: MONO, color: row.favor === "A" ? INK : MUTE }}
              >
                {row.aMain}
              </span>
              <svg viewBox="0 0 240 16" preserveAspectRatio="none" className="block h-4 w-full" aria-hidden>
                <rect x={0} y={7} width={240} height={3} fill="rgba(17,18,16,0.07)" />
                <line x1={60} y1={1} x2={60} y2={15} stroke="rgba(17,18,16,0.12)" strokeWidth={0.5} strokeDasharray="2 4" />
                <line x1={180} y1={1} x2={180} y2={15} stroke="rgba(17,18,16,0.12)" strokeWidth={0.5} strokeDasharray="2 4" />
                {aW > 0 && (
                  <rect
                    x={120 - aW * 112}
                    y={row.favor === "A" ? 2 : 7}
                    width={aW * 112}
                    height={row.favor === "A" ? 12 : 3}
                    fill={aFill}
                    stroke={aStroke}
                    strokeWidth={0.7}
                  />
                )}
                {bW > 0 && (
                  <rect
                    x={120}
                    y={row.favor === "B" ? 2 : 7}
                    width={bW * 112}
                    height={row.favor === "B" ? 12 : 3}
                    fill={bFill}
                    stroke={bStroke}
                    strokeWidth={0.7}
                  />
                )}
                <line x1={120} y1={0} x2={120} y2={16} stroke={INK} strokeWidth={1.4} />
              </svg>
              <span
                className="truncate text-[13px] font-semibold leading-none md:text-[14px]"
                style={{ fontFamily: MONO, color: row.favor === "B" ? INK : MUTE }}
              >
                {row.bMain}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
