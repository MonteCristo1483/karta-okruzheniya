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

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import BuildingPortrait from "../building-portrait";
import BuildingReport from "../building-report";
import {
  PUBLIC_BASE,
  VERDICT_HIGH,
  VERDICT_MID,
  silhouetteOf,
  v2Verdict,
} from "../report-model";
import {
  FREE_SCAN_LIMIT,
  PRESET_IDS,
  PRO_PRICE_RUB,
  PRO_SCAN_COUNT,
  compareDossiers,
  loadBuildingDossier,
  loadSearchEntries,
  normCrossCheck,
  parseSearchQuery,
  searchAddresses,
  searchEntryById,
  siteChecks,
} from "./data-loader";
import type {
  BuildingDossier,
  NormTag,
  SearchEntry,
} from "./data-loader";
import {
  CourtyardMatrixSVG,
  DetourVisualSVG,
  HeroTopoArtSVG,
  PresetGlyphSVG,
  PresetScoreDialSVG,
  RiskGlyphSVG,
  SectorRadarSVG,
  SitePlanSVG,
  SolarCrossSectionSVG,
  VsTugOfWarSVG,
} from "./graphics";
import type { PresetGlyphKind, RiskGlyphKind } from "./graphics";
import { exportDossierPosterPNG } from "./poster-export";
import type {
  FacadeDir,
  FacadeSector,
  FacadeStatus,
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
// Pro Pass: ключ-промокод разблокирует 20 проверок в этом браузере.
const PRO_KEY = "check-pro-pass";
const PRO_KEY_VALUE = "PRO PASS (20 ПРОВЕРОК АКТИВИРОВАНО)";
const PRO_ACCESS_CODES = ["MARATHON", "PRO2026", "CONSILI"];

// Выбранный дом всегда в адресной строке (?b=<id>): такую ссылку можно
// скинуть другу — она откроет терминал сразу на этом доме.
function writeHouseParam(id: number) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("building");
    url.searchParams.delete("view");
    url.searchParams.set("b", String(id));
    window.history.replaceState(null, "", url.toString());
  } catch {
    // history недоступен — ссылка просто останется прежней
  }
}

const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";
const UI = "var(--font-ui-src, 'Manrope', system-ui, sans-serif)";

type Mode = "single" | "vs";
type Slot = "A" | "B";
type PaywallReason = "scan" | "compare" | "export";

const PAYWALL_REASON: Record<PaywallReason, string> = {
  scan: "Бесплатные 2 проверки израсходованы.",
  compare: "Сравнение A vs B входит в Pro Pass.",
  export: "Экспорт PDF-протокола входит в Pro Pass.",
};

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

