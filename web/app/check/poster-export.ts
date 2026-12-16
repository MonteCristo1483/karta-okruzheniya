// Вертикальная PNG-карточка досье для Telegram / соцсетей.
//
// 1080×1350 (4:5) — «плакат» в эстетике Marathon 2026: тёмная подложка,
// координатная сетка, кислотная шапка и один экран инженерных показателей.
// Рисуем нативным Canvas 2D без внешних библиотек и без растровых ассетов:
// шрифты берём из next/font, уже загруженные страницей.
//
// Функция чистая в смысле данных: на вход только BuildingDossier и этаж,
// на выходе — скачанный файл dossier-{id}.png. Никакого React и состояния.

import type { BuildingDossier, Comparison } from "./data-loader";
import type { FacadeDir, FacadeSector, SyntheticIndices } from "./synthetic";
import { parkingNoEstimateReasonText } from "./synthetic";
import { verdictTone } from "../report-model";
import { DISCLAIMER_TEXT } from "./terminology";
import {
  buildCompareConclusion,
  buildConclusion,
} from "../conclusion";
import type { Conclusion } from "../conclusion";
import { shareUrlForBuilding, shareUrlForCompare } from "../share";

const W = 1080;
const H = 1350;
const M = 64;

const INK = "#111210";
const PAPER = "#F3F1EC";
const SURFACE = "#171916";
const ACID = "#C2FF00";
const RED = "#FF3300";
const MUTE = "#8D8A80";
const SOFT = "#C9C6BD";
const HAIR = "rgba(243,241,236,0.16)";
const GRID = "rgba(243,241,236,0.05)";
const GRID_MAJOR = "rgba(243,241,236,0.09)";

const DISPLAY = "'Unbounded', 'Arial Black', 'Segoe UI', sans-serif";
const MONO = "'IBM Plex Mono', 'Cascadia Mono', Consolas, monospace";
const UI = "'Manrope', 'Segoe UI', Arial, sans-serif";

// Та же дата снимка данных, что в подвале терминала (из next.config env).
const DATA_SNAPSHOT_DATE = (process.env.NEXT_PUBLIC_DATA_SNAPSHOT_DATE_DISPLAY ?? "").trim();

type Ctx = CanvasRenderingContext2D;

