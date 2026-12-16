"use client";

// OBJECT // DIAGNOSTIC TERMINAL — MVP /check.
// Проверка и сравнение домов Москвы по 7 факторам v2. Данные — те же, что у
// карты (компактный индекс 153 280 адресов, районы, PMTiles), но страница
// живёт отдельно от карты и не меняет её файлы.
//
// Подача: сначала вердикт и три практических ответа, риски — только топ-3,
// инженерная телеметрия спрятана в свёрнутый аккордеон. Цель — считывание
// главного за 3 секунды, без «приборной панели самолёта».
//
// Компонент рендерится и на главной (/), и на /check/. Прямая ссылка
// ?b=<id> (или ?building=<id>) сразу открывает дом; выбранный дом всегда
// пишется в адресную строку, чтобы ссылкой можно было поделиться.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import BuildingPortrait from "../building-portrait";
import BuildingReport from "../building-report";
import { mapHrefForBuilding, methodologyHref } from "../cross-links";
import {
  VERDICT_HIGH,
  VERDICT_MID,
  buildReportModel,
  formatReason,
  reasonHasValue,
  silhouetteOf,
  v2Verdict,
} from "../report-model";
import { shareUrlForBuilding, shareUrlForCompare } from "../share";
import { ShareFeedback, useShareAction } from "../share-ui";
import {
  BuildingLoadError,
  PRESET_IDS,
  PRO_PRICE_RUB,
  PRO_SCAN_COUNT,
  compareDossiers,
  loadBuildingDossier,
  loadSearchEntries,
  locationBalance,
  parseSearchQuery,
  searchAddresses,
  searchEntryById,
  siteChecks,
} from "./data-loader";
import type {
  BuildingDossier,
  BuildingLoadErrorKind,
  NormTag,
  SearchEntry,
} from "./data-loader";
import { DISCLAIMER_TEXT, ENVIRONMENT_INDEX_TERM } from "./terminology";
import { formatBuildingYearLabelWithSource } from "../year";
import {
  CourtyardMatrixSVG,
  HeroTopoArtSVG,
  PresetGlyphSVG,
  PresetScoreDialSVG,
  RiskGlyphSVG,
  SectorRadarSVG,
  SitePlanSVG,
  SolarCrossSectionSVG,
  VsTugOfWarSVG,
  WalkAccessSVG,
} from "./graphics";
import type { PresetGlyphKind, RiskGlyphKind } from "./graphics";
import { exportComparePosterPNG, exportDossierPosterPNG } from "./poster-export";
import {
  deleteParamIgnoreCase,
  getParamIgnoreCase,
  parseCompareParam,
  parseHouseId,
  walkTimes,
  walkTimesLabel,
  walkTimesNumber,
} from "./terminal-helpers";
import {
  activeNoiseM,
  isNeighborClose,
  isNoiseClose,
  isNoiseFar,
  isNoiseWarn,
  isOpenFacadeSector,
  isQuietCourtyardSide,
  isSideQuiet,
  isWallTight,
  parkingEstimateNote,
  parkingPressureWord,
  parkingStateReason,
  parkingVerdict,
  summarizeFacade,
} from "./synthetic";
import type {
  FacadeDir,
  FacadeSector,
  FacadeStatus,
  NoiseKind,
  SyntheticIndices,
} from "./synthetic";

const INK = "#111210";
const PAPER = "#F3F1EC";
const SURFACE = "#FBFAF5";
const ACID = "#C2FF00";
const AMBER = "#F59E0B";
const RED = "#FF3300";
const MUTE = "#6E6C64";
const HAIR = "rgba(17,18,16,0.14)";
const SOFT_INK = "#43423C";

const SCAN_KEY = "check-demo-scans";
const DATA_SNAPSHOT_DATE = (process.env.NEXT_PUBLIC_DATA_SNAPSHOT_DATE_DISPLAY ?? "").trim();
const BUILD_DATE = (process.env.NEXT_PUBLIC_REPORT_DATE_DISPLAY ?? "").trim();

// Выбранный дом всегда в адресной строке (?b=<id>): такую ссылку можно
// скинуть другу — она откроет терминал сразу на этом доме.
function writeHouseParam(id: number) {
  try {
    const url = new URL(window.location.href);
    for (const key of ["building", "view", "cmp", "b"]) {
      deleteParamIgnoreCase(url.searchParams, key);
    }
    url.searchParams.set("b", String(id));
    window.history.replaceState(null, "", url.toString());
  } catch {
    // history недоступен — ссылка просто останется прежней
  }
}

// Сравнение двух домов в адресной строке: ?cmp=<A>,<B>.
function writeCompareParam(aId: number, bId: number) {
  try {
    const url = new URL(window.location.href);
    for (const key of ["building", "view", "b", "cmp"]) {
      deleteParamIgnoreCase(url.searchParams, key);
    }
    url.searchParams.set("cmp", `${aId},${bId}`);
    window.history.replaceState(null, "", url.toString());
  } catch {
    // history недоступен — ссылка просто останется прежней
  }
}

function pairKeyIds(aId: number, bId: number): string {
  return `${Math.min(aId, bId)}:${Math.max(aId, bId)}`;
}

const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";
const UI = "var(--font-ui-src, 'Manrope', system-ui, sans-serif)";

type Mode = "single" | "vs";
type Slot = "A" | "B";

function fmtIndex(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}

function fmtFactor(value: number | null): string {
  return value === null ? "—" : value.toFixed(2);
}

function fmtDelta(value: number | null, digits = 1): string {
  if (value === null) return "—";
  if (Math.abs(value) < 0.05) return (0).toFixed(digits);
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
}

function scoreChipStyle(score: number | null): { background: string; color: string } {
  if (score === null) return { background: "#D8D5CC", color: INK };
  if (score >= VERDICT_HIGH) return { background: ACID, color: INK };
  if (score >= VERDICT_MID) return { background: INK, color: PAPER };
  return { background: RED, color: PAPER };
}

function tagStyle(tag: NormTag): { background: string; color: string; border: string } {
  if (tag === "VERIFIED") return { background: ACID, color: INK, border: INK };
  if (tag === "CRITICAL") return { background: RED, color: PAPER, border: RED };
  return { background: INK, color: PAPER, border: INK };
}

const TAG_TEXT: Record<NormTag, string> = {
  CRITICAL: "Проблема",
  WARNING: "Внимание",
  VERIFIED: "Отлично",
};

const FACADE_STATUS_TEXT: Record<FacadeStatus, string> = {
  CRITICAL: "Проблема",
  WARNING: "Средне",
  OPTIMAL: "В норме",
};

/** Русский падеж стороны света: «на юг», «на востоке». */
const DIR_TO: Record<string, string> = {
  Север: "север",
  Восток: "восток",
  Юг: "юг",
  Запад: "запад",
};

const DIR_AT: Record<string, string> = {
  Север: "севере",
  Восток: "востоке",
  Юг: "юге",
  Запад: "западе",
};

const DIR_FROM: Record<string, string> = {
  Север: "севера",
  Восток: "востока",
  Юг: "юга",
  Запад: "запада",
};

const SOLAR_TIME: Record<string, string> = {
  E: "утром",
  S: "днём",
  W: "вечером",
};

const DIR_UPPER: Record<FacadeDir, string> = {
  N: "СЕВЕР",
  E: "ВОСТОК",
  S: "ЮГ",
  W: "ЗАПАД",
};

