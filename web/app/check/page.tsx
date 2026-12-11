"use client";

// OBJECT // DIAGNOSTIC TERMINAL — MVP /check.
// Проверка и сравнение домов Москвы по 7 факторам v2. Данные — те же, что у
// карты (компактный индекс 153 280 адресов, районы, PMTiles), но страница
// живёт отдельно от карты и не меняет её файлы.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import BuildingPortrait from "../building-portrait";
import BuildingReport from "../building-report";
import {
  VERDICT_HIGH,
  VERDICT_MID,
  shareUrlForReport,
  silhouetteOf,
  v2Verdict,
} from "../report-model";
import {
  FREE_SCAN_LIMIT,
  PRESET_IDS,
  PRO_PRICE_RUB,
  PRO_SCAN_COUNT,
  adCrossCheck,
  compareDossiers,
  loadBuildingDossier,
  loadSearchEntries,
  searchAddresses,
  searchEntryById,
  siteChecks,
} from "./data-loader";
import type {
  AdTag,
  BuildingDossier,
  CompareFactor,
  SearchEntry,
} from "./data-loader";
import { compareFavor, compareSynthetic } from "./synthetic";
import type {
  FacadeDir,
  FacadeSector,
  FacadeStatus,
  SyntheticCompareRow,
  SyntheticIndices,
} from "./synthetic";

const INK = "#111210";
const PAPER = "#F3F1EC";
const ACID = "#C2FF00";
const RED = "#FF3300";
const MUTE = "#6E6C64";
const HAIR = "rgba(17,18,16,0.18)";

const SCAN_KEY = "check-demo-scans";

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

function tagStyle(tag: AdTag): { background: string; color: string; border: string } {
  if (tag === "VERIFIED") return { background: ACID, color: INK, border: INK };
  if (tag === "CRITICAL") return { background: RED, color: PAPER, border: RED };
  return { background: INK, color: PAPER, border: INK };
}

function factorTone(factor: { good: boolean; level: string | null }): string {
  if (factor.level === null) return "#A9A69D";
  return factor.good ? INK : RED;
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
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 pb-2" style={{ borderColor: INK }}>
      <div className="flex items-baseline gap-3">
        <span className="text-[10px] uppercase tracking-[0.18em]" style={{ fontFamily: MONO, color: MUTE }}>
          {index} //
        </span>
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] md:text-sm" style={{ fontFamily: MONO }}>
          {title}
        </h2>
      </div>
      {note && (
        <span className="text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: MUTE }}>
          {note}
        </span>
      )}
    </div>
  );
}

function Tag({ tag }: { tag: AdTag }) {
  const style = tagStyle(tag);
  return (
    <span
      className="inline-block whitespace-nowrap border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em]"
      style={{ ...style, fontFamily: MONO }}
    >
      {tag}
    </span>
  );
}

