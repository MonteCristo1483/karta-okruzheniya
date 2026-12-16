// Вертикальная PNG-карточка досье для Telegram / соцсетей.
//
// 1080×1350 (4:5) — «плакат» в эстетике Marathon 2026: тёмная подложка,
// координатная сетка, кислотная шапка и один экран инженерных показателей.
// Рисуем нативным Canvas 2D без внешних библиотек и без растровых ассетов:
// шрифты берём из next/font, уже загруженные страницей.
//
// Функция чистая в смысле данных: на вход только BuildingDossier и этаж,
// на выходе — скачанный файл dossier-{id}.png. Никакого React и состояния.

import type { BuildingDossier, DossierFactor } from "./data-loader";
import type { FacadeDir, FacadeSector, SyntheticIndices } from "./synthetic";
import {
  formatBuildingYearLine,
  formatYearSourceLabel,
  hasBuildingYear,
  isOperationYearFallback,
} from "../year";

const W = 1080;
const H = 1350;
const M = 64;

const INK = "#111210";
const PAPER = "#F3F1EC";
const SURFACE = "#171916";
const ACID = "#C2FF00";
const RED = "#FF3300";
const AMBER = "#FFB000";
const MUTE = "#8D8A80";
const SOFT = "#C9C6BD";
const HAIR = "rgba(243,241,236,0.16)";
const GRID = "rgba(243,241,236,0.05)";
const GRID_MAJOR = "rgba(243,241,236,0.09)";

const DISPLAY = "'Unbounded', 'Arial Black', 'Segoe UI', sans-serif";
const MONO = "'IBM Plex Mono', 'Cascadia Mono', Consolas, monospace";
const UI = "'Manrope', 'Segoe UI', Arial, sans-serif";

type Tag = "CRITICAL" | "WARNING" | "VERIFIED";
type Ctx = CanvasRenderingContext2D;

const DIR_ORDER: FacadeDir[] = ["N", "E", "S", "W"];
const DIR_ANGLE: Record<FacadeDir, number> = { N: -90, E: 0, S: 90, W: 180 };
const DIR_LABEL: Record<FacadeDir, string> = { N: "С", E: "В", S: "Ю", W: "З" };

