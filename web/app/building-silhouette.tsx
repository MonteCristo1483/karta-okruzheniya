import type { Silhouette } from "./report-model";

// Минимальный силуэт дома для отчёта: SVG без бинарников.
// Высота — по этажам (первый этаж 1 м, остальные по 3 м), как у экструзии
// на карте; фактическая высота из тайла показывается рядом в отчёте.
const VIEW_W = 160;
const VIEW_H = 190;
const GROUND_Y = 178;
const BODY_X0 = 28;
const BODY_X1 = 132;
const MAX_DRAW_FLOORS = 60;

export default function BuildingSilhouette({
  meters,
  floors,
  heightSource,
}: Silhouette) {
  const safeFloors = Math.max(1, Math.min(MAX_DRAW_FLOORS, floors));
  const totalMeters = 1 + (safeFloors - 1) * 3;
  const scale = 148 / totalMeters;
  const topY = GROUND_Y - totalMeters * scale;
  const roofRise = Math.min(14, totalMeters * scale * 0.08 + 6);
  const bodyTop = topY + roofRise;
  const centerX = (BODY_X0 + BODY_X1) / 2;

  // Линии перекрытий: первый этаж 1 м, дальше каждые 3 м.
  const floorLines: number[] = [];
  let y = GROUND_Y - scale;
  for (let floor = 1; floor < safeFloors; floor++) {
    floorLines.push(y);
    y -= 3 * scale;
  }

  const label =
    `Силуэт дома: ${safeFloors} эт., ${Math.round(meters)} м` +
    (heightSource === "fallback" ? " (высота оценочная)" : "");

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="img"
      aria-label={label}
      className="h-44 w-full"
    >
      <line
        x1="12"
        y1={GROUND_Y + 0.5}
        x2={VIEW_W - 12}
        y2={GROUND_Y + 0.5}
        stroke="#4A4A4A"
        strokeWidth="1"
      />
      <path
        d={`M${BODY_X0} ${GROUND_Y}V${bodyTop}L${centerX} ${topY}L${BODY_X1} ${bodyTop}V${GROUND_Y}Z`}
        fill="#0B0B0B"
        stroke="#C0FE04"
        strokeWidth="1"
        strokeLinejoin="miter"
      />
      <line
        x1={BODY_X0}
        y1={bodyTop}
        x2={BODY_X1}
        y2={bodyTop}
        stroke="#C0FE04"
        strokeWidth="1"
        opacity="0.7"
      />
      {floorLines.map((lineY, index) => (
        <line
          key={index}
          x1={BODY_X0}
          y1={lineY}
          x2={BODY_X1}
          y2={lineY}
          stroke="#F5F5F5"
          strokeWidth="0.7"
          opacity="0.22"
        />
      ))}
    </svg>
  );
}