function Percentile({ dossier }: { dossier: BuildingDossier }) {
  const value = dossier.overallPercentile;
  return (
    <div className="border-2 p-4" style={{ borderColor: INK, background: INK, color: PAPER }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[10px] uppercase tracking-[0.16em]" style={{ fontFamily: MONO, color: ACID }}>
          PERCENTILE // РАЙОН
        </span>
        <span className="text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
          {dossier.districtHomes} домов
        </span>
      </div>
      <div className="mt-2 flex items-end gap-2">
        <span className="text-4xl font-semibold leading-none" style={{ fontFamily: DISPLAY }}>
          {value === null ? "—" : `${value}%`}
        </span>
        <span className="pb-1 text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
          домов района ниже
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-snug" style={{ color: "#DAD7CE" }}>
        {value === null
          ? "Индекс дома не рассчитан — перцентиль недоступен."
          : `Индекс выше, чем у ${value}% домов района «${dossier.districtName}».`}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
        {(["road", "railway", "construction", "industrial"] as const).map((key) => {
          const p = dossier.building.percentiles?.[key];
          const label =
            key === "road"
              ? "МАГИСТРАЛЬ"
              : key === "railway"
                ? "Ж/Д"
                : key === "construction"
                  ? "СТРОЙКА"
                  : "ПРОМЗОНА";
          return (
            <span key={key}>
              {label} {typeof p === "number" ? `${Math.round(p * 100)}%` : "—"}
            </span>
          );
        })}
      </div>
      <div className="mt-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#7F7C74" }}>
        % домов района дальше от объекта — выше = тише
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
          className="grid grid-cols-[24px_minmax(0,1fr)_74px_54px] items-center gap-2 border-b py-2 md:grid-cols-[28px_minmax(0,1fr)_140px_74px_60px]"
          style={{ borderColor: HAIR }}
        >
          <span className="text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold md:text-sm">{factor.label}</div>
            <div className="hidden text-[9px] uppercase tracking-[0.1em] md:block" style={{ fontFamily: MONO, color: MUTE }}>
              {factor.missing ?? factor.directionText}
            </div>
          </div>
          <div className="hidden md:block">
            <div className="h-1.5 w-full" style={{ background: "rgba(17,18,16,0.12)" }}>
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
            className="text-right text-[13px] font-semibold md:text-sm"
            style={{ fontFamily: MONO, color: factorTone(factor) }}
          >
            {fmtFactor(factor.value)}
          </span>
        </div>
      ))}
      <div className="pt-2 text-[9px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: MUTE }}>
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
      className={`border-2 p-3 md:p-4 ${className ?? ""}`}
      style={{ borderColor: INK, background: "#FFFDF8" }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-b pb-2" style={{ borderColor: HAIR }}>
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-[9px] font-semibold" style={{ fontFamily: MONO, color: RED }}>
            {index}
          </span>
          <span className="text-[10px] font-semibold uppercase leading-tight tracking-[0.08em] md:text-[11px]" style={{ fontFamily: MONO }}>
            {title}
          </span>
        </div>
        {note && (
          <span className="text-[8px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            {note}
          </span>
        )}
      </div>
      <div className="mt-3">{children}</div>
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
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {synthetic.facade.map((sector) => {
          const noisy = sector.noisyM;
          return (
            <div
              key={sector.dir}
              className="border p-2.5"
              style={{
                borderColor: sector.status === "CRITICAL" ? RED : HAIR,
                background: sector.status === "CRITICAL" ? "rgba(255,51,0,0.06)" : "transparent",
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
              <div className="mt-1 text-xl font-semibold leading-none md:text-2xl" style={{ fontFamily: DISPLAY }}>
                {fmtMeters(sector.neighborM)}
              </div>
              <div className="mt-1 text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
                до стены соседа · H {sector.neighborHeightM === null ? "—" : `${Math.round(sector.neighborHeightM)} м`}
              </div>
              <div className="mt-1.5 text-[9px] leading-snug" style={{ color: "#34332E" }}>
                {noisy === null
                  ? "Шумных трасс нет"
                  : sector.noisyOccluded
                    ? `Трасса ${Math.round(noisy)} м · перекрыта соседом`
                    : `Трасса ${Math.round(noisy)} м · прямая видимость`}
              </div>
              <div
                className="mt-1.5 text-[8px] font-semibold uppercase tracking-[0.08em]"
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
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[9px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO }}>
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
      <p className="mt-2 text-[11px] leading-snug md:text-[12px]" style={{ color: "#34332E" }}>
        {solar.recommendedFloor === null
          ? "Тени соседей не достают фасад: колодца нет — берите любой этаж."
          : `С ${solar.recommendedFloor}-го этажа и выше — выход из теневого колодца. Тень соседа${dirLabel ? ` с сектора «${dirLabel}»` : ""} поднимается до ${solar.shadowM} м.`}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2 border-t pt-2" style={{ borderColor: HAIR }}>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ОКНА-В-ОКНА
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {fmtMeters(solar.minWallDistM)}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ДОМ
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {solar.floors} эт · {Math.round(solar.heightM)} м
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ТЕНЬ
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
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
    <SyntheticCard index="03" title="DETOUR // HOOK INDEX" note="ПРЯМАЯ VS ПЕШКОМ">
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
              <div key={row.key} className="border-b py-1.5 last:border-b-0" style={{ borderColor: HAIR }}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-medium">{row.label}</span>
                  <span
                    className="px-1 py-0.5 text-[9px] font-semibold"
                    style={{ fontFamily: MONO, background: row.ratio >= 1.5 ? RED : INK, color: PAPER }}
                  >
                    {row.ratio.toFixed(2)}x
                  </span>
                </div>
                <div className="text-[9px] uppercase tracking-[0.04em]" style={{ fontFamily: MONO, color: MUTE }}>
                  по воздуху {Math.round(row.straightM)} м → пешком {Math.round(row.walkM)} м · {Math.round(row.minutes)} мин
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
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
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            КОРПУСОВ
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {swarm.total} · {swarm.residential} жилых
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ~КВАРТИР
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {swarm.flats.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ~АВТО ВО ДВОРАХ
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {swarm.cars.toLocaleString("ru-RU")}
          </div>
        </div>
        <div>
          <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
            ДВОР
          </div>
          <div className="text-sm font-semibold" style={{ fontFamily: MONO }}>
            {swarm.courtyardM2.toLocaleString("ru-RU")} м²
          </div>
        </div>
      </div>
      <p className="mt-2 text-[10px] leading-snug" style={{ color: "#34332E" }}>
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
              className="flex items-baseline justify-between gap-2 border-b py-1.5 last:border-b-0"
              style={{ borderColor: HAIR }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium">{item.label}</div>
                <div className="text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
                  {item.sector ? `${DIR_ARROW[item.sector]} ${sector?.label ?? item.sector}` : "сектор по данным скоринга"}
                  {" · "}
                  {item.source === "GIS" ? "геометрия GIS" : "breakdown"}
                </div>
              </div>
              <span
                className="shrink-0 text-right text-sm font-semibold"
                style={{ fontFamily: MONO, color: critical ? RED : INK }}
              >
                {fmtMeters(item.distanceM)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[8px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
        Ближайший объект подсвечен красным, если ближе 100 м
      </div>
    </SyntheticCard>
  );
}

function SyntheticBlock({ synthetic }: { synthetic: SyntheticIndices | null }) {
  return (
    <div className="border-t-2 p-4 md:p-6" style={{ borderColor: INK }}>
      <SectionHead
        index="06"
        title="SYNTHETIC // DEEP TELEMETRY"
        note="5 СКРЫТЫХ ИНДЕКСОВ · НЕДОСТУПНО В ЦИАН"
      />
      {!synthetic ? (
        <p className="mt-3 text-[12px]" style={{ color: MUTE }}>
          Недостаточно геометрии района для синтетических индексов.
        </p>
      ) : (
        <>
          <div
            className="mt-3 flex flex-wrap items-center justify-between gap-2 border-2 px-3 py-2"
            style={{ borderColor: INK, background: INK, color: PAPER }}
          >
            <span className="text-[9px] uppercase tracking-[0.16em] md:text-[10px]" style={{ fontFamily: MONO, color: ACID }}>
              SYNTHETIC // DEEP TELEMETRY · 5 ИНДЕКСОВ
            </span>
            <span className="text-[8px] uppercase tracking-[0.1em] md:text-[9px]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
              СЧИТАНО ПО КОНТУРАМ OSM · В ОБЪЯВЛЕНИЯХ ЭТОГО НЕТ
            </span>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <FacadeRadar synthetic={synthetic} />
            <SolarCard synthetic={synthetic} />
            <DetourCard synthetic={synthetic} />
            <SwarmCard synthetic={synthetic} />
            <TimebombCard synthetic={synthetic} />
          </div>
        </>
      )}
    </div>
  );
}

function fmtSyntheticValue(row: SyntheticCompareRow, value: number | null): string {
  if (value === null) return "—";
  if (row.unit === "m") return `${Math.round(value)} м`;
  if (row.unit === "floor") return value === 0 ? "ЛЮБОЙ" : `≥ ${value}`;
  if (row.unit === "score") return `${value}/10`;
  return `${value.toFixed(2)}x`;
}

function SyntheticCompare({
  a,
  b,
}: {
  a: SyntheticIndices | null;
  b: SyntheticIndices | null;
}) {
  const rows = useMemo(() => compareSynthetic(a, b), [a, b]);
  return (
    <div className="mt-3 border-2" style={{ borderColor: INK }}>
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b-2 p-3 md:px-4"
        style={{ borderColor: INK, background: INK, color: PAPER }}
      >
        <span className="text-[9px] uppercase tracking-[0.16em] md:text-[10px]" style={{ fontFamily: MONO, color: ACID }}>
          SYNTHETIC // 5 СКРЫТЫХ ИНДЕКСОВ В СРАВНЕНИИ
        </span>
        <span className="text-[8px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
          ДАЛЬШЕ СТЕНА / НИЖЕ ЭТАЖ / СВОБОДНЕЕ ДВОР / МЕНЬШЕ КРЮК
        </span>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[420px]">
          <div
            className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.75fr)_minmax(0,0.8fr)] gap-2 border-b px-3 py-2 text-[8px] uppercase tracking-[0.1em] md:px-4"
            style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
          >
            <span>Синтетический индекс</span>
            <span className="text-right">Дом A</span>
            <span className="text-right">Дом B</span>
          </div>
          {rows.map((row) => {
            const favor = compareFavor(row);
            return (
              <div
                key={row.key}
                className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.75fr)_minmax(0,0.8fr)] items-center gap-2 border-b px-3 py-2 md:px-4"
                style={{ borderColor: HAIR }}
              >
                <span className="text-[9px] uppercase tracking-[0.04em] md:text-[10px]" style={{ fontFamily: MONO, color: "#34332E" }}>
                  {row.label}
                </span>
                <span
                  className="px-1 text-right text-[12px] font-semibold md:text-sm"
                  style={{ fontFamily: MONO, background: favor === "A" ? "rgba(194,255,0,0.4)" : undefined }}
                >
                  {fmtSyntheticValue(row, row.a)}
                </span>
                <span
                  className="px-1 text-right text-[12px] font-semibold md:text-sm"
                  style={{ fontFamily: MONO, background: favor === "B" ? "rgba(194,255,0,0.4)" : undefined }}
                >
                  {fmtSyntheticValue(row, row.b)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="px-3 py-2 text-[8px] uppercase tracking-[0.08em] md:px-4" style={{ fontFamily: MONO, color: MUTE }}>
        Подсветка — у какого дома лучше по смыслу метрики, а не по размеру числа
      </div>
    </div>
  );
}

function SingleReport({
  dossier,
  onOpenReport,
  onExport,
  onCompare,
}: {
  dossier: BuildingDossier;
  onOpenReport: () => void;
  onExport: () => void;
  onCompare: () => void;
}) {
  const building = dossier.building;
  const silhouette = silhouetteOf(building);
  const ads = adCrossCheck(building);
  const checks = siteChecks(dossier);
  const chip = scoreChipStyle(building.index);
  const counts = ads.reduce(
    (acc, row) => {
      acc[row.tag] += 1;
      return acc;
    },
    { VERIFIED: 0, WARNING: 0, CRITICAL: 0 } as Record<AdTag, number>,
  );

  return (
    <div className="border-2" style={{ borderColor: INK }}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 p-4 md:p-6" style={{ borderColor: INK }}>
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.16em]" style={{ fontFamily: MONO, color: MUTE }}>
            OBJECT // {building.id} · {dossier.districtName.toUpperCase()}
          </div>
          <h2 className="mt-1 text-xl font-semibold uppercase leading-tight md:text-3xl" style={{ fontFamily: DISPLAY }}>
            {building.address ?? `Дом ${building.id}`}
          </h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            <span>ГОД // {building.year ?? "НЕТ ДАННЫХ"}</span>
            <span>ЭТАЖЕЙ // {silhouette.floors}</span>
            <span>ВЫСОТА // {silhouette.heightSource === "data" ? `${Math.round(silhouette.meters)} М` : "ОЦЕНКА"}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-[0.16em]" style={{ fontFamily: MONO, color: MUTE }}>
            INDEX // 0–10
          </div>
          <div
            className="mt-1 inline-block px-3 py-1 text-5xl font-semibold leading-none md:text-6xl"
            style={{ background: chip.background, color: chip.color, fontFamily: DISPLAY }}
          >
            {fmtIndex(building.index)}
          </div>
          <div className="mt-2 text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: scoreColor(building.index) }}>
            {v2Verdict(building.index)}
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="border-b-2 p-4 md:border-b-0 md:border-r-2 md:p-6" style={{ borderColor: INK }}>
          <SectionHead index="02" title="Анти-риелтор // Сверка с объявлением" note="7 ФАКТОРОВ V2" />
          <div className="mt-3">
            <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto] gap-3 border-b pb-1 text-[9px] uppercase tracking-[0.14em] sm:grid" style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}>
              <span>Обещание в объявлении</span>
              <span>Замер по геоданным</span>
              <span>Статус</span>
            </div>
            {ads.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-1 border-b py-2.5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto] sm:items-start sm:gap-3"
                style={{ borderColor: HAIR }}
              >
                <div>
                  <div className="text-[9px] uppercase tracking-[0.12em] sm:hidden" style={{ fontFamily: MONO, color: MUTE }}>
                    {row.label} · обещание
                  </div>
                  <span className="text-[13px] leading-snug" style={{ fontFamily: UI }}>
                    «{row.claim}»
                  </span>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-[0.12em] sm:hidden" style={{ fontFamily: MONO, color: MUTE }}>
                    замер
                  </div>
                  <span className="text-[13px] font-medium leading-snug">{row.measured}</span>
                </div>
                <div className="sm:text-right">
                  <Tag tag={row.tag} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            VERIFIED — геоданные подтверждают · WARNING — умеренно/нет данных · CRITICAL — прямое противоречие
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t-2 pt-3" style={{ borderColor: INK }}>
            {(
              [
                { tag: "VERIFIED" as AdTag, label: "Подтверждено" },
                { tag: "WARNING" as AdTag, label: "Проверить" },
                { tag: "CRITICAL" as AdTag, label: "Противоречит" },
              ]
            ).map((item) => {
              const style = tagStyle(item.tag);
              return (
                <div key={item.tag} className="border px-2 py-2" style={{ borderColor: HAIR }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-semibold uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: MUTE }}>
                      {item.label}
                    </span>
                    <span className="px-1.5 text-[11px] font-semibold" style={{ ...style, fontFamily: MONO }}>
                      {counts[item.tag]}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO, color: MUTE }}>
                    {item.tag}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] leading-snug" style={{ color: "#34332E" }}>
            {counts.VERIFIED} обещаний продавца подтверждены геоданными, {counts.WARNING} требуют личной
            проверки, {counts.CRITICAL} прямо противоречат замеру.
          </p>
        </div>

        <div className="p-4 md:p-6">
          <SectionHead index="03" title="Портрет дома" note="КОНТУР ИЗ OSM" />
          <div className="mt-3">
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
          <div className="mt-3">
            <Percentile dossier={dossier} />
          </div>
        </div>
      </div>

      <div className="grid border-t-2 md:grid-cols-2" style={{ borderColor: INK }}>
        <div className="border-b-2 p-4 md:border-b-0 md:border-r-2 md:p-6" style={{ borderColor: INK }}>
          <SectionHead index="04" title="7 факторов v2 · Веса" />
          <div className="mt-3">
            <FactorTable dossier={dossier} />
          </div>
        </div>
        <div className="p-4 md:p-6">
          <SectionHead index="05" title="Что проверить лично на просмотре" />
          <ol className="mt-3 space-y-2.5">
            {checks.map((check, i) => (
              <li key={check} className="flex gap-3">
                <span className="shrink-0 border px-1 text-[10px] leading-5" style={{ borderColor: INK, fontFamily: MONO }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-[13px] leading-snug">{check}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            Список собран под минусы и пробелы именно этого дома
          </div>
        </div>
      </div>

      <SyntheticBlock synthetic={dossier.synthetic} />

      <div className="flex flex-col gap-2 border-t-2 p-4 sm:flex-row md:p-6" style={{ borderColor: INK }}>
        <button
          type="button"
          onClick={onOpenReport}
          className="flex-1 border-2 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors hover:bg-[#C2FF00]"
          style={{ borderColor: INK, background: INK, color: ACID, fontFamily: MONO }}
        >
          Открыть полный инженерный отчёт →
        </button>
        <button
          type="button"
          onClick={onCompare}
          className="border-2 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] hover:bg-[#111210] hover:text-[#F3F1EC]"
          style={{ borderColor: INK, fontFamily: MONO }}
        >
          Сравнить с другим домом
        </button>
        <button
          type="button"
          onClick={onExport}
          className="border-2 border-dashed px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] hover:border-solid"
          style={{ borderColor: MUTE, color: MUTE, fontFamily: MONO }}
        >
          Экспорт PDF-протокола · PRO
        </button>
      </div>
    </div>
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
      className="min-h-[150px] border-2 p-4 text-left transition-colors"
      style={{
        borderColor: active ? RED : INK,
        background: active ? "rgba(255,51,0,0.05)" : "transparent",
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] uppercase tracking-[0.16em]" style={{ fontFamily: MONO, color: active ? RED : MUTE }}>
          ДОМ {slot} // {active ? "АКТИВЕН" : "ВЫБРАТЬ"}
        </span>
        {loading && (
          <span className="text-[9px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: MUTE }}>
            ЗАГРУЗКА…
          </span>
        )}
      </div>
      {dossier ? (
        <div className="mt-2">
          <div className="text-[15px] font-semibold leading-tight md:text-lg" style={{ fontFamily: DISPLAY }}>
            {dossier.building.address ?? `Дом ${dossier.building.id}`}
          </div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            {dossier.districtName} · {dossier.building.year ?? "ГОД НЕ УКАЗАН"}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="px-2 py-0.5 text-2xl font-semibold leading-none" style={{ ...chip, fontFamily: DISPLAY }}>
              {fmtIndex(dossier.building.index)}
            </span>
            <span className="text-[10px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
              ПЕРЦЕНТИЛЬ {dossier.overallPercentile === null ? "—" : `${dossier.overallPercentile}%`}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <div className="text-sm" style={{ color: MUTE }}>
            Выберите дом поиском или готовым объектом ниже.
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
              className="mt-2 inline-block border px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.12em]"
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

function CompareTable({
  a,
  b,
}: {
  a: BuildingDossier;
  b: BuildingDossier;
}) {
  const comparison = useMemo(() => compareDossiers(a, b), [a, b]);
  const favored = (factor: CompareFactor, slot: Slot) =>
    factor.favor === slot ? { background: "rgba(194,255,0,0.35)" } : undefined;
  const rows: {
    key: string;
    label: string;
    a: string;
    b: string;
    delta: string;
    aStyle?: CSSProperties;
    bStyle?: CSSProperties;
  }[] = [
    {
      key: "index",
      label: "ИНДЕКС // 0–10",
      a: fmtIndex(a.building.index),
      b: fmtIndex(b.building.index),
      delta: fmtDelta(comparison.scoreDelta),
    },
    {
      key: "year",
      label: "ГОД ПОСТРОЙКИ",
      a: a.building.year === null ? "—" : String(a.building.year),
      b: b.building.year === null ? "—" : String(b.building.year),
      delta:
        a.building.year !== null && b.building.year !== null
          ? fmtDelta(a.building.year - b.building.year, 0)
          : "—",
    },
    {
      key: "percentile",
      label: "ПЕРЦЕНТИЛЬ РАЙОНА",
      a: a.overallPercentile === null ? "—" : `${a.overallPercentile}%`,
      b: b.overallPercentile === null ? "—" : `${b.overallPercentile}%`,
      delta:
        a.overallPercentile !== null && b.overallPercentile !== null
          ? fmtDelta(a.overallPercentile - b.overallPercentile, 0)
          : "—",
    },
    ...comparison.factors.map((factor) => ({
      key: factor.key,
      label: factor.label.toUpperCase(),
      a: fmtFactor(factor.a),
      b: fmtFactor(factor.b),
      delta: factor.delta === null ? "—" : fmtDelta(factor.delta, 2),
      aStyle: favored(factor, "A"),
      bStyle: favored(factor, "B"),
    })),
  ];

  return (
    <div className="border-2" style={{ borderColor: INK }}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 p-4 md:p-5" style={{ borderColor: INK, background: INK, color: PAPER }}>
        <span className="text-[10px] uppercase tracking-[0.18em]" style={{ fontFamily: MONO, color: ACID }}>
          VS // MODE · ВЕРДИКТ ТЕРМИНАЛА
        </span>
        <span className="text-[10px] uppercase tracking-[0.12em]" style={{ fontFamily: MONO, color: "#B9B6AD" }}>
          {a.districtName} vs {b.districtName}
        </span>
      </div>
      <div className="p-4 md:p-5">
        <h3 className="text-lg font-semibold uppercase leading-tight md:text-2xl" style={{ fontFamily: DISPLAY }}>
          {comparison.headline}
        </h3>
        <p className="mt-2 max-w-[820px] text-[13px] leading-snug md:text-sm" style={{ color: "#34332E" }}>
          {comparison.text}
        </p>
      </div>
      <div className="overflow-x-auto border-t-2" style={{ borderColor: INK }}>
        <div className="min-w-[420px]">
          <div
            className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,0.8fr)] gap-2 border-b px-4 py-2 text-[9px] uppercase tracking-[0.12em] md:px-5"
            style={{ borderColor: HAIR, fontFamily: MONO, color: MUTE }}
          >
            <span>Метрика</span>
            <span className="text-right">Дом A</span>
            <span className="text-right">Δ A−B</span>
            <span className="text-right">Дом B</span>
          </div>
          {rows.map((row) => (
            <div
              key={row.key}
              className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,0.8fr)] items-center gap-2 border-b px-4 py-2 md:px-5"
              style={{ borderColor: HAIR }}
            >
              <span className="text-[11px] uppercase tracking-[0.06em] md:text-[12px]" style={{ fontFamily: MONO, color: row.key === "index" ? INK : "#34332E" }}>
                {row.label}
              </span>
              <span className="px-1 text-right text-[13px] font-semibold md:text-sm" style={{ fontFamily: MONO, ...row.aStyle }}>
                {row.a}
              </span>
              <span className="text-right text-[11px] md:text-sm" style={{ fontFamily: MONO, color: MUTE }}>
                {row.delta}
              </span>
              <span className="px-1 text-right text-[13px] font-semibold md:text-sm" style={{ fontFamily: MONO, ...row.bStyle }}>
                {row.b}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 p-4 text-[9px] uppercase tracking-[0.1em] md:px-5" style={{ fontFamily: MONO, color: MUTE }}>
        <span>Подсветка — чей фактор сильнее с учётом направления</span>
        <span>Δ = A − B</span>
      </div>
    </div>
  );
}

function PaywallModal({
  reason,
  onClose,
  onPay,
}: {
  reason: PaywallReason;
  onClose: () => void;
  onPay: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(17,18,16,0.78)" }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ACCESS // PRO PASS"
        className="w-full max-w-[560px] border-2 p-5 md:p-8"
        style={{ borderColor: ACID, background: INK, color: PAPER }}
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
          {PAYWALL_REASON[reason]} Pro Pass снимает лимит: {PRO_SCAN_COUNT} проверок, сравнение и
          экспорт PDF.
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
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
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
            onClick={onClose}
            className="border px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.14em]"
            style={{ borderColor: "#4A4A45", color: "#DAD7CE", fontFamily: MONO }}
          >
            Вернуться в демо
          </button>
        </div>
        <p className="mt-3 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: "#7F7C74" }}>
          MVP: оплата не подключена · лимит сбрасывается в футере
        </p>
      </div>
    </div>
  );
}

export default function CheckPage() {
  const [mode, setMode] = useState<Mode>("single");
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(0);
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
    setNotice("Демо-лимит сброшен: снова 2 бесплатные проверки.");
    try {
      window.localStorage.removeItem(SCAN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const results = useMemo(() => searchAddresses(entries, query, 8), [entries, query]);

  const pairKey = (a: BuildingDossier, b: BuildingDossier) => {
    const left = Math.min(a.building.id, b.building.id);
    const right = Math.max(a.building.id, b.building.id);
    return `${left}:${right}`;
  };

  const pickSingle = useCallback(
    async (id: number) => {
      setQuery("");
      setError(null);
      if (usedRef.current >= FREE_SCAN_LIMIT) {
        setPaywall("scan");
        return;
      }
      const seq = ++singleSeq.current;
      setSingleLoading(true);
      try {
        const dossier = await loadBuildingDossier(id);
        if (seq !== singleSeq.current) return;
        setSingle(dossier);
        bumpUsed();
      } catch (err: unknown) {
        if (seq === singleSeq.current) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить дом");
        }
      } finally {
        if (seq === singleSeq.current) setSingleLoading(false);
      }
    },
    [bumpUsed],
  );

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
    (id: number) => {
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
    if (usedRef.current >= FREE_SCAN_LIMIT) {
      setPaywall("compare");
      return;
    }
    bumpUsed();
    setApprovedPair(key);
  }, [mode, slideA, slideB, bumpUsed, used]);

  const openReport = useCallback(() => {
    if (!single) return;
    setReportOpen(true);
  }, [single]);

  const exportReport = useCallback(() => {
    setPaywall("export");
  }, []);

  const share = useCallback(async (): Promise<boolean> => {
    if (!single) return false;
    try {
      await navigator.clipboard.writeText(shareUrlForReport(single.building.id));
      return true;
    } catch {
      return false;
    }
  }, [single]);

  const compareId = mode === "vs" && slideA && slideB ? pairKey(slideA, slideB) : null;
  const compareApproved = compareId !== null && approvedPair === compareId;

  const remaining = Math.max(0, FREE_SCAN_LIMIT - used);
  const presetList = useMemo(
    () =>
      PRESET_IDS.map((preset) => ({
        ...preset,
        entry: entries.length ? searchEntryById(entries, preset.id) : null,
      })),
    [entries],
  );

  return (
    <div className="min-h-screen" style={{ background: PAPER, color: INK, fontFamily: UI }}>
      <header className="sticky top-0 z-40 border-b-2" style={{ borderColor: INK, background: PAPER }}>
        <div className="mx-auto max-w-[1440px] px-4 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
            <div className="flex items-baseline gap-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ fontFamily: MONO }}>
                SYS // MSK-153K
              </span>
              <span className="hidden text-[10px] uppercase tracking-[0.14em] md:inline" style={{ fontFamily: MONO, color: MUTE }}>
                OBJECT // DIAGNOSTIC TERMINAL
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 md:gap-3">
              <span
                className="border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
                style={{ borderColor: INK, fontFamily: MONO, background: remaining === 0 ? RED : "transparent", color: remaining === 0 ? PAPER : INK }}
              >
                FREE SCANS: {remaining}/{FREE_SCAN_LIMIT}
              </span>
              <div className="flex border" style={{ borderColor: INK }}>
                <button
                  type="button"
                  onClick={() => setMode("single")}
                  className="px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] md:text-[10px]"
                  style={{
                    fontFamily: MONO,
                    background: mode === "single" ? INK : "transparent",
                    color: mode === "single" ? PAPER : INK,
                  }}
                >
                  01 // Одиночный рентген
                </button>
                <button
                  type="button"
                  onClick={() => setMode("vs")}
                  className="border-l px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] md:text-[10px]"
                  style={{
                    borderColor: INK,
                    fontFamily: MONO,
                    background: mode === "vs" ? INK : "transparent",
                    color: mode === "vs" ? PAPER : INK,
                  }}
                >
                  02 // Сравнение A vs B
                </button>
              </div>
              <a
                href="../"
                className="border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] hover:bg-[#111210] hover:text-[#F3F1EC]"
                style={{ borderColor: INK, fontFamily: MONO }}
              >
                Открыть 3D-карту ↗
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-12 md:px-8">
        <section className="border-b-2 py-6 md:py-9" style={{ borderColor: INK }}>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.2em]" style={{ fontFamily: MONO, color: MUTE }}>
                OBJECT // DIAGNOSTIC TERMINAL · MOSCOW
              </div>
              <h1 className="mt-2 max-w-[900px] text-[30px] font-semibold uppercase leading-[0.95] md:text-[52px]" style={{ fontFamily: DISPLAY }}>
                Инженерный рентген дома
              </h1>
              <p className="mt-3 max-w-[620px] text-[13px] leading-snug md:text-[15px]" style={{ color: "#34332E" }}>
                Проверка и сравнение домов Москвы по 7 факторам v2 — по геоданным, а не по объявлению.
                Сверка с текстом продавца, контур дома, перцентиль по району и чек-лист для просмотра.
              </p>
            </div>
            <div className="hidden shrink-0 border-l-2 pl-6 text-[10px] uppercase leading-relaxed tracking-[0.1em] md:block" style={{ borderColor: INK, fontFamily: MONO, color: MUTE }}>
              <div>DATA // OSM · DATA.MOS.RU · ГИС ЖКХ</div>
              <div>OBJECTS // 153 280</div>
              <div>FACTORS // 7 × V2</div>
              <div style={{ color: RED }}>MODE // {mode === "single" ? "SINGLE SCAN" : "A vs B"}</div>
            </div>
          </div>
        </section>

        {(notice || error || entriesError) && (
          <div className="mt-4 border-2 p-3 text-[12px]" style={{ borderColor: INK, background: error || entriesError ? "#FBE3DB" : "rgba(194,255,0,0.25)" }}>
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

        <section className="py-6 md:py-8">
          <SectionHead
            index="01"
            title={mode === "single" ? "Поиск объекта" : `Адрес для слота ${activeSlot}`}
            note={entries.length ? `153 280 ОБЪЕКТОВ · ${entries.length.toLocaleString("ru-RU")} АДРЕСОВ` : "ЗАГРУЗКА ИНДЕКСА…"}
          />
          <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <div className="flex items-center gap-2 border-2 px-3 py-2.5" style={{ borderColor: INK, background: "#FFFDF8" }}>
                <span className="text-[10px] uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: MUTE }}>
                  ADDR //
                </span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Улица, дом, корпус — например «Пресненская набережная, 12»"
                  aria-label="Поиск дома по адресу"
                  autoComplete="off"
                  inputMode="search"
                  className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[#8D8A80]"
                  style={{ color: INK, fontFamily: UI }}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="text-[10px] uppercase tracking-[0.1em]"
                    style={{ fontFamily: MONO, color: MUTE }}
                  >
                    Сброс
                  </button>
                )}
              </div>
              {query.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto border-2" style={{ borderColor: INK, background: "#FFFDF8" }}>
                  {results.length === 0 ? (
                    <div className="px-3 py-3 text-[13px]" style={{ color: MUTE }}>
                      Ничего не найдено. Попробуйте «Пресненская 12» или «Капранова 4».
                    </div>
                  ) : (
                    results.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => choose(item.id)}
                        className="flex w-full items-baseline gap-3 border-b px-3 py-2 text-left last:border-b-0 hover:bg-[#C2FF00]"
                        style={{ borderColor: HAIR }}
                      >
                        <span className="text-[10px]" style={{ fontFamily: MONO, color: MUTE }}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{item.address}</span>
                        <span className="text-[10px] uppercase" style={{ fontFamily: MONO, color: MUTE }}>
                          →
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="text-[9px] uppercase leading-relaxed tracking-[0.1em] md:max-w-[220px]" style={{ fontFamily: MONO, color: MUTE }}>
              Нормализация ё→е, регистр, «корп.»/«стр.» учтены. Поиск по подстроке адреса.
            </div>
          </div>

          {mode === "single" && (
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {presetList.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => choose(preset.id)}
                  className="border-2 p-3 text-left transition-colors hover:bg-[#111210] hover:text-[#F3F1EC]"
                  style={{ borderColor: INK }}
                >
                  <div className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ fontFamily: MONO, color: RED }}>
                    {preset.tag}
                  </div>
                  <div className="mt-1 text-[13px] font-medium leading-snug">
                    {preset.entry?.address ?? `дом ${preset.id}`}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {mode === "single" && (
          <section className="py-2">
            {singleLoading && (
              <div className="border-2 p-6 text-[11px] uppercase tracking-[0.14em]" style={{ borderColor: INK, fontFamily: MONO, color: MUTE }}>
                Сканирую дом… 7 факторов, контур, район
              </div>
            )}
            {!singleLoading && single && (
              <SingleReport
                dossier={single}
                onOpenReport={openReport}
                onExport={exportReport}
                onCompare={() => {
                  if (!slideA) setSlideA(single);
                  setActiveSlot(slideA ? "A" : "B");
                  setMode("vs");
                }}
              />
            )}
            {!singleLoading && !single && (
              <div className="border-2 p-6 md:p-8" style={{ borderColor: INK, background: "#FFFDF8" }}>
                <div className="text-[10px] uppercase tracking-[0.18em]" style={{ fontFamily: MONO, color: RED }}>
                  NO OBJECT // SELECT
                </div>
                <h2 className="mt-2 text-xl font-semibold uppercase md:text-2xl" style={{ fontFamily: DISPLAY }}>
                  Выберите дом — получите рентген за секунды
                </h2>
                <div className="mt-4 grid gap-3 text-[12px] leading-snug sm:grid-cols-2">
                  <p style={{ color: "#34332E" }}>
                    Введите адрес или нажмите готовый объект. Терминал подтянет реальные 7 факторов v2,
                    контур здания из OSM и перцентиль по району — без оценок «на глаз».
                  </p>
                  <p style={{ color: "#34332E" }}>
                    В режиме <strong>02 // СРАВНЕНИЕ A vs B</strong> выберите два дома: таблица покажет
                    индекс, год, перцентиль и все факторы лбами, а вердикт скажет, что смотреть первым.
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
                  <span>Бесплатно: {FREE_SCAN_LIMIT} проверки</span>
                  <span>Pro Pass: {PRO_PRICE_RUB} ₽ / {PRO_SCAN_COUNT} проверок</span>
                  <span>Данные: OSM · data.mos.ru · ГИС ЖКХ</span>
                </div>
              </div>
            )}
          </section>
        )}

        {mode === "vs" && (
          <section className="py-2">
            <SectionHead index="02" title="Слоты сравнения A vs B" note={slideA && slideB ? "ОБА ДОМА ЗАГРУЖЕНЫ" : "ВЫБЕРИТЕ ДВА ДОМА"} />
            <div className="mt-3 grid gap-3 md:grid-cols-2">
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
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {presetList.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => pickSlot(activeSlot, preset.id)}
                  className="border p-2 text-left text-[11px] hover:bg-[#C2FF00]"
                  style={{ borderColor: HAIR }}
                >
                  <span className="mr-2 text-[9px] uppercase" style={{ fontFamily: MONO, color: RED }}>
                    {preset.tag}
                  </span>
                  {preset.entry?.address ?? `дом ${preset.id}`}
                </button>
              ))}
            </div>

            {slideA && slideB && compareApproved && (
              <div className="mt-5">
                <CompareTable a={slideA} b={slideB} />
                <SyntheticCompare a={slideA.synthetic} b={slideB.synthetic} />
              </div>
            )}
            {slideA && slideB && !compareApproved && (
              <div className="mt-5 border-2 border-dashed p-5" style={{ borderColor: RED }}>
                <div className="text-[10px] uppercase tracking-[0.18em]" style={{ fontFamily: MONO, color: RED }}>
                  COMPARE // LOCKED
                </div>
                <p className="mt-1 text-[13px]" style={{ color: "#34332E" }}>
                  Сравнение A vs B доступно в Pro Pass — демо-лимит проверок израсходован.
                </p>
                <button
                  type="button"
                  onClick={() => setPaywall("compare")}
                  className="mt-3 border-2 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.12em]"
                  style={{ borderColor: INK, background: INK, color: ACID, fontFamily: MONO }}
                >
                  Открыть Pro Pass
                </button>
              </div>
            )}
          </section>
        )}

        <footer className="mt-8 border-t-2 pt-4" style={{ borderColor: INK }}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[9px] uppercase tracking-[0.1em]" style={{ fontFamily: MONO, color: MUTE }}>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>MVP // ПРОВЕРЕНО {used}/{FREE_SCAN_LIMIT}</span>
              <span>ПРОТОКОЛ: 7 ФАКТОРОВ V2 · CONFIG/SCORING.JSON</span>
              <span>ДАННЫЕ: OSM · DATA.MOS.RU · ГИС ЖКХ</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetDemo}
                className="border px-2 py-1 text-[9px] uppercase tracking-[0.1em] hover:bg-[#111210] hover:text-[#F3F1EC]"
                style={{ borderColor: INK, fontFamily: MONO }}
              >
                Сбросить демо-лимит
              </button>
              <a href="../" className="underline">
                3D-карта ↗
              </a>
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
          onPay={() => {
            setPaywall(null);
            setNotice("MVP: оплата ещё не подключена — это витрина Pro Pass. Демо-лимит можно сбросить в футере.");
          }}
        />
      )}
    </div>
  );
}
