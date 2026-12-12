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
const ROUTE_BLUE = "#2F6FE4";
const SOFT_INK = "#43423C";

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

// --- 01. Схема: куда выходят окна -----------------------------------------

const RADAR = 300;
const R_C = 150;
const R_MAX = 112;
const radarR = (meters: number) => 18 + (92 * clamp(meters, 0, 120)) / 120;

const DIR_NAME: Record<FacadeDir, string> = {
  N: "СЕВЕР",
  E: "ВОСТОК",
  S: "ЮГ",
  W: "ЗАПАД",
};

/** Что на этой стороне дома: соседняя стена, шумная дорога или простор. */
type RadarSide = { kind: "wall" | "road" | "free"; meters: number | null };

function radarSide(sector: SyntheticIndices["facade"][number]): RadarSide {
  const wall = sector.neighborM;
  const road = sector.noisyOccluded ? null : sector.noisyM;
  if (sector.status === "OPTIMAL") {
    const free = Math.min(wall ?? Infinity, road ?? Infinity);
    return { kind: "free", meters: Number.isFinite(free) ? free : null };
  }
  if (wall !== null && (wall < 30 || road === null || wall <= road)) {
    return { kind: "wall", meters: wall };
  }
  if (road !== null) return { kind: "road", meters: road };
  if (wall !== null) return { kind: "wall", meters: wall };
  return { kind: "free", meters: null };
}