const TAG_LABEL: Record<Tag, string> = {
  CRITICAL: "Проблема",
  WARNING: "Внимание",
  VERIFIED: "В норме",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function floorsWord(n: number): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return "этаж";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "этажа";
  return "этажей";
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function setFont(ctx: Ctx, weight: number, size: number, family: string): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function truncate(ctx: Ctx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, Math.max(0, lo)).trimEnd()}…`;
}

function drawFitted(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: number,
  family: string,
  color: string,
  align: CanvasTextAlign = "left",
): void {
  let size = startSize;
  setFont(ctx, weight, size, family);
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    setFont(ctx, weight, size, family);
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function tagOf(factor: DossierFactor): Tag {
  if (factor.missing || factor.value === null || factor.level === null) return "WARNING";
  if (factor.good) return "VERIFIED";
  // directionText задаёт знак фактора: «чем меньше — тем лучше» или наоборот.
  const fewerBetter = factor.directionText.includes("меньше");
  const critical = fewerBetter ? factor.level === "high" : factor.level === "low";
  return critical ? "CRITICAL" : "WARNING";
}

function tagTone(tag: Tag): { bg: string; fg: string; border: string } {
  if (tag === "CRITICAL") return { bg: RED, fg: INK, border: RED };
  if (tag === "VERIFIED") return { bg: ACID, fg: INK, border: ACID };
  return { bg: "transparent", fg: AMBER, border: AMBER };
}

function drawTag(ctx: Ctx, x: number, y: number, tag: Tag, width = 104): void {
  const tone = tagTone(tag);
  ctx.fillStyle = tone.bg;
  ctx.strokeStyle = tone.border;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, width, 24, 3);
  if (tone.bg !== "transparent") ctx.fill();
  ctx.stroke();
  setFont(ctx, 700, 11, MONO);
  ctx.fillStyle = tone.fg;
  ctx.textAlign = "center";
  ctx.fillText(TAG_LABEL[tag], x + width / 2, y + 16);
}

function drawGrid(ctx: Ctx): void {
  for (let x = 0; x <= W; x += 60) {
    ctx.strokeStyle = x % 300 === 0 ? GRID_MAJOR : GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 60) {
    ctx.strokeStyle = y % 300 === 0 ? GRID_MAJOR : GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }
}

function drawRadar(
  ctx: Ctx,
  facade: SyntheticIndices["facade"],
  bestDir: FacadeDir | null,
): void {
  const cx = 298;
  const cy = 540;
  const R = 148;

  ctx.fillStyle = "rgba(243,241,236,0.025)";
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Кольца дистанций: 30 / 60 / 120 м.
  for (const meters of [30, 60, 120]) {
    const r = (meters / 120) * R;
    ctx.strokeStyle = "rgba(243,241,236,0.13)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    setFont(ctx, 500, 10, MONO);
    ctx.fillStyle = MUTE;
    ctx.textAlign = "left";
    ctx.fillText(`${meters}`, cx + r * 0.71 + 4, cy - r * 0.71 - 2);
  }

  const toneOf = (sector: FacadeSector): string =>
    sector.advice === "TAKE" ? ACID : sector.advice === "AVOID" ? RED : "#B9B6AD";

  for (const dir of DIR_ORDER) {
    const angle = DIR_ANGLE[dir];
    const sector = facade.find((item) => item.dir === dir);
    const rad = (angle * Math.PI) / 180;
    const half = Math.PI / 4 - 0.03;

    // Сектор 90°: лёгкая заливка по совету.
    ctx.fillStyle =
      sector?.advice === "TAKE"
        ? "rgba(194,255,0,0.08)"
        : sector?.advice === "AVOID"
          ? "rgba(255,51,0,0.10)"
          : "rgba(243,241,236,0.03)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R - 4, rad - half, rad + half);
    ctx.closePath();
    ctx.fill();

    // Ося N/E/S/W.
    ctx.strokeStyle = "rgba(243,241,236,0.22)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(rad) * R, cy + Math.sin(rad) * R);
    ctx.stroke();
    ctx.setLineDash([]);

    // Сторона света снаружи.
    setFont(ctx, 700, 15, MONO);
    ctx.fillStyle = PAPER;
    ctx.textAlign = "center";
    ctx.fillText(DIR_LABEL[dir], cx + Math.cos(rad) * (R + 20), cy + Math.sin(rad) * (R + 20) + 5);

    if (!sector) continue;
    const tone = toneOf(sector);
    const meters = sector.neighborM;
    if (meters !== null) {
      const r = Math.max(14, (clamp(meters, 0, 120) / 120) * (R - 8));
      ctx.strokeStyle = tone;
      ctx.lineWidth = sector.status === "CRITICAL" ? 5 : 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, rad - 0.62, rad + 0.62);
      ctx.stroke();
    }

    // Метры до стены соседа.
    const label =
      meters === null ? "—" : meters > 120 ? "120+" : `${Math.round(meters)}`;
    setFont(ctx, 700, 13, MONO);
    ctx.fillStyle = tone;
    ctx.textAlign = "center";
    const labelR = meters === null ? R * 0.58 : Math.max(32, (clamp(meters, 0, 120) / 120) * (R - 8) - 18);
    ctx.fillText(label, cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR + 4);
  }

  // Центр дома.
  ctx.fillStyle = INK;
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.5;
  roundRect(ctx, cx - 11, cy - 11, 22, 22, 2);
  ctx.fill();
  ctx.stroke();

  // Луч «куда брать окна».
  if (bestDir) {
    const rad = (DIR_ANGLE[bestDir] * Math.PI) / 180;
    ctx.strokeStyle = ACID;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(rad) * (R - 24), cy + Math.sin(rad) * (R - 24));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "center";
  ctx.fillText("М ДО СТЕНЫ · 360°", cx, 712);
}

function floorY(floor: number, floors: number, topY: number, baseY: number): number {
  const f = clamp(floor, 1, floors);
  return baseY - ((f - 1) / Math.max(1, floors - 1)) * (baseY - topY);
}

function drawFloors(
  ctx: Ctx,
  synthetic: SyntheticIndices | null,
  targetFloor: number | null,
): void {
  const topY = 392;
  const baseY = 690;
  const towerX = 716;
  const towerW = 116;
  const towerRight = towerX + towerW;

  const solar = synthetic?.solar ?? null;
  const floors = Math.max(
    1,
    solar?.buildingFloors ?? Math.max(1, Math.round((solar?.heightM ?? 24) / 3)),
  );
  const recommended = solar?.recommendedFloor ?? null;
  const boundaryFloor = recommended ?? 1;
  const boundaryY = floorY(boundaryFloor, floors, topY, baseY);

  // Тень ниже порога, солнце выше.
  ctx.fillStyle = "rgba(255,51,0,0.10)";
  ctx.fillRect(600, boundaryY, 364, baseY - boundaryY);
  ctx.fillStyle = "rgba(194,255,0,0.07)";
  ctx.fillRect(600, topY, 364, boundaryY - topY);

  // Корпус дома.
  ctx.fillStyle = "#1D1F1B";
  ctx.strokeStyle = "rgba(243,241,236,0.55)";
  ctx.lineWidth = 1.5;
  ctx.fillRect(towerX, topY, towerW, baseY - topY);
  ctx.strokeRect(towerX, topY, towerW, baseY - topY);

  // Шахматка квартир: тонкие линии каждые 3 этажа.
  const step = floors > 24 ? 5 : floors > 12 ? 2 : 1;
  ctx.strokeStyle = "rgba(243,241,236,0.18)";
  ctx.lineWidth = 1;
  for (let f = 1; f <= floors; f += 1) {
    const y = floorY(f, floors, topY, baseY);
    ctx.beginPath();
    ctx.moveTo(towerX, y + 0.5);
    ctx.lineTo(towerRight, y + 0.5);
    ctx.stroke();
    if (f === 1 || f === floors || f % step === 0) {
      setFont(ctx, 500, 10, MONO);
      ctx.fillStyle = MUTE;
      ctx.textAlign = "right";
      ctx.fillText(String(f), towerX - 8, y + 3.5);
    }
  }

  // Граница тени.
  ctx.strokeStyle = ACID;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(towerRight + 4, boundaryY);
  ctx.lineTo(982, boundaryY);
  ctx.stroke();
  ctx.setLineDash([]);
  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText(
    recommended !== null && recommended > floors
      ? "ТЕНЬ НА ВСЕХ ЭТ."
      : `ЭТАЖ ≥ ${boundaryFloor}`,
    towerRight + 10,
    boundaryY - 7,
  );

  if (boundaryFloor > 1) {
    setFont(ctx, 500, 10, MONO);
    ctx.fillStyle = "rgba(243,241,236,0.55)";
    ctx.fillText("Тень", towerRight + 10, Math.min(baseY - 8, boundaryY + 18));
  }

  // Целевой этаж: линия TARGET // XF.
  if (targetFloor !== null) {
    const tf = clamp(targetFloor, 1, floors);
    const y = floorY(tf, floors, topY, baseY);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(towerX - 14, y);
    ctx.lineTo(982, y);
    ctx.stroke();
    setFont(ctx, 700, 13, MONO);
    ctx.fillStyle = PAPER;
    ctx.textAlign = "right";
    ctx.fillText(`Ваш этаж: ${tf}`, towerX - 18, y - 7);
  }

  // Солнце.
  ctx.strokeStyle = ACID;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(986, 404, 12, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(986 + Math.cos(a) * 16, 404 + Math.sin(a) * 16);
    ctx.lineTo(986 + Math.cos(a) * 22, 404 + Math.sin(a) * 22);
    ctx.stroke();
  }

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "center";
  ctx.fillText("ЭТАЖИ ДОМА · ГРАНИЦА ТЕНИ", 790, 712);
}

function drawTile(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  value: string,
  lines: string[],
  accent: string,
): void {
  ctx.fillStyle = SURFACE;
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 5, h);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText(truncate(ctx, title, w - 40), x + 20, y + 30);

  drawFitted(ctx, value, x + 20, y + 82, w - 40, 40, 22, 800, DISPLAY, PAPER, "left");

  lines.slice(0, 3).forEach((line, index) => {
    setFont(ctx, 500, 14, MONO);
    ctx.fillStyle = index === 0 ? PAPER : SOFT;
    ctx.textAlign = "left";
    ctx.fillText(truncate(ctx, line, w - 40), x + 20, y + 112 + index * 21);
  });
}

function dirLabel(facade: SyntheticIndices["facade"], dir: FacadeDir | null): string {
  if (!dir) return "—";
  return facade.find((item) => item.dir === dir)?.label ?? dir;
}

function adviceLabel(advice: FacadeSector["advice"] | undefined): string {
  if (advice === "TAKE") return "БРАТЬ";
  if (advice === "AVOID") return "ИЗБЕГАТЬ";
  return "НЕЙТРАЛЬНО";
}

function drawMetrics(ctx: Ctx, dossier: BuildingDossier): void {
  const synthetic = dossier.synthetic;
  const solar = synthetic?.solar ?? null;
  const facade = synthetic?.facade ?? [];
  const bestDir = synthetic?.bestDir ?? null;
  const bestSector = facade.find((item) => item.dir === bestDir);
  const minWall = solar?.minWallDistM ?? null;
  const recommended = solar?.recommendedFloor ?? null;
  const solarFloors = solar?.buildingFloors ?? 0;
  const sunLine =
    recommended === null
      ? "СОЛНЦЕ: ЛЮБОЙ ЭТАЖ"
      : recommended > solarFloors
        ? "СОЛНЦЕ: ТЕНЬ НА ВСЕХ ЭТ."
        : `СОЛНЦЕ: ЭТАЖ ≥ ${recommended}`;

  const tileW = 468;
  const leftX = M;
  const rightX = M + tileW + 16;
  const row1 = 736;
  const row2 = row1 + 186;
  const tileH = 170;

  drawTile(
    ctx,
    leftX,
    row1,
    tileW,
    tileH,
    "01 // ОКНА-В-ОКНА И СОЛНЦЕ",
    minWall === null ? "—" : `${Math.round(minWall)} М`,
    [
      sunLine,
      `ОКНА: ${dirLabel(facade, bestDir)} · ${adviceLabel(bestSector?.advice)}`,
      minWall === null ? "СТЕНА СОСЕДА НЕ ОПРЕДЕЛЕНА" : "МИН. ДИСТАНЦИЯ ДО СТЕНЫ СОСЕДА",
    ],
    minWall !== null && minWall < 30 ? RED : ACID,
  );

  const swarm = synthetic?.swarm ?? null;
  const pressure = swarm?.pressure ?? null;
  const posterPerCar =
    swarm && swarm.m2PerCar !== null ? Math.round(swarm.m2PerCar) : "—";
  drawTile(
    ctx,
    rightX,
    row1,
    tileW,
    tileH,
    "02 // ОЦЕНКА ПАРКОВКИ В ОКРУЖЕНИИ 200 М",
    pressure === null ? "—" : `${Math.round(pressure)} ИЗ 10`,
    pressure === null
      ? [
          "НЕТ ЖИЛЫХ КОРПУСОВ",
          `ОКРУЖЕНИЕ ${synthetic ? Math.round(synthetic.swarm.courtyardM2) : "—"} М² · ${synthetic?.swarm.residential ?? "—"} ЖИЛЫХ`,
          "ОЦЕНКА ПАРКОВКИ НЕ СТРОИТСЯ",
        ]
      : [
          `~${swarm?.cars ?? "—"} АВТО · ${posterPerCar} М²/АВТО`,
          `СВОБОДНО ${synthetic ? Math.round(synthetic.swarm.courtyardM2) : "—"} М² · ${synthetic?.swarm.residential ?? "—"} ЖИЛЫХ`,
          "ЭВРИСТИКА, НЕ ИЗМЕРЕНИЕ · 5 — НОРМА 25 М²",
        ],
    pressure !== null && pressure <= 3 ? RED : pressure === null ? MUTE : ACID,
  );

  const safety = synthetic?.safety ?? null;
  const safetyAvailable = safety?.available === true;
  const crashes = safetyAvailable ? safety.crashes250m : null;
  const schoolCrashes =
    safetyAvailable && safety.schoolRouteAvailable ? safety.schoolRouteCrashes : null;
  const transportCrashes =
    safetyAvailable && safety.transportRouteAvailable ? safety.transportRouteCrashes : null;
  drawTile(
    ctx,
    leftX,
    row2,
    tileW,
    tileH,
    "03 // БЕЗОПАСНОСТЬ И СТРОЙКИ",
    crashes === null ? "НЕТ ДАННЫХ · ДТП" : `${crashes} ДТП`,
    [
      `ТЯЖЁЛЫХ: ${safetyAvailable ? safety.severe250m : "—"} · ШКОЛА ${schoolCrashes ?? "—"}`,
      `ПУТЬ К ТРАНСПОРТУ: ${transportCrashes ?? "—"}`,
      `СТРОЙКИ 350 М: ${safety?.constructionCount350m ?? "—"}`,
    ],
    crashes !== null && crashes > 0 ? RED : ACID,
  );

  const detour = synthetic?.detour ?? null;
  const minutesOf = (key: string): string => {
    const row = detour?.rows.find((item) => item.key === key) ?? null;
    return row ? `${Math.max(1, Math.round(row.minutes))} МИН` : "—";
  };
  const transport = detour?.rows.find((row) => row.key === "transport") ?? null;
  drawTile(
    ctx,
    rightX,
    row2,
    tileW,
    tileH,
    "04 // ПЕШАЯ ДОСТУПНОСТЬ (МИНУТЫ)",
    minutesOf("transport"),
    [
      `ТРАНСПОРТ ${minutesOf("transport")} · ШКОЛА ${minutesOf("schools")}`,
      `САД ${minutesOf("kindergartens")} · ПАРК ${minutesOf("parks")}`,
      `МАГАЗИНЫ ${minutesOf("shops")} · ГРАФ УЛИЦ`,
    ],
    transport !== null && transport.minutes > 15 ? RED : ACID,
  );
}

function drawFactors(ctx: Ctx, dossier: BuildingDossier): void {
  const rank: Record<Tag, number> = { CRITICAL: 0, WARNING: 1, VERIFIED: 2 };
  const rows = dossier.factors
    .map((factor) => ({ factor, tag: tagOf(factor) }))
    .sort((a, b) => rank[a.tag] - rank[b.tag] || b.factor.weight - a.factor.weight)
    .slice(0, 3);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText("ТОП-3 ФАКТОРА СРЕДЫ // ЗНАЧЕНИЕ VS НОРМАТИВ", M, 1122);

  if (rows.length === 0) {
    setFont(ctx, 500, 14, MONO);
    ctx.fillStyle = SOFT;
    ctx.fillText("Недостаточно данных для факторов среды", M, 1158);
    return;
  }

  rows.forEach((row, index) => {
    const y = 1140 + index * 38;
    drawTag(ctx, M, y, row.tag);
    setFont(ctx, 700, 18, UI);
    ctx.fillStyle = PAPER;
    ctx.textAlign = "left";
    ctx.fillText(truncate(ctx, row.factor.label.toUpperCase(), 300), M + 120, y + 18);

    const detail =
      row.factor.missing || row.factor.value === null
        ? "НЕТ ДАННЫХ"
        : `ЗНАЧЕНИЕ ${row.factor.value.toFixed(2)} · ВЕС ${row.factor.weight}%`;
    setFont(ctx, 500, 13, MONO);
    ctx.fillStyle = row.tag === "CRITICAL" ? RED : MUTE;
    ctx.textAlign = "right";
    ctx.fillText(truncate(ctx, detail, 360), W - M, y + 18);

    ctx.strokeStyle = "rgba(243,241,236,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M + 120, y + 28);
    ctx.lineTo(W - M, y + 28);
    ctx.stroke();
  });
}

function drawHeader(ctx: Ctx, dossier: BuildingDossier): void {
  const building = dossier.building;
  const center = building.center ?? null;

  ctx.fillStyle = ACID;
  ctx.fillRect(0, 0, W, 10);

  setFont(ctx, 700, 17, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("КАРТА ОКРУЖЕНИЯ · ПАСПОРТ ДОМА", M, 66);

  if (center) {
    setFont(ctx, 500, 12, MONO);
    ctx.fillStyle = MUTE;
    ctx.textAlign = "right";
    ctx.fillText(
      `${center[1].toFixed(4)}N · ${center[0].toFixed(4)}E`,
      W - M,
      66,
    );
  }

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 88);
  ctx.lineTo(W - M, 88);
  ctx.stroke();

  // Адрес: до двух строк, крупно.
  const address = (building.address ?? `ДОМ ${building.id}`).toUpperCase();
  setFont(ctx, 800, 56, DISPLAY);
  let lines = wrapLines(ctx, address, 660);
  if (lines.length > 2) {
    setFont(ctx, 800, 46, DISPLAY);
    lines = wrapLines(ctx, address, 660).slice(0, 2);
  }
  let baseline = 168;
  ctx.fillStyle = PAPER;
  ctx.textAlign = "left";
  for (const line of lines.slice(0, 2)) {
    ctx.fillText(truncate(ctx, line, 660), M, baseline);
    baseline += 58;
  }
  const metaY = baseline - 58 + 36;

  const floors = dossier.synthetic?.solar.buildingFloors ?? null;
  const yearBase =
    isOperationYearFallback(building.year, building.yearSource) ||
    !hasBuildingYear(building.year)
      ? formatBuildingYearLine(building.year, building.yearSource).toUpperCase()
      : String(building.year);
  const yearItem = hasBuildingYear(building.year)
    ? `${yearBase} · ${formatYearSourceLabel(building.yearSource)}`.toUpperCase()
    : yearBase;
  const meta = [
    dossier.districtName.toUpperCase(),
    yearItem,
    floors ? `${floors} ${floorsWord(floors).toUpperCase()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  setFont(ctx, 500, 15, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText(truncate(ctx, meta, 660), M, metaY);

  // Гигантский индекс справа: 8.5 / 10.
  const indexText = building.index === null ? "—" : building.index.toFixed(1);
  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "right";
  ctx.fillText("ИНДЕКС ОКРУЖЕНИЯ 0–10", W - M, 126);

  setFont(ctx, 800, 124, DISPLAY);
  const indexWidth = ctx.measureText(indexText).width;
  const suffix = " / 10";
  setFont(ctx, 400, 34, MONO);
  const suffixWidth = ctx.measureText(suffix).width;
  const startX = W - M - indexWidth - suffixWidth;
  setFont(ctx, 800, 124, DISPLAY);
  ctx.fillStyle = building.index === null ? MUTE : ACID;
  ctx.textAlign = "left";
  ctx.fillText(indexText, startX, 248);
  setFont(ctx, 400, 34, MONO);
  ctx.fillStyle = SOFT;
  ctx.fillText(suffix, startX + indexWidth, 248);

  const percentile = dossier.overallPercentile;
  setFont(ctx, 700, 14, MONO);
  ctx.fillStyle = percentile !== null && percentile >= 50 ? ACID : MUTE;
  ctx.textAlign = "right";
  ctx.fillText(
    percentile === null
      ? "ПЕРЦЕНТИЛЬ НЕДОСТУПЕН"
      : `ЛУЧШЕ ${percentile}% ДОМОВ РАЙОНА`,
    W - M,
    284,
  );

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 314);
  ctx.lineTo(W - M, 314);
  ctx.stroke();
}