function floorsOfHeight(height: number | null | undefined): number | null {
  if (height === null || height === undefined || !Number.isFinite(height)) return null;
  return Math.max(1, Math.round(height / 3));
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function floorsWord(n: number): string {
  return plural(n, "этаж", "этажа", "этажей");
}

function factorTone(factor: { good: boolean; level: string | null }): string {
  if (factor.level === null) return "#A9A69D";
  return factor.good ? INK : RED;
}

function Kicker({
  children,
  color,
  upper = true,
}: {
  children: ReactNode;
  color?: string;
  upper?: boolean;
}) {
  return (
    <div
      className={`text-[11px] font-semibold leading-none tracking-[0.04em]${upper ? " uppercase" : ""}`}
      style={{ fontFamily: MONO, color: color ?? MUTE }}
    >
      {children}
    </div>
  );
}

function SectionHead({
  index,
  title,
  note,
}: {
  index: string;
  title: string;
  note?: string;
}) {
  return (
    <div
      className="relative flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t pt-6"
      style={{ borderColor: INK }}
    >
      <div className="flex items-baseline gap-3 md:gap-5">
        <span className="text-[11px] font-semibold" style={{ fontFamily: MONO, color: MUTE }}>
          {index}
        </span>
        <h2
          className="text-[22px] font-semibold uppercase leading-[1.02] md:text-[30px]"
          style={{ fontFamily: DISPLAY }}
        >
          {title}
        </h2>
      </div>
      {note && (
        <span
          className="text-[11px] leading-relaxed tracking-[0.04em]"
          style={{ fontFamily: MONO, color: MUTE }}
        >
          {note}
        </span>
      )}
    </div>
  );
}

function Tag({ tag }: { tag: NormTag }) {
  const style = tagStyle(tag);
  return (
    <span
      className="inline-block whitespace-nowrap border px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em]"
      style={{ ...style, fontFamily: MONO }}
    >
      {TAG_TEXT[tag]}
    </span>
  );
}

// --- Hero: витринные пресеты и легенда пиктограмм -------------------------

type PresetVisual = {
  kind: PresetGlyphKind;
  score: number;
  caption: string;
};

// Баллы пресетов — те же, что показывает терминал после загрузки дома.
const PRESET_VISUALS: Record<number, PresetVisual> = {
  28121119: { kind: "tower", score: 5.9, caption: "плотный центр" },
  105651752: { kind: "park", score: 8.5, caption: "камерный двор" },
  310686398: { kind: "road", score: 3.6, caption: "у магистрали" },
};

function presetTone(score: number): string {
  if (score >= VERDICT_HIGH) return ACID;
  if (score >= VERDICT_MID) return AMBER;
  return RED;
}

function shortAddress(address: string | null | undefined): string {
  if (!address) return "адрес уточняется";
  const short = address
    .replace(/\bнабережная\b/g, "наб.")
    .replace(/\bулица\b/g, "ул.")
    .replace(/\bпереулок\b/g, "пер.")
    .replace(/\bпроспект\b/g, "пр-т");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

function PresetVisualCards({
  presets,
  onChoose,
  slot,
}: {
  presets: readonly { id: number; tag: string; entry: SearchEntry | null }[];
  onChoose: (id: number) => void;
  slot?: "A" | "B";
}) {
  return (
    <div>
      <div className="mb-2 text-[11px] leading-snug md:text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
        Примеры разбора реальных домов Москвы:
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {presets.map((preset) => {
          const visual = PRESET_VISUALS[preset.id] ?? {
            kind: "tower" as PresetGlyphKind,
            score: 5,
            caption: "городской дом",
          };
          const tone = presetTone(visual.score);
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChoose(preset.id)}
              className="flex min-h-[72px] items-stretch gap-2.5 border p-2.5 text-left transition-transform hover:-translate-y-0.5 md:min-h-[86px] md:gap-3 md:p-3"
              style={{ borderColor: HAIR, background: SURFACE }}
            >
              <span
                className="flex w-[44px] shrink-0 items-center justify-center border-r pr-2.5 md:w-[50px] md:pr-3"
                style={{ borderColor: HAIR }}
              >
                <PresetGlyphSVG kind={visual.kind} accent={tone} className="h-[42px] w-[36px] md:h-[48px] md:w-[40px]" />
              </span>
              <span className="min-w-0 flex-1 py-0.5">
                <span
                  className="block text-[11px] uppercase tracking-[0.04em]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  {preset.tag}
                </span>
                <span className="mt-1 block truncate text-[12px] font-semibold leading-tight md:text-[13px]">
                  {shortAddress(preset.entry?.address)}
                </span>
                <span
                  className="mt-0.5 block text-[11px] tracking-[0.04em] md:text-[11px]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  {visual.caption}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end justify-between">
                <PresetScoreDialSVG value={visual.score} tone={tone} className="h-9 w-9 md:h-10 md:w-10" />
                <span
                  className="text-[11px] uppercase tracking-[0.04em]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  /10
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {slot && (
        <span
          className="mt-2 block text-[11px] tracking-[0.04em]"
          style={{ fontFamily: MONO, color: MUTE }}
        >
          выбранный дом попадёт в {slot === "A" ? "первую" : "вторую"} карточку
        </span>
      )}
    </div>
  );
}

const RISK_GLYPH: Record<string, RiskGlyphKind> = {
  quiet: "transport",
  transport: "transport",
  density: "density",
  green: "green",
  industry: "industry",
  wind: "wind",
  access: "access",
  home: "home",
  solar: "solar",
};

function riskGlyphKind(key: string): RiskGlyphKind {
  return RISK_GLYPH[key] ?? "hidden";
}

/** Шкала 0–10 с отметкой нормы (7.0) и текущим значением. */
function FactorScale({ value, tone }: { value: number | null; tone: string }) {
  const pct = value === null ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="mt-2.5">
      <div className="relative h-1.5" style={{ background: "rgba(17,18,16,0.1)" }}>
        <div className="h-full" style={{ width: `${pct}%`, background: tone }} />
        <span
          className="absolute -top-1 h-3.5 w-px"
          style={{ left: "70%", background: INK, opacity: 0.65 }}
          aria-hidden
        />
      </div>
      <div
        className="relative mt-1 flex justify-between text-[11px] tracking-[0.04em]"
        style={{ fontFamily: MONO, color: MUTE }}
      >
        <span>0</span>
        <span className="absolute left-[70%] -translate-x-1/2" style={{ color: INK }}>
          норма 7
        </span>
        <span>10</span>
      </div>
    </div>
  );
}

// Компактное объяснение балла в паспорте дома: те же reasons из
// report-model, что в отчёте и на странице методики. Ничего не пересчитываем
// и не дублируем большую таблицу — свёрнуто по умолчанию.
function WhyScoreBlock({ dossier }: { dossier: BuildingDossier }) {
  const model = useMemo(() => buildReportModel(dossier.building), [dossier.building]);
  const info = model.compactInfo;
  const reasons = info?.reasons ?? [];
  return (
    <div className="mt-4 max-w-[560px]">
      <details
        data-testid="passport-why-score"
        className="border"
        style={{ borderColor: HAIR, background: PAPER }}
      >
        <summary className="cursor-pointer px-3 py-2.5 text-[12px] font-semibold leading-snug" style={{ fontFamily: MONO, color: INK }}>
          Почему такой балл{" "}
          <span className="text-[11px] font-normal" style={{ color: MUTE }}>
            · {reasons.length || 7} факторов, вес и значение
          </span>
        </summary>
        <div className="border-t px-3 pb-3 pt-2.5" style={{ borderColor: HAIR }}>
          <p className="text-[11px] leading-relaxed" style={{ color: SOFT_INK }}>
            Вес — доля влияния фактора в индексе, значение 0–1 — сторона
            фактора по открытым данным. Для шума, промзон и плотности меньше —
            лучше.
          </p>
          {reasons.length > 0 ? (
            <ul className="mt-2">
              {reasons.map((reason) => {
                const value = reasonHasValue(reason) ? (reason.value as number) : null;
                const tone =
                  value === null
                    ? "#A9A69D"
                    : reason.tone === "bad"
                      ? RED
                      : reason.tone === "good"
                        ? INK
                        : SOFT_INK;
                return (
                  <li
                    key={reason.key}
                    className="border-b py-2.5"
                    style={{ borderColor: HAIR }}
                    data-testid={`why-reason-${reason.key}`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-[13px] font-semibold leading-snug">
                        {reason.label}
                      </span>
                      <span
                        className="shrink-0 text-[11px]"
                        style={{ fontFamily: MONO, color: MUTE }}
                      >
                        вес {reason.weight}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug" style={{ color: SOFT_INK }}>
                      {formatReason(reason)}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 min-w-0 flex-1" style={{ background: HAIR }} aria-hidden>
                        <div
                          className="h-full"
                          style={{
                            width: `${value === null ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 100)}%`,
                            background: tone,
                          }}
                        />
                      </div>
                      <span
                        className="w-9 shrink-0 text-right text-[11px] font-semibold"
                        style={{ fontFamily: MONO, color: tone }}
                      >
                        {value === null ? "—" : value.toFixed(2)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-[12px] leading-snug" style={{ color: MUTE }}>
              Нет разбивки по факторам: для дома не загружены значения.
            </p>
          )}
          <div
            className="mt-2.5 text-[11px] leading-relaxed"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            {reasons.length || 7} факторов · сумма весов {info?.weightTotal ?? 100} ·
            источник: {info?.source ?? "config/scoring.json"}
          </div>
        </div>
      </details>
      <p className="mt-2 text-[11px] leading-relaxed" style={{ color: SOFT_INK }}>
        Это оценка по открытым данным (OSM, data.mos.ru, ГИС ЖКХ), не является
        замером или оценкой стоимости.{" "}
        <a
          href={methodologyHref()}
          data-testid="passport-methodology-link"
          className="font-semibold underline decoration-dotted underline-offset-4"
          style={{ color: INK }}
        >
          Методика и источники →
        </a>
      </p>
    </div>
  );
}

function FactorTable({ dossier }: { dossier: BuildingDossier }) {
  return (
    <div>
      {dossier.factors.map((factor, i) => (
        <div
          key={factor.key}
          className="grid grid-cols-[20px_minmax(0,1fr)_minmax(0,0.6fr)_64px] items-center gap-2 border-b py-2.5 md:grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_120px_72px]"
          style={{ borderColor: HAIR }}
        >
          <span className="text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold md:text-[14px]">{factor.label}</div>
            <div
              className="hidden text-[11px] tracking-[0.04em] md:block"
              style={{ fontFamily: MONO, color: MUTE }}
            >
              {factor.missing ?? factor.directionText}
            </div>
          </div>
          <div className="hidden md:block">
            <div className="h-1 w-full" style={{ background: "rgba(17,18,16,0.1)" }}>
              <div
                className="h-full"
                style={{
                  width: `${Math.round((factor.value ?? 0) * 100)}%`,
                  background: factorTone(factor),
                }}
              />
            </div>
          </div>
          <span className="text-right text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
            {factor.weight}%
          </span>
          <span
            className="text-right text-[13px] font-semibold md:text-[14px]"
            style={{ fontFamily: MONO, color: factorTone(factor) }}
          >
            {fmtFactor(factor.value)}
          </span>
        </div>
      ))}
      <div
        className="pt-3 text-[11px] leading-relaxed tracking-[0.04em]"
        style={{ fontFamily: MONO, color: MUTE }}
      >
        Вес фактора в оценке. Для шума, промзон и плотности меньше — лучше
      </div>
    </div>
  );
}

const DIR_ARROW: Record<FacadeDir, string> = { N: "↑", E: "→", S: "↓", W: "←" };

function facadeChipStyle(status: FacadeStatus): CSSProperties {
  if (status === "CRITICAL") return { background: RED, color: PAPER };
  if (status === "OPTIMAL") return { background: ACID, color: INK };
  return { background: INK, color: PAPER };
}

function adviceText(sector: FacadeSector): string {
  if (sector.advice === "TAKE") return "Лучше окна";
  if (sector.advice === "AVOID") return "Не брать окна";
  return "С оговоркой";
}

function fmtMeters(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)} м`;
}

function SyntheticCard({
  index,
  title,
  note,
  children,
  className,
  testId,
}: {
  index: string;
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={`border p-4 md:p-5 ${className ?? ""}`}
      style={{ borderColor: HAIR, background: SURFACE }}
      data-testid={testId}
    >
      <div
        className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-b pb-2.5"
        style={{ borderColor: HAIR }}
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[11px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
            {index}
          </span>
          <span
            className="text-[11px] font-semibold leading-tight tracking-[0.04em]"
            style={{ fontFamily: MONO }}
          >
            {title}
          </span>
        </div>
        {note && (
          <span
            className="text-[11px] tracking-[0.04em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            {note}
          </span>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function GraphicCard({
  index,
  title,
  note,
  children,
  className,
}: {
  index: string;
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex min-w-0 flex-col border p-3 ${className ?? ""}`}
      style={{ borderColor: INK, background: PAPER }}
    >
      <div
        className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-b pb-1.5"
        style={{ borderColor: HAIR }}
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[11px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
            {index}
          </span>
          <span
            className="text-[11px] font-semibold leading-tight tracking-[0.04em]"
            style={{ fontFamily: MONO }}
          >
            {title}
          </span>
        </div>
        {note && (
          <span
            className="text-[11px] tracking-[0.04em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            {note}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-1 flex-col">{children}</div>
    </div>
  );
}

function FloorStepper({
  floors,
  value,
  onChange,
  compact = false,
}: {
  floors: number;
  value: number | null;
  onChange: (floor: number | null) => void;
  compact?: boolean;
}) {
  const limit = Math.max(1, Math.round(floors));
  const current = value === null ? null : Math.max(1, Math.min(limit, Math.round(value)));
  const set = (next: number) => onChange(Math.max(1, Math.min(limit, next)));
  const quick = [2, 5, 10, 16].filter((floor) => floor <= limit);
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 border px-2.5 py-2 ${
        compact ? "text-[11px]" : "text-[12px]"
      }`}
      style={{ borderColor: HAIR, background: "rgba(17,18,16,0.035)", fontFamily: MONO }}
    >
      <span className="font-semibold tracking-[0.04em]">Ваш этаж:</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Этаж ниже"
          onClick={() => set((current ?? 1) - 1)}
          className="border px-1.5 py-0.5 font-semibold hover:bg-[#111210] hover:text-[#F3F1EC]"
          style={{ borderColor: INK }}
        >
          [ − ]
        </button>
        <span className="min-w-[74px] text-center text-[12px] font-semibold" style={{ color: current === null ? MUTE : INK }}>
          {current === null ? "не выбран" : `${current} из ${limit}`}
        </span>
        <button
          type="button"
          aria-label="Этаж выше"
          onClick={() => set((current ?? 0) + 1)}
          className="border px-1.5 py-0.5 font-semibold hover:bg-[#111210] hover:text-[#F3F1EC]"
          style={{ borderColor: INK }}
        >
          [ + ]
        </button>
        {current !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="px-1 tracking-[0.04em] underline"
            style={{ color: MUTE }}
          >
            Сброс
          </button>
        )}
      </div>
      {quick.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="tracking-[0.04em]" style={{ color: MUTE }}>
            Быстро:
          </span>
          {quick.map((floor) => (
            <button
              key={floor}
              type="button"
              onClick={() => set(floor)}
              className="border px-1.5 py-0.5 font-semibold"
              style={{
                borderColor: current === floor ? INK : HAIR,
                background: current === floor ? ACID : "transparent",
                color: INK,
              }}
            >
              {floor}-й
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FacadeRadar({ synthetic }: { synthetic: SyntheticIndices }) {
  const best = synthetic.facade.find((sector) => sector.dir === synthetic.bestDir) ?? null;
  const worst = synthetic.facade.find((sector) => sector.dir === synthetic.worstDir) ?? null;
  const summary = summarizeFacade(synthetic.facade);
  const labelOf = (dir: FacadeDir) =>
    synthetic.facade.find((sector) => sector.dir === dir)?.label ?? dir;
  const quietList = summary.quietDirs.map(labelOf).join(", ") || "—";
  const roadList = summary.roadDirs.map(labelOf).join(", ");
  const railList = summary.railDirs.map(labelOf).join(", ");
  const softWorst = summary.softWorstDir ? labelOf(summary.softWorstDir) : null;
  return (
    <SyntheticCard
      index="01"
      title="Окна по сторонам света"
      note="СЕВЕР / ВОСТОК / ЮГ / ЗАПАД"
      className="md:col-span-2"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {synthetic.facade.map((sector) => {
          const noisy = sector.noisyM;
          const activeNoise = activeNoiseM(sector);
          const noiseWord = sector.noisyKind === "rail" ? "Ж/д" : "Дорога";
          // Стена впритык (< 30 м) важнее шума; главный сосед — по max atan2(H, d).
          const shownNeighbor =
            sector.tallNeighborM !== null && isWallTight(sector.tallNeighborM)
              ? { m: sector.tallNeighborM, h: sector.tallNeighborHeightM }
              : sector.neighborM !== null
                ? { m: sector.neighborM, h: sector.neighborHeightM }
                : null;
          const nearestM = shownNeighbor?.m ?? null;
          const shownFloors = floorsOfHeight(shownNeighbor?.h ?? null);
          const shownIsLow = shownNeighbor?.h !== null && (shownNeighbor?.h ?? 999) <= 11;
          const openView =
            !isNeighborClose(shownNeighbor?.m ?? null) && isSideQuiet(sector);
          const roadClose = isNoiseClose(activeNoise);
          return (
            <div
              key={sector.dir}
              className="border p-3"
              style={{
                borderColor: sector.status === "CRITICAL" ? RED : HAIR,
                background: sector.status === "CRITICAL" ? "rgba(255,51,0,0.05)" : "transparent",
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold" style={{ fontFamily: MONO }}>
                  {DIR_ARROW[sector.dir]} {sector.label}
                </span>
                <span
                  className="px-1 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em]"
                  style={{ ...facadeChipStyle(sector.status), fontFamily: MONO }}
                >
                  {FACADE_STATUS_TEXT[sector.status]}
                </span>
              </div>
              <div className="mt-1.5 text-xl font-semibold leading-none md:text-2xl" style={{ fontFamily: DISPLAY }}>
                {fmtMeters(nearestM)}
              </div>
              <div className="mt-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                {shownNeighbor
                  ? shownIsLow
                    ? `низкое здание (${shownFloors ?? "1–3"} эт.)${openView ? " · обзор открыт" : ""}`
                    : `дом ${shownFloors ?? "?"} эт. · высота ${Math.round(shownNeighbor.h ?? 0)} м`
                  : "свободная сторона"}
              </div>
              <div className="mt-2 text-[11px] leading-snug" style={{ color: roadClose ? RED : SOFT_INK }}>
                {noisy === null
                  ? shownNeighbor === null
                    ? "Больших дорог и ж/д рядом нет · открытая сторона"
                    : isQuietCourtyardSide(sector)
                      ? "Больших дорог и ж/д рядом нет · в сторону двора"
                      : isWallTight(sector.tallNeighborM)
                        ? "Больших дорог и ж/д рядом нет · стена впритык"
                        : "Больших дорог и ж/д рядом нет · сосед близко"
                  : sector.noisyOccluded
                    ? `${noiseWord} в ${Math.round(noisy)} м, но за соседним домом — почти не слышно`
                    : roadClose
                      ? `Выходит на ${sector.noisyKind === "rail" ? "ж/д" : "дорогу"} (${Math.round(noisy)} м) · шумнее`
                      : `${noiseWord} в ${Math.round(noisy)} м · слышно у окон`}
              </div>
              <div
                className="mt-2 text-[11px] font-semibold uppercase tracking-[0.04em]"
                style={{
                  fontFamily: MONO,
                  color: sector.advice === "TAKE" ? INK : sector.advice === "AVOID" ? RED : MUTE,
                }}
              >
                {adviceText(sector)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO }}>
        <span>
          Свет и простор: <b>{best ? best.label : "—"}</b>
        </span>
        <span>
          Тихая сторона (во двор): <b>{quietList}</b>
        </span>
        {summary.roadDirs.length > 0 && (
          <span style={{ color: RED }}>
            На дорогу: <b>{roadList}</b>
          </span>
        )}
        {summary.railDirs.length > 0 && (
          <span style={{ color: RED }}>
            К ж/д: <b>{railList}</b>
          </span>
        )}
        {worst &&
          worst.status === "CRITICAL" &&
          !(summary.roadDirs.includes(worst.dir) || summary.railDirs.includes(worst.dir)) && (
            <span style={{ color: RED }}>
              Не брать: <b>{worst.label}</b>
            </span>
          )}
        {!worst && softWorst && (
          <span style={{ color: MUTE }}>
            Меньше солнца: <b>{softWorst}</b>
          </span>
        )}
      </div>
    </SyntheticCard>
  );
}

function SolarCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const solar = synthetic.solar;
  const blockingDir = solar.blockingSector;
  const blockingLabel = blockingDir
    ? synthetic.facade.find((sector) => sector.dir === blockingDir)?.label ?? null
    : null;
  const floors = solar.buildingFloors;
  const impossible = solar.recommendedFloor !== null && solar.recommendedFloor > floors;
  const openLabels = solar.openSunSectors
    .map((dir) => synthetic.facade.find((sector) => sector.dir === dir)?.label ?? null)
    .filter((label): label is string => label !== null);
  return (
    <SyntheticCard index="02" title="Солнце и этажи" note="МОСКВА · СОЛНЦЕ 19°">
      <div className="flex items-end gap-2">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY }}>
          {solar.recommendedFloor === null
            ? "любой"
            : impossible
              ? "тень"
              : `с ${solar.recommendedFloor}-го`}
        </span>
        <span className="pb-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
          {solar.recommendedFloor === null
            ? "этаж — тени нет"
            : impossible
              ? "на всех этажах"
              : "этажа и выше"}
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-snug" style={{ color: SOFT_INK }}>
        {solar.recommendedFloor === null
          ? "Высотные соседние дома не закрывают солнце: берите любой этаж."
          : impossible
            ? `Прямое солнце перекрыто на всех этажах: тень${blockingLabel ? ` с ${DIR_FROM[blockingLabel] ?? "юга"}` : ""} поднимается выше крыши (до ${solar.shadowM} м).`
            : `С ${solar.recommendedFloor}-го этажа и выше дом выходит из тени соседей. Тень${blockingLabel ? ` с ${DIR_FROM[blockingLabel] ?? "юга"}` : ""} поднимается до ${solar.shadowM} м.`}
      </p>
      {openLabels.length > 0 && (
        <p className="mt-1.5 text-[11px] leading-snug" style={{ color: MUTE }}>
          Солнце без тени: {openLabels.join(", ")}.
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2 border-t pt-2.5" style={{ borderColor: HAIR }}>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            До соседнего дома
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {fmtMeters(solar.minWallDistM)}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            В доме
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {floors} эт · {Math.round(solar.heightM)} м
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Тень до
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {solar.shadowM} м
          </div>
        </div>
      </div>
    </SyntheticCard>
  );
}

function DetourCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const detour = synthetic.detour;
  const transport = detour.rows.find((row) => row.key === "transport") ?? null;
  return (
    <SyntheticCard index="03" title="Пешая доступность" note="Минуты по графу улиц">
      {detour.rows.length === 0 ? (
        <p className="text-[12px] leading-snug" style={{ color: MUTE }}>
          Маршруты для этого дома не рассчитаны.
        </p>
      ) : (
        <>
          <div className="flex items-end gap-2">
            <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY }}>
              {transport ? Math.max(1, Math.round(transport.minutes)) : "—"}
            </span>
            <span className="pb-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
              мин до транспорта{transport ? ` · ${Math.round(transport.walkM)} м` : ""}
            </span>
          </div>
          <div className="mt-2">
            <WalkAccessSVG detour={detour} />
          </div>
          <div className="mt-1.5 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Реальное время ходьбы до транспорта, школы, сада, парка и магазинов
          </div>
        </>
      )}
    </SyntheticCard>
  );
}

function SwarmCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const swarm = synthetic.swarm;
  const pressure = swarm.pressure;
  const noEstimate = swarm.state === "no_estimate";
  const tone = pressure === null ? MUTE : pressure <= 3 ? RED : pressure <= 6 ? INK : "#3E6B00";
  const densityPct = Math.round((swarm.footprintM2 / (Math.PI * 200 * 200)) * 100);
  return (
    <SyntheticCard
      index="04"
      title="Оценка парковки в окружении"
      note="ЭВРИСТИКА · 200 М"
      testId="parking-card"
    >
      <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
        {pressure === null
          ? noEstimate
            ? `Парковка: нет достоверной оценки — ${parkingStateReason(swarm)}`
            : "Оценка парковки: нет жилых корпусов в радиусе 200 м"
          : `Оценка свободы парковки: ${Math.round(pressure)} из 10`}
      </div>
      <div className="mt-1 flex items-end gap-2">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY, color: tone }}>
          {pressure === null ? "—" : Math.round(pressure)}
        </span>
        <span className="pb-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
          {pressure === null
            ? noEstimate
              ? "нет достоверной оценки"
              : "нет жилых корпусов"
            : `из 10 · ${parkingPressureWord(pressure, swarm.state)} · оценка`}
        </span>
      </div>
      <div className="mt-2 flex gap-1">
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            className="h-1.5 flex-1"
            style={{
              background:
                pressure !== null && i < pressure ? tone : "rgba(17,18,16,0.12)",
            }}
          />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Корпусов в радиусе 200 м
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {swarm.total} · {swarm.residential} жилых
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Оценка квартир рядом
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            ~{swarm.flats.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Машин вечером (~авто)
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            ~{swarm.cars.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Плотность застройки (%)
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {densityPct}%
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-[11px] leading-snug" style={{ color: SOFT_INK }}>
        {parkingEstimateNote(swarm)}
      </p>
    </SyntheticCard>
  );
}

function TimebombCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const items = [...synthetic.timebomb].sort(
    (x, y) => (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity),
  );
  return (
    <SyntheticCard index="05" title="Стройки и рельсы рядом" note="300 М">
      <div>
        {items.map((item) => {
          const critical = item.distanceM !== null && item.distanceM < 100;
          const sector = synthetic.facade.find((entry) => entry.dir === item.sector);
          return (
            <div
              key={item.key}
              className="flex items-baseline justify-between gap-2 border-b py-2 last:border-b-0"
              style={{ borderColor: HAIR }}
            >
              <div className="min-w-0">
                <div className="text-[12px] font-medium">{item.label}</div>
                <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                  {item.sector ? `${DIR_ARROW[item.sector]} ${sector?.label ?? item.sector}` : "сторона из оценки"}
                  {" · "}
                  {item.source === "GIS" ? "по карте" : "из оценки"}
                </div>
              </div>
              <span
                className="shrink-0 text-right text-[14px] font-semibold"
                style={{ fontFamily: MONO, color: critical ? RED : INK }}
              >
                {fmtMeters(item.distanceM)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
        Ближайший объект подсвечен красным, если ближе 100 м
      </div>
    </SyntheticCard>
  );
}

function PedestrianSafetyCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const safety = synthetic.safety;
  const available = safety.available;
  const routeCrashes = safety.routeCrashes;
  const years = safety.years ? `${safety.years[0]}–${safety.years[1]}` : "—";
  const tone = !available
    ? MUTE
    : safety.crashes250m === 0
      ? "#3E6B00"
      : safety.crashes250m >= 5
        ? RED
        : INK;
  const schoolValue =
    available && safety.schoolRouteAvailable ? safety.schoolRouteCrashes : "—";
  const transportValue =
    available && safety.transportRouteAvailable ? safety.transportRouteCrashes : "—";
  return (
    <SyntheticCard
      index="06"
      title="Безопасность пешеходов"
      note={`ГИБДД · ${years}`}
      className="md:col-span-2"
    >
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY, color: tone }}>
          {available ? safety.crashes250m : "—"}
        </span>
        <span className="pb-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
          наездов на пешеходов в 250 м
        </span>
        <span
          className="ml-auto px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em]"
          style={{
            fontFamily: MONO,
            background: !available ? "#D8D5CC" : safety.crashes250m === 0 ? ACID : tone === RED ? RED : INK,
            color: !available || safety.crashes250m === 0 ? INK : PAPER,
          }}
        >
          {!available
            ? "нет данных"
            : safety.crashes250m === 0
              ? "чисто"
              : safety.crashes250m >= 5
                ? "зона риска"
                : "наблюдение"}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Тяжёлых и погибших
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO, color: available && safety.severe250m ? RED : INK }}>
            {available ? safety.severe250m : "—"}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            На пути к школе
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {schoolValue}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            На пути к метро
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {transportValue}
          </div>
        </div>
        <div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Стройки в 350 м
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO, color: safety.constructionCount350m ? RED : INK }}>
            {safety.constructionCount350m}
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-[11px] leading-snug" style={{ color: SOFT_INK }}>
        {!available
          ? "Слой ДТП ГИБДД не загрузился — нули не подставляем, проверьте безопасность маршрута лично."
          : safety.schoolRouteAvailable || safety.transportRouteAvailable
            ? `Наезды на пешеходов по данным ГИБДД (dtp-stat.ru): ${safety.total.toLocaleString("ru-RU")} мест за ${years}, ${routeCrashes} из них — на пешем пути к школе или метро в 40 м от маршрута. Места в радиусе 140 м отмечены на карте двора.`
            : `Наезды на пешеходов по данным ГИБДД (dtp-stat.ru): ${safety.total.toLocaleString("ru-RU")} мест за ${years}. Пешие маршруты к школе и метро не рассчитаны, поэтому путь не проверен.`}
      </p>
    </SyntheticCard>
  );
}

// --- Практические ответы героя ---------------------------------------------

type NearestNoise = { m: number; kind: NoiseKind };

function nearestNoise(synthetic: SyntheticIndices | null): NearestNoise | null {
  if (!synthetic) return null;
  let best: NearestNoise | null = null;
  for (const sector of synthetic.facade) {
    const m = activeNoiseM(sector);
    if (m !== null && (best === null || m < best.m)) {
      best = { m, kind: sector.noisyKind ?? "road" };
    }
  }
  return best;
}

function nearestNoisy(synthetic: SyntheticIndices | null): number | null {
  return nearestNoise(synthetic)?.m ?? null;
}

function humanTag(tag: NormTag): string {
  if (tag === "CRITICAL") return "Проблема";
  if (tag === "WARNING") return "Внимание";
  return "В норме";
}

function HeroPassport({
  dossier,
  targetFloor,
  onFloorChange,
}: {
  dossier: BuildingDossier;
  targetFloor: number | null;
  onFloorChange: (floor: number | null) => void;
}) {
  const building = dossier.building;
  const silhouette = silhouetteOf(building);
  const chip = scoreChipStyle(building.index);
  const synthetic = dossier.synthetic;
  const solar = synthetic?.solar ?? null;
  const percentile = dossier.overallPercentile;
  // Единая честная этажность: solar.buildingFloors (round(height / 3),
  // 12 эт. / 36 м только при отсутствии высоты), без искусственного минимума 16.
  const stepperFloors = Math.max(1, solar?.buildingFloors ?? silhouette.floors);
  const effectiveTargetFloor =
    targetFloor === null
      ? null
      : Math.max(1, Math.min(stepperFloors, Math.round(targetFloor)));
  const [posterBusy, setPosterBusy] = useState(false);
  const [posterError, setPosterError] = useState<string | null>(null);
  const { result: shareResult, share: sharePassport } = useShareAction();
  const downloadPoster = useCallback(async () => {
    setPosterBusy(true);
    setPosterError(null);
    try {
      await exportDossierPosterPNG(dossier, effectiveTargetFloor);
    } catch (err: unknown) {
      setPosterError(err instanceof Error ? err.message : "Не удалось собрать PNG-досье");
    } finally {
      setPosterBusy(false);
    }
  }, [dossier, effectiveTargetFloor]);

  const instruments = synthetic ? (
    <div className="grid gap-3 md:grid-cols-2">
      <GraphicCard
        index="1"
        title="Куда выходят окна: простор или окна соседа"
        note="СЕВЕР · ВОСТОК · ЮГ · ЗАПАД"
      >
        <SectorRadarSVG synthetic={synthetic} footprint={building.footprint ?? null} />
      </GraphicCard>
      <GraphicCard
        index="2"
        title="На каких этажах будет солнце, а где тень"
        note="МОСКВА · СОЛНЦЕ 19°"
      >
        <div className="mb-2">
          <FloorStepper
            floors={stepperFloors}
            value={effectiveTargetFloor}
            onChange={onFloorChange}
            compact
          />
        </div>
        <SolarCrossSectionSVG synthetic={synthetic} targetFloor={effectiveTargetFloor} />
      </GraphicCard>
      <GraphicCard index="3" title="Карта двора вокруг дома (250×250 м)" note="Север сверху">
        <SitePlanSVG site={synthetic.site} />
      </GraphicCard>
      <GraphicCard index="4" title="Оценка парковки в окружении 200 м и пешая доступность" note="200 М · МИНУТЫ">
        <CourtyardMatrixSVG swarm={synthetic.swarm} />
        <div className="mt-2 border-t pt-2" style={{ borderColor: HAIR }}>
          <div className="text-[11px] font-semibold" style={{ fontFamily: MONO, color: SOFT_INK }}>
            Пешком до транспорта, школы, сада, парка и магазинов
          </div>
          <WalkAccessSVG detour={synthetic.detour} />
        </div>
      </GraphicCard>
    </div>
  ) : (
    <p className="border p-4 text-[12px]" style={{ borderColor: HAIR, color: MUTE }}>
      Пока не хватает данных о соседних домах: схемы появятся, когда подтянутся контуры.
    </p>
  );

  // Три понятных вывода на первом экране: свет, двор, безопасность.
  const conclusions: { kind: RiskGlyphKind; label: string; text: string }[] = [
    { kind: "solar", label: "Свет и окна", text: lightConclusion(synthetic) },
    { kind: "parking", label: "Оценка парковки в окружении", text: yardConclusion(synthetic) },
    { kind: "alert", label: "Безопасность и тишина", text: safetyConclusion(synthetic) },
  ];

  return (
    <section className="mt-8 md:mt-12">
      <div className="border p-5 md:p-10" style={{ borderColor: INK, background: SURFACE }}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-10">
          <div className="min-w-0">
            <Kicker>01 · Паспорт дома</Kicker>
            <h1
              className="mt-4 text-[26px] font-semibold uppercase leading-[1.02] md:text-[34px] lg:text-[38px]"
              style={{ fontFamily: DISPLAY }}
            >
              {building.address ?? `Дом ${building.id}`}
            </h1>
            <div className="mt-2 text-[11px] leading-relaxed" style={{ color: MUTE }}>
              {dossier.districtName} ·{" "}
              {formatBuildingYearLabelWithSource(
                building.year,
                building.yearSource,
              )}{" "}
              ·{" "}
              {stepperFloors} {floorsWord(stepperFloors)} ·{" "}
              {solar
                ? typeof building.height === "number" && building.height >= 3
                  ? `${Math.round(solar.heightM)} м`
                  : "высота — оценка"
                : silhouette.heightSource === "data"
                  ? `${Math.round(silhouette.meters)} м`
                  : "высота — оценка"}
            </div>
            <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-4">
              <div className="min-w-0">
                <Kicker upper={false}>{ENVIRONMENT_INDEX_TERM}</Kicker>
                <div className="mt-1 flex items-end gap-2">
                  <span
                    className="inline-block px-3 pb-1 text-[52px] font-semibold leading-[0.8] md:text-[64px]"
                    style={{ background: chip.background, color: chip.color, fontFamily: DISPLAY }}
                  >
                    {fmtIndex(building.index)}
                  </span>
                  <span className="pb-1.5 text-[15px] font-semibold" style={{ fontFamily: MONO }}>
                    из 10
                  </span>
                </div>
                <p className="mt-2 text-[13px] leading-snug md:text-[14px]">
                  {percentile === null ? (
                    "Район сравнить не с чем"
                  ) : (
                    <>
                      Лучше <b>{percentile}%</b> домов района
                    </>
                  )}
                </p>
                <div className="mt-1 text-[11px] leading-relaxed" style={{ color: MUTE, fontFamily: MONO }}>
                  {v2Verdict(building.index)} · район «{dossier.districtName}», {dossier.districtHomes} домов
                </div>
              </div>
              <div className="mx-auto w-full max-w-[200px] sm:max-w-[220px] md:ml-auto md:mr-0">
                <BuildingPortrait
                  id={building.id}
                  floors={stepperFloors}
                  meters={solar ? solar.heightM : silhouette.meters}
                  heightSource={
                    solar
                      ? typeof building.height === "number" && building.height >= 3
                        ? "data"
                        : "fallback"
                      : silhouette.heightSource
                  }
                  year={building.year}
                  yearSource={building.yearSource}
                  address={building.address}
                  footprint={building.footprint ?? null}
                />
              </div>
            </div>
            <WhyScoreBlock dossier={dossier} />
          </div>

          <div className="min-w-0">
            <div className="border-t pt-4 lg:border-t-0 lg:pt-1" style={{ borderColor: HAIR }}>
              <Kicker>Что важно знать</Kicker>
              <div className="mt-3 space-y-2.5">
                {conclusions.map((item, index) => (
                  <div
                    key={item.label}
                    className="flex items-start gap-3 border p-3"
                    style={{ borderColor: HAIR, background: PAPER }}
                    data-testid={`conclusion-${item.kind}`}
                  >
                    <RiskGlyphSVG kind={item.kind} className="mt-0.5 h-8 w-8 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[11px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span
                          className="text-[11px] tracking-[0.04em]"
                          style={{ fontFamily: MONO, color: MUTE }}
                        >
                          {item.label}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] leading-snug md:text-[14px]">{item.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadPoster()}
                  disabled={posterBusy}
                  className="px-4 py-3 text-[11px] font-semibold disabled:opacity-60"
                  style={{ background: INK, color: ACID, fontFamily: MONO }}
                >
                  {posterBusy ? "Рисую карточку…" : "Скачать карточку дома (PNG для Telegram)"}
                </button>
                <button
                  type="button"
                  data-testid="passport-share"
                  onClick={() =>
                    void sharePassport({
                      url: shareUrlForBuilding(building.id),
                      title: `${building.address ?? `Дом ${building.id}`} — Карта окружения`,
                      text: `Индекс окружения ${fmtIndex(building.index)}/10`,
                    })
                  }
                  className="border px-4 py-3 text-[11px] font-semibold tracking-[0.04em]"
                  style={{ borderColor: INK, fontFamily: MONO }}
                >
                  Поделиться
                </button>
              </div>
              <ShareFeedback result={shareResult} testId="passport-share-feedback" />
              <div className="mt-2 text-[11px] leading-relaxed" style={{ color: MUTE }}>
                Бесплатно. Карточку удобно переслать в Telegram или сохранить в галерею.
              </div>
            </div>
            {posterError && (
              <p className="mt-2 text-[11px]" style={{ color: RED, fontFamily: MONO }}>
                {posterError}
              </p>
            )}
          </div>
        </div>

        <div className="mt-8 border-t pt-5" style={{ borderColor: INK }}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <Kicker upper={false}>Схемы · что видно из окон, где солнце и что во дворе</Kicker>
            <span className="text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
              Нарисовано по карте · Москва
            </span>
          </div>
          <div className="mt-3">{instruments}</div>
        </div>
      </div>
    </section>
  );
}

function dirList(sectors: FacadeSector[], fallback: string): string {
  return sectors.map((sector) => DIR_AT[sector.label] ?? fallback).join(" и ");
}

/** Человеческий вывод про свет и окна: этаж, свободные стороны и что мешает. */
function lightConclusion(synthetic: SyntheticIndices | null): string {
  if (!synthetic) return "Пока не хватает данных о соседних домах, чтобы посчитать свет.";
  const solar = synthetic.solar;
  const blockingSector = solar.blockingSector
    ? synthetic.facade.find((sector) => sector.dir === solar.blockingSector) ?? null
    : null;
  const blocking = blockingSector?.label ?? null;
  const shadowTime =
    solar.blockingSector === "E"
      ? "утренняя"
      : solar.blockingSector === "S"
        ? "дневная"
        : "вечерняя";
  const freeSides = synthetic.facade.filter(isOpenFacadeSector);
  const freeList = freeSides
    .map((sector) => DIR_TO[sector.label] ?? "юг")
    .join(" и ");
  const choose = freeList
    ? ` Свободный вид — на ${freeList}.`
    : synthetic.bestDir
      ? ` Лучше выбирать окна на ${
          DIR_TO[
            synthetic.facade.find((sector) => sector.dir === synthetic.bestDir)?.label ?? ""
          ] ?? "юг"
        } — там больше простора.`
      : "";
  const tight = synthetic.facade.filter((sector) => isWallTight(sector.tallNeighborM));
  const noisy = synthetic.facade.filter((sector) => isNoiseWarn(activeNoiseM(sector)));
  const noisyRoad = noisy.filter((sector) => sector.noisyKind !== "rail");
  const noisyRail = noisy.filter((sector) => sector.noisyKind === "rail");
  const impossible =
    solar.recommendedFloor !== null && solar.recommendedFloor > solar.buildingFloors;
  const head =
    solar.recommendedFloor === null
      ? "Прямое солнце есть на любом этаже — высотные соседи его не закрывают."
      : impossible
        ? `Прямое солнце перекрыто на всех этажах${
            blocking
              ? ` — ${shadowTime} тень с ${DIR_FROM[blocking] ?? "запада"} выше крыши`
              : ""
          }.`
        : `Прямое солнце с ${solar.recommendedFloor}-го этажа${
            blocking
              ? ` (ниже возможна ${shadowTime} тень с ${DIR_FROM[blocking] ?? "запада"})`
              : ""
          }.`;
  let note = "";
  if (tight.length) {
    const parts = tight.map((sector) => {
      const floors = floorsOfHeight(sector.tallNeighborHeightM);
      const dist =
        sector.tallNeighborM !== null ? ` (${Math.round(sector.tallNeighborM)} м)` : "";
      return `на ${DIR_AT[sector.label] ?? "севере"} близко соседний ${
        floors ? `${floors}-этажный ` : ""
      }дом${dist}`;
    });
    const sentence = parts.join("; ");
    note = ` ${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
  } else if (noisyRoad.length || noisyRail.length) {
    const parts: string[] = [];
    if (noisyRoad.length) parts.push(`на ${dirList(noisyRoad, "севере")} шумит дорога`);
    if (noisyRail.length) parts.push(`на ${dirList(noisyRail, "севере")} шумит ж/д`);
    note = ` ${parts.join("; ").replace(/^./, (c) => c.toUpperCase())}.`;
  }
  return `${head}${choose}${note}`;
}

/** Человеческий вывод про свободу парковки: общий с карточкой и отчётом. */
function yardConclusion(synthetic: SyntheticIndices | null): string {
  if (!synthetic) return "Пока не хватает данных о соседних домах, чтобы оценить парковку вокруг.";
  return parkingVerdict(synthetic.swarm);
}

/** Человеческий вывод про тишину и безопасность пешеходов. */
function safetyConclusion(synthetic: SyntheticIndices | null): string {
  if (!synthetic) return "Пока не хватает данных о дорогах и случаях ДТП.";
  const noisy = nearestNoise(synthetic);
  const noiseName = noisy?.kind === "rail" ? "ж/д" : "больших дорог";
  const quiet =
    noisy === null
      ? "Больших дорог и ж/д рядом нет"
      : isNoiseFar(noisy.m)
        ? `До ${noiseName} далеко, шума почти нет`
        : noisy.kind === "rail"
          ? `До ж/д ${Math.round(noisy.m)} м`
          : `До ближайшей большой дороги ${Math.round(noisy.m)} м`;
  const safety = synthetic.safety;
  if (!safety.available) {
    return `${quiet}. Данных о ДТП с пешеходами нет — нули не подставляем.`;
  }
  if (!safety.schoolRouteAvailable && !safety.transportRouteAvailable) {
    return `${quiet}. Пешие маршруты к школе и метро не рассчитаны — путь не проверен.`;
  }
  const route = safety.routeCrashes;
  const years = safety.years ? safety.years[1] - safety.years[0] + 1 : null;
  const period = years ? `${years} ${plural(years, "год", "года", "лет")}` : "последние годы";
  const crash =
    route === 0
      ? "На пути к школе и метро наездов на пешеходов не было."
      : `На пути к школе и метро ${route} ${plural(
          route,
          "наезд",
          "наезда",
          "наездов",
        )} на пешехода за ${period}.`;
  return `${quiet}. ${crash}`;
}

const BALANCE_TONE_TEXT: Record<"good" | "warn" | "bad", string> = {
  good: "Сильная сторона",
  warn: "С оговоркой",
  bad: "Ограничение",
};

function RisksSection({ dossier }: { dossier: BuildingDossier }) {
  const checks = siteChecks(dossier);
  const balance = locationBalance(dossier);

  return (
    <section className="mt-14 md:mt-20">
      <SectionHead
        index="02"
        title="Баланс локации: сильные стороны и ограничения"
        note={`${balance.length} факторов · значение и физический ориентир`}
      />
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {balance.map((row) => {
          const toneColor =
            row.tone === "bad" ? RED : row.tone === "good" ? "#3E6B00" : INK;
          const chip =
            row.tone === "good"
              ? { background: ACID, color: INK }
              : row.tone === "bad"
                ? { background: RED, color: PAPER }
                : { background: INK, color: PAPER };
          return (
            <div
              key={row.key}
              className="flex gap-3 border p-3 md:gap-4 md:p-4"
              style={{
                borderColor: row.tone === "bad" ? RED : HAIR,
                background: SURFACE,
              }}
            >
              <div
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center border"
                style={{ borderColor: HAIR, background: PAPER }}
              >
                <RiskGlyphSVG
                  kind={riskGlyphKind(row.key)}
                  tone={row.tone === "bad" ? RED : INK}
                  className="h-9 w-9"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-block whitespace-nowrap border px-2 py-1 text-[11px] font-semibold tracking-[0.04em]"
                      style={{ ...chip, borderColor: INK, fontFamily: MONO }}
                    >
                      {BALANCE_TONE_TEXT[row.tone]}
                    </span>
                  </div>
                </div>
                <h3
                  className="mt-1.5 text-[14px] font-semibold leading-tight md:text-[16px]"
                  style={{ color: toneColor }}
                >
                  {row.label}
                </h3>
                <p className="mt-1 text-[12px] leading-snug" style={{ color: SOFT_INK }}>
                  {row.fact}
                </p>
                <p
                  className="mt-1.5 border-t pt-1.5 text-[11px] leading-snug"
                  style={{ borderColor: HAIR, color: MUTE }}
                >
                  Ориентир: {row.norm}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 border-t pt-6" style={{ borderColor: INK }}>
        <Kicker upper={false}>Проверить на месте · 3 пункта</Kicker>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {checks.slice(0, 3).map((check, i) => (
            <div
              key={check.key}
              className="border p-3.5 md:p-4"
              style={{ borderColor: HAIR, background: SURFACE }}
            >
              <div className="flex items-start justify-between gap-3">
                <RiskGlyphSVG kind={riskGlyphKind(check.key)} className="h-9 w-9 shrink-0" />
                <span className="text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
              <p className="mt-3 text-[12px] leading-snug">{check.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function TelemetrySection({
  dossier,
  show,
  onToggle,
  onOpenReport,
  onCompare,
}: {
  dossier: BuildingDossier;
  show: boolean;
  onToggle: () => void;
  onOpenReport: () => void;
  onCompare: () => void;
}) {
  const synthetic = dossier.synthetic;
  return (
    <section className="mt-14 md:mt-20">
      <SectionHead
        index="03"
        title="Все измерения"
        note="7 факторов · окна, солнце, двор и маршруты"
      />

      <div className="mt-5 flex flex-col gap-2 md:flex-row">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={show}
          className="flex flex-1 items-center justify-between gap-4 border px-4 py-4 text-left transition-colors hover:opacity-90 md:px-6"
          style={{ borderColor: INK, background: INK, color: ACID, fontFamily: MONO }}
        >
          <span className="text-[11px] font-semibold leading-snug tracking-[0.04em]">
            {show
              ? "Свернуть измерения"
              : "Показать все измерения: 7 факторов, окна, двор и маршруты"}
          </span>
          <span className="text-[20px] leading-none">{show ? "−" : "+"}</span>
        </button>
        <button
          type="button"
          onClick={onOpenReport}
          className="border px-4 py-4 text-[11px] font-semibold tracking-[0.04em] hover:bg-[#111210] hover:text-[#F3F1EC] md:px-5"
          style={{ borderColor: INK, fontFamily: MONO }}
        >
          Полный отчёт о доме
        </button>
        <button
          type="button"
          disabled
          aria-disabled="true"
          data-testid="pdf-soon"
          title="Скачивание PDF-протокола появится позже"
          className="cursor-not-allowed border border-dashed px-4 py-4 text-[11px] font-semibold tracking-[0.04em] opacity-70 md:px-5"
          style={{ borderColor: MUTE, color: MUTE, fontFamily: MONO }}
        >
          PDF · скоро
        </button>
      </div>

      {show && (
        <div className="mt-6 space-y-6">
          <div>
            <Kicker upper={false}>7 факторов и их вес в оценке</Kicker>
            <div className="mt-3">
              <FactorTable dossier={dossier} />
            </div>
          </div>
          {!synthetic ? (
            <p className="border p-4 text-[12px]" style={{ borderColor: HAIR, color: MUTE }}>
              Пока не хватает данных о соседних домах для этих схем.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <FacadeRadar synthetic={synthetic} />
              <SolarCard synthetic={synthetic} />
              <DetourCard synthetic={synthetic} />
              <SwarmCard synthetic={synthetic} />
              <TimebombCard synthetic={synthetic} />
              <PedestrianSafetyCard synthetic={synthetic} />
            </div>
          )}
          <button
            type="button"
            onClick={onCompare}
            className="border-b pb-1 text-[11px] font-semibold tracking-[0.04em] hover:text-[#6E6C64]"
            style={{ borderColor: INK, fontFamily: MONO }}
          >
            Сравнить с другим домом →
          </button>
        </div>
      )}
    </section>
  );
}

function VsSlot({
  slot,
  dossier,
  active,
  loading,
  onActivate,
  onTakeSingle,
}: {
  slot: Slot;
  dossier: BuildingDossier | null;
  active: boolean;
  loading: boolean;
  onActivate: () => void;
  onTakeSingle: (() => void) | null;
}) {
  const chip = dossier ? scoreChipStyle(dossier.building.index) : null;
  return (
    <button
      type="button"
      onClick={onActivate}
      className="min-h-[140px] border p-4 text-left transition-colors md:p-5"
      style={{
        borderColor: active ? INK : HAIR,
        background: active ? SURFACE : "transparent",
        boxShadow: active ? `inset 0 3px 0 ${ACID}` : undefined,
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span
          className="text-[11px] tracking-[0.04em]"
          style={{ fontFamily: MONO, color: active ? INK : MUTE }}
        >
          {`Дом ${slot}`} {loading ? "· загрузка…" : active ? "· выбран" : "· выбрать"}
        </span>
      </div>
      {dossier ? (
        <div className="mt-2">
          <div className="text-[16px] font-semibold leading-tight md:text-[19px]" style={{ fontFamily: DISPLAY }}>
            {dossier.building.address ?? `Дом ${dossier.building.id}`}
          </div>
          <div className="mt-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            {dossier.districtName} ·{" "}
            {formatBuildingYearLabelWithSource(
              dossier.building.year,
              dossier.building.yearSource,
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className="px-1.5 pb-0.5 text-[22px] font-semibold leading-none"
              style={{ ...chip, fontFamily: DISPLAY }}
            >
              {fmtIndex(dossier.building.index)}
            </span>
            <span className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
              лучше {dossier.overallPercentile === null ? "—" : `${dossier.overallPercentile}%`} домов района
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <div className="text-[13px]" style={{ color: MUTE }}>
            Выберите дом поиском или готовым примером.
          </div>
          {onTakeSingle && (
            <span
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                onTakeSingle();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  onTakeSingle();
                }
              }}
              className="mt-2 inline-block border px-2 py-1 text-[11px] font-semibold tracking-[0.04em]"
              style={{ borderColor: INK, fontFamily: MONO }}
            >
              Взять последний проверенный дом
            </span>
          )}
        </div>
      )}
    </button>
  );
}

type VsRow = {
  key: string;
  label: string;
  aNum: number | null;
  bNum: number | null;
  aMain: string;
  bMain: string;
  aSub: string | null;
  bSub: string | null;
  better: "high" | "low";
};

function roundM(value: number): string {
  return `${Math.round(value)} м`;
}

function walkTimesOf(dossier: BuildingDossier) {
  return walkTimes(dossier.synthetic?.detour.rows ?? null);
}

function quietDistance(dossier: BuildingDossier): number | null {
  const synthetic = dossier.synthetic;
  if (!synthetic) return null;
  const noisy = nearestNoisy(synthetic);
  return noisy ?? Number.POSITIVE_INFINITY;
}

function driveVsRows(a: BuildingDossier, b: BuildingDossier): VsRow[] {
  const floorNum = (d: BuildingDossier) =>
    d.synthetic ? d.synthetic.solar.recommendedFloor ?? 0 : null;
  const floorMain = (d: BuildingDossier) => {
    const value = floorNum(d);
    if (value === null) return "—";
    if (value === 0) return "любой";
    const floors = d.synthetic?.solar.buildingFloors ?? 0;
    return floors > 0 && value > floors ? "тень" : `с ${value}-го`;
  };
  const floorSub = (d: BuildingDossier) => {
    const value = floorNum(d);
    if (value === null) return null;
    if (value === 0) return "этаж";
    const floors = d.synthetic?.solar.buildingFloors ?? 0;
    return floors > 0 && value > floors ? "на всех этажах" : "этаж и выше";
  };
  const wallNum = (d: BuildingDossier) => d.synthetic?.solar.minWallDistM ?? null;
  const quietNum = quietDistance;
  const quietMain = (d: BuildingDossier) => {
    const value = quietNum(d);
    if (value === null) return "—";
    return Number.isFinite(value) ? roundM(value) : "тихо";
  };
  const quietSub = (d: BuildingDossier) => {
    if (!d.synthetic) return null;
    const nearest = nearestNoise(d.synthetic);
    if (!nearest) return "дорог и ж/д рядом нет";
    return nearest.kind === "rail" ? "до ж/д" : "до большой дороги";
  };
  const parkingNum = (d: BuildingDossier) => d.synthetic?.swarm.pressure ?? null;
  const parkingSub = (d: BuildingDossier): string => {
    const swarm = d.synthetic?.swarm;
    if (!swarm) return "оценка недоступна";
    if (swarm.pressure !== null) return "5 — ориентир 25 м²";
    if (swarm.state === "no_estimate") return "нет достоверной оценки";
    return "нет жилых корпусов";
  };
  const crashRadiusNum = (d: BuildingDossier) => {
    const safety = d.synthetic?.safety;
    return safety?.available ? safety.crashes250m : null;
  };
  const crashRouteNum = (d: BuildingDossier) => {
    const safety = d.synthetic?.safety;
    if (!safety?.available) return null;
    if (!safety.schoolRouteAvailable && !safety.transportRouteAvailable) return null;
    return safety.routeCrashes;
  };
  const crashMain = (d: BuildingDossier) => {
    const radius = crashRadiusNum(d);
    const route = crashRouteNum(d);
    if (radius === null) return "—";
    return `${radius} / ${route ?? "—"}`;
  };
  const pathA = walkTimesOf(a);
  const pathB = walkTimesOf(b);

  return [
    {
      key: "index",
      label: "Итоговый индекс",
      aNum: a.building.index,
      bNum: b.building.index,
      aMain: fmtIndex(a.building.index),
      bMain: fmtIndex(b.building.index),
      aSub: null,
      bSub: null,
      better: "high",
    },
    {
      key: "floor",
      label: "С какого этажа солнце",
      aNum: floorNum(a),
      bNum: floorNum(b),
      aMain: floorMain(a),
      bMain: floorMain(b),
      aSub: floorSub(a),
      bSub: floorSub(b),
      better: "low",
    },
    {
      key: "wall",
      label: "Расстояние до соседнего дома",
      aNum: wallNum(a),
      bNum: wallNum(b),
      aMain: wallNum(a) === null ? "—" : roundM(wallNum(a) ?? 0),
      bMain: wallNum(b) === null ? "—" : roundM(wallNum(b) ?? 0),
      aSub: "между окнами",
      bSub: "между окнами",
      better: "high",
    },
    {
      key: "parking",
      label: "Свобода парковки (оценка 200 м)",
      aNum: parkingNum(a),
      bNum: parkingNum(b),
      aMain:
        parkingNum(a) === null
          ? a.synthetic?.swarm.state === "no_estimate"
            ? "нет оценки"
            : "—"
          : `${parkingNum(a)} из 10`,
      bMain:
        parkingNum(b) === null
          ? b.synthetic?.swarm.state === "no_estimate"
            ? "нет оценки"
            : "—"
          : `${parkingNum(b)} из 10`,
      aSub: parkingSub(a),
      bSub: parkingSub(b),
      better: "high",
    },
    {
      key: "path",
      label: "Пешком до метро / школы, мин",
      aNum: walkTimesNumber(pathA),
      bNum: walkTimesNumber(pathB),
      aMain: walkTimesLabel(pathA),
      bMain: walkTimesLabel(pathB),
      aSub: "по графу улиц",
      bSub: "по графу улиц",
      better: "low",
    },
    {
      key: "quiet",
      label: "Тишина у окон",
      aNum: quietNum(a),
      bNum: quietNum(b),
      aMain: quietMain(a),
      bMain: quietMain(b),
      aSub: quietSub(a),
      bSub: quietSub(b),
      better: "high",
    },
    {
      key: "crash",
      label: "ДТП с пешеходами",
      aNum: crashRadiusNum(a),
      bNum: crashRadiusNum(b),
      aMain: crashMain(a),
      bMain: crashMain(b),
      aSub: "в 250 м / на пути",
      bSub: "в 250 м / на пути",
      better: "low",
    },
  ];
}

function vsFavor(row: VsRow): Slot | null {
  if (row.aNum === null || row.bNum === null) return null;
  const diff = row.aNum - row.bNum;
  if (Math.abs(diff) < 0.05) return null;
  if (row.better === "high") return diff > 0 ? "A" : "B";
  return diff < 0 ? "A" : "B";
}

const HIGHLIGHT = "linear-gradient(transparent 62%, rgba(194,255,0,0.85) 62%)";

type WinArg = { key: string; label: string; text: string };

function WinnerCard({ a, b }: { a: BuildingDossier; b: BuildingDossier }) {
  const comparison = useMemo(() => compareDossiers(a, b), [a, b]);
  const winnerDossier = comparison.winner === "A" ? a : comparison.winner === "B" ? b : null;
  const args = useMemo<WinArg[]>(() => {
    const list: WinArg[] = [];
    const winner = comparison.winner;
    if (winner !== "tie" && comparison.scoreDelta !== null) {
      const lead = winner === "A" ? fmtIndex(a.building.index) : fmtIndex(b.building.index);
      const trail = winner === "A" ? fmtIndex(b.building.index) : fmtIndex(a.building.index);
      list.push({
        key: "index",
        label: ENVIRONMENT_INDEX_TERM,
        text: `${lead} из 10 против ${trail} — разрыв ${Math.abs(comparison.scoreDelta).toFixed(1)}`,
      });
    }
    if (winner !== "tie") {
      const pool = comparison.factors
        .filter((factor) => factor.favor === winner)
        .sort((x, y) => y.impact - x.impact);
      for (const factor of pool) {
        if (list.length >= 3) break;
        list.push({
          key: factor.key,
          label: factor.label,
          text: `${winner} ${fmtFactor(winner === "A" ? factor.a : factor.b)} против ${
            winner === "A" ? "B" : "A"
          } ${fmtFactor(winner === "A" ? factor.b : factor.a)}`,
        });
      }
      if (list.length < 3) {
        for (const row of driveVsRows(a, b)) {
          if (list.length >= 3) break;
          if (row.key === "index" || vsFavor(row) !== winner) continue;
          list.push({
            key: row.key,
            label: row.label,
            text: `${winner} ${winner === "A" ? row.aMain : row.bMain} против ${
              winner === "A" ? "B" : "A"
            } ${winner === "A" ? row.bMain : row.aMain}`,
          });
        }
      }
    }
    return list;
  }, [a, b, comparison]);
  const leader = winnerDossier ?? a;
  const delta =
    comparison.scoreDelta === null ? null : Math.abs(comparison.scoreDelta);
  const title =
    winnerDossier === null
      ? "Паритет: дома близки по геоданным"
      : (leader.building.address ?? `Дом ${leader.building.id}`);

  return (
    <div className="p-6 md:p-10" style={{ background: INK, color: PAPER }}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em]"
          style={{ background: ACID, color: INK, fontFamily: MONO }}
        >
          {comparison.winner === "tie" ? "ПАРИТЕТ" : `ПОБЕДИТЕЛЬ · ДОМ ${comparison.winner}`}
        </span>
        <span className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
          {a.districtName} vs {b.districtName}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h3
            className="text-[26px] font-semibold uppercase leading-[0.98] md:text-[44px]"
            style={{ fontFamily: DISPLAY }}
          >
            {title}
          </h3>
          <div className="mt-2 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            {leader.districtName} ·{" "}
            {formatBuildingYearLabelWithSource(
              leader.building.year,
              leader.building.yearSource,
            )}{" "}
            · оценка{" "}
            {fmtIndex(leader.building.index)}
          </div>
        </div>
        <div className="shrink-0 text-left md:text-right">
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            Перевес
          </div>
          <div className="text-[52px] font-semibold leading-[0.85] md:text-[72px]" style={{ fontFamily: DISPLAY, color: ACID }}>
            {delta === null ? "—" : delta.toFixed(1)}
          </div>
          <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            балла индекса
          </div>
        </div>
      </div>
      <div className="mt-6 grid gap-4 border-t pt-5 md:grid-cols-3" style={{ borderColor: "#33332F" }}>
        {args.slice(0, 3).map((arg, i) => (
          <div key={arg.key} className="flex gap-3">
            <span className="text-[11px]" style={{ fontFamily: MONO, color: ACID }}>
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <div className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
                {arg.label}
              </div>
              <div className="mt-1 text-[14px] leading-snug" style={{ color: "#EDEAE1" }}>
                {arg.text}
              </div>
            </div>
          </div>
        ))}
        {args.length === 0 && (
          <p className="text-[13px] leading-snug md:col-span-3" style={{ color: "#DAD7CE" }}>
            {comparison.text}
          </p>
        )}
      </div>
    </div>
  );
}

function VsKeyTable({ a, b }: { a: BuildingDossier; b: BuildingDossier }) {
  const rows = useMemo(() => driveVsRows(a, b), [a, b]);
  const tugRows = rows.map((row) => ({
    key: row.key,
    label: row.label,
    aMain: row.aMain,
    bMain: row.bMain,
    aNum: row.aNum,
    bNum: row.bNum,
    favor: vsFavor(row),
  }));
  return (
    <div className="mt-4 border p-4 md:p-6" style={{ borderColor: INK }}>
      <div
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-2"
        style={{ borderColor: HAIR }}
      >
        <span
          className="text-[11px] tracking-[0.04em]"
          style={{ fontFamily: MONO, color: MUTE }}
        >
          7 главных отличий: кто сильнее
        </span>
        <span
          className="text-[11px] tracking-[0.04em]"
          style={{ fontFamily: MONO }}
        >
          <b>Дом А</b> ← центр → <b>Дом Б</b>
        </span>
      </div>
      <VsTugOfWarSVG rows={tugRows} />
      <div
        className="mt-2 border-t pt-2 text-[11px] leading-relaxed tracking-[0.04em]"
        style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
      >
        Зелёная полоса — где дом сильнее · длина — значение
      </div>
    </div>
  );
}

function VsFactorsDetail({ a, b }: { a: BuildingDossier; b: BuildingDossier }) {
  const comparison = useMemo(() => compareDossiers(a, b), [a, b]);
  return (
    <div className="mt-4 border p-4 md:p-6" style={{ borderColor: HAIR }}>
      <div
        className="grid grid-cols-[minmax(0,1.4fr)_64px_64px_56px] gap-2 border-b pb-2 text-[11px] tracking-[0.04em] md:grid-cols-[minmax(0,1.6fr)_100px_100px_70px]"
        style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
      >
        <span>Фактор · вес</span>
        <span className="text-right">Дом А</span>
        <span className="text-right">Дом Б</span>
        <span className="text-right">Разница</span>
      </div>
      {comparison.factors.map((factor) => (
        <div
          key={factor.key}
          className="grid grid-cols-[minmax(0,1.4fr)_64px_64px_56px] items-center gap-2 border-b py-2 last:border-b-0 md:grid-cols-[minmax(0,1.6fr)_100px_100px_70px]"
          style={{ borderColor: HAIR }}
        >
          <span className="min-w-0 truncate text-[12px]">
            {factor.label} <span style={{ color: MUTE }}>{factor.weight}%</span>
          </span>
          <span
            className="px-0.5 text-right text-[12px] font-semibold md:text-[13px]"
            style={{ fontFamily: MONO, background: factor.favor === "A" ? HIGHLIGHT : undefined }}
          >
            {fmtFactor(factor.a)}
          </span>
          <span
            className="px-0.5 text-right text-[12px] font-semibold md:text-[13px]"
            style={{ fontFamily: MONO, background: factor.favor === "B" ? HIGHLIGHT : undefined }}
          >
            {fmtFactor(factor.b)}
          </span>
          <span className="text-right text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
            {fmtDelta(factor.delta, 2)}
          </span>
        </div>
      ))}
      <div className="mt-3 text-[11px] leading-relaxed tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
        Веса из config/scoring.json · разница = дом А минус дом Б
      </div>
    </div>
  );
}

function ProSoonModal({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(17,18,16,0.78)" }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Полный доступ · скоро"
        className="w-full max-w-[520px] p-6 md:p-8"
        style={{ background: INK, color: PAPER }}
      >
        <div className="flex items-center justify-between gap-4">
          <span className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: ACID }}>
            Полный доступ · скоро
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="border px-2 py-0.5 text-[12px] leading-none"
            style={{ borderColor: "#4A4A45", color: "#DAD7CE", fontFamily: MONO }}
          >
            ESC
          </button>
        </div>
        <h2 className="mt-4 text-2xl font-semibold uppercase leading-tight md:text-3xl" style={{ fontFamily: DISPLAY }}>
          Полный доступ скоро
        </h2>
        <p className="mt-2 text-[13px] leading-snug" style={{ color: "#C9C6BD" }}>
          Онлайн-оплата и PDF-протокол ещё готовятся. Пока все проверки домов, сравнение и отчёт доступны
          бесплатно и без лимита.
        </p>
        <div className="mt-5 flex flex-wrap items-end gap-3 border-y py-4" style={{ borderColor: "#33332F" }}>
          <span className="text-5xl font-semibold leading-none" style={{ fontFamily: DISPLAY, color: ACID }}>
            {PRO_PRICE_RUB} ₽
          </span>
          <span className="pb-1 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            / полный доступ · {PRO_SCAN_COUNT} проверок · скоро
          </span>
        </div>
        <ul className="mt-4 space-y-1.5 text-[13px]" style={{ color: "#DAD7CE" }}>
          {[
            `${PRO_SCAN_COUNT} проверок домов без ограничений`,
            "Сравнить 2 дома и вердикт терминала",
            "PDF-протокол для просмотра — скоро",
            "История проверок в этом браузере — скоро",
          ].map((item) => (
            <li key={item} className="flex gap-2">
              <span style={{ color: ACID, fontFamily: MONO }}>+</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full border px-4 py-2.5 text-[11px] font-semibold tracking-[0.04em]"
          style={{ borderColor: "#4A4A45", color: "#DAD7CE", fontFamily: MONO }}
        >
          Понятно
        </button>
        <p className="mt-3 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: "#7F7C74" }}>
          Оплата и PDF появятся позже · сейчас всё бесплатно
        </p>
      </div>
    </div>
  );
}

export default function TerminalPage() {
  const [mode, setMode] = useState<Mode>("single");
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(0);
  const [proOpen, setProOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadIssue, setLoadIssue] = useState<{
    kind: BuildingLoadErrorKind;
    message: string;
  } | null>(null);
  const [single, setSingle] = useState<BuildingDossier | null>(null);
  const [singleLoading, setSingleLoading] = useState(false);
  const [slideA, setSlideA] = useState<BuildingDossier | null>(null);
  const [slideB, setSlideB] = useState<BuildingDossier | null>(null);
  const [activeSlot, setActiveSlot] = useState<Slot>("A");
  const [loadingSlot, setLoadingSlot] = useState<Slot | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [approvedPair, setApprovedPair] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [showFactors, setShowFactors] = useState(false);
  const [targetFloor, setTargetFloor] = useState<number | null>(null);
  const { result: compareShareResult, share: shareCompare } = useShareAction();
  const [comparePosterBusy, setComparePosterBusy] = useState(false);
  const [comparePosterError, setComparePosterError] = useState<string | null>(null);

  const usedRef = useRef(0);
  const singleSeq = useRef(0);
  const slotSeq = useRef<Record<Slot, number>>({ A: 0, B: 0 });
  const mountedRef = useRef(true);
  const entriesPendingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    try {
      const raw = window.localStorage.getItem(SCAN_KEY);
      const parsed = raw === null ? 0 : Number(raw);
      const safe = Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
      usedRef.current = safe;
      setUsed(safe);
    } catch {
      usedRef.current = 0;
    }
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Поисковый индекс (index.json.gz) ленивый: не тянем его на старте и по
  // deep-link ?b=, а загружаем при фокусе/вводе ≥2 символов. Повторные
  // параллельные загрузки не запускаем; после ошибки можно повторить.
  const ensureSearchEntries = useCallback(() => {
    if (entries.length > 0 || entriesPendingRef.current) return;
    entriesPendingRef.current = true;
    setEntriesLoading(true);
    setEntriesError(null);
    loadSearchEntries()
      .then((items) => {
        if (!mountedRef.current) return;
        setEntries(items);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
        setEntriesError(
          err instanceof Error ? err.message : "Не удалось загрузить индекс адресов",
        );
      })
      .finally(() => {
        entriesPendingRef.current = false;
        if (mountedRef.current) setEntriesLoading(false);
      });
  }, [entries.length]);

  const bumpUsed = useCallback(() => {
    usedRef.current += 1;
    setUsed(usedRef.current);
    try {
      window.localStorage.setItem(SCAN_KEY, String(usedRef.current));
    } catch {
      // приватный режим — счётчик живёт только в памяти
    }
  }, []);

  const results = useMemo(() => searchAddresses(entries, query, 8), [entries, query]);

  const pickSingle = useCallback(
    async (id: number, countScan = true) => {
      setQuery("");
      setError(null);
      setLoadIssue(null);
      const seq = ++singleSeq.current;
      setSingleLoading(true);
      setShowTelemetry(false);
      try {
        const dossier = await loadBuildingDossier(id);
        if (seq !== singleSeq.current) return;
        if (dossier.building.isHome === false) {
          setSingle(null);
          setLoadIssue({ kind: "non-residential", message: "Нежилое" });
          return;
        }
        setSingle(dossier);
        // Прямая ссылка (?b=/?building=) — это просмотр, а не проверка:
        // счётчик проверок её не учитывает.
        if (countScan) bumpUsed();
      } catch (err: unknown) {
        if (seq === singleSeq.current) {
          if (err instanceof BuildingLoadError) {
            setSingle(null);
            setError(null);
            setLoadIssue({ kind: err.kind, message: err.message });
          } else {
            setError(err instanceof Error ? err.message : "Не удалось загрузить дом");
          }
        }
      } finally {
        if (seq === singleSeq.current) setSingleLoading(false);
      }
    },
    [bumpUsed],
  );

  // Прямая ссылка ?cmp=<A>,<B> открывает сравнение, ?b=<id>/?building=<id> —
  // дом (регистр имён параметров не важен, в т.ч. ?B=).
  const deeplinkRef = useRef(false);
  useEffect(() => {
    if (deeplinkRef.current) return;
    deeplinkRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const pair = parseCompareParam(params);
    if (pair) {
      const [aId, bId] = pair;
      setMode("vs");
      setActiveSlot("A");
      setCompareLoading(true);
      Promise.all([loadBuildingDossier(aId), loadBuildingDossier(bId)])
        .then(([a, b]) => {
          setSlideA(a);
          setSlideB(b);
          setActiveSlot("A");
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "Не удалось загрузить дома для сравнения");
        })
        .finally(() => setCompareLoading(false));
      return;
    }
    const raw = (
      getParamIgnoreCase(params, "b") ??
      getParamIgnoreCase(params, "building") ??
      ""
    ).trim();
    if (!raw) return;
    const id = parseHouseId(raw);
    if (id === null) {
      setLoadIssue({ kind: "not-found", message: "Дом не найден" });
      return;
    }
    void pickSingle(id, false);
  }, [pickSingle]);

  const pickSlot = useCallback(async (slot: Slot, id: number) => {
    setQuery("");
    setError(null);
    const seq = ++slotSeq.current[slot];
    setLoadingSlot(slot);
    try {
      const dossier = await loadBuildingDossier(id);
      if (seq !== slotSeq.current[slot]) return;
      if (slot === "A") {
        setSlideA(dossier);
        if (!slideB) setActiveSlot("B");
      } else {
        setSlideB(dossier);
        if (!slideA) setActiveSlot("A");
      }
    } catch (err: unknown) {
      if (seq === slotSeq.current[slot]) {
        setError(err instanceof Error ? err.message : "Не удалось загрузить дом");
      }
    } finally {
      if (seq === slotSeq.current[slot]) setLoadingSlot(null);
    }
  }, [slideA, slideB]);

  const choose = useCallback(
    (id: number, floor: number | null = null) => {
      setTargetFloor(floor);
      if (mode === "single") {
        void pickSingle(id);
      } else {
        void pickSlot(activeSlot, id);
      }
    },
    [mode, activeSlot, pickSingle, pickSlot],
  );

  // Сравнение всегда доступно: до реальной оплаты лимит не блокирует сценарий.
  useEffect(() => {
    if (mode !== "vs" || !slideA || !slideB) return;
    const key = pairKeyIds(slideA.building.id, slideB.building.id);
    if (approvedPair === key) return;
    setApprovedPair(key);
  }, [mode, slideA, slideB, approvedPair]);

  // Выбранный дом/пара всегда в адресной строке, чтобы ссылкой можно было
  // поделиться: ?b=<id> для одного дома, ?cmp=<A>,<B> для сравнения.
  useEffect(() => {
    if (mode === "single" && single) {
      writeHouseParam(single.building.id);
    } else if (mode === "vs" && slideA && slideB) {
      writeCompareParam(slideA.building.id, slideB.building.id);
    }
  }, [mode, single, slideA, slideB]);

  const openReport = useCallback(() => {
    if (!single || single.building.isHome === false) return;
    setReportOpen(true);
  }, [single]);

  const compareId =
    mode === "vs" && slideA && slideB
      ? pairKeyIds(slideA.building.id, slideB.building.id)
      : null;
  const compareApproved = compareId !== null && approvedPair === compareId;

  const downloadComparePoster = useCallback(async () => {
    if (!slideA || !slideB) return;
    setComparePosterBusy(true);
    setComparePosterError(null);
    try {
      await exportComparePosterPNG(slideA, slideB, compareDossiers(slideA, slideB));
    } catch (err: unknown) {
      setComparePosterError(
        err instanceof Error ? err.message : "Не удалось собрать PNG-сравнение",
      );
    } finally {
      setComparePosterBusy(false);
    }
  }, [slideA, slideB]);

  const openCompare = useCallback(() => {
    setError(null);
    setLoadIssue(null);
    setMode("vs");
    if (!slideA && !slideB) {
      if (single) {
        setSlideA(single);
        setActiveSlot("B");
      } else {
        setActiveSlot("A");
      }
    }
  }, [single, slideA, slideB]);

  const presetList = useMemo(
    () =>
      PRESET_IDS.map((preset) => ({
        ...preset,
        entry: entries.length ? searchEntryById(entries, preset.id) : null,
      })),
    [entries],
  );

  const showIntro = mode === "single" ? !single : !(slideA && slideB);
  const showPresets = mode === "single" ? !single : !(slideA && slideB);

  const searchBlock = (
    <div className="relative">
      <div className="flex items-center gap-3 border-b pb-3" style={{ borderColor: INK }}>
        <input
          value={query}
          onFocus={() => ensureSearchEntries()}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            if (next.trim().length >= 2) ensureSearchEntries();
          }}
          placeholder={
            mode === "single"
              ? "Адрес дома — например «Пресненская набережная, 12»"
              : `Адрес для дома ${activeSlot} — улица, дом, корпус`
          }
          aria-label="Поиск дома по адресу"
          autoComplete="off"
          inputMode="search"
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[#8D8A80] md:text-[18px]"
          style={{ color: INK, fontFamily: UI }}
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="shrink-0 text-[11px] tracking-[0.04em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            Сброс
          </button>
        ) : (
          <span className="shrink-0 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
            Поиск
          </span>
        )}
      </div>
      {query.trim().length >= 2 && (
        <div
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto border"
          style={{ borderColor: INK, background: SURFACE }}
        >
          {entriesLoading ? (
            <div
              className="px-4 py-4 text-[13px]"
              style={{ color: MUTE }}
              role="status"
            >
              Загружаем индекс адресов…
            </div>
          ) : entriesError ? (
            <div
              data-testid="search-index-error"
              className="px-4 py-4 text-[13px]"
              style={{ color: "#9B2C16" }}
            >
              {entriesError}
              <button
                type="button"
                onClick={() => ensureSearchEntries()}
                className="ml-3 text-[11px] underline"
                style={{ fontFamily: MONO }}
              >
                Повторить
              </button>
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-4 text-[13px]" style={{ color: MUTE }}>
              Ничего не найдено. Попробуйте «Пресненская 12» или «Капранова 4».
            </div>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => choose(item.id, parseSearchQuery(query).floor)}
                className="flex w-full items-baseline gap-3 border-b px-3 py-3 text-left last:border-b-0 hover:bg-[#C2FF00]"
                style={{ borderColor: HAIR }}
              >
                <span className="text-[11px]" style={{ fontFamily: MONO, color: MUTE }}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{item.address}</span>
                <span className="text-[12px]" style={{ fontFamily: MONO, color: MUTE }}>
                  →
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );

  // Выбранный дом уходит на карту в ?building=<id>; без дома — просто /map/.
  const mapHref = mapHrefForBuilding(
    mode === "single" && single && single.building.isHome !== false
      ? single.building.id
      : null,
  );

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: PAPER,
        backgroundImage: "radial-gradient(rgba(17,18,16,0.06) 0.7px, transparent 0.7px)",
        backgroundSize: "22px 22px",
        color: INK,
        fontFamily: UI,
      }}
    >
      <header
        className="sticky top-0 z-40 border-b"
        style={{ borderColor: INK, background: "rgba(243,241,236,0.94)", backdropFilter: "blur(8px)" }}
      >
        <div className="mx-auto grid max-w-[1280px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 md:flex md:flex-wrap md:items-center md:justify-between md:gap-x-6 md:px-10 md:py-3">
          <span
            className="min-w-0 text-[13px] font-semibold uppercase leading-[1.15] tracking-[0.01em] md:text-[18px]"
            style={{ fontFamily: DISPLAY }}
          >
            Карта окружения · Москва
          </span>
          <div className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 md:order-last md:col-span-1 md:flex-nowrap md:gap-x-6">
            <div className="flex items-baseline gap-3 md:gap-5">
              <button
                type="button"
                onClick={() => {
                  setLoadIssue(null);
                  setMode("single");
                }}
                className="border-b-2 pb-0.5 text-[11px] font-semibold tracking-[0.04em] md:pb-1 md:text-[11px] md:tracking-[0.04em]"
                style={{
                  fontFamily: MONO,
                  borderColor: mode === "single" ? INK : "transparent",
                  color: mode === "single" ? INK : MUTE,
                }}
              >
                Один дом
              </button>
              <button
                type="button"
                onClick={openCompare}
                className="border-b-2 pb-0.5 text-[11px] font-semibold tracking-[0.04em] md:pb-1 md:text-[11px] md:tracking-[0.04em]"
                style={{
                  fontFamily: MONO,
                  borderColor: mode === "vs" ? INK : "transparent",
                  color: mode === "vs" ? INK : MUTE,
                }}
              >
                Сравнить 2 дома
              </button>
            </div>
            <button
              type="button"
              data-testid="pro-soon-open"
              onClick={() => setProOpen(true)}
              className="border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] hover:bg-[#111210] hover:text-[#F3F1EC] md:px-2 md:py-1 md:text-[11px] md:tracking-[0.04em]"
              style={{ borderColor: INK, fontFamily: MONO }}
            >
              Pro · скоро
            </button>
            <a
              href={mapHref}
              className="border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] transition-colors hover:bg-[#111210] hover:text-[#F3F1EC] md:px-2 md:py-1 md:text-[11px] md:tracking-[0.04em]"
              style={{ borderColor: INK, fontFamily: MONO }}
            >
              3D-КАРТА ↗
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pb-16 md:px-10">
        {error && (
          <div
            className="mt-6 border p-3 text-[12px]"
            style={{ borderColor: HAIR, background: "#FBE3DB" }}
          >
            {error}
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-3 text-[11px] underline"
              style={{ fontFamily: MONO }}
            >
              Скрыть
            </button>
          </div>
        )}

        {mode === "single" && loadIssue && (
          <section
            data-testid="house-load-issue"
            role="status"
            className="mt-8 border p-5 md:p-6"
            style={{ borderColor: INK, background: SURFACE }}
          >
            <Kicker upper={false}>
              {loadIssue.kind === "non-residential" ? "Нежилое здание" : "Дом не найден"}
            </Kicker>
            <h2
              className="mt-2 text-[20px] font-semibold uppercase leading-tight md:text-[26px]"
              style={{ fontFamily: DISPLAY }}
            >
              {loadIssue.kind === "non-residential" ? "Нежилое" : "Дом не найден"}
            </h2>
            <p className="mt-2 text-[13px] leading-snug" style={{ color: SOFT_INK }}>
              {loadIssue.kind === "non-residential"
                ? "Индекс окружения и отчёт считаются только для жилых домов. Найдите жилой дом по адресу в поиске."
                : "Проверьте ссылку или найдите дом по адресу в поиске — возможно, ссылка устарела."}
            </p>
          </section>
        )}

        <section className={showIntro ? "mt-5 md:mt-6" : "mt-6 md:mt-8"}>
          <div
            className={`grid gap-6${
              showIntro
                ? " lg:grid-cols-[1.05fr_0.95fr] items-start lg:gap-10"
                : ""
            }`}
          >
            <div className="min-w-0">
              {showIntro && (
                <>
                  <h1
                    className="text-[26px] font-semibold uppercase leading-[1.06] md:text-[30px] lg:text-[34px]"
                    style={{ fontFamily: DISPLAY }}
                  >
                    Инженерный разбор дома и двора
                  </h1>
                  <p
                    className="mt-2.5 max-w-[58ch] text-[15px] leading-snug"
                    style={{ color: SOFT_INK }}
                  >
                    {ENVIRONMENT_INDEX_TERM} 0–10: свет по этажам, вид из окон, тишина
                    фасадов, плотность двора и пешая доступность по геометрии застройки
                    Москвы. Рядом — оценка парковки и безопасность пеших маршрутов.
                  </p>
                </>
              )}
              <div className={showIntro ? "mt-4 md:mt-5" : ""}>{searchBlock}</div>
            </div>
            {showIntro && (
              <div
                className="relative hidden items-start justify-center border p-2 md:p-3 lg:flex"
                style={{ borderColor: HAIR, background: SURFACE }}
              >
                <HeroTopoArtSVG className="h-auto w-full max-w-[280px]" />
              </div>
            )}
          </div>
          {showPresets && (
            <div className="mt-4 md:mt-5">
              <PresetVisualCards
                presets={presetList}
                onChoose={(id) => choose(id)}
                slot={mode === "vs" ? activeSlot : undefined}
              />
            </div>
          )}
        </section>

        {mode === "single" && (
          <div>
            {singleLoading && (
              <div className="mt-8 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                Сканирую дом… 7 факторов, контур, район
              </div>
            )}
            {!singleLoading && single && single.building.isHome !== false && (
              <>
                <HeroPassport
                  dossier={single}
                  targetFloor={targetFloor}
                  onFloorChange={setTargetFloor}
                />
                <RisksSection dossier={single} />
                <TelemetrySection
                  dossier={single}
                  show={showTelemetry}
                  onToggle={() => setShowTelemetry((value) => !value)}
                  onOpenReport={openReport}
                  onCompare={() => {
                    setError(null);
                    setMode("vs");
                    if (slideA?.building.id === single.building.id) {
                      setActiveSlot(slideB ? "B" : "A");
                    } else if (slideB?.building.id === single.building.id) {
                      setActiveSlot(slideA ? "A" : "B");
                    } else {
                      setSlideA(single);
                      setSlideB(null);
                      setActiveSlot("B");
                    }
                  }}
                />
              </>
            )}
          </div>
        )}

        {mode === "vs" && (
          <section className="mt-8">
            {compareLoading && !slideA && !slideB && (
              <div className="mb-4 text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                Загружаю два дома для сравнения…
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              <VsSlot
                slot="A"
                dossier={slideA}
                active={activeSlot === "A"}
                loading={loadingSlot === "A"}
                onActivate={() => setActiveSlot("A")}
                onTakeSingle={
                  !slideA && single
                    ? () => {
                        setSlideA(single);
                        setActiveSlot("B");
                      }
                    : null
                }
              />
              <VsSlot
                slot="B"
                dossier={slideB}
                active={activeSlot === "B"}
                loading={loadingSlot === "B"}
                onActivate={() => setActiveSlot("B")}
                onTakeSingle={
                  !slideB && single
                    ? () => {
                        setSlideB(single);
                        setActiveSlot("A");
                      }
                    : null
                }
              />
            </div>

            {slideA && slideB && compareApproved && (
              <div className="mt-8 md:mt-12">
                <SectionHead
                  index="02 //"
                  title="Вердикт: какой дом лучше"
                  note={`${slideA.districtName} vs ${slideB.districtName}`}
                />
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-testid="compare-share"
                    onClick={() =>
                      void shareCompare({
                        url: shareUrlForCompare(slideA.building.id, slideB.building.id),
                        title: `Сравнение домов: ${slideA.building.address ?? slideA.building.id} и ${slideB.building.address ?? slideB.building.id}`,
                        text: `Индекс окружения: ${fmtIndex(slideA.building.index)} против ${fmtIndex(slideB.building.index)}`,
                      })
                    }
                    className="border px-4 py-2.5 text-[11px] font-semibold tracking-[0.04em]"
                    style={{ borderColor: INK, fontFamily: MONO }}
                  >
                    Поделиться
                  </button>
                  <button
                    type="button"
                    data-testid="compare-poster"
                    onClick={() => void downloadComparePoster()}
                    disabled={comparePosterBusy}
                    className="px-4 py-2.5 text-[11px] font-semibold tracking-[0.04em] disabled:opacity-60"
                    style={{ background: INK, color: ACID, fontFamily: MONO }}
                  >
                    {comparePosterBusy ? "Рисую сравнение…" : "Скачать PNG для сравнения"}
                  </button>
                </div>
                <ShareFeedback result={compareShareResult} testId="compare-share-feedback" />
                {comparePosterError && (
                  <p
                    data-testid="compare-poster-error"
                    className="mt-2 text-[11px]"
                    style={{ color: RED, fontFamily: MONO }}
                  >
                    {comparePosterError}
                  </p>
                )}
                <div className="mt-5">
                  <WinnerCard a={slideA} b={slideB} />
                  <VsKeyTable a={slideA} b={slideB} />
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowFactors((value) => !value)}
                      className="border-b-2 pb-1 text-[11px] font-semibold tracking-[0.04em]"
                      style={{ borderColor: INK, fontFamily: MONO }}
                    >
                      {showFactors ? "Свернуть базовые факторы [−]" : "Показать все 7 базовых факторов [+]"}
                    </button>
                    <span className="text-[11px] tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                      Δ = A − B · веса из config/scoring.json
                    </span>
                  </div>
                  {showFactors && <VsFactorsDetail a={slideA} b={slideB} />}
                </div>
              </div>
            )}
          </section>
        )}

        <footer className="mt-16 border-t pt-5" style={{ borderColor: INK }}>
          <p
            data-testid="terminal-disclaimer"
            className="mb-4 text-[11px] leading-relaxed"
            style={{ color: SOFT_INK }}
          >
            {DISCLAIMER_TEXT}
          </p>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-[12px] leading-relaxed">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-1" style={{ color: MUTE }}>
              {DATA_SNAPSHOT_DATE ? (
                <span data-testid="data-snapshot-date">СНИМОК ДАННЫХ: {DATA_SNAPSHOT_DATE}</span>
              ) : null}
              <details>
                <summary className="cursor-pointer underline decoration-dotted underline-offset-2">
                  О данных
                </summary>
                <div className="mt-1.5 space-y-0.5 text-[11px]" style={{ color: MUTE }}>
                  <div>MVP · проверено: {used}</div>
                  <div>
                    Объектов в индексе:{" "}
                    {entries.length ? entries.length.toLocaleString("ru-RU") : entriesLoading ? "…" : "—"}
                  </div>
                  <div>Данные: OSM · data.mos.ru · ГИС ЖКХ</div>
                  {BUILD_DATE ? <div data-testid="build-date">Сборка: {BUILD_DATE}</div> : null}
                </div>
              </details>
            </div>
            <div className="flex items-center gap-3">
              <a href={mapHref} className="underline" style={{ color: MUTE }}>
                3D-карта ↗
              </a>
            </div>
          </div>
        </footer>
      </main>

      {reportOpen && single && single.building.isHome !== false && (
        <BuildingReport building={single.building} onClose={() => setReportOpen(false)} />
      )}

      {proOpen && <ProSoonModal onClose={() => setProOpen(false)} />}
    </div>
  );
}