function radarLabel(side: RadarSide): { title: string; hint: string } {
  if (side.kind === "wall") {
    return { title: `Дом в ${fmtMeters(side.meters ?? 0)} м`, hint: "(окна в окна)" };
  }
  if (side.kind === "road") {
    return { title: `Дорога в ${fmtMeters(side.meters ?? 0)} м`, hint: "(шумно)" };
  }
  if (side.meters === null || side.meters > 120) {
    return { title: "Свободно 120+ м", hint: "(простор и свет)" };
  }
  return { title: `Свободно ${fmtMeters(side.meters)} м`, hint: "(простор и свет)" };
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
        aria-label={`Куда выходят окна: лучше выбирать окна на ${best}; не брать на ${avoid.join(", ") || "нет"}`}
        className="mx-auto block h-auto w-full max-w-[340px]"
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
          const [tx, ty] = polar(R_C, R_C, R_MAX + 21, angle);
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
                y={ty + 2.8}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fontFamily={MONO}
                fill={INK}
                letterSpacing={0.2}
              >
                {DIR_NAME[dir]}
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

        {/* Секторы: что на каждой стороне дома и на каком расстоянии. */}
        {synthetic.facade.map((sector) => {
          const angle = DIR_ANGLE[sector.dir];
          const side = radarSide(sector);
          const label = radarLabel(side);
          const r = side.meters === null ? R_MAX : radarR(side.meters);
          const labelR = clamp(r + 15, 46, 100);
          const [lx, ly] = polar(R_C, R_C, labelR, angle);
          const [ax, ay] = polar(R_C, R_C, r + 8, angle);
          const [p1x, p1y] = polar(R_C, R_C, r + 3, angle - 5);
          const [p2x, p2y] = polar(R_C, R_C, r + 3, angle + 5);
          const titleTone =
            sector.status === "CRITICAL" ? RED : sector.status === "OPTIMAL" ? "#3E6B00" : INK;
          return (
            <g key={sector.dir}>
              {sector.status === "CRITICAL" ? (
                <>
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
                </>
              ) : sector.status === "OPTIMAL" ? (
                <>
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
                </>
              ) : (
                <path
                  d={arcPath(R_C, R_C, r, angle - 24, angle + 24)}
                  fill="none"
                  stroke={INK}
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  opacity={0.8}
                />
              )}
              <text
                x={lx}
                y={ly - 2}
                textAnchor="middle"
                fontSize={8}
                fontWeight={700}
                fontFamily={MONO}
                fill={titleTone}
                stroke={PAPER}
                strokeWidth={2.4}
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {label.title}
              </text>
              <text
                x={lx}
                y={ly + 6}
                textAnchor="middle"
                fontSize={6.6}
                fontFamily={MONO}
                fill={MUTE}
                stroke={PAPER}
                strokeWidth={2}
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {label.hint}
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
        <text
          x={R_C}
          y={R_C + 27}
          textAnchor="middle"
          fontSize={7.2}
          fontWeight={700}
          fontFamily={MONO}
          fill={INK}
          stroke={PAPER}
          strokeWidth={2.2}
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          ВАШ ДОМ
        </text>

        {/* Засечки-уголки, как на чертеже. */}
        <g stroke={MUTE} strokeWidth={0.8} fill="none" opacity={0.75}>
          <path d="M4 14 V4 H14" />
          <path d={`M ${RADAR - 14} 4 H ${RADAR - 4} V14`} />
          <path d={`M4 ${RADAR - 14} V ${RADAR - 4} H14`} />
          <path d={`M ${RADAR - 14} ${RADAR - 4} H ${RADAR - 4} V ${RADAR - 14}`} />
        </g>
      </svg>

      <div
        className="mt-1.5 border-t pt-1.5 text-[10px] leading-snug sm:text-[11px]"
        style={{ borderColor: "rgba(17,18,16,0.14)", fontFamily: MONO }}
      >
        <div>
          Рекомендация: выбирать окна на <b>{best.toUpperCase()}</b>
          {avoid.length > 0 && (
            <span style={{ color: RED }}>
              {" "}
              · не брать на <b>{avoid.join(", ").toUpperCase()}</b>
            </span>
          )}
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
  const ground = 178;
  const unit = 116 / maxH;
  const towerPx = Math.max(24, towerH * unit);
  const towerTop = ground - towerPx;
  const neighborPx = neighborH > 0 ? Math.max(20, neighborH * unit) : 0;
  const neighborRoof = ground - neighborPx;
  const gapPx = 24 + (56 * clamp(dist, 0, 60)) / 60;
  const towerX = 104;
  const towerW = 44;
  const towerRight = towerX + towerW;
  const neighborW = 54;
  const neighborX = Math.min(246, towerRight + gapPx);
  const shadowPx = Math.min(towerPx, solar.shadowM * unit);
  const shadowY = ground - shadowPx;
  const threshold = solar.recommendedFloor;
  const impossible = threshold !== null && threshold > floors;
  const litFrom = threshold === null ? 1 : Math.min(threshold, floors + 1);
  const hasLight = litFrom <= floors;
  const floorPx = towerPx / floors;
  const litTop = ground - (litFrom - 1) * floorPx;
  const callout =
    threshold === null
      ? "Солнце на любом этаже"
      : impossible
        ? "Тень на всех этажах"
        : `Солнце с ${threshold}-го этажа`;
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
      : `Ваш ${target} этаж — ${targetLit ? "на солнце" : "в тени"}`;
  const shadowFrom = threshold === null ? null : 1;
  const shadowTo = threshold === null ? null : Math.min(threshold - 1, floors);
  const shadowRange =
    shadowFrom === null || shadowTo === null || shadowTo < 1
      ? null
      : shadowTo === 1
        ? "1 этаж"
        : `1–${shadowTo} этаж`;
  const gapCenter = (towerRight + neighborX) / 2;

  return (
    <svg
      viewBox="0 0 320 220"
      role="img"
      aria-label={`На каких этажах будет солнце: в доме ${floors} этажей, соседний дом в ${Math.round(dist)} метрах, ${callout}${target !== null ? `, ${targetVerdict}` : ""}`}
      className="mx-auto block h-auto w-full max-w-[360px]"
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

      {/* Тень соседнего дома: штриховка между домами и подпись по-русски. */}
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
            x={gapCenter}
            y={(shadowY + ground) / 2}
            transform={`rotate(-90 ${gapCenter} ${(shadowY + ground) / 2})`}
            textAnchor="middle"
            fontSize={shadowPx > 70 ? 6.6 : 6}
            fontWeight={700}
            fontFamily={MONO}
            fill="rgba(17,18,16,0.8)"
            stroke={PAPER}
            strokeWidth={2}
            paintOrder="stroke"
          >
            {shadowPx > 70 ? "Тень от соседнего дома" : "Тень"}
          </text>
          {shadowRange && shadowPx > 70 && (
            <text
              x={gapCenter + 7}
              y={(shadowY + ground) / 2}
              transform={`rotate(-90 ${gapCenter + 7} ${(shadowY + ground) / 2})`}
              textAnchor="middle"
              fontSize={6}
              fontFamily={MONO}
              fill="rgba(17,18,16,0.8)"
              stroke={PAPER}
              strokeWidth={2}
              paintOrder="stroke"
            >
              ({shadowRange})
            </text>
          )}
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
          x1={4}
          y1={litTop}
          x2={towerRight}
          y2={litTop}
          stroke={GREEN}
          strokeWidth={1}
          strokeDasharray="3 2"
        />
      )}

      {/* Подписи зон: светлые этажи слева, ваш дом над башней. */}
      <text
        x={towerX + towerW / 2}
        y={towerTop - 6}
        textAnchor="middle"
        fontSize={7.6}
        fontWeight={700}
        fontFamily={MONO}
        fill={INK}
        stroke={PAPER}
        strokeWidth={2.2}
        paintOrder="stroke"
        strokeLinejoin="round"
      >
        Ваш дом
      </text>
      {hasLight && (
        <g>
          <text
            x={6}
            y={towerTop + 10}
            fontSize={7.4}
            fontWeight={700}
            fontFamily={MONO}
            fill="#3E6B00"
            stroke={PAPER}
            strokeWidth={2.2}
            paintOrder="stroke"
            strokeLinejoin="round"
          >
            Светлые этажи
          </text>
          <text
            x={6}
            y={towerTop + 19}
            fontSize={6.4}
            fontFamily={MONO}
            fill={MUTE}
            stroke={PAPER}
            strokeWidth={2}
            paintOrder="stroke"
          >
            ({threshold === null ? "любой этаж" : `с ${threshold} этажа`})
          </text>
        </g>
      )}

      {/* Соседний дом и солнечный луч. */}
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
            y={Math.max(11, neighborRoof - 5)}
            textAnchor="middle"
            fontSize={7.2}
            fontWeight={700}
            fontFamily={MONO}
            fill={MUTE}
            stroke={PAPER}
            strokeWidth={2}
            paintOrder="stroke"
          >
            {`Соседний дом · ${Math.round(neighborH)} м`}
          </text>
          <line
            x1={neighborX + neighborW / 2}
            y1={neighborRoof}
            x2={Math.min(310, neighborX + neighborW / 2 + 66)}
            y2={Math.max(8, neighborRoof - 66 * SUN_TAN)}
            stroke={ACID}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle
            cx={Math.min(310, neighborX + neighborW / 2 + 66)}
            cy={Math.max(8, neighborRoof - 66 * SUN_TAN)}
            r={4.5}
            fill={ACID}
            stroke={INK}
            strokeWidth={0.7}
          />
          <text
            x={Math.min(310, neighborX + neighborW / 2 + 66)}
            y={Math.max(8, neighborRoof - 66 * SUN_TAN) + 11}
            textAnchor="middle"
            fontSize={5.8}
            fontFamily={MONO}
            fill={MUTE}
          >
            солнце 19°
          </text>
        </g>
      )}

      {/* Размер между домами. */}
      {neighborPx > 0 && (
        <g stroke={INK} strokeWidth={0.8} fill="none">
          <line x1={towerRight} y1={192} x2={neighborX} y2={192} />
          <line x1={towerRight} y1={187} x2={towerRight} y2={197} />
          <line x1={neighborX} y1={187} x2={neighborX} y2={197} />
          <text
            x={gapCenter}
            y={208}
            textAnchor="middle"
            fontSize={7.2}
            fontFamily={MONO}
            fill={INK}
            stroke={PAPER}
            strokeWidth={2.4}
            paintOrder="stroke"
          >
            {`${Math.round(dist)} метров между домами`}
          </text>
        </g>
      )}

      {/* Земля и засечки. */}
      <line x1={4} y1={ground} x2={316} y2={ground} stroke={INK} strokeWidth={1.4} />
      <rect x={4} y={ground + 1} width={312} height={5} fill={`url(#${uid}-ground)`} opacity={0.5} />

      {/* Линия вашего этажа с понятной подписью. */}
      {target !== null && targetY !== null && (
        <g>
          <line
            x1={4}
            y1={targetY}
            x2={316}
            y2={targetY}
            stroke={targetTone}
            strokeWidth={1.8}
            strokeDasharray="6 2.5"
          />
          <line x1={4} y1={targetY - 6} x2={4} y2={targetY + 6} stroke={targetTone} strokeWidth={2} />
          <text
            x={7}
            y={targetY - 4.5}
            fontSize={7.4}
            fontWeight={700}
            fontFamily={MONO}
            fill={targetTone}
            stroke={PAPER}
            strokeWidth={2.4}
            paintOrder="stroke"
            strokeLinejoin="round"
          >
            {targetVerdict}
          </text>
        </g>
      )}

      <text
        x={6}
        y={16}
        fontSize={9.5}
        fontFamily={MONO}
        fill={GREEN}
        fontWeight={700}
        stroke={PAPER}
        strokeWidth={2.2}
        paintOrder="stroke"
      >
        {callout}
      </text>
      <text x={6} y={28} fontSize={6.6} fontFamily={MONO} fill={MUTE}>
        {`Москва · солнце 19° · в доме ${floors} этажей`}
      </text>

      <g stroke={MUTE} strokeWidth={0.7} fill="none" opacity={0.7}>
        <path d="M4 12 V4 H12" />
        <path d="M308 4 H316 V12" />
        <path d="M4 208 V216 H12" />
        <path d="M308 216 H316 V208" />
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
      aria-label={`Двор в радиусе 200 метров: занятость ${pressure} из 10, ${cars} машин, ${perCar ?? "—"} квадратных метров двора на машину`}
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
            {busy && (
              <g>
                <rect x={x + 6} y={y + 4} width={18} height={8} rx={2} fill={PAPER} opacity={0.92} />
                <circle cx={x + 10} cy={y + 12.5} r={1.4} fill={INK} />
                <circle cx={x + 20} cy={y + 12.5} r={1.4} fill={INK} />
              </g>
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
        ЗАНЯТОСТЬ ДВОРА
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
        МАШИН В РАДИУСЕ 200 М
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
        МЕСТО ЗАНЯТО
      </text>
      <rect x={104} y={204} width={8} height={8} fill="rgba(194,255,0,0.18)" stroke={GREEN} strokeWidth={0.6} />
      <text x={116} y={211} fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        СВОБОДНО
      </text>
      <text x={252} y={211} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        24 МЕСТА · 200 М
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

          {/* Пеший маршрут до транспорта: тёмная подложка + синяя линия пути. */}
          {route.length > 1 && (
            <g>
              <path d={routePath} fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
              <path d={routePath} fill="none" stroke={ROUTE_BLUE} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
              {routeEnd && (
                <polygon
                  points={`${planX(routeEnd[0])},${planY(routeEnd[1])} ${planX(routeEnd[0]) - 9},${planY(routeEnd[1]) - 4} ${planX(routeEnd[0]) - 9},${planY(routeEnd[1]) + 4}`}
                  transform={`rotate(${routeAngle} ${planX(routeEnd[0])} ${planY(routeEnd[1])})`}
                  fill={ROUTE_BLUE}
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
              {item.height} м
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
              {value > 0 ? `+${value} м` : `${value} м`}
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
            СЕВЕР ↑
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
            Данных о дворе пока нет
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
        className="mt-2 border-t pt-2 text-[10.5px] leading-snug"
        style={{ borderColor: "rgba(17,18,16,0.14)", color: SOFT_INK }}
      >
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-[9px] w-[9px]"
              style={{ background: ACID, border: `1px solid ${INK}` }}
            />
            Ваш дом
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-[9px] w-[9px]"
              style={{ background: "#DCD9D0", border: "1px solid rgba(17,18,16,0.55)" }}
            />
            Соседние дома
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-[9px] w-[9px]" style={{ background: RED }} />
            Близкие стены (до 30 м) и стройки
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-[3px] w-[14px]" style={{ background: ROUTE_BLUE }} />
            Пеший путь к метро или остановке
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden style={{ color: RED, fontFamily: MONO }}>
              ⊗
            </span>
            Места ДТП с пешеходами (ГИБДД)
          </span>
        </div>
        <div className="mt-1.5" style={{ fontFamily: MONO, color: MUTE }}>
          Соседних домов: {footprints.length} · ближе 30 м: {close} · путь к метро:{" "}
          {route.length > 1 ? `${Math.round(routeM)} м` : "нет данных"} · строек: {constructionZones}
        </div>
      </div>
    </div>
  );
}

// --- 05. Путь пешком: прямая по карте и обход ------------------------------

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
        aria-label="Маршруты для этого дома не рассчитаны"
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
          Маршруты для этого дома не рассчитаны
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
  const straightText = Math.round(row.straightM).toLocaleString("ru-RU");
  const walkText = Math.round(row.walkM).toLocaleString("ru-RU");
  const minutesText = Math.round(row.minutes);

  return (
    <svg
      viewBox="0 0 280 128"
      role="img"
      aria-label={`${row.label}: по карте напрямую ${straightText} метров, пешком в обход дорог ${walkText} метров, ${minutesText} минут`}
      className="mx-auto block h-auto w-full max-w-[360px]"
    >
      <text x={266} y={18} textAnchor="end" fontSize={15} fontWeight={700} fontFamily={DISPLAY} fill={tone}>
        ×{ratio.toFixed(1)}
      </text>
      <text x={266} y={26} textAnchor="end" fontSize={6.2} fontFamily={MONO} fill={MUTE}>
        ВО СКОЛЬКО РАЗ ДЛИННЕЕ ПРЯМОЙ
      </text>

      <text x={14} y={44} fontSize={6.4} fontFamily={MONO} fill={MUTE} letterSpacing={0.2}>
        ПО КАРТЕ НАПРЯМУЮ
      </text>
      <text x={266} y={44} textAnchor="end" fontSize={7.5} fontWeight={700} fontFamily={MONO} fill={INK}>
        {straightText} М
      </text>
      <line
        x1={14}
        y1={56}
        x2={14 + straightW}
        y2={56}
        stroke={INK}
        strokeWidth={1.4}
        strokeDasharray="3 3"
      />
      <circle cx={14} cy={56} r={2} fill={INK} />
      <circle cx={14 + straightW} cy={56} r={2.6} fill={PAPER} stroke={INK} strokeWidth={1} />

      <text x={14} y={78} fontSize={6.4} fontFamily={MONO} fill={MUTE} letterSpacing={0.2}>
        ПЕШКОМ В ОБХОД ДОРОГ · {minutesText} МИН
      </text>
      <text x={266} y={78} textAnchor="end" fontSize={7.5} fontWeight={700} fontFamily={MONO} fill={tone}>
        {walkText} М
      </text>
      <path d={zigPath} fill="none" stroke={tone} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={14} cy={86} r={2} fill={tone} />
      <polygon points={`${walkW + 14},86 ${walkW + 6},82 ${walkW + 6},90`} fill={tone} />

      <line x1={14} y1={102} x2={266} y2={102} stroke="rgba(17,18,16,0.18)" strokeWidth={0.7} />
      {Array.from({ length: 13 }).map((_, index) => (
        <line
          key={index}
          x1={14 + index * 21}
          y1={102}
          x2={14 + index * 21}
          y2={98}
          stroke="rgba(17,18,16,0.28)"
          strokeWidth={0.7}
        />
      ))}
      <text x={14} y={98} fontSize={5.5} fontFamily={MONO} fill={MUTE}>
        0
      </text>
      <text x={266} y={98} textAnchor="end" fontSize={5.5} fontFamily={MONO} fill={MUTE}>
        {Math.round(maxM).toLocaleString("ru-RU")} М
      </text>

      <text
        x={140}
        y={122}
        textAnchor="middle"
        fontSize={7}
        fontFamily={MONO}
        fill={SOFT_INK}
        stroke={PAPER}
        strokeWidth={2}
        paintOrder="stroke"
      >
        {`По карте напрямую ${straightText} м, а пешком в обход — ${walkText} м (${minutesText} мин)`}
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

// --- Hero: топография, изометрия квартала и лимб --------------------------
// Ненавязчивая композиция первого экрана: концентрические изохроны,
// аксонометрия 3–4 корпусов, солнечный вектор, компас и координаты.
// Всё — один SVG без внешних зависимостей, чтобы не грузить главную.

/** Замкнутый «органический» контур: круг с мягкой радиальной деформацией. */
function topoBlob(cx: number, cy: number, r: number, seed: number): string {
  const steps = 72;
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const rr =
      r *
      (1 +
        0.045 * Math.sin(3 * a + seed) +
        0.03 * Math.cos(5 * a + seed * 1.7) +
        0.018 * Math.sin(7 * a + seed * 0.6));
    const x = cx + rr * Math.cos(a);
    const y = cy + rr * Math.sin(a) * 0.92;
    d += `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${d}Z`;
}

export function HeroTopoArtSVG({ className }: { className?: string }) {
  const rawId = useId();
  const uid = `hero-${rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "g"}`;
  const cx = 240;
  const cy = 252;
  const ring = 200;

  // Изометрия: x уходит влево-вниз, y — вправо-вниз, z — вверх.
  const iso = (x: number, y: number, z: number): Pt => [
    cx + (x - y) * 0.866,
    cy + 58 + (x + y) * 0.5 - z,
  ];
  const blocks = [
    { x: -72, y: 18, w: 38, d: 30, h: 56, roof: false },
    { x: 28, y: -66, w: 46, d: 28, h: 42, roof: false },
    { x: -32, y: -28, w: 42, d: 42, h: 152, roof: true },
    { x: 30, y: 10, w: 38, d: 38, h: 96, roof: false },
  ].sort((a, b) => a.x + a.y - (b.x + b.y));

  const contours = [62, 84, 107, 130, 154, 179, 204, 226].map((r, i) => ({
    r,
    d: topoBlob(cx, cy, r, i * 0.9 + 0.4),
    accent: i === 4,
  }));

  const ticks = Array.from({ length: 24 }, (_, i) => {
    const deg = i * 15;
    const major = deg % 90 === 0;
    const inner = polar(cx, cy, ring - (major ? 9 : 5), deg);
    const outer = polar(cx, cy, ring, deg);
    return { deg, major, inner, outer };
  });
  const cardinals = [
    { deg: 0, label: "С" },
    { deg: 90, label: "В" },
    { deg: 180, label: "Ю" },
    { deg: 270, label: "З" },
  ];

  return (
    <svg
      viewBox="0 0 480 540"
      role="img"
      aria-label="Топографическая композиция: зоны вокруг дома, аксонометрия квартала из четырёх корпусов, солнечный вектор и компасный лимб"
      className={className}
    >
      <defs>
        <pattern id={`${uid}-grid`} width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="rgba(17,18,16,0.06)" strokeWidth="0.6" />
        </pattern>
        <clipPath id={`${uid}-clip`}>
          <rect x="0" y="0" width="480" height="540" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${uid}-clip)`}>
        <rect x="0" y="0" width="480" height="540" fill={`url(#${uid}-grid)`} />

        {/* Изохроны / топография: тонкие полупрозрачные контуры. */}
        <g fill="none">
          {contours.map((item) => (
            <path
              key={item.r}
              d={item.d}
              stroke={item.accent ? ACID : INK}
              strokeOpacity={item.accent ? 0.55 : item.r < 100 ? 0.3 : 0.2}
              strokeWidth={item.accent ? 1.1 : 0.85}
            />
          ))}
        </g>

        {/* Компасный лимб: 24 засечки, градусные подписи. */}
        <g>
          <circle cx={cx} cy={cy} r={ring} fill="none" stroke={INK} strokeOpacity="0.34" strokeWidth="1" />
          <circle
            cx={cx}
            cy={cy}
            r={ring - 12}
            fill="none"
            stroke={INK}
            strokeOpacity="0.16"
            strokeWidth="0.7"
            strokeDasharray="2 5"
          />
          {ticks.map((tick) => (
            <line
              key={tick.deg}
              x1={tick.inner[0]}
              y1={tick.inner[1]}
              x2={tick.outer[0]}
              y2={tick.outer[1]}
              stroke={INK}
              strokeOpacity={tick.major ? 0.62 : 0.3}
              strokeWidth={tick.major ? 1.2 : 0.8}
            />
          ))}
          {cardinals.map((item) => {
            const [x, y] = polar(cx, cy, ring + 20, item.deg);
            return (
              <text
                key={item.label}
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={MUTE}
                fontFamily={MONO}
                fontSize="9"
                letterSpacing="0.08em"
              >
                {item.label}
              </text>
            );
          })}
        </g>

        {/* Аксонометрия квартала: фронт, боковина, крыша и этажные линии. */}
        <g>
          {blocks.map((b) => {
            const p = (x: number, y: number, z: number) => iso(b.x + x, b.y + y, z);
            const topPts = [p(0, 0, b.h), p(b.w, 0, b.h), p(b.w, b.d, b.h), p(0, b.d, b.h)]
              .map((pt) => pt.join(","))
              .join(" ");
            const frontPts = [p(0, b.d, b.h), p(b.w, b.d, b.h), p(b.w, b.d, 0), p(0, b.d, 0)]
              .map((pt) => pt.join(","))
              .join(" ");
            const sidePts = [p(b.w, 0, b.h), p(b.w, b.d, b.h), p(b.w, b.d, 0), p(b.w, 0, 0)]
              .map((pt) => pt.join(","))
              .join(" ");
            const floors: number[] = [];
            for (let z = 14; z < b.h - 6; z += 13) floors.push(z);
            return (
              <g key={`${b.x}-${b.y}`}>
                <polygon points={frontPts} fill="#E5E2D8" stroke={INK} strokeWidth="1.05" strokeLinejoin="miter" />
                <polygon points={sidePts} fill="#D3CFC3" stroke={INK} strokeWidth="1.05" strokeLinejoin="miter" />
                <polygon
                  points={topPts}
                  fill={b.roof ? ACID : PAPER}
                  stroke={INK}
                  strokeWidth="1.05"
                  strokeLinejoin="miter"
                />
                {floors.map((z) => {
                  const a = p(0, b.d, z);
                  const c = p(b.w, b.d, z);
                  const e = p(b.w, 0, z);
                  return (
                    <g key={z}>
                      <line x1={a[0]} y1={a[1]} x2={c[0]} y2={c[1]} stroke={INK} strokeOpacity="0.22" strokeWidth="0.7" />
                      <line x1={c[0]} y1={c[1]} x2={e[0]} y2={e[1]} stroke={INK} strokeOpacity="0.16" strokeWidth="0.7" />
                    </g>
                  );
                })}
                <line
                  x1={p(b.w, b.d, b.h)[0]}
                  y1={p(b.w, b.d, b.h)[1]}
                  x2={p(b.w, b.d, 0)[0]}
                  y2={p(b.w, b.d, 0)[1]}
                  stroke={INK}
                  strokeWidth="1.05"
                />
              </g>
            );
          })}
        </g>

        {/* Солнечный вектор: линия от солнца к крыше tallest-корпуса. */}
        <g>
          <circle cx="364" cy="118" r="10" fill="none" stroke={INK} strokeWidth="1.1" />
          <circle cx="364" cy="118" r="3" fill={INK} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const [x1, y1] = polar(364, 118, 15, deg);
            const [x2, y2] = polar(364, 118, 21, deg);
            return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth="0.9" />;
          })}
          <line
            x1="348"
            y1="132"
            x2="236"
            y2="151"
            stroke={INK}
            strokeOpacity="0.55"
            strokeWidth="0.9"
            strokeDasharray="4 4"
          />
          <text x="300" y="126" fill={MUTE} fontFamily={MONO} fontSize="9" letterSpacing="0.1em">
            19°
          </text>
        </g>

        {/* Прицельные засечки по углам поля. */}
        <g stroke={INK} strokeOpacity="0.5" strokeWidth="1">
          {[
            [28, 34],
            [452, 34],
            [28, 470],
            [452, 470],
          ].map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <line x1={x - 5} y1={y} x2={x + 5} y2={y} />
              <line x1={x} y1={y - 5} x2={x} y2={y + 5} />
            </g>
          ))}
        </g>

        {/* Техническая подпись: координаты и штрих-код. */}
        <g>
          <line x1="28" y1="494" x2="452" y2="494" stroke={INK} strokeOpacity="0.25" strokeWidth="0.8" />
          <text x="28" y="514" fill={SOFT_INK} fontFamily={MONO} fontSize="10" letterSpacing="0.12em">
            55.7558° с.ш. · 37.6173° в.д.
          </text>
          <text x="28" y="528" fill={MUTE} fontFamily={MONO} fontSize="8" letterSpacing="0.16em">
            МОСКВА · ЗОНЫ ДО 250 М · 2026
          </text>
          <g fill={INK} fillOpacity="0.62">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((i) => (
              <rect
                key={i}
                x={344 + i * 5.4}
                y={504 + (i % 3) * 2}
                width={i % 4 === 0 ? 3 : 1.6}
                height={14 - (i % 3) * 3}
              />
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
}

// --- Пиктограммы факторов и пресетов --------------------------------------

export type RiskGlyphKind =
  | "transport"
  | "density"
  | "green"
  | "industry"
  | "wind"
  | "access"
  | "home"
  | "floor-sun"
  | "parking"
  | "solar"
  | "alert"
  | "hidden";

export function RiskGlyphSVG({
  kind,
  tone = INK,
  className,
}: {
  kind: RiskGlyphKind;
  tone?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 36 36"
      role="img"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
      stroke={tone}
      strokeWidth="1.2"
      strokeLinecap="square"
      strokeLinejoin="miter"
    >
      {kind === "transport" && (
        <>
          <path d="M3 31 16 6" />
          <path d="M10 32 23 7" />
          <line x1="7" y1="18" x2="10" y2="18" />
          <line x1="12" y1="14" x2="15" y2="14" />
          <path d="M26 24a7 7 0 0 1 7 7" />
          <path d="M23 24a10 10 0 0 1 10 10" />
          <path d="M20 24a13 13 0 0 1 13 13" strokeOpacity="0.45" />
        </>
      )}
      {kind === "density" && (
        <>
          <rect x="5" y="14" width="8" height="16" />
          <rect x="15" y="7" width="8" height="23" />
          <rect x="25" y="18" width="6" height="12" />
          <line x1="3" y1="30.5" x2="33" y2="30.5" />
          <line x1="7" y1="18" x2="11" y2="18" />
          <line x1="17" y1="11" x2="21" y2="11" />
          <line x1="17" y1="15" x2="21" y2="15" />
          <line x1="17" y1="19" x2="21" y2="19" />
          <line x1="27" y1="22" x2="29" y2="22" />
        </>
      )}
      {kind === "green" && (
        <>
          <ellipse cx="18" cy="18" rx="14" ry="10" />
          <ellipse cx="18" cy="18" rx="10" ry="7" strokeOpacity="0.7" />
          <ellipse cx="18" cy="18" rx="6" ry="4" strokeOpacity="0.45" />
          <circle cx="18" cy="18" r="1.5" fill={tone} stroke="none" />
        </>
      )}
      {kind === "industry" && (
        <>
          <line x1="4" y1="30" x2="32" y2="30" />
          <path d="M6 30V19h11v11" />
          <path d="M20 30V11h4v19" />
          <path d="M26 9c2-3 5-2 4 0s-3 1-2 4" strokeOpacity="0.6" />
          <line x1="8" y1="23" x2="15" y2="23" />
          <line x1="8" y1="27" x2="15" y2="27" />
        </>
      )}
      {kind === "wind" && (
        <>
          <circle cx="18" cy="18" r="13" strokeOpacity="0.45" />
          <line x1="18" y1="3" x2="18" y2="8" />
          <line x1="18" y1="28" x2="18" y2="33" />
          <line x1="3" y1="18" x2="8" y2="18" />
          <line x1="28" y1="18" x2="33" y2="18" />
          <path d="M9 22c4-8 14-8 18 0" />
          <path d="M24 21l3 1-1 3" />
          <path d="M13 12h6a2.5 2.5 0 1 0-2.5-2.5" strokeOpacity="0.65" />
        </>
      )}
      {kind === "access" && (
        <>
          <path d="M7 28 14 17l10 5 6-11" strokeDasharray="2 2" />
          <circle cx="7" cy="28" r="2.3" fill={PAPER} />
          <circle cx="14" cy="17" r="2.3" fill={PAPER} />
          <circle cx="24" cy="22" r="2.3" fill={PAPER} />
          <circle cx="30" cy="11" r="2.3" fill={tone} />
        </>
      )}
      {kind === "home" && (
        <>
          <path d="M6 30V13l12-7 12 7v17" />
          <line x1="6" y1="30" x2="30" y2="30" />
          <rect x="11" y="16" width="5" height="5" />
          <rect x="20" y="16" width="5" height="5" />
          <path d="M15 30v-6h6v6" />
        </>
      )}
      {kind === "floor-sun" && (
        <>
          <circle cx="26" cy="10" r="4" />
          <line x1="26" y1="2" x2="26" y2="4" />
          <line x1="26" y1="16" x2="26" y2="18" />
          <line x1="18" y1="10" x2="20" y2="10" />
          <line x1="32" y1="10" x2="34" y2="10" />
          <line x1="20.3" y1="4.3" x2="21.7" y2="5.7" />
          <line x1="30.3" y1="14.3" x2="31.7" y2="15.7" />
          <line x1="31.7" y1="4.3" x2="30.3" y2="5.7" />
          <line x1="21.7" y1="14.3" x2="20.3" y2="15.7" />
          <path d="M5 21h17v11H5z" />
          <line x1="5" y1="25" x2="22" y2="25" />
          <line x1="5" y1="29" x2="22" y2="29" />
        </>
      )}
      {kind === "parking" && (
        <>
          <rect x="6" y="4" width="21" height="28" />
          <path d="M12 26V11h5a4 4 0 0 1 0 8h-5" />
          <line x1="31" y1="12" x2="34" y2="12" />
          <line x1="31" y1="22" x2="34" y2="22" />
        </>
      )}
      {kind === "solar" && (
        <>
          <circle cx="18" cy="18" r="7" />
          <line x1="18" y1="2" x2="18" y2="6" />
          <line x1="18" y1="30" x2="18" y2="34" />
          <line x1="2" y1="18" x2="6" y2="18" />
          <line x1="30" y1="18" x2="34" y2="18" />
          <line x1="6.7" y1="6.7" x2="9.5" y2="9.5" />
          <line x1="26.5" y1="26.5" x2="29.3" y2="29.3" />
          <line x1="29.3" y1="6.7" x2="26.5" y2="9.5" />
          <line x1="9.5" y1="26.5" x2="6.7" y2="29.3" />
        </>
      )}
      {kind === "alert" && (
        <>
          <path d="M18 5 33 31H3z" strokeLinejoin="miter" />
          <line x1="18" y1="14" x2="18" y2="23" />
          <circle cx="18" cy="27" r="1.2" fill={tone} stroke="none" />
        </>
      )}
      {kind === "hidden" && (
        <>
          <circle cx="18" cy="18" r="11" strokeDasharray="3 2" />
          <circle cx="18" cy="18" r="4" />
          <line x1="18" y1="3" x2="18" y2="8" />
          <line x1="18" y1="28" x2="18" y2="33" />
          <line x1="3" y1="18" x2="8" y2="18" />
          <line x1="28" y1="18" x2="33" y2="18" />
          <line x1="8.5" y1="8.5" x2="12" y2="12" />
          <line x1="24" y1="24" x2="27.5" y2="27.5" />
        </>
      )}
    </svg>
  );
}

export type PresetGlyphKind = "tower" | "park" | "road";

export function PresetGlyphSVG({
  kind,
  accent = ACID,
  className,
}: {
  kind: PresetGlyphKind;
  accent?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 72"
      role="img"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
      stroke={INK}
      strokeWidth="1.15"
      strokeLinecap="square"
      strokeLinejoin="miter"
    >
      <g strokeOpacity="0.45">
        <line x1="4" y1="64" x2="60" y2="64" />
      </g>
      {kind === "tower" && (
        <>
          <rect x="11" y="30" width="13" height="34" fill={PAPER} />
          <rect x="25" y="14" width="14" height="50" fill={PAPER} />
          <rect x="40" y="36" width="12" height="28" fill={PAPER} />
          <path d="M18 14v-5M24 24h15" />
          <g fill={accent} stroke="none">
            <rect x="15" y="36" width="5" height="2" />
            <rect x="15" y="43" width="5" height="2" />
            <rect x="29" y="20" width="6" height="2" />
            <rect x="29" y="28" width="6" height="2" />
            <rect x="29" y="36" width="6" height="2" />
            <rect x="44" y="42" width="4" height="2" />
            <rect x="44" y="49" width="4" height="2" />
          </g>
        </>
      )}
      {kind === "park" && (
        <>
          <path d="M23 64V40l9-7 9 7v24" fill={PAPER} />
          <path d="M19 40 32 29l13 11" />
          <rect x="29" y="48" width="6" height="9" fill={PAPER} />
          <g fill={accent} stroke="none" strokeOpacity="1">
            <circle cx="53" cy="47" r="5" />
            <rect x="52" y="52" width="2" height="12" fill={INK} />
            <circle cx="10" cy="54" r="4" />
            <rect x="9" y="58" width="2" height="6" fill={INK} />
          </g>
          <path d="M6 35c5-6 13-6 18 0M38 34c5-6 13-6 18 0" strokeOpacity="0.35" />
        </>
      )}
      {kind === "road" && (
        <>
          <path d="M8 64V38l12-6 12 6v26" fill={PAPER} />
          <path d="M35 64 63 24" />
          <path d="M42 64 63 33" strokeOpacity="0.55" />
          <path d="M38 64 63 28" strokeDasharray="3 4" strokeOpacity="0.75" />
          <g fill={accent} stroke="none">
            <rect x="13" y="44" width="5" height="2" />
            <rect x="21" y="44" width="5" height="2" />
            <rect x="13" y="51" width="5" height="2" />
            <rect x="21" y="51" width="5" height="2" />
          </g>
        </>
      )}
    </svg>
  );
}

export function PresetScoreDialSVG({
  value,
  tone,
  className,
}: {
  value: number;
  tone: string;
  className?: string;
}) {
  const safe = clamp(value, 0, 10);
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={`Балл ${safe.toFixed(1)} из 10`} className={className}>
      <circle cx="24" cy="24" r={radius} fill="none" stroke="rgba(17,18,16,0.14)" strokeWidth="2.4" />
      <circle
        cx="24"
        cy="24"
        r={radius}
        fill="none"
        stroke={tone}
        strokeWidth="2.4"
        strokeDasharray={`${(circumference * safe) / 10} ${circumference}`}
        transform="rotate(-90 24 24)"
      />
      <text
        x="24"
        y="28"
        textAnchor="middle"
        fill={INK}
        fontFamily={MONO}
        fontSize="12"
        fontWeight="600"
      >
        {safe.toFixed(1)}
      </text>
    </svg>
  );
}