function drawFooter(ctx: Ctx, dossier: BuildingDossier): void {
  const id = dossier.building.id;

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 1278);
  ctx.lineTo(W - M, 1278);
  ctx.stroke();

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("Проверено по геометрии и открытым данным Москвы", M, 1304);

  setFont(ctx, 500, 12, MONO);
  ctx.fillStyle = SOFT;
  ctx.fillText(
    `MONTECRISTO1483.GITHUB.IO/KARTA-OKRUZHENIYA/?B=${id}`,
    M,
    1326,
  );

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "right";
  ctx.fillText(`ID ${id}`, W - M, 1304);

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "right";
  ctx.fillText("1080 × 1350 · TELEGRAM 4:5", W - M, 1326);
}

function drawPoster(ctx: Ctx, dossier: BuildingDossier, targetFloor: number | null): void {
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  drawGrid(ctx);

  drawHeader(ctx, dossier);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("РАДАР ОКОН 360°", M, 352);

  const synthetic = dossier.synthetic;
  if (synthetic) {
    drawRadar(ctx, synthetic.facade, synthetic.bestDir);
    drawFloors(ctx, synthetic, targetFloor);
  } else {
    ctx.strokeStyle = HAIR;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(M, 372, 952, 318);
    ctx.setLineDash([]);
    setFont(ctx, 500, 15, MONO);
    ctx.fillStyle = MUTE;
    ctx.textAlign = "center";
    ctx.fillText("НЕДОСТАТОЧНО ГЕОМЕТРИИ РАЙОНА ДЛЯ ПРИБОРОВ", W / 2, 540);
  }

  drawMetrics(ctx, dossier);
  drawFactors(ctx, dossier);
  drawFooter(ctx, dossier);
}

/**
 * Рисует плакат досье 1080×1350 и скачивает его как dossier-{id}.png.
 * Бесплатно на первом экране: каждая карточка несёт ссылку на сервис.
 */
export async function exportDossierPosterPNG(
  dossier: BuildingDossier,
  targetFloor: number | null,
): Promise<void> {
  if (typeof document === "undefined") {
    throw new Error("PNG-досье рисуется только в браузере");
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // шрифты могли не загрузиться — Canvas подставит системные
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D недоступен в этом браузере");

  drawPoster(ctx, dossier, targetFloor);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) throw new Error("Не удалось собрать PNG-досье");

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `dossier-${dossier.building.id}.png`;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