const DIR_ORDER: FacadeDir[] = ["N", "E", "S", "W"];
const DIR_ANGLE: Record<FacadeDir, number> = { N: -90, E: 0, S: 90, W: 180 };
const DIR_LABEL: Record<FacadeDir, string> = { N: "С", E: "В", S: "Ю", W: "З" };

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
    solar?.state === "no_estimate"
      ? "СОЛНЦЕ: НЕТ ДАННЫХ О ВЫСОТЕ"
      : recommended === null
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
  const noEstimate = swarm?.state === "no_estimate";
  const posterPerCar =
    swarm && swarm.m2PerCar !== null ? Math.round(swarm.m2PerCar) : "—";
  drawTile(
    ctx,
    rightX,
    row1,
    tileW,
    tileH,
    "02 // ОЦЕНКА ПАРКОВКИ В ОКРУЖЕНИИ 200 М",
    pressure === null
      ? noEstimate
        ? "НЕТ ОЦЕНКИ"
        : "—"
      : `${Math.round(pressure)} ИЗ 10`,
    pressure === null
      ? noEstimate
        ? [
            "НЕТ ДОСТОВЕРНОЙ ОЦЕНКИ",
            `ПРИЧИНА: ${swarm ? parkingNoEstimateReasonText(swarm.noEstimateReasons) : "—"}`,
            `ОКРУЖЕНИЕ ${synthetic ? Math.round(synthetic.swarm.courtyardM2) : "—"} М² · ${synthetic?.swarm.residential ?? "—"} ЖИЛЫХ`,
          ]
        : [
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

// Одиночный PNG строится из того же заключения, что экран /r/?b=<id>:
// адрес, год с источником, балл + строка достоверности, главные минусы,
// «Проверить лично», каноническая ссылка /r/ и атрибуция OSM.
export type SinglePosterModel = {
  id: number;
  address: string;
  meta: string;
  yearLine: string;
  index: number | null;
  indexLabel: string;
  verdict: string;
  tone: Conclusion["tone"];
  reliabilityLine: string;
  percentileLine: string | null;
  mainMinuses: string[];
  minusesEmptyText: string;
  checks: string[];
  link: string;
  attribution: string;
  disclaimer: string;
  fileName: string;
  conclusion: Conclusion;
};

export function buildSinglePosterModel(
  dossier: BuildingDossier,
  snapshotDate: string = DATA_SNAPSHOT_DATE,
): SinglePosterModel {
  const conclusion = buildConclusion(dossier);
  const floors = dossier.synthetic?.solar.buildingFloors ?? null;
  const meta = [
    conclusion.districtName.toUpperCase(),
    conclusion.yearLine.toUpperCase(),
    floors ? `${floors} ${floorsWord(floors).toUpperCase()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: conclusion.id,
    address: conclusion.address,
    meta,
    yearLine: conclusion.yearLine,
    index: conclusion.showScore ? conclusion.score : null,
    indexLabel:
      conclusion.showScore && conclusion.score !== null
        ? "ИНДЕКС ОКРУЖЕНИЯ 0–10"
        : "ИНДЕКС НЕ СЧИТАЕМ: МАЛО ДАННЫХ",
    verdict: conclusion.verdictTitle,
    tone: conclusion.tone,
    reliabilityLine: conclusion.showScore
      ? `${conclusion.reliabilityLine}${
          snapshotDate ? ` · данные на ${snapshotDate}` : ""
        }`
      : conclusion.reliabilityLine,
    percentileLine:
      conclusion.percentile === null
        ? null
        : `ЛУЧШЕ ${conclusion.percentile}% ДОМОВ РАЙОНА`,
    mainMinuses: conclusion.mainMinuses.map((minus) => minus.text),
    minusesEmptyText: conclusion.minusesEmptyText,
    checks: conclusion.checks.map((check) => check.text),
    link: shareUrlForBuilding(conclusion.id),
    attribution: "© OpenStreetMap contributors · data.mos.ru",
    disclaimer: DISCLAIMER_TEXT,
    fileName: `dossier-${conclusion.id}.png`,
    conclusion,
  };
}

function drawConclusion(ctx: Ctx, model: SinglePosterModel): void {
  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText("ГЛАВНЫЕ МИНУСЫ", M, 1122);

  setFont(ctx, 600, 14, UI);
  ctx.fillStyle = PAPER;
  const minusText =
    model.mainMinuses.length > 0
      ? model.mainMinuses
          .slice(0, 2)
          .map((text) => `— ${text}`)
          .join(" · ")
      : model.minusesEmptyText;
  const minusLines = wrapLimited(ctx, minusText, W - 2 * M, 2);
  let y = 1146;
  for (const line of minusLines) {
    ctx.fillText(line, M, y);
    y += 20;
  }

  const checkY = Math.max(1196, y + 14);
  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = ACID;
  ctx.fillText("ПРОВЕРИТЬ ЛИЧНО", M, checkY);

  setFont(ctx, 500, 14, UI);
  ctx.fillStyle = SOFT;
  const checkText = model.checks[0] ?? "Посмотрите двор вечером и парковку.";
  const checkLines = wrapLimited(ctx, checkText, W - 2 * M, 2);
  checkLines.forEach((line, index) => {
    ctx.fillText(line, M, checkY + 22 + index * 18);
  });
}

function drawHeader(ctx: Ctx, dossier: BuildingDossier, model: SinglePosterModel): void {
  const center = dossier.building.center ?? null;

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
  const address = model.address.toUpperCase();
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

  setFont(ctx, 500, 15, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText(truncate(ctx, model.meta, 660), M, metaY);

  // Гигантский индекс справа — только если известных факторов достаточно.
  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "right";
  ctx.fillText(model.indexLabel, W - M, 126);
  if (model.index !== null) {
    const indexText = model.index.toFixed(1);
    setFont(ctx, 800, 124, DISPLAY);
    const indexWidth = ctx.measureText(indexText).width;
    const suffix = " / 10";
    setFont(ctx, 400, 34, MONO);
    const suffixWidth = ctx.measureText(suffix).width;
    const startX = W - M - indexWidth - suffixWidth;
    setFont(ctx, 800, 124, DISPLAY);
    ctx.fillStyle = ACID;
    ctx.textAlign = "left";
    ctx.fillText(indexText, startX, 232);
    setFont(ctx, 400, 34, MONO);
    ctx.fillStyle = SOFT;
    ctx.fillText(suffix, startX + indexWidth, 232);
  } else {
    setFont(ctx, 500, 15, MONO);
    ctx.fillStyle = SOFT;
    ctx.textAlign = "right";
    ctx.fillText(
      `учтено ${model.conclusion.knownCount} из ${model.conclusion.totalCount} факторов`,
      W - M,
      232,
    );
  }

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle =
    model.tone === "good"
      ? ACID
      : model.tone === "bad"
        ? RED
        : model.tone === "mid"
          ? PAPER
          : MUTE;
  ctx.textAlign = "right";
  ctx.fillText(truncate(ctx, model.verdict, 360), W - M, 264);

  if (model.percentileLine) {
    setFont(ctx, 700, 13, MONO);
    ctx.fillStyle =
      model.conclusion.percentile !== null &&
      (model.conclusion.percentile ?? 0) >= 50
        ? ACID
        : MUTE;
    ctx.textAlign = "right";
    ctx.fillText(model.percentileLine, W - M, 286);
  }

  // Строка достоверности — слева, в две строки, чтобы не терять смысл.
  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = SOFT;
  ctx.textAlign = "left";
  const reliabilityLines = wrapLimited(ctx, model.reliabilityLine, 640, 2);
  reliabilityLines.forEach((line, index) => {
    ctx.fillText(line, M, 282 + index * 16);
  });

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 318);
  ctx.lineTo(W - M, 318);
  ctx.stroke();
}

function drawFooter(ctx: Ctx, model: SinglePosterModel): void {
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 1268);
  ctx.lineTo(W - M, 1268);
  ctx.stroke();

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText(model.attribution.toUpperCase(), M, 1292);

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = SOFT;
  ctx.fillText(truncate(ctx, model.link.toUpperCase(), 640), M, 1314);

  setFont(ctx, 500, 10, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText(truncate(ctx, model.disclaimer, 800), M, 1334);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "right";
  ctx.fillText(`ID ${model.id}`, W - M, 1292);

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText("1080 × 1350 · TELEGRAM 4:5", W - M, 1314);
}

function drawPoster(ctx: Ctx, dossier: BuildingDossier, targetFloor: number | null): void {
  const model = buildSinglePosterModel(dossier);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  drawGrid(ctx);

  drawHeader(ctx, dossier, model);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("РАДАР ОКОН 360°", M, 352);

  const synthetic = dossier.synthetic;
  if (synthetic) {
    drawRadar(ctx, synthetic.facade, synthetic.bestDir);
    if (synthetic.solar.state === "no_estimate") {
      setFont(ctx, 700, 13, MONO);
      ctx.fillStyle = MUTE;
      ctx.textAlign = "center";
      ctx.fillText("НЕТ ДАННЫХ О ВЫСОТЕ СОСЕДНИХ КОРПУСОВ", 790, 520);
      ctx.fillText("СЦЕНАРНУЮ ОЦЕНКУ НЕ СТРОИМ", 790, 546);
    } else {
      drawFloors(ctx, synthetic, targetFloor);
    }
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
  drawConclusion(ctx, model);
  drawFooter(ctx, model);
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

// --- Сравнение двух домов: PNG-постер ?cmp=<A>,<B> -------------------------

export type ComparePosterFactor = {
  key: string;
  label: string;
  value: string;
  weight: number;
  favor: "A" | "B" | "tie";
};

export type ComparePosterDifference = {
  key: string;
  label: string;
  a: string;
  b: string;
  /** Человеческие формулировки — те же, что на экране /r/?cmp= */
  aText: string;
  bText: string;
  favor: "A" | "B" | "tie";
};

export type ComparePosterColumn = {
  slot: "A" | "B";
  id: number;
  address: string;
  district: string;
  meta: string;
  yearLine: string;
  index: number | null;
  verdict: string;
  reliabilityLine: string;
  mainMinuses: string[];
  checks: string[];
  factors: ComparePosterFactor[];
};

export type ComparePosterModel = {
  title: string;
  columns: [ComparePosterColumn, ComparePosterColumn];
  coverageNote: string | null;
  headline: string;
  text: string;
  differences: ComparePosterDifference[];
  snapshot: string;
  disclaimer: string;
  link: string;
  attribution: string;
  fileName: string;
  conclusion: ReturnType<typeof buildCompareConclusion>;
};

/** Имя файла сравнительного постера: karta-sravnenie-<idA>-<idB>.png. */
export function comparePosterFileName(aId: number, bId: number): string {
  return `karta-sravnenie-${aId}-${bId}.png`;
}

function compareFactorValue(value: number | null): string {
  return value === null ? "—" : value.toFixed(2);
}

export function buildComparePosterModel(
  a: BuildingDossier,
  b: BuildingDossier,
  comparison: Comparison,
  snapshotDate: string = DATA_SNAPSHOT_DATE,
): ComparePosterModel {
  const conclusion = buildCompareConclusion(a, b, comparison);
  const ordered = [...comparison.factors].sort(
    (x, y) => y.impact - x.impact || y.weight - x.weight,
  );

  const factorsFor = (slot: "A" | "B"): ComparePosterFactor[] =>
    ordered
      .filter((factor) => (slot === "A" ? factor.a : factor.b) !== null)
      .slice(0, 3)
      .map((factor) => ({
        key: factor.key,
        label: factor.label,
        value: compareFactorValue(slot === "A" ? factor.a : factor.b),
        weight: factor.weight,
        favor: factor.favor,
      }));

  const makeColumn = (
    slot: "A" | "B",
    single: Conclusion,
  ): ComparePosterColumn => ({
    slot,
    id: single.id,
    address: single.address,
    district: single.districtName,
    meta: `${single.districtName} · ${single.yearLine}`,
    yearLine: single.yearLine,
    index: single.showScore ? single.score : null,
    verdict:
      single.showScore && single.score !== null
        ? single.verdictTitle
        : "Индекс не считаем: мало данных",
    reliabilityLine: single.reliabilityLine,
    mainMinuses: single.mainMinuses.map((minus) => minus.text),
    checks: single.checks.map((check) => check.text),
    factors: factorsFor(slot),
  });

  const differences: ComparePosterDifference[] = ordered
    .filter((factor) => factor.a !== null || factor.b !== null)
    .slice(0, 3)
    .map((factor) => {
      const row = conclusion.factors.find((item) => item.key === factor.key);
      return {
        key: factor.key,
        label: factor.label,
        a: compareFactorValue(factor.a),
        b: compareFactorValue(factor.b),
        aText: row?.aText ?? "нет данных",
        bText: row?.bText ?? "нет данных",
        favor: factor.favor,
      };
    });

  return {
    title: "Сравнение домов",
    columns: [makeColumn("A", conclusion.a), makeColumn("B", conclusion.b)],
    coverageNote: comparison.coverageNote,
    headline: comparison.headline,
    text: comparison.text,
    differences,
    snapshot: snapshotDate,
    disclaimer: DISCLAIMER_TEXT,
    link: shareUrlForCompare(conclusion.a.id, conclusion.b.id),
    attribution: "© OpenStreetMap contributors · data.mos.ru",
    fileName: comparePosterFileName(a.building.id, b.building.id),
    conclusion,
  };
}

function wrapLimited(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines = wrapLines(ctx, text, maxWidth);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncate(ctx, `${kept[maxLines - 1]}…`, maxWidth);
  return kept;
}

function drawCompareHeader(ctx: Ctx, model: ComparePosterModel): void {
  const [colA, colB] = model.columns;

  ctx.fillStyle = ACID;
  ctx.fillRect(0, 0, W, 10);

  setFont(ctx, 700, 17, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("КАРТА ОКРУЖЕНИЯ · СРАВНЕНИЕ ДОМОВ", M, 66);

  setFont(ctx, 500, 12, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "right";
  ctx.fillText(`ID ${colA.id} × ${colB.id}`, W - M, 66);

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 88);
  ctx.lineTo(W - M, 88);
  ctx.stroke();

  setFont(ctx, 800, 50, DISPLAY);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "left";
  ctx.fillText(model.title.toUpperCase(), M, 152);

  setFont(ctx, 500, 15, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText(
    truncate(ctx, `${colA.district} vs ${colB.district}`, 540),
    M,
    190,
  );

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "right";
  ctx.fillText("ОТЛИЧИЯ ПО ФАКТОРАМ", W - M, 130);
  if (model.coverageNote) {
    setFont(ctx, 500, 11, MONO);
    ctx.fillStyle = MUTE;
    ctx.fillText(truncate(ctx, model.coverageNote, 420), W - M, 168);
  }

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 240);
  ctx.lineTo(W - M, 240);
  ctx.stroke();
}

function drawCompareColumn(
  ctx: Ctx,
  column: ComparePosterColumn,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const padX = 24;
  const innerX = x + padX;
  const innerW = w - padX * 2;
  const accent = "#3A3B36";

  ctx.fillStyle = SURFACE;
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 5, h);

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText(`ДОМ ${column.slot} · ID ${column.id}`, innerX, y + 32);

  // Адрес: до двух строк, при нехватке места уменьшаем кегль, а не режем смысл.
  const address = column.address.toUpperCase();
  let addrSize = 28;
  let addrLines: string[] = [];
  for (let size = 28; size >= 20; size -= 2) {
    setFont(ctx, 800, size, DISPLAY);
    const wrapped = wrapLines(ctx, address, innerW);
    if (wrapped.length <= 2) {
      addrSize = size;
      addrLines = wrapped.map((line) => truncate(ctx, line, innerW));
      break;
    }
  }
  if (addrLines.length === 0) {
    addrSize = 20;
    setFont(ctx, 800, addrSize, DISPLAY);
    addrLines = wrapLimited(ctx, address, innerW, 2);
  }
  const shownLines = addrLines.slice(0, 2);
  setFont(ctx, 800, addrSize, DISPLAY);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "left";
  shownLines.forEach((line, index) => {
    ctx.fillText(line, innerX, y + 68 + index * 32);
  });

  const metaY = y + 68 + (Math.max(1, shownLines.length) - 1) * 32 + 26;
  setFont(ctx, 500, 12, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText(truncate(ctx, column.meta, innerW), innerX, metaY);

  setFont(ctx, 700, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText("ИНДЕКС ОКРУЖЕНИЯ 0–10", innerX, y + 166);

  const indexText = column.index === null ? "—" : column.index.toFixed(1);
  setFont(ctx, 800, 76, DISPLAY);
  ctx.fillStyle = column.index === null ? MUTE : ACID;
  ctx.textAlign = "left";
  ctx.fillText(indexText, innerX, y + 240);
  const indexW = ctx.measureText(indexText).width;
  setFont(ctx, 400, 24, MONO);
  ctx.fillStyle = SOFT;
  ctx.fillText("/ 10", innerX + indexW + 8, y + 240);

  const tone = verdictTone(column.index);
  setFont(ctx, 600, 14, UI);
  ctx.fillStyle =
    tone === "good" ? ACID : tone === "bad" ? RED : tone === "mid" ? PAPER : MUTE;
  ctx.textAlign = "left";
  ctx.fillText(truncate(ctx, column.verdict, innerW), innerX, y + 278);

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = SOFT;
  ctx.textAlign = "left";
  const reliabilityLines = wrapLimited(
    ctx,
    column.reliabilityLine,
    innerW,
    2,
  );
  reliabilityLines.forEach((line, index) => {
    ctx.fillText(line, innerX, y + 298 + index * 16);
  });

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, y + 332);
  ctx.lineTo(innerX + innerW, y + 332);
  ctx.stroke();

  setFont(ctx, 700, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText("ГЛАВНЫЕ МИНУСЫ", innerX, y + 354);

  setFont(ctx, 600, 13, UI);
  ctx.fillStyle = PAPER;
  const minusText =
    column.mainMinuses.length > 0
      ? column.mainMinuses
          .slice(0, 2)
          .map((text) => `— ${text}`)
          .join(" · ")
      : "Существенных минусов по этим данным не нашли";
  const minusLines = wrapLimited(ctx, minusText, innerW, 2);
  minusLines.forEach((line, index) => {
    ctx.fillText(line, innerX, y + 376 + index * 18);
  });

  setFont(ctx, 700, 11, MONO);
  ctx.fillStyle = ACID;
  ctx.fillText("ПРОВЕРИТЬ ЛИЧНО", innerX, y + 426);

  setFont(ctx, 500, 13, UI);
  ctx.fillStyle = SOFT;
  const checkLines = wrapLimited(
    ctx,
    column.checks[0] ?? "Посмотрите двор вечером и парковку.",
    innerW,
    2,
  );
  checkLines.forEach((line, index) => {
    ctx.fillText(line, innerX, y + 448 + index * 18);
  });
}

function drawCompareVerdict(ctx: Ctx, model: ComparePosterModel): void {
  const x = M;
  const y = 816;
  const w = W - 2 * M;
  const h = 340;
  const innerX = x + 24;
  const innerW = w - 48;

  ctx.fillStyle = SURFACE;
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ACID;
  ctx.fillRect(x, y, 5, h);

  setFont(ctx, 700, 13, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText("ЧЕМ ДОМА ОТЛИЧАЮТСЯ", innerX, y + 34);

  let cy = y + 78;
  setFont(ctx, 800, 26, DISPLAY);
  const headlineLines = wrapLimited(ctx, model.headline, innerW, 2);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "left";
  headlineLines.forEach((line, index) => {
    ctx.fillText(line, innerX, cy + index * 30);
  });
  cy += headlineLines.length * 30;

  setFont(ctx, 500, 13, UI);
  const textLines = wrapLimited(ctx, model.text, innerW, 2);
  ctx.fillStyle = SOFT;
  textLines.forEach((line, index) => {
    ctx.fillText(line, innerX, cy + 4 + index * 18);
  });
  cy += 4 + textLines.length * 18 + 12;

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, cy);
  ctx.lineTo(innerX + innerW, cy);
  ctx.stroke();
  cy += 20;

  setFont(ctx, 700, 11, MONO);
  ctx.fillStyle = MUTE;
  ctx.textAlign = "left";
  ctx.fillText("ГЛАВНЫЕ РАЗЛИЧИЯ", innerX, cy);
  setFont(ctx, 700, 10, MONO);
  ctx.textAlign = "right";
  ctx.fillText("A", innerX + innerW - 120, cy);
  ctx.fillText("B", innerX + innerW, cy);
  cy += 24;

  for (const item of model.differences) {
    setFont(ctx, 600, 13, UI);
    ctx.fillStyle = PAPER;
    ctx.textAlign = "left";
    ctx.fillText(truncate(ctx, item.label, innerW - 160), innerX, cy);

    setFont(ctx, 700, 13, MONO);
    ctx.textAlign = "right";
    ctx.fillStyle = item.favor === "A" ? ACID : SOFT;
    ctx.fillText(item.a, innerX + innerW - 120, cy);
    ctx.fillStyle = item.favor === "B" ? ACID : SOFT;
    ctx.fillText(item.b, innerX + innerW, cy);
    cy += 24;
  }
}

function drawCompareFooter(ctx: Ctx, model: ComparePosterModel): void {
  const [colA, colB] = model.columns;

  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(M, 1266);
  ctx.lineTo(W - M, 1266);
  ctx.stroke();

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = ACID;
  ctx.textAlign = "left";
  ctx.fillText(model.attribution.toUpperCase(), M, 1290);

  setFont(ctx, 500, 11, MONO);
  ctx.fillStyle = SOFT;
  ctx.fillText(
    model.snapshot ? `СНИМОК ДАННЫХ: ${model.snapshot}` : "СНИМОК ДАННЫХ: —",
    M,
    1312,
  );

  setFont(ctx, 500, 10, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText(truncate(ctx, model.disclaimer, 780), M, 1332);

  setFont(ctx, 700, 12, MONO);
  ctx.fillStyle = PAPER;
  ctx.textAlign = "right";
  ctx.fillText(`ID ${colA.id} × ${colB.id}`, W - M, 1290);

  setFont(ctx, 500, 10, MONO);
  ctx.fillStyle = MUTE;
  ctx.fillText(truncate(ctx, model.link.toUpperCase(), 520), W - M, 1312);

  ctx.fillText("1080 × 1350 · TELEGRAM 4:5", W - M, 1332);
}

function drawComparePoster(ctx: Ctx, model: ComparePosterModel): void {
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  drawGrid(ctx);

  drawCompareHeader(ctx, model);

  const colY = 270;
  const colH = 520;
  const colW = 468;
  drawCompareColumn(ctx, model.columns[0], M, colY, colW, colH);
  drawCompareColumn(ctx, model.columns[1], M + colW + 16, colY, colW, colH);

  drawCompareVerdict(ctx, model);
  drawCompareFooter(ctx, model);
}

/**
 * Рисует сравнительный плакат 1080×1350 для пары домов (?cmp=<A>,<B>)
 * в том же визуальном языке, что одиночное досье, и скачивает его как
 * karta-sravnenie-<idA>-<idB>.png.
 */
export async function exportComparePosterPNG(
  a: BuildingDossier,
  b: BuildingDossier,
  comparison: Comparison,
): Promise<void> {
  if (typeof document === "undefined") {
    throw new Error("PNG-сравнение рисуется только в браузере");
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // шрифты могли не загрузиться — Canvas подставит системные
    }
  }

  const model = buildComparePosterModel(a, b, comparison);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D недоступен в этом браузере");

  drawComparePoster(ctx, model);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) throw new Error("Не удалось собрать PNG-сравнение");

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = model.fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