function scoreColor(score: number | null): string {
  if (score === null) return INK;
  if (score >= VERDICT_HIGH) return INK;
  if (score >= VERDICT_MID) return INK;
  return RED;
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

function factorTone(factor: { good: boolean; level: string | null }): string {
  if (factor.level === null) return "#A9A69D";
  return factor.good ? INK : RED;
}

function Kicker({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <div
      className="text-[10px] font-semibold uppercase leading-none tracking-[0.18em]"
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
      <span
        aria-hidden
        className="pointer-events-none absolute -left-[1px] -top-[10px] select-none text-[12px] leading-none"
        style={{ fontFamily: MONO, color: MUTE }}
      >
        ⌜
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute -right-[1px] -top-[10px] select-none text-[12px] leading-none"
        style={{ fontFamily: MONO, color: MUTE }}
      >
        ⌝
      </span>
      <div className="flex items-baseline gap-3 md:gap-5">
        <span className="text-[10px] font-semibold" style={{ fontFamily: MONO, color: MUTE }}>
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
          className="text-[10px] uppercase leading-relaxed tracking-[0.14em]"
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
      className="inline-block whitespace-nowrap border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
      style={{ ...style, fontFamily: MONO }}
    >
      {tag}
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

function HeroGlyphLegend() {
  const items: { kind: RiskGlyphKind; label: string }[] = [
    { kind: "floor-sun", label: "Этаж и солнце" },
    { kind: "parking", label: "Парковка" },
    { kind: "hidden", label: "Скрытый фактор" },
  ];
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 border-t pt-3" style={{ borderColor: HAIR }}>
      {items.map((item) => (
        <div key={item.kind} className="flex items-center gap-2">
          <RiskGlyphSVG kind={item.kind} className="h-7 w-7 shrink-0" />
          <span
            className="text-[8px] uppercase leading-tight tracking-[0.08em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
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
      <div className="grid gap-2.5 md:grid-cols-3">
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
              className="flex min-h-[104px] items-stretch gap-3 border p-3 text-left transition-transform hover:-translate-y-0.5 md:p-3.5"
              style={{ borderColor: HAIR, background: SURFACE }}
            >
              <span
                className="flex w-[54px] shrink-0 items-center justify-center border-r pr-3"
                style={{ borderColor: HAIR }}
              >
                <PresetGlyphSVG kind={visual.kind} accent={tone} className="h-[58px] w-[48px]" />
              </span>
              <span className="min-w-0 flex-1 py-0.5">
                <span
                  className="block text-[8px] uppercase tracking-[0.1em]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  {preset.tag}
                </span>
                <span className="mt-1.5 block truncate text-[13px] font-semibold leading-tight md:text-[14px]">
                  {shortAddress(preset.entry?.address)}
                </span>
                <span
                  className="mt-1 block text-[9px] uppercase tracking-[0.08em]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  {visual.caption}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end justify-between">
                <PresetScoreDialSVG value={visual.score} tone={tone} className="h-11 w-11" />
                <span
                  className="text-[8px] uppercase tracking-[0.08em]"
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
          className="mt-2 block text-[9px] uppercase tracking-[0.1em]"
          style={{ fontFamily: MONO, color: MUTE }}
        >
          выбранный пресет попадёт в слот {slot}
        </span>
      )}
    </div>
  );
}

const RISK_GLYPH: Record<string, RiskGlyphKind> = {
  transport: "transport",
  density: "density",
  green: "green",
  industry: "industry",
  wind: "wind",
  access: "access",
  home: "home",
};

function riskGlyphKind(key: string): RiskGlyphKind {
  return RISK_GLYPH[key] ?? "hidden";
}

/** Шкала 0–10 с отметкой нормы (7.0) и текущим замером. */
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
        className="relative mt-1 flex justify-between text-[8px] uppercase tracking-[0.08em]"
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

function FactorTable({ dossier }: { dossier: BuildingDossier }) {
  return (
    <div>
      {dossier.factors.map((factor, i) => (
        <div
          key={factor.key}
          className="grid grid-cols-[20px_minmax(0,1fr)_minmax(0,0.6fr)_64px] items-center gap-2 border-b py-2.5 md:grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_120px_72px]"
          style={{ borderColor: HAIR }}
        >
          <span className="text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold md:text-[14px]">{factor.label}</div>
            <div
              className="hidden text-[9px] uppercase tracking-[0.1em] md:block"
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
          <span className="text-right text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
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
        className="pt-3 text-[9px] uppercase leading-relaxed tracking-[0.1em]"
        style={{ fontFamily: MONO, color: MUTE }}
      >
        V2 · ВЕСА ИЗ CONFIG/SCORING.JSON · НАГРУЗКА: ЧЕМ МЕНЬШЕ, ТЕМ ЛУЧШЕ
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
  if (sector.advice === "TAKE") return "Куда брать окна";
  if (sector.advice === "AVOID") return "Какую сторону избегать";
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
}: {
  index: string;
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`border p-4 md:p-5 ${className ?? ""}`}
      style={{ borderColor: HAIR, background: SURFACE }}
    >
      <div
        className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-b pb-2.5"
        style={{ borderColor: HAIR }}
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[10px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
            {index}
          </span>
          <span
            className="text-[11px] font-semibold uppercase leading-tight tracking-[0.08em]"
            style={{ fontFamily: MONO }}
          >
            {title}
          </span>
        </div>
        {note && (
          <span
            className="text-[9px] uppercase tracking-[0.1em]"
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
          <span className="text-[9px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
            {index}
          </span>
          <span
            className="text-[10px] font-semibold uppercase leading-tight tracking-[0.06em]"
            style={{ fontFamily: MONO }}
          >
            {title}
          </span>
        </div>
        {note && (
          <span
            className="text-[8px] uppercase tracking-[0.08em]"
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
        compact ? "text-[9px]" : "text-[10px]"
      }`}
      style={{ borderColor: HAIR, background: "rgba(17,18,16,0.035)", fontFamily: MONO }}
    >
      <span className="font-semibold uppercase tracking-[0.08em]">ЭТАЖ КВАРТИРЫ:</span>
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
          {current === null ? "—" : current} ЭТ. ИЗ {limit}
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
            className="px-1 uppercase tracking-[0.06em] underline"
            style={{ color: MUTE }}
          >
            Сброс
          </button>
        )}
      </div>
      {quick.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="uppercase tracking-[0.06em]" style={{ color: MUTE }}>
            Быстро:
          </span>
          {quick.map((floor) => (
            <button
              key={floor}
              type="button"
              onClick={() => set(floor)}
              className="border px-1.5 py-0.5 font-semibold uppercase"
              style={{
                borderColor: current === floor ? INK : HAIR,
                background: current === floor ? ACID : "transparent",
                color: INK,
              }}
            >
              {floor} эт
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
  return (
    <SyntheticCard
      index="01"
      title="FACADE // 360° SECTOR RADAR"
      note="СЕВЕР / ВОСТОК / ЮГ / ЗАПАД"
      className="md:col-span-2"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {synthetic.facade.map((sector) => {
          const noisy = sector.noisyM;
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
                  {DIR_ARROW[sector.dir]} {sector.dir}
                </span>
                <span
                  className="px-1 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em]"
                  style={{ ...facadeChipStyle(sector.status), fontFamily: MONO }}
                >
                  {sector.status}
                </span>
              </div>
              <div className="mt-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
                {sector.label}
              </div>
              <div className="mt-1.5 text-xl font-semibold leading-none md:text-2xl" style={{ fontFamily: DISPLAY }}>
                {fmtMeters(sector.neighborM)}
              </div>
              <div className="mt-1 text-[9px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO, color: MUTE }}>
                до стены соседа · H {sector.neighborHeightM === null ? "—" : `${Math.round(sector.neighborHeightM)} м`}
              </div>
              <div className="mt-2 text-[10px] leading-snug" style={{ color: SOFT_INK }}>
                {noisy === null
                  ? "Шумных трасс нет"
                  : sector.noisyOccluded
                    ? `Трасса ${Math.round(noisy)} м · перекрыта соседом`
                    : `Трасса ${Math.round(noisy)} м · прямая видимость`}
              </div>
              <div
                className="mt-2 text-[9px] font-semibold uppercase tracking-[0.06em]"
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
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[10px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO }}>
        <span>
          БРАТЬ ОКНА: <b>{best ? `${best.label} (${best.dir})` : "—"}</b>
        </span>
        <span style={{ color: RED }}>
          ИЗБЕГАТЬ: <b>{worst ? `${worst.label} (${worst.dir})` : "—"}</b>
        </span>
      </div>
    </SyntheticCard>
  );
}

function SolarCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const solar = synthetic.solar;
  const dirLabel = solar.shadowDir
    ? synthetic.facade.find((sector) => sector.dir === solar.shadowDir)?.label ?? null
    : null;
  return (
    <SyntheticCard index="02" title="SOLAR // WELL & FLOOR THRESHOLD" note="МОСКВА · СОЛНЦЕ 19°">
      <div className="flex items-end gap-2">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY }}>
          {solar.recommendedFloor === null ? "ЛЮБОЙ" : `≥ ${solar.recommendedFloor}`}
        </span>
        <span className="pb-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
          {solar.recommendedFloor === null ? "этаж" : "этаж и выше"}
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-snug" style={{ color: SOFT_INK }}>
        {solar.recommendedFloor === null
          ? "Тени соседей не достают фасад: колодца нет — берите любой этаж."
          : `С ${solar.recommendedFloor}-го этажа и выше — выход из теневого колодца. Тень соседа${dirLabel ? ` с сектора «${dirLabel}»` : ""} поднимается до ${solar.shadowM} м.`}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2 border-t pt-2.5" style={{ borderColor: HAIR }}>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ОКНА-В-ОКНА
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {fmtMeters(solar.minWallDistM)}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ДОМ
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {solar.floors} эт · {Math.round(solar.heightM)} м
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ТЕНЬ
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
  return (
    <SyntheticCard index="03" title="DETOUR // HOOK INDEX" note="ГЕОМЕТРИЯ VS ГРАФ">
      {detour.rows.length === 0 ? (
        <p className="text-[12px] leading-snug" style={{ color: MUTE }}>
          Маршруты для этого дома не рассчитаны — коэффициент крюка недоступен.
        </p>
      ) : (
        <>
          <div className="flex items-end gap-2">
            <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY, color: RED }}>
              {(detour.maxRatio ?? 1).toFixed(2)}x
            </span>
            <span className="pb-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
              макс. крюк
            </span>
          </div>
          <div className="mt-2">
            {detour.rows.map((row) => (
              <div key={row.key} className="border-b py-2 last:border-b-0" style={{ borderColor: HAIR }}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[12px] font-medium">{row.label}</span>
                  <span
                    className="px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ fontFamily: MONO, background: row.ratio >= 1.5 ? RED : INK, color: PAPER }}
                  >
                    {row.ratio.toFixed(2)}x
                  </span>
                </div>
                <div className="text-[10px] uppercase tracking-[0.03em]" style={{ fontFamily: MONO, color: MUTE }}>
                  геометрическая прямая {Math.round(row.straightM)} м → граф {Math.round(row.walkM)} м · {Math.round(row.minutes)} мин
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[9px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO, color: MUTE }}>
            Крюк = пешая дистанция / прямая до точки маршрута
          </div>
        </>
      )}
    </SyntheticCard>
  );
}

function SwarmCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const swarm = synthetic.swarm;
  const tone = swarm.pressure <= 3 ? RED : swarm.pressure <= 6 ? INK : "#3E6B00";
  return (
    <SyntheticCard index="04" title="SWARM & PARKING // PRESSURE" note="РАДИУС 200 М">
      <div className="flex items-end gap-2">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY, color: tone }}>
          {swarm.pressure}/10
        </span>
        <span className="pb-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
          {swarm.pressure <= 3 ? "жёсткий человейник" : swarm.pressure <= 6 ? "плотно" : "свободно"}
        </span>
      </div>
      <div className="mt-2 flex gap-1">
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            className="h-1.5 flex-1"
            style={{ background: i < swarm.pressure ? tone : "rgba(17,18,16,0.12)" }}
          />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            КОРПУСОВ
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {swarm.total} · {swarm.residential} жилых
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ~КВАРТИР
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {swarm.flats.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ~АВТО ВО ДВОРАХ
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {swarm.cars.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ДВОР
          </div>
          <div className="text-[13px] font-semibold" style={{ fontFamily: MONO }}>
            {swarm.courtyardM2.toLocaleString("ru-RU")} м²
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-[11px] leading-snug" style={{ color: SOFT_INK }}>
        ~{swarm.flats.toLocaleString("ru-RU")} квартир и ~{swarm.cars.toLocaleString("ru-RU")} авто в радиусе
        200 м: {swarm.m2PerCar === null ? "двор занят застройкой" : `${swarm.m2PerCar} м² двора на машину`} при
        норме 25 м².
      </p>
    </SyntheticCard>
  );
}

function TimebombCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const items = [...synthetic.timebomb].sort(
    (x, y) => (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity),
  );
  return (
    <SyntheticCard index="05" title="CONSTRUCTION & RAIL // TIMEBOMB" note="300 М · СТРОЙКИ / РЕЛЬСЫ">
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
                <div className="text-[9px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO, color: MUTE }}>
                  {item.sector ? `${DIR_ARROW[item.sector]} ${sector?.label ?? item.sector}` : "сектор по данным скоринга"}
                  {" · "}
                  {item.source === "GIS" ? "геометрия GIS" : "breakdown"}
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
      <div className="mt-2 text-[9px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO, color: MUTE }}>
        Ближайший объект подсвечен красным, если ближе 100 м
      </div>
    </SyntheticCard>
  );
}

function PedestrianSafetyCard({ synthetic }: { synthetic: SyntheticIndices }) {
  const safety = synthetic.safety;
  const routeCrashes = safety.schoolRouteCrashes + safety.transportRouteCrashes;
  const years = safety.years ? `${safety.years[0]}–${safety.years[1]}` : "—";
  const tone = safety.crashes250m === 0 ? "#3E6B00" : safety.crashes250m >= 5 ? RED : INK;
  return (
    <SyntheticCard
      index="06"
      title="LAST MILE // PEDESTRIAN SAFETY"
      note={`ГИБДД · ${years}`}
      className="md:col-span-2"
    >
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ fontFamily: DISPLAY, color: tone }}>
          {safety.crashes250m}
        </span>
        <span className="pb-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
          наездов на пешеходов в 250 м
        </span>
        <span
          className="ml-auto px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]"
          style={{
            fontFamily: MONO,
            background: safety.crashes250m === 0 ? ACID : tone === RED ? RED : INK,
            color: safety.crashes250m === 0 ? INK : PAPER,
          }}
        >
          {safety.crashes250m === 0 ? "чисто" : safety.crashes250m >= 5 ? "зона риска" : "наблюдение"}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ТЯЖЁЛЫЕ / ПОГИБШИЕ
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO, color: safety.severe250m ? RED : INK }}>
            {safety.severe250m}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ПУТЬ К ШКОЛЕ · 40 М
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {safety.schoolRouteCrashes}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ПУТЬ К ТРАНСПОРТУ · 40 М
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO }}>
            {safety.transportRouteCrashes}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            СТРОЙКИ В 350 М
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: MONO, color: safety.constructionCount350m ? RED : INK }}>
            {safety.constructionCount350m}
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-[11px] leading-snug" style={{ color: SOFT_INK }}>
        Реальные наезды ГИБДД (dtp-stat.ru): {safety.total.toLocaleString("ru-RU")} точек за{" "}
        {years}, {routeCrashes} из них — на пешем маршруте к школе или метро в буфере 40 м.
        Точки в радиусе 140 м нанесены на генплан.
      </p>
    </SyntheticCard>
  );
}

// --- Практические ответы героя ---------------------------------------------

function loudestDetour(synthetic: SyntheticIndices | null) {
  const rows = synthetic?.detour.rows ?? [];
  if (rows.length === 0) return null;
  return [...rows].sort((x, y) => y.ratio - x.ratio)[0];
}

function nearestNoisy(synthetic: SyntheticIndices | null): number | null {
  if (!synthetic) return null;
  let min: number | null = null;
  for (const sector of synthetic.facade) {
    if (sector.noisyM !== null && (min === null || sector.noisyM < min)) min = sector.noisyM;
  }
  return min;
}

function humanTag(tag: NormTag): string {
  if (tag === "CRITICAL") return "ОТКЛОНЕНИЕ ОТ НОРМАТИВА";
  if (tag === "WARNING") return "ТРЕБУЕТ ПРОВЕРКИ";
  return "В ПРЕДЕЛАХ НОРМАТИВА";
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
  const [posterBusy, setPosterBusy] = useState(false);
  const [posterError, setPosterError] = useState<string | null>(null);
  const downloadPoster = useCallback(async () => {
    setPosterBusy(true);
    setPosterError(null);
    try {
      await exportDossierPosterPNG(dossier, targetFloor);
    } catch (err: unknown) {
      setPosterError(err instanceof Error ? err.message : "Не удалось собрать PNG-досье");
    } finally {
      setPosterBusy(false);
    }
  }, [dossier, targetFloor]);

  const building = dossier.building;
  const silhouette = silhouetteOf(building);
  const chip = scoreChipStyle(building.index);
  const synthetic = dossier.synthetic;
  const percentile = dossier.overallPercentile;
  // Степпер не должен упираться в «3 эт. из 3», когда OSM даёт высоту
  // стилобата (9 м), — держим минимум 16 этажей и выбранный этаж.
  const stepperFloors = Math.max(
    silhouette.floors,
    synthetic?.solar.buildingFloors ?? 0,
    targetFloor ?? 0,
    16,
  );

  const instruments = synthetic ? (
    <div className="grid gap-3 md:grid-cols-2">
      <GraphicCard index="01" title="ГЕНПЛАН УЧАСТКА 250×250 М" note="МЕТРЫ · СЕВЕР ВВЕРХ">
        <SitePlanSVG site={synthetic.site} />
      </GraphicCard>
      <GraphicCard index="02" title="РАДАР СЕКТОРОВ 360°" note="N · E · S · W">
        <SectorRadarSVG synthetic={synthetic} footprint={building.footprint ?? null} />
      </GraphicCard>
      <GraphicCard index="03" title="РАЗРЕЗ СОЛНЦА И ЭТАЖЕЙ" note="МОСКВА · 19°">
        <div className="mb-2">
          <FloorStepper
            floors={stepperFloors}
            value={targetFloor}
            onChange={onFloorChange}
            compact
          />
        </div>
        <SolarCrossSectionSVG synthetic={synthetic} targetFloor={targetFloor} />
      </GraphicCard>
      <GraphicCard index="04" title="МАТРИЦА ДВОРА И ПЕШЕГО ГРАФА" note="200 М">
        <CourtyardMatrixSVG swarm={synthetic.swarm} />
        <div className="mt-2 border-t pt-2" style={{ borderColor: HAIR }}>
          <div
            className="text-[8px] uppercase tracking-[0.08em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            ГЕОМЕТРИЧЕСКАЯ ПРЯМАЯ VS ФАКТИЧЕСКИЙ ГРАФ
          </div>
          <DetourVisualSVG detour={synthetic.detour} />
        </div>
      </GraphicCard>
    </div>
  ) : (
    <p className="border p-4 text-[12px]" style={{ borderColor: HAIR, color: MUTE }}>
      Недостаточно геометрии района для приборов: радар, разрез и двор появятся, когда подтянутся
      контуры.
    </p>
  );

  // Три практических ответа на первом экране: их спрашивают раньше, чем
  // смотрят на индекс. Глифы — слева, текст — справа.
  const noisy = nearestNoisy(synthetic);
  const keyAnswers: { kind: RiskGlyphKind; label: string; value: string; note: string }[] = [
    {
      kind: "solar",
      label: "Окна / этаж",
      value:
        synthetic === null || synthetic.solar.recommendedFloor === null
          ? "Любой этаж"
          : `≥ ${synthetic.solar.recommendedFloor} этаж`,
      note:
        synthetic === null
          ? "Тени соседей не рассчитаны"
          : synthetic.solar.recommendedFloor === null
            ? "Тень не достаёт фасад"
            : `тень соседа до ${synthetic.solar.shadowM} м`,
    },
    {
      kind: "parking",
      label: "Двор / парковка",
      value: synthetic === null ? "—" : `${synthetic.swarm.pressure}/10`,
      note:
        synthetic === null
          ? "Нет данных о дворе"
          : synthetic.swarm.m2PerCar === null
            ? "Двор занят застройкой"
            : `${synthetic.swarm.m2PerCar} м² двора на машину`,
    },
    {
      kind: "alert",
      label: "Окружение",
      value: noisy === null ? "Тихо" : `Трасса ${Math.round(noisy)} м`,
      note: noisy === null ? "Шумных трасс рядом нет" : "до ближайшей трассы у окон",
    },
  ];

  return (
    <section className="mt-8 md:mt-12">
      <div className="border p-5 md:p-10" style={{ borderColor: INK, background: SURFACE }}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)] lg:gap-10">
          <div className="order-1 min-w-0 lg:col-start-1 lg:row-start-1">
            <Kicker>01 // Вердикт и ключевые параметры квартиры</Kicker>
            <h1
              className="mt-4 text-[26px] font-semibold uppercase leading-[1.02] md:text-[34px] lg:text-[40px]"
              style={{ fontFamily: DISPLAY }}
            >
              {building.address ?? `Дом ${building.id}`}
            </h1>
            <div
              className="mt-2 text-[10px] uppercase leading-relaxed tracking-[0.12em]"
              style={{ fontFamily: MONO, color: MUTE }}
            >
              {dossier.districtName} · {building.year ?? "ГОД НЕ УКАЗАН"} · {silhouette.floors} ЭТАЖЕЙ ·{" "}
              {silhouette.heightSource === "data" ? `${Math.round(silhouette.meters)} М` : "ВЫСОТА — ОЦЕНКА"}
            </div>
            <div className="mt-3">
              <FloorStepper
                floors={stepperFloors}
                value={targetFloor}
                onChange={onFloorChange}
              />
            </div>
            <div className="mt-4 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[14px] leading-snug md:text-[15px]">
                  {percentile === null ? (
                    "Перцентиль района недоступен"
                  ) : (
                    <>
                      Лучше <b>{percentile}%</b> домов района
                    </>
                  )}
                </p>
                <div
                  className="mt-1 text-[9px] uppercase leading-relaxed tracking-[0.1em] md:text-[10px]"
                  style={{ fontFamily: MONO, color: MUTE }}
                >
                  «{dossier.districtName}» · {dossier.districtHomes} домов
                </div>
              </div>
              <div className="shrink-0 text-right">
                <Kicker>Индекс 0–10</Kicker>
                <div
                  className="mt-1 inline-block px-3 pb-1.5 text-[44px] font-semibold leading-[0.78] md:text-[64px] lg:text-[84px]"
                  style={{ background: chip.background, color: chip.color, fontFamily: DISPLAY }}
                >
                  {fmtIndex(building.index)}
                </div>
                <div
                  className="mt-1.5 text-[9px] uppercase leading-tight tracking-[0.1em] md:text-[10px]"
                  style={{ fontFamily: MONO, color: scoreColor(building.index) }}
                >
                  {v2Verdict(building.index)}
                </div>
              </div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {keyAnswers.map((answer) => (
                <div
                  key={answer.label}
                  className="flex items-start gap-2.5 border p-2.5"
                  style={{ borderColor: HAIR, background: PAPER }}
                >
                  <RiskGlyphSVG kind={answer.kind} className="h-8 w-8 shrink-0" />
                  <div className="min-w-0">
                    <div
                      className="text-[8px] uppercase tracking-[0.1em]"
                      style={{ fontFamily: MONO, color: MUTE }}
                    >
                      {answer.label}
                    </div>
                    <div className="mt-0.5 text-[13px] font-semibold leading-tight">
                      {answer.value}
                    </div>
                    <div
                      className="mt-0.5 text-[9px] uppercase leading-tight tracking-[0.06em]"
                      style={{ fontFamily: MONO, color: MUTE }}
                    >
                      {answer.note}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3" style={{ borderColor: HAIR }}>
              <button
                type="button"
                onClick={() => void downloadPoster()}
                disabled={posterBusy}
                className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] disabled:opacity-60"
                style={{ background: INK, color: ACID, fontFamily: MONO }}
              >
                {posterBusy
                  ? "РИСУЮ ПЛАКАТ…"
                  : "СКАЧАТЬ PNG-ДОСЬЕ (TELEGRAM 1080×1350)"}
              </button>
              <span
                className="text-[8px] uppercase leading-relaxed tracking-[0.08em]"
                style={{ fontFamily: MONO, color: MUTE }}
              >
                БЕСПЛАТНО · ССЫЛКА-ВОДЯНОЙ ЗНАК В КАЖДОЙ КАРТОЧКЕ
              </span>
            </div>
            {posterError && (
              <p className="mt-2 text-[11px]" style={{ color: RED, fontFamily: MONO }}>
                {posterError}
              </p>
            )}
            {synthetic && (
              <div
                className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t pt-2 text-[9px] uppercase tracking-[0.06em] md:text-[10px]"
                style={{ borderColor: HAIR, fontFamily: MONO }}
              >
                <span style={{ color: MUTE }}>БЕЗОПАСНОСТЬ ПОСЛЕДНЕЙ МИЛИ (ГИБДД)</span>
                <span>
                  ДТП 250 М:{" "}
                  <b style={{ color: synthetic.safety.crashes250m ? RED : INK }}>
                    {synthetic.safety.crashes250m}
                  </b>
                </span>
                <span>
                  МАРШРУТ: <b>{synthetic.safety.schoolRouteCrashes + synthetic.safety.transportRouteCrashes}</b>
                </span>
                <span>
                  СТРОЙКИ 350 М: <b>{synthetic.safety.constructionCount350m}</b>
                </span>
              </div>
            )}
          </div>

          <div className="order-3 flex items-start justify-center lg:order-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:justify-end">
            <div className="w-full max-w-[320px]">
              <BuildingPortrait
                id={building.id}
                floors={silhouette.floors}
                meters={silhouette.meters}
                heightSource={silhouette.heightSource}
                year={building.year}
                address={building.address}
                footprint={building.footprint ?? null}
              />
            </div>
          </div>

          <div className="order-2 min-w-0 lg:col-start-1 lg:row-start-2">
            <div
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-4"
              style={{ borderColor: INK }}
            >
              <Kicker>Приборы · окружение без чтения текста</Kicker>
              <span
                className="text-[8px] uppercase tracking-[0.1em]"
                style={{ fontFamily: MONO, color: MUTE }}
              >
                SVG · ГЕОДАННЫЕ · МОСКВА
              </span>
            </div>
            <div className="mt-3">{instruments}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

const RISK_TITLE: Record<string, string> = {
  transport: "Шумная трасса у окон",
  industry: "Промзона рядом с домом",
  access: "Пеший обход длиннее прямой",
  green: "Парк за пределами норматива",
  home: "Старая серия без ремонта",
  density: "Плотный двор и парковка",
  wind: "Выбросы приносят на фасад",
};

function RisksSection({ dossier }: { dossier: BuildingDossier }) {
  const norms = normCrossCheck(dossier.building);
  const checks = siteChecks(dossier);
  const rank: Record<NormTag, number> = { CRITICAL: 0, WARNING: 1, VERIFIED: 2 };
  const top = [...norms].sort((x, y) => rank[x.tag] - rank[y.tag]).slice(0, 3);

  return (
    <section className="mt-14 md:mt-20">
      <SectionHead
        index="02 //"
        title="Факторы среды и отклонения от норматива"
        note="SPATIAL // ANOMALIES & NORMS · ТОП-3 · ЗАМЕР VS НОРМАТИВ"
      />
      <div className="mt-6 space-y-3">
        {top.map((row) => {
          const barTone = row.tag === "CRITICAL" ? RED : row.tag === "VERIFIED" ? ACID : INK;
          const fact = row.measured.replace(/\s*·\s*замер\s+[\d.]+$/, "");
          return (
            <div
              key={row.key}
              className="flex gap-3 border p-3 md:gap-4 md:p-4"
              style={{
                borderColor: row.tag === "CRITICAL" ? RED : HAIR,
                background: SURFACE,
              }}
            >
              <div
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center border"
                style={{ borderColor: HAIR, background: PAPER }}
              >
                <RiskGlyphSVG
                  kind={riskGlyphKind(row.key)}
                  tone={row.tag === "CRITICAL" ? RED : INK}
                  className="h-9 w-9"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <Tag tag={row.tag} />
                    <span
                      className="truncate text-[9px] uppercase tracking-[0.12em]"
                      style={{ fontFamily: MONO, color: MUTE }}
                    >
                      {row.label}
                    </span>
                  </div>
                  <span
                    className="shrink-0 text-[11px] font-semibold"
                    style={{ fontFamily: MONO, color: row.tag === "CRITICAL" ? RED : INK }}
                  >
                    {row.value === null ? "—" : (row.value * 10).toFixed(1)}
                    <span className="text-[9px]" style={{ color: MUTE }}>
                      {" "}
                      /10
                    </span>
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="text-[15px] font-semibold leading-tight md:text-[18px]">
                    {RISK_TITLE[row.key] ?? row.label}
                  </h3>
                  <span
                    className="text-[8px] uppercase tracking-[0.1em]"
                    style={{ fontFamily: MONO, color: row.tag === "CRITICAL" ? RED : MUTE }}
                  >
                    {humanTag(row.tag)}
                  </span>
                </div>
                <FactorScale value={row.value} tone={barTone} />
                <p
                  className="mt-1.5 line-clamp-1 text-[11px] leading-snug"
                  style={{ color: SOFT_INK }}
                  title={`${row.claim}. ${row.measured}`}
                >
                  {fact}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 border-t pt-6" style={{ borderColor: INK }}>
        <Kicker>Проверить на месте · 3 пункта</Kicker>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {checks.slice(0, 3).map((check, i) => (
            <div
              key={check.key}
              className="border p-3.5 md:p-4"
              style={{ borderColor: HAIR, background: SURFACE }}
            >
              <div className="flex items-start justify-between gap-3">
                <RiskGlyphSVG kind={riskGlyphKind(check.key)} className="h-9 w-9 shrink-0" />
                <span className="text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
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
  onExport,
  onCompare,
}: {
  dossier: BuildingDossier;
  show: boolean;
  onToggle: () => void;
  onOpenReport: () => void;
  onExport: () => void;
  onCompare: () => void;
}) {
  const synthetic = dossier.synthetic;
  return (
    <section className="mt-14 md:mt-20">
      <SectionHead
        index="03 //"
        title="Инженерная телеметрия"
        note="РАДАР ОКОН 360° · МАРШРУТЫ · 7 ФАКТОРОВ"
      />

      <div className="mt-5 flex flex-col gap-2 md:flex-row">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={show}
          className="flex flex-1 items-center justify-between gap-4 border px-4 py-4 text-left transition-colors hover:opacity-90 md:px-6"
          style={{ borderColor: INK, background: INK, color: ACID, fontFamily: MONO }}
        >
          <span className="text-[11px] font-semibold uppercase leading-snug tracking-[0.1em]">
            {show
              ? "Свернуть полную телеметрию"
              : "Развернуть полную телеметрию (радар 360° · крюк · 7 факторов)"}
          </span>
          <span className="text-[20px] leading-none">{show ? "−" : "+"}</span>
        </button>
        <button
          type="button"
          onClick={onOpenReport}
          className="border px-4 py-4 text-[11px] font-semibold uppercase tracking-[0.1em] hover:bg-[#111210] hover:text-[#F3F1EC] md:px-5"
          style={{ borderColor: INK, fontFamily: MONO }}
        >
          Полный отчёт (building report)
        </button>
        <button
          type="button"
          onClick={onExport}
          className="border border-dashed px-4 py-4 text-[11px] font-semibold uppercase tracking-[0.1em] hover:border-solid md:px-5"
          style={{ borderColor: MUTE, color: MUTE, fontFamily: MONO }}
        >
          PDF · Pro
        </button>
      </div>

      {show && (
        <div className="mt-6 space-y-6">
          <div>
            <Kicker>7 факторов v2 · веса</Kicker>
            <div className="mt-3">
              <FactorTable dossier={dossier} />
            </div>
          </div>
          {!synthetic ? (
            <p className="border p-4 text-[12px]" style={{ borderColor: HAIR, color: MUTE }}>
              Недостаточно геометрии района для синтетических индексов.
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
            className="border-b pb-1 text-[11px] font-semibold uppercase tracking-[0.1em] hover:text-[#6E6C64]"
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
          className="text-[10px] uppercase tracking-[0.16em]"
          style={{ fontFamily: MONO, color: active ? INK : MUTE }}
        >
          ДОМ {slot} {loading ? "// ЗАГРУЗКА…" : active ? "// АКТИВЕН" : "// ВЫБРАТЬ"}
        </span>
      </div>
      {dossier ? (
        <div className="mt-2">
          <div className="text-[16px] font-semibold leading-tight md:text-[19px]" style={{ fontFamily: DISPLAY }}>
            {dossier.building.address ?? `Дом ${dossier.building.id}`}
          </div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            {dossier.districtName} · {dossier.building.year ?? "ГОД НЕ УКАЗАН"}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className="px-1.5 pb-0.5 text-[22px] font-semibold leading-none"
              style={{ ...chip, fontFamily: DISPLAY }}
            >
              {fmtIndex(dossier.building.index)}
            </span>
            <span className="text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
              ПЕРЦЕНТИЛЬ {dossier.overallPercentile === null ? "—" : `${dossier.overallPercentile}%`}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <div className="text-[13px]" style={{ color: MUTE }}>
            Выберите дом поиском или готовым объектом.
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
              className="mt-2 inline-block border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em]"
              style={{ borderColor: INK, fontFamily: MONO }}
            >
              Взять текущий рентген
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

function detourRatio(dossier: BuildingDossier): { ratio: number; minutes: number } | null {
  const row = loudestDetour(dossier.synthetic);
  return row ? { ratio: row.ratio, minutes: row.minutes } : null;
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
    return value === 0 ? "ЛЮБОЙ" : `≥ ${value}`;
  };
  const wallNum = (d: BuildingDossier) => d.synthetic?.solar.minWallDistM ?? null;
  const quietNum = quietDistance;
  const quietMain = (d: BuildingDossier) => {
    const value = quietNum(d);
    if (value === null) return "—";
    return Number.isFinite(value) ? roundM(value) : "тихо";
  };
  const parkingNum = (d: BuildingDossier) => d.synthetic?.swarm.pressure ?? null;
  const crashRadiusNum = (d: BuildingDossier) => d.synthetic?.safety.crashes250m ?? null;
  const crashRouteNum = (d: BuildingDossier) => {
    const safety = d.synthetic?.safety;
    return safety ? safety.schoolRouteCrashes + safety.transportRouteCrashes : null;
  };
  const crashMain = (d: BuildingDossier) => {
    const radius = crashRadiusNum(d);
    const route = crashRouteNum(d);
    if (radius === null) return "—";
    return `${radius} / ${route ?? 0}`;
  };
  const pathA = detourRatio(a);
  const pathB = detourRatio(b);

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
      label: "Какой этаж нужен для солнца",
      aNum: floorNum(a),
      bNum: floorNum(b),
      aMain: floorMain(a),
      bMain: floorMain(b),
      aSub: "этаж и выше",
      bSub: "этаж и выше",
      better: "low",
    },
    {
      key: "wall",
      label: "Дистанция «окна-в-окна»",
      aNum: wallNum(a),
      bNum: wallNum(b),
      aMain: wallNum(a) === null ? "—" : roundM(wallNum(a) ?? 0),
      bMain: wallNum(b) === null ? "—" : roundM(wallNum(b) ?? 0),
      aSub: "до стены соседа",
      bSub: "до стены соседа",
      better: "high",
    },
    {
      key: "parking",
      label: "Свобода парковки во дворе",
      aNum: parkingNum(a),
      bNum: parkingNum(b),
      aMain: parkingNum(a) === null ? "—" : `${parkingNum(a)}/10`,
      bMain: parkingNum(b) === null ? "—" : `${parkingNum(b)}/10`,
      aSub: "10 — свободно",
      bSub: "10 — свободно",
      better: "high",
    },
    {
      key: "path",
      label: "Реальный путь до метро / школы",
      aNum: pathA?.ratio ?? null,
      bNum: pathB?.ratio ?? null,
      aMain: pathA ? `${pathA.ratio.toFixed(1)}x` : "—",
      bMain: pathB ? `${pathB.ratio.toFixed(1)}x` : "—",
      aSub: pathA ? `крюк · ${Math.round(pathA.minutes)} мин` : null,
      bSub: pathB ? `крюк · ${Math.round(pathB.minutes)} мин` : null,
      better: "low",
    },
    {
      key: "quiet",
      label: "Тишина и воздух",
      aNum: quietNum(a),
      bNum: quietNum(b),
      aMain: quietMain(a),
      bMain: quietMain(b),
      aSub: Number.isFinite(quietNum(a) ?? Infinity) ? "до трассы" : "шумных трасс нет",
      bSub: Number.isFinite(quietNum(b) ?? Infinity) ? "до трассы" : "шумных трасс нет",
      better: "high",
    },
    {
      key: "crash",
      label: "ДТП с пешеходами (250 м / маршрут)",
      aNum: crashRadiusNum(a),
      bNum: crashRadiusNum(b),
      aMain: crashMain(a),
      bMain: crashMain(b),
      aSub: "250 м / на маршруте",
      bSub: "250 м / на маршруте",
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
        label: "Итоговый индекс",
        text: `${winner} ${lead} против ${winner === "A" ? "B" : "A"} ${trail} · разрыв ${Math.abs(
          comparison.scoreDelta,
        ).toFixed(1)}`,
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
          className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
          style={{ background: ACID, color: INK, fontFamily: MONO }}
        >
          {comparison.winner === "tie" ? "ПАРИТЕТ" : `ПОБЕДИТЕЛЬ · ДОМ ${comparison.winner}`}
        </span>
        <span className="text-[10px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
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
          <div className="mt-2 text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            {leader.districtName} · {leader.building.year ?? "ГОД НЕ УКАЗАН"} · индекс{" "}
            {fmtIndex(leader.building.index)}
          </div>
        </div>
        <div className="shrink-0 text-left md:text-right">
          <div className="text-[10px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            Перевес
          </div>
          <div className="text-[52px] font-semibold leading-[0.85] md:text-[72px]" style={{ fontFamily: DISPLAY, color: ACID }}>
            {delta === null ? "—" : delta.toFixed(1)}
          </div>
          <div className="text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            балла индекса
          </div>
        </div>
      </div>
      <div className="mt-6 grid gap-4 border-t pt-5 md:grid-cols-3" style={{ borderColor: "#33332F" }}>
        {args.slice(0, 3).map((arg, i) => (
          <div key={arg.key} className="flex gap-3">
            <span className="text-[10px]" style={{ fontFamily: MONO, color: ACID }}>
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <div className="text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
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
          className="text-[9px] uppercase tracking-[0.1em]"
          style={{ fontFamily: MONO, color: MUTE }}
        >
          7 ключевых параметров · перетягивание
        </span>
        <span
          className="text-[9px] uppercase tracking-[0.1em]"
          style={{ fontFamily: MONO }}
        >
          <b>Дом A</b> ← центр → <b>Дом B</b>
        </span>
      </div>
      <VsTugOfWarSVG rows={tugRows} />
      <div
        className="mt-2 border-t pt-2 text-[8px] uppercase leading-relaxed tracking-[0.05em]"
        style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
      >
        Кислотная полоса — сильнее по смыслу метрики · длина — величина замера
      </div>
    </div>
  );
}

function VsFactorsDetail({ a, b }: { a: BuildingDossier; b: BuildingDossier }) {
  const comparison = useMemo(() => compareDossiers(a, b), [a, b]);
  return (
    <div className="mt-4 border p-4 md:p-6" style={{ borderColor: HAIR }}>
      <div
        className="grid grid-cols-[minmax(0,1.4fr)_64px_64px_56px] gap-2 border-b pb-2 text-[9px] uppercase tracking-[0.08em] md:grid-cols-[minmax(0,1.6fr)_100px_100px_70px]"
        style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
      >
        <span>Фактор · вес</span>
        <span className="text-right">Дом A</span>
        <span className="text-right">Дом B</span>
        <span className="text-right">Δ</span>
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
      <div className="mt-3 text-[9px] uppercase leading-relaxed tracking-[0.06em]" style={{ fontFamily: MONO, color: MUTE }}>
        V2 · ВЕСА ИЗ CONFIG/SCORING.JSON · Δ = A − B
      </div>
    </div>
  );
}

function PaywallModal({
  reason,
  onClose,
  onPay,
  onActivate,
}: {
  reason: PaywallReason;
  onClose: () => void;
  onPay: () => void;
  onActivate: () => void;
}) {
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submitCode = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (PRO_ACCESS_CODES.includes(normalized)) {
      setCodeError(false);
      onActivate();
    } else {
      setCodeError(true);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(17,18,16,0.78)" }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ACCESS // PRO PASS"
        className="w-full max-w-[520px] p-6 md:p-8"
        style={{ background: INK, color: PAPER }}
      >
        <div className="flex items-center justify-between gap-4">
          <span className="text-[10px] uppercase tracking-[0.2em]" style={{ fontFamily: MONO, color: ACID }}>
            ACCESS // PRO PASS
          </span>
          <button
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
          Демо-лимит исчерпан
        </h2>
        <p className="mt-2 text-[13px] leading-snug" style={{ color: "#C9C6BD" }}>
          {PAYWALL_REASON[reason]} Pro Pass снимает лимит: {PRO_SCAN_COUNT} проверок, сравнение и экспорт PDF.
        </p>
        <div className="mt-5 flex flex-wrap items-end gap-3 border-y py-4" style={{ borderColor: "#33332F" }}>
          <span className="text-5xl font-semibold leading-none" style={{ fontFamily: DISPLAY, color: ACID }}>
            {PRO_PRICE_RUB} ₽
          </span>
          <span className="pb-1 text-[10px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
            / PRO PASS · {PRO_SCAN_COUNT} ПРОВЕРОК
          </span>
        </div>
        <ul className="mt-4 space-y-1.5 text-[13px]" style={{ color: "#DAD7CE" }}>
          {[
            `${PRO_SCAN_COUNT} проверок домов без ограничений`,
            "Сравнение A vs B и вердикт терминала",
            "Экспорт PDF-протокола для просмотра",
            "История проверок в этом браузере",
          ].map((item) => (
            <li key={item} className="flex gap-2">
              <span style={{ color: ACID, fontFamily: MONO }}>+</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <form onSubmit={submitCode} className="mt-5 border-y py-4" style={{ borderColor: "#33332F" }}>
          <label
            htmlFor="pro-access-code"
            className="text-[9px] uppercase tracking-[0.14em]"
            style={{ fontFamily: MONO, color: "#B9B6AD" }}
          >
            ВВЕСТИ КЛЮЧ ДОСТУПА
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="pro-access-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setCodeError(false);
              }}
              aria-label="Ввести ключ доступа"
              placeholder="MARATHON · PRO2026 · CONSILI"
              autoComplete="off"
              className="min-w-0 flex-1 border bg-transparent px-3 py-2.5 text-[13px] uppercase outline-none"
              style={{ borderColor: codeError ? RED : "#4A4A45", color: PAPER, fontFamily: MONO }}
            />
            <button
              type="submit"
              className="border px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
              style={{ borderColor: ACID, color: ACID, fontFamily: MONO }}
            >
              Войти
            </button>
          </div>
          {codeError && (
            <p className="mt-2 text-[10px] uppercase tracking-[0.06em]" style={{ fontFamily: MONO, color: RED }}>
              Ключ не подошёл. Проверьте код или активируйте демо-доступ.
            </p>
          )}
        </form>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onPay}
            className="flex-1 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.14em]"
            style={{ background: ACID, color: INK, fontFamily: MONO }}
          >
            Оплатить {PRO_PRICE_RUB} ₽
          </button>
          <button
            type="button"
            onClick={onActivate}
            className="border px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em]"
            style={{ borderColor: ACID, color: ACID, fontFamily: MONO }}
          >
            Активировать демо-PRO
          </button>
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
            style={{ borderColor: "#4A4A45", color: "#DAD7CE", fontFamily: MONO }}
          >
            Вернуться в демо
          </button>
        </div>
        <p className="mt-3 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#7F7C74" }}>
          MVP: оплата не подключена · ключи MARATHON / PRO2026 / CONSILI
        </p>
      </div>
    </div>
  );
}

export default function TerminalPage() {
  const [mode, setMode] = useState<Mode>("single");
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(0);
  const [pro, setPro] = useState(false);
  const [paywall, setPaywall] = useState<PaywallReason | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [single, setSingle] = useState<BuildingDossier | null>(null);
  const [singleLoading, setSingleLoading] = useState(false);
  const [slideA, setSlideA] = useState<BuildingDossier | null>(null);
  const [slideB, setSlideB] = useState<BuildingDossier | null>(null);
  const [activeSlot, setActiveSlot] = useState<Slot>("A");
  const [loadingSlot, setLoadingSlot] = useState<Slot | null>(null);
  const [approvedPair, setApprovedPair] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [showFactors, setShowFactors] = useState(false);
  const [targetFloor, setTargetFloor] = useState<number | null>(null);

  const usedRef = useRef(0);
  const lastPairRef = useRef<string | null>(null);
  const singleSeq = useRef(0);
  const slotSeq = useRef<Record<Slot, number>>({ A: 0, B: 0 });

  useEffect(() => {
    let alive = true;
    try {
      const raw = window.localStorage.getItem(SCAN_KEY);
      const parsed = raw === null ? 0 : Number(raw);
      const safe = Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
      usedRef.current = safe;
      setUsed(safe);
      const proRaw = window.localStorage.getItem(PRO_KEY);
      setPro(proRaw === PRO_KEY_VALUE || proRaw === "1");
    } catch {
      usedRef.current = 0;
    }
    loadSearchEntries()
      .then((items) => {
        if (alive) setEntries(items);
      })
      .catch((err: unknown) => {
        if (alive) {
          setEntriesError(err instanceof Error ? err.message : "Не удалось загрузить индекс адресов");
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const bumpUsed = useCallback(() => {
    usedRef.current += 1;
    setUsed(usedRef.current);
    try {
      window.localStorage.setItem(SCAN_KEY, String(usedRef.current));
    } catch {
      // приватный режим — счётчик живёт только в памяти
    }
  }, []);

  const resetDemo = useCallback(() => {
    usedRef.current = 0;
    lastPairRef.current = null;
    setUsed(0);
    setApprovedPair(null);
    setPaywall(null);
    setNotice("Счётчик проверок сброшен.");
    try {
      window.localStorage.removeItem(SCAN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const activatePro = useCallback(() => {
    setPro(true);
    try {
      window.localStorage.setItem(PRO_KEY, PRO_KEY_VALUE);
    } catch {
      // приватный режим — Pro Pass живёт только в памяти
    }
    setPaywall(null);
    setNotice(`PRO PASS активирован: ${PRO_SCAN_COUNT} проверок доступно.`);
  }, []);

  const results = useMemo(() => searchAddresses(entries, query, 8), [entries, query]);

  const pairKey = (a: BuildingDossier, b: BuildingDossier) => {
    const left = Math.min(a.building.id, b.building.id);
    const right = Math.max(a.building.id, b.building.id);
    return `${left}:${right}`;
  };

  const scanLimit = pro ? PRO_SCAN_COUNT : FREE_SCAN_LIMIT;

  const pickSingle = useCallback(
    async (id: number, countScan = true) => {
      setQuery("");
      setError(null);
      if (countScan && usedRef.current >= scanLimit) {
        setPaywall("scan");
        return;
      }
      const seq = ++singleSeq.current;
      setSingleLoading(true);
      setShowTelemetry(false);
      try {
        const dossier = await loadBuildingDossier(id);
        if (seq !== singleSeq.current) return;
        setSingle(dossier);
        // Прямая ссылка (?b=/?building=) — это просмотр, а не проверка:
        // демо-лимит она не тратит, иначе друг по ссылке упрётся в paywall.
        if (countScan) bumpUsed();
        writeHouseParam(id);
      } catch (err: unknown) {
        if (seq === singleSeq.current) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить дом");
        }
      } finally {
        if (seq === singleSeq.current) setSingleLoading(false);
      }
    },
    [bumpUsed, scanLimit],
  );

  // Прямая ссылка ?b=<id> или ?building=<id> открывает дом при маунте.
  const deeplinkRef = useRef(false);
  useEffect(() => {
    if (deeplinkRef.current) return;
    deeplinkRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get("b") ?? params.get("building") ?? "").trim();
    if (!/^\d+$/.test(raw)) return;
    void pickSingle(Number(raw), false);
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

  // Сравнение — одна проверка на новую пару. Лимит проверяем до показа таблицы.
  useEffect(() => {
    if (mode !== "vs" || !slideA || !slideB) return;
    const key = pairKey(slideA, slideB);
    if (lastPairRef.current === key) return;
    lastPairRef.current = key;
    if (usedRef.current >= scanLimit) {
      setPaywall("compare");
      return;
    }
    bumpUsed();
    setApprovedPair(key);
  }, [mode, slideA, slideB, bumpUsed, used, scanLimit]);

  const openReport = useCallback(() => {
    if (!single) return;
    setReportOpen(true);
  }, [single]);

  const exportReport = useCallback(() => {
    setPaywall("export");
  }, []);

  // «Поделиться» из терминала ведёт домой (?b=<id>), а не на карту: главная —
  // это терминал, и ссылка открывает тот же рентген дома.
  const share = useCallback(async (): Promise<boolean> => {
    if (!single) return false;
    try {
      await navigator.clipboard.writeText(`${PUBLIC_BASE}/?b=${single.building.id}`);
      return true;
    } catch {
      return false;
    }
  }, [single]);

  const compareId = mode === "vs" && slideA && slideB ? pairKey(slideA, slideB) : null;
  const compareApproved = compareId !== null && approvedPair === compareId;

  const remaining = Math.max(0, scanLimit - used);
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
          onChange={(event) => setQuery(event.target.value)}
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
            className="shrink-0 text-[10px] uppercase tracking-[0.1em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            Сброс
          </button>
        ) : (
          <span className="shrink-0 text-[10px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: MUTE }}>
            Поиск
          </span>
        )}
      </div>
      {query.trim().length >= 2 && (
        <div
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto border"
          style={{ borderColor: INK, background: SURFACE }}
        >
          {results.length === 0 ? (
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
                <span className="text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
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
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-10">
          <div className="flex items-baseline gap-3">
            <span
              className="text-[15px] font-semibold uppercase leading-none tracking-[0.01em] md:text-[18px]"
              style={{ fontFamily: DISPLAY }}
            >
              Окружение
            </span>
            <span
              className="hidden text-[10px] uppercase tracking-[0.14em] sm:inline"
              style={{ fontFamily: MONO, color: MUTE }}
            >
              Индекс 0–10 · Москва
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 md:gap-6">
            <div className="flex items-baseline gap-4 md:gap-5">
              <button
                type="button"
                onClick={() => setMode("single")}
                className="border-b-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] md:text-[11px]"
                style={{
                  fontFamily: MONO,
                  borderColor: mode === "single" ? INK : "transparent",
                  color: mode === "single" ? INK : MUTE,
                }}
              >
                Одиночный
              </button>
              <button
                type="button"
                onClick={() => setMode("vs")}
                className="border-b-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] md:text-[11px]"
                style={{
                  fontFamily: MONO,
                  borderColor: mode === "vs" ? INK : "transparent",
                  color: mode === "vs" ? INK : MUTE,
                }}
              >
                Сравнение A vs B
              </button>
            </div>
            <span
              className="border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em]"
              style={{
                borderColor: remaining === 0 ? RED : INK,
                background: remaining === 0 ? RED : "transparent",
                color: remaining === 0 ? PAPER : INK,
                fontFamily: MONO,
              }}
            >
              {remaining}/{scanLimit} {pro ? "PRO" : "FREE"}
            </span>
            <Link
              href="/map"
              prefetch={false}
              className="border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors hover:bg-[#111210] hover:text-[#F3F1EC]"
              style={{ borderColor: INK, fontFamily: MONO }}
            >
              3D-КАРТА ↗
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pb-16 md:px-10">
        {(notice || error || entriesError) && (
          <div
            className="mt-6 border p-3 text-[12px]"
            style={{ borderColor: HAIR, background: error || entriesError ? "#FBE3DB" : "rgba(194,255,0,0.22)" }}
          >
            {error ?? entriesError ?? notice}
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setError(null);
              }}
              className="ml-3 text-[10px] uppercase underline"
              style={{ fontFamily: MONO }}
            >
              Скрыть
            </button>
          </div>
        )}

        <section className={showIntro ? "mt-8" : "mt-6 md:mt-8"}>
          <div
            className={`grid gap-6${
              showIntro
                ? " lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:items-center lg:gap-10"
                : ""
            }`}
          >
            <div className="min-w-0">
              {showIntro && (
                <>
                  <Kicker>Индекс окружения · проверка дома за 3 секунды</Kicker>
                  <h1
                    className="mt-3 text-[27px] font-semibold uppercase leading-[1.02] md:text-[38px] lg:text-[44px]"
                    style={{ fontFamily: DISPLAY }}
                  >
                    Проверить дом,
                    <br className="hidden md:block" /> в котором будете жить
                  </h1>
                  <p
                    className="mt-3 max-w-[54ch] text-[13px] leading-snug md:text-[14px]"
                    style={{ color: SOFT_INK }}
                  >
                    Семь факторов, контур и район: окна и солнце, двор и парковка, окружение.
                    Без чтения нормативов — вердикт, три ответа и доказательства в графике.
                  </p>
                </>
              )}
              <div className={showIntro ? "mt-5 md:mt-6" : ""}>{searchBlock}</div>
            </div>
            {showIntro && (
              <div
                className="relative flex items-center justify-center border p-2 md:p-4"
                style={{ borderColor: HAIR, background: SURFACE }}
              >
                <HeroTopoArtSVG className="h-auto w-full max-w-[400px]" />
              </div>
            )}
          </div>
          {showPresets && (
            <div className="mt-5 md:mt-6">
              <PresetVisualCards
                presets={presetList}
                onChoose={(id) => choose(id)}
                slot={mode === "vs" ? activeSlot : undefined}
              />
            </div>
          )}
          {showPresets && (
            <div className="md:max-w-[680px]">
              <HeroGlyphLegend />
            </div>
          )}
        </section>

        {mode === "single" && (
          <div>
            {singleLoading && (
              <div className="mt-8 text-[11px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: MUTE }}>
                Сканирую дом… 7 факторов, контур, район
              </div>
            )}
            {!singleLoading && single && (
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
                  onExport={exportReport}
                  onCompare={() => {
                    if (!slideA) setSlideA(single);
                    setActiveSlot(slideA ? "A" : "B");
                    setMode("vs");
                  }}
                />
              </>
            )}
          </div>
        )}

        {mode === "vs" && (
          <section className="mt-8">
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
                  title="Вердикт A vs B"
                  note={`${slideA.districtName} vs ${slideB.districtName}`}
                />
                <div className="mt-5">
                  <WinnerCard a={slideA} b={slideB} />
                  <VsKeyTable a={slideA} b={slideB} />
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowFactors((value) => !value)}
                      className="border-b-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em]"
                      style={{ borderColor: INK, fontFamily: MONO }}
                    >
                      {showFactors ? "Свернуть базовые факторы [−]" : "Показать все 7 базовых факторов [+]"}
                    </button>
                    <span className="text-[9px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
                      Δ = A − B · веса из config/scoring.json
                    </span>
                  </div>
                  {showFactors && <VsFactorsDetail a={slideA} b={slideB} />}
                </div>
              </div>
            )}
            {slideA && slideB && !compareApproved && (
              <div className="mt-8 border border-dashed p-5 md:p-6" style={{ borderColor: RED }}>
                <Kicker color={RED}>COMPARE // LOCKED</Kicker>
                <p className="mt-2 text-[13px]" style={{ color: SOFT_INK }}>
                  Сравнение A vs B доступно в Pro Pass — демо-лимит проверок израсходован.
                </p>
                <button
                  type="button"
                  onClick={() => setPaywall("compare")}
                  className="mt-4 border px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
                  style={{ borderColor: INK, background: INK, color: ACID, fontFamily: MONO }}
                >
                  Открыть Pro Pass
                </button>
              </div>
            )}
          </section>
        )}

        <footer className="mt-16 border-t pt-5" style={{ borderColor: INK }}>
          <div
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-[9px] uppercase tracking-[0.08em]"
            style={{ fontFamily: MONO, color: MUTE }}
          >
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                MVP // ПРОВЕРЕНО {used}/{scanLimit} {pro ? "· PRO PASS" : ""}
              </span>
              <span>ОБЪЕКТОВ В ИНДЕКСЕ: {entries.length ? entries.length.toLocaleString("ru-RU") : "…"}</span>
              <span>ДАННЫЕ: OSM · DATA.MOS.RU · ГИС ЖКХ</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetDemo}
                className="border px-2 py-1 text-[9px] uppercase tracking-[0.08em] hover:bg-[#111210] hover:text-[#F3F1EC]"
                style={{ borderColor: INK, fontFamily: MONO }}
              >
                Сбросить демо-лимит
              </button>
              <Link href="/map" prefetch={false} className="underline">
                3D-карта ↗
              </Link>
            </div>
          </div>
        </footer>
      </main>

      {reportOpen && single && (
        <BuildingReport building={single.building} onClose={() => setReportOpen(false)} onShare={share} />
      )}

      {paywall && (
        <PaywallModal
          reason={paywall}
          onClose={() => setPaywall(null)}
          onActivate={activatePro}
          onPay={() => {
            setPaywall(null);
            setNotice("MVP: оплата ещё не подключена — это витрина Pro Pass. Демо-лимит можно сбросить в футере.");
          }}
        />
      )}
    </div>
  );
}
