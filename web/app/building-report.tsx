"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import BuildingPortrait from "./building-portrait";
import Spine from "./spine";
import {
  PENALTY_LABELS,
  buildReportModel,
  distancePhrase,
  formatLowDataLine,
  formatMinutes,
  formatReason,
  formatReliabilityLine,
  formatSigned,
  reasonHasValue,
} from "./report-model";
import type { CompactReason, ReportFactor, SelectedBuilding } from "./report-model";
import { shareUrlForBuilding } from "./share";
import { methodologyHref } from "./cross-links";
import { ShareFeedback, useShareAction } from "./share-ui";
import methodology from "../config/methodology.json";
import {
  formatBuildingYearValue,
  formatYearSourceLabel,
  formatYearSourceTitle,
  hasBuildingYear,
  isGisYearSource,
  isOperationYearFallback,
} from "./year";

// P3: инженерный отчёт. Визуал локальный (палитра/типографика), globals.css
// не трогаем. Цифры и тексты — только из buildReportModel.
const BG = "#050505";
const INK = "#F5F5F5";
const MUTED = "#8A8A8A";
const LIME = "#C0FE04";
// Бумага — цвет данных в отчёте: значения факторов и числа. Лайм остаётся
// только числу индекса и primary CTA.
const PAPER = "#faf4ea";
const HAIRLINE = "#242424";
const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";

// Дата документа теперь живёт в общем корешке (spine.tsx) — одна и та же
// строка на карточке и в отчёте.
const DATA_SOURCE = "OSM · data.mos.ru";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Морф отчёт ↔ карточка: документ разворачивается из прямоугольника карточки
// (clip-path по её rect) и сворачивается обратно. 340 мс на открытие,
// 260 мс на закрытие; при reduced-motion — обычное появление.
const MORPH_OPEN_MS = 340;
const MORPH_CLOSE_MS = 260;

type SheetRect = { top: number; left: number; width: number; height: number };

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2
      className="text-[11px] uppercase tracking-[0.16em]"
      style={{ color: MUTED, fontFamily: MONO }}
    >
      {children}
    </h2>
  );
}

function Section({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      aria-label={title}
      className="mt-5 border-t pt-4"
      style={{ borderColor: HAIRLINE }}
    >
      <SectionLabel>{title}</SectionLabel>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function factorMeta(factor: ReportFactor): string {
  const parts: string[] = [];
  if (factor.distance_m !== null && factor.distance_m !== undefined) {
    parts.push(distancePhrase(factor.distance_m));
  }
  if (factor.minutes !== null && factor.minutes !== undefined) {
    parts.push(formatMinutes(factor.minutes));
  }
  if (factor.class) parts.push(factor.class);
  if (factor.amount === null && factor.weight != null) {
    parts.push(`вес ${factor.weight}`);
  }
  return parts.join(" · ");
}

function FactorRow({ factor }: { factor: ReportFactor }) {
  const amount = factor.amount;
  const signed = amount !== null ? formatSigned(amount) : null;
  // formatSigned(0) даёт «−0.0»; для нулевого фактора показываем нейтральный 0.0.
  const value =
    signed !== null
      ? signed === "+0.0" || signed === "−0.0"
        ? "0.0"
        : signed
      : factor.value !== null
        ? factor.value.toFixed(2)
        : "—";
  const meta = factorMeta(factor);
  return (
    <div
      className="flex items-baseline justify-between gap-3 border-b py-2"
      style={{ borderColor: HAIRLINE }}
    >
      <div className="min-w-0">
        <div className="text-sm leading-snug" style={{ color: INK }}>
          {factor.label}
        </div>
        {meta && (
          <div className="mt-0.5 text-[11px]" style={{ color: MUTED }}>
            {meta}
          </div>
        )}
      </div>
      <div
        className="shrink-0 text-sm font-semibold"
        style={{
          color: amount !== null && amount > 0.005 ? PAPER : INK,
        }}
      >
        {value}
      </div>
    </div>
  );
}

// v2: один фактор — формулировка из V2_FACTORS, бар 0..1, значение и вес.
// Нет значения или фактор не классифицирован — нейтральный бейдж
// «нет данных — не учтено» / «не классифицировано», без числа и без полосы:
// отсутствие данных это не 0 и не штраф.
function V2FactorRow({ reason }: { reason: CompactReason }) {
  const hasValue = reasonHasValue(reason);
  const value = hasValue ? (reason.value as number) : null;
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value)) * 100;
  const badge = reason.gap || /классифиц|неизвест/i.test(reason.missing ?? "")
    ? "не классифицировано"
    : "нет данных — не учтено";
  return (
    <li className="border-b py-2.5" style={{ borderColor: HAIRLINE }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm leading-snug" style={{ color: INK }}>
          {reason.label}
        </span>
        {value !== null ? (
          <span
            className="shrink-0 text-[11px] font-semibold"
            style={{ color: reason.tone === "good" ? PAPER : MUTED }}
          >
            {value.toFixed(2)}
          </span>
        ) : (
          <span
            className="shrink-0 border px-1.5 py-0.5 text-[11px] font-semibold leading-tight"
            style={{
              borderColor: HAIRLINE,
              backgroundColor: "rgba(250,244,234,0.08)",
              color: MUTED,
              fontFamily: MONO,
            }}
          >
            {badge}
          </span>
        )}
      </div>
      <div className="mt-1 text-[12px] leading-snug" style={{ color: INK }}>
        {formatReason(reason)}
      </div>
      {value !== null ? (
        <>
          <div
            className="mt-1.5 h-1 w-full overflow-hidden"
            style={{ backgroundColor: HAIRLINE }}
            aria-hidden
          >
            <div
              className="h-full"
              style={{
                width: `${pct}%`,
                backgroundColor:
                  reason.tone === "good" ? "rgba(250,244,234,0.65)" : MUTED,
              }}
            />
          </div>
          <div
            className="mt-1 flex items-baseline justify-between gap-2 text-[10px]"
            style={{ color: MUTED }}
          >
            <span>{reason.directionText}</span>
            <span style={{ fontFamily: MONO }}>вес {reason.weight}</span>
          </div>
        </>
      ) : (
        <>
          <div
            className="mt-1.5 h-1 w-full border border-dashed"
            style={{ borderColor: HAIRLINE }}
            aria-hidden
          />
          <div
            className="mt-1 flex items-baseline justify-between gap-2 text-[10px]"
            style={{ color: MUTED }}
          >
            <span>фактор не участвует в балле</span>
            <span style={{ fontFamily: MONO }}>вес {reason.weight}</span>
          </div>
        </>
      )}
    </li>
  );
}

export default function BuildingReport({
  building,
  onClose,
  originRect = null,
  terminalHref = null,
}: {
  building: SelectedBuilding;
  onClose: () => void;
  originRect?: SheetRect | null;
  /** Ссылка на терминал с этим домом; в самом терминале не передаётся. */
  terminalHref?: string | null;
}) {
  const model = buildReportModel(building);
  const silhouette = model.silhouette;
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { result: shareResult, share: shareLinkAction } = useShareAction();
  const closingRef = useRef(false);

  // Морф возможен только если известен rect карточки и пользователь не просил
  // меньше движения. Иначе отчёт просто появляется целиком.
  const canMorph =
    originRect !== null &&
    typeof window !== "undefined" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [morph, setMorph] = useState<"start" | "open" | "closing">(
    canMorph ? "start" : "open",
  );

  useEffect(() => {
    if (morph !== "start") return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setMorph("open"));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [morph]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (!canMorph) {
      onClose();
      return;
    }
    closingRef.current = true;
    setMorph("closing");
    window.setTimeout(onClose, MORPH_CLOSE_MS);
  }, [canMorph, onClose]);

  // Esc обрабатываем на capture: морф закрытия должен успеть проиграться,
  // поэтому событие не доходит до оконного обработчика карты.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      requestClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [requestClose]);

  // inset по rect карточки в координатах вьюпорта (панель fixed inset-0).
  const originInset = (() => {
    if (!originRect || typeof window === "undefined") return null;
    const right = Math.max(
      0,
      window.innerWidth - originRect.left - originRect.width,
    );
    const bottom = Math.max(
      0,
      window.innerHeight - originRect.top - originRect.height,
    );
    return `inset(${Math.round(originRect.top)}px ${Math.round(right)}px ${Math.round(bottom)}px ${Math.round(originRect.left)}px)`;
  })();
  const morphed = morph === "open";
  const morphMs = morph === "closing" ? MORPH_CLOSE_MS : MORPH_OPEN_MS;

  // Фокус: при открытии — на кнопку закрытия, при закрытии — обратно на
  // элемент, с которого открыли (если он ещё виден), иначе на страницу.
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeRef.current?.focus();
    return () => {
      if (
        previous &&
        previous.isConnected &&
        previous.getClientRects().length > 0
      ) {
        previous.focus();
      } else {
        document.body.focus();
      }
    };
  }, []);

  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const root = rootRef.current;
    if (!root) return;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>(FOCUSABLE),
    ).filter((el) => el.getClientRects().length > 0);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !root.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !root.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  const share = () => {
    void shareLinkAction({
      url: shareUrlForBuilding(building.id),
      title: `${building.address ?? `Дом ${building.id}`} — Карта окружения`,
      text: "Инженерный отчёт по дому",
    });
  };

  const hasYear = hasBuildingYear(building.year);
  const operationYear = isOperationYearFallback(
    building.year,
    building.yearSource,
  );
  const gisYearSource = isGisYearSource(building.yearSource);
  const dataSource = gisYearSource
    ? `${DATA_SOURCE} · ГИС ЖКХ`
    : DATA_SOURCE;
  const checksum = model.checksum;
  const bonuses = model.factors.filter((factor) => factor.kind === "bonus");
  const penalties = model.factors.filter(
    (factor) => factor.kind === "penalty",
  );
  const checksumTone =
    checksum?.ok === true
      ? "сходится"
      : checksum?.clamped
        ? "ограничено шкалой 0…10"
        : checksum?.ok === false
          ? "не сходится"
          : null;

  return (
    <div
      ref={rootRef}
      data-testid="building-report"
      role="dialog"
      aria-modal="true"
      aria-label="Инженерный отчёт"
      onKeyDown={trapFocus}
      className="bld-report-panel fixed inset-0 z-50 overflow-y-auto overscroll-contain"
      style={{
        backgroundColor: morphed ? BG : "#fffdf8",
        color: INK,
        fontFamily: MONO,
        borderRadius: morphed ? 0 : 16,
        boxShadow: "none",
        clipPath: morphed ? "inset(0px)" : originInset ?? undefined,
        transition: canMorph
          ? `clip-path ${morphMs}ms cubic-bezier(.2,.8,.2,1), background-color ${morphMs}ms cubic-bezier(.2,.8,.2,1), border-radius ${morphMs}ms cubic-bezier(.2,.8,.2,1)`
          : undefined,
      }}
    >
      <div
        style={{
          opacity: morphed ? 1 : 0,
          transition: canMorph
            ? `opacity ${morph === "closing" ? 160 : 220}ms cubic-bezier(.2,.8,.2,1) ${morph === "closing" ? 0 : 80}ms`
            : undefined,
        }}
      >
        <header
        className="sticky top-0 z-20 border-b"
        style={{
          backgroundColor: "rgba(5,5,5,0.9)",
          borderColor: HAIRLINE,
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
        }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between md:px-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
              <span
                className="whitespace-nowrap text-[11px] uppercase tracking-[0.2em]"
                style={{ color: INK }}
              >
                Инженерный отчёт
              </span>
              <Spine
                id={String(building.id)}
                version={model.compact ? methodology.version : "v1"}
                tone="dark"
              />
            </div>
            <div
              className="mt-0.5 text-[10px]"
              style={{ color: MUTED }}
            >
              <span className="truncate">источник: {dataSource}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              aria-label="Назад к карте"
              title="Назад к карте"
              className="flex items-center gap-1.5 border px-3 py-2 text-[12px] font-semibold"
              style={{
                borderColor: LIME,
                borderRadius: 2,
                backgroundColor: LIME,
                color: BG,
              }}
            >
              <span aria-hidden>←</span>
              Назад
            </button>
            {terminalHref && (
              <a
                href={terminalHref}
                data-testid="report-terminal-link"
                className="border px-3 py-2 text-[12px] font-semibold"
                style={{
                  borderColor: HAIRLINE,
                  borderRadius: 2,
                  backgroundColor: BG,
                  color: INK,
                }}
              >
                Инженерный разбор
              </a>
            )}
            <button
              type="button"
              data-testid="report-share"
              onClick={share}
              className="border px-3 py-2 text-[12px] font-semibold"
              style={{
                borderColor: HAIRLINE,
                borderRadius: 2,
                backgroundColor: BG,
                color: INK,
              }}
            >
              Поделиться
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={requestClose}
              aria-label="Закрыть"
              className="shrink-0 border p-2"
              style={{
                borderColor: HAIRLINE,
                borderRadius: 2,
                color: MUTED,
                backgroundColor: BG,
              }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                <path
                  d="M1 1l10 10M11 1L1 11"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
        {shareResult && (
          <div className="mx-auto w-full max-w-6xl px-5 pb-2 md:px-10">
            <div className="max-w-xl">
              <ShareFeedback result={shareResult} dark testId="report-share-feedback" />
            </div>
          </div>
        )}
      </header>

      <div className="mx-auto w-full max-w-6xl px-5 py-6 md:px-10 md:py-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.35fr_1fr] md:gap-10">
          {/* Дом */}
          <section
            className="min-w-0 md:sticky md:top-20 md:self-start"
            aria-label="Дом"
          >
            <h1
              className="break-words text-2xl leading-tight md:text-3xl"
              style={{ fontFamily: DISPLAY, fontWeight: 700, color: INK }}
            >
              {building.address ?? "Адрес не указан"}
            </h1>

            <div className="mt-4 md:mt-5">
              <BuildingPortrait
                id={building.id}
                floors={silhouette.floors}
                meters={silhouette.meters}
                heightSource={silhouette.heightSource}
                footprint={building.footprint ?? null}
                year={building.year}
                yearSource={building.yearSource}
                address={building.address}
              />
            </div>

            {/* Год / этажи / высота — компактной строкой под портретом. */}
            <dl className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[12px]">
              <div className="flex items-baseline gap-2">
                <dt
                  className="text-[10px] uppercase tracking-[0.12em]"
                  style={{ color: MUTED }}
                >
                  Год постройки
                </dt>
                <dd data-testid="report-year" style={{ color: INK }}>
                  {formatBuildingYearValue(building.year, building.yearSource)}
                </dd>
                {hasYear && !operationYear && (
                  <span
                    data-testid="report-year-source"
                    className="text-[10px]"
                    style={{ color: MUTED }}
                    title={formatYearSourceTitle(building.yearSource)}
                  >
                    · {formatYearSourceLabel(building.yearSource)}
                  </span>
                )}
              </div>
              {operationYear && (
                <div className="flex items-baseline gap-2">
                  <dt
                    className="text-[10px] uppercase tracking-[0.12em]"
                    style={{ color: MUTED }}
                  >
                    В эксплуатации с
                  </dt>
                  <dd data-testid="report-operation-year" style={{ color: INK }}>
                    {building.year}
                  </dd>
                  <span
                    data-testid="report-year-source"
                    className="text-[10px]"
                    style={{ color: MUTED }}
                    title={formatYearSourceTitle(building.yearSource)}
                  >
                    · {formatYearSourceLabel(building.yearSource)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-2">
                <dt
                  className="text-[10px] uppercase tracking-[0.12em]"
                  style={{ color: MUTED }}
                >
                  Этажей
                </dt>
                <dd style={{ color: INK }}>{silhouette.floors}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt
                  className="text-[10px] uppercase tracking-[0.12em]"
                  style={{ color: MUTED }}
                >
                  Высота
                </dt>
                <dd style={{ color: INK }}>{Math.round(silhouette.meters)} м</dd>
              </div>
            </dl>
          </section>

          {/* Данные */}
          <div
            className="min-w-0 border-t pt-6 md:border-l md:border-t-0 md:pl-12 md:pt-0"
            style={{ borderColor: HAIRLINE }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <SectionLabel>Индекс окружения</SectionLabel>
              {model.reliability.showScore && model.reliability.score !== null && (
                <span className="text-[11px]" style={{ color: MUTED }}>
                  из 10
                </span>
              )}
            </div>
            <div className="mt-2">
              {model.reliability.showScore && model.reliability.score !== null ? (
                <div
                  data-testid="report-index"
                  className="text-[64px] leading-none md:text-[88px]"
                  style={{ fontFamily: DISPLAY, color: LIME }}
                >
                  {model.reliability.score.toFixed(1)}
                </div>
              ) : (
                <div
                  data-testid="report-index"
                  className="text-xl leading-snug"
                  style={{ color: INK }}
                >
                  Индекс не считаем: мало данных
                </div>
              )}
            </div>
            <p
              data-testid="report-reliability"
              className="mt-2 text-[11px] leading-relaxed"
              style={{ color: MUTED, fontFamily: MONO }}
            >
              {model.reliability.showScore && model.reliability.score !== null
                ? formatReliabilityLine(
                    model.reliability.score,
                    model.reliability.knownCount,
                  )
                : formatLowDataLine(model.reliability.knownCount)}
            </p>
            <a
              href={methodologyHref()}
              data-testid="report-methodology-link"
              className="mt-3 inline-block text-[12px] font-semibold underline decoration-dotted underline-offset-4"
              style={{ color: LIME }}
            >
              Как считается индекс → Методика и источники
            </a>

            <Section title="Вердикт" testId="report-verdict">
              <div className="text-base leading-snug" style={{ color: INK }}>
                {model.verdict.title}
              </div>
              <p
                className="mt-1 text-sm leading-relaxed"
                style={{ color: MUTED }}
              >
                {model.verdict.text}
              </p>
            </Section>

            <Section
              title={model.compact ? "Почему такой балл" : "Разбивка"}
              testId="report-breakdown"
            >
              {checksum && (
                <div
                  data-testid="report-checksum"
                  className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] leading-snug"
                  style={{ color: MUTED }}
                >
                  <span>
                    база {checksum.base.toFixed(1)} + бонусы{" "}
                    {checksum.bonusSum.toFixed(1)} − штрафы{" "}
                    {Math.abs(checksum.penaltySum).toFixed(1)} =
                  </span>
                  <span style={{ color: PAPER }}>
                    {(checksum.actual ?? checksum.computed).toFixed(1)}
                  </span>
                  {checksumTone && <span>{checksumTone}</span>}
                </div>
              )}

              {model.compact ? (
                <div data-testid="report-v2-factors">
                  {model.compactInfo ? (
                    <>
                      <ul>
                        {model.compactInfo.reasons.map((reason) => (
                          <V2FactorRow key={reason.key} reason={reason} />
                        ))}
                      </ul>
                      <div
                        className="mt-3 text-[11px] leading-relaxed"
                        style={{ color: MUTED }}
                      >
                        {model.compactInfo.reasons.length} факторов · сумма
                        весов {model.compactInfo.weightTotal} · источник:{" "}
                        {model.compactInfo.source}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm" style={{ color: MUTED }}>
                      Недостаточно данных
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {bonuses.length > 0 && (
                    <div>
                      <div
                        className="mb-1 text-[11px] uppercase tracking-[0.12em]"
                        style={{ color: MUTED }}
                      >
                        Плюсы
                      </div>
                      {bonuses.map((factor) => (
                        <FactorRow key={`b-${factor.key}`} factor={factor} />
                      ))}
                    </div>
                  )}
                  {penalties.length > 0 && (
                    <div className={bonuses.length > 0 ? "mt-3" : ""}>
                      <div
                        className="mb-1 text-[11px] uppercase tracking-[0.12em]"
                        style={{ color: MUTED }}
                      >
                        Минусы
                      </div>
                      {penalties.map((factor) => (
                        <FactorRow key={`p-${factor.key}`} factor={factor} />
                      ))}
                    </div>
                  )}
                  {bonuses.length === 0 && penalties.length === 0 && (
                    <p className="text-sm" style={{ color: MUTED }}>
                      Факторы не переданы
                    </p>
                  )}
                </>
              )}
            </Section>

            <Section title="Главные минусы" testId="report-red-flags">
              {model.compact ? (
                model.mainMinuses.length > 0 ? (
                  <ul>
                    {model.mainMinuses.map((reason) => (
                      <li
                        key={reason.key}
                        className="border-b py-2"
                        style={{ borderColor: HAIRLINE }}
                      >
                        {/* Без сырых чисел: значение и вес — только в таблице факторов. */}
                        <span className="text-sm" style={{ color: INK }}>
                          {formatReason(reason)}
                        </span>
                        {reasonHasValue(reason) && (
                          <div
                            className="mt-1.5 h-1 w-full overflow-hidden"
                            style={{ backgroundColor: HAIRLINE }}
                            aria-hidden
                          >
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.max(0, Math.min(1, reason.value as number)) * 100}%`,
                                backgroundColor: MUTED,
                              }}
                            />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm" style={{ color: MUTED }}>
                    {model.hasFactorData
                      ? "Существенных минусов не нашли"
                      : "Недостаточно данных"}
                  </p>
                )
              ) : model.redFlags.length > 0 ? (
                <ul>
                  {model.redFlags.map(([kind, entry]) => (
                    <li
                      key={kind}
                      className="flex items-baseline justify-between gap-3 border-b py-2"
                      style={{ borderColor: HAIRLINE }}
                    >
                      <span className="text-sm" style={{ color: INK }}>
                        {PENALTY_LABELS[kind] ?? kind}
                      </span>
                      <span
                        className="shrink-0 text-sm"
                        style={{ color: MUTED }}
                      >
                        {distancePhrase(entry.distance_m)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm" style={{ color: MUTED }}>
                  {model.hasFactorData
                    ? "Существенных минусов не нашли"
                    : "Недостаточно данных"}
                </p>
              )}
            </Section>

            <Section title="Зелень рядом" testId="report-green-near">
              {model.greenNear === null ? (
                <p className="text-sm" style={{ color: MUTED }}>
                  Недостаточно данных о зелени
                </p>
              ) : model.greenNear.length > 0 ? (
                  <>
                    <ul>
                      {model.greenNear.map((green, index) => (
                        <li
                          key={`${green.type}-${green.name ?? ""}-${index}`}
                          className="flex items-baseline justify-between gap-3 border-b py-2"
                          style={{ borderColor: HAIRLINE }}
                        >
                          <span
                            className="min-w-0 text-sm leading-snug"
                            style={{ color: INK }}
                          >
                            {green.name
                              ? `${green.label} «${green.name}»`
                              : green.label}
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="text-sm" style={{ color: INK }}>
                              {Math.round(green.distance)} м
                            </span>
                            <span
                              className="ml-2 text-[10px]"
                              style={{ color: MUTED, fontFamily: MONO }}
                            >
                              {(green.area / 10000).toFixed(1)} га
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p
                      className="mt-2 text-[10px] leading-relaxed"
                      style={{ color: MUTED }}
                    >
                      тип определён по названию и форме полигона: в исходных
                      данных OSM-теги не сохранены
                    </p>
                    {model.greenNear.some(
                      (green) => (green.sourceZoom ?? 14) < 14,
                    ) && (
                      <p
                        className="mt-1 text-[10px] leading-relaxed"
                        style={{ color: MUTED }}
                      >
                        контуры упрощены на мелком масштабе
                      </p>
                    )}
                  </>
              ) : (
                <p className="text-sm" style={{ color: MUTED }}>
                  В 600 м зелёных зон в данных не нашли — это не значит, что их нет
                </p>
              )}
            </Section>

            {model.reliability.missingFactors.length > 0 && (
              <Section title="Что мы не знаем об этом доме" testId="report-unknown">
                <ul className="space-y-1">
                  {model.reliability.missingFactors.map((item) => (
                    <li
                      key={item.key}
                      data-testid={`report-unknown-${item.key}`}
                      className="text-[12px] leading-snug"
                      style={{ color: MUTED }}
                    >
                      {item.label} — {item.reason} · фактор не участвует
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Что проверить лично" testId="report-checks">
              <ul className="space-y-1.5">
                {model.checks.map((check) => (
                  <li
                    key={check}
                    className="flex items-start gap-2 text-sm leading-snug"
                    style={{ color: INK }}
                  >
                    <span aria-hidden style={{ color: MUTED }}>
                      —
                    </span>
                    <span>{check}</span>
                  </li>
                ))}
              </ul>
            </Section>

            {model.missing.length > 0 && (
              <Section
                title="Недостаточно данных"
                testId="report-missing"
              >
                <ul className="space-y-1">
                  {model.missing.map((item) => (
                    <li
                      key={item}
                      className="text-[12px] leading-snug"
                      style={{ color: MUTED }}
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Источники" testId="report-sources">
              <ul className="space-y-1 text-[12px]" style={{ color: MUTED }}>
                <li>OSM</li>
                <li>data.mos.ru</li>
                {gisYearSource && <li>ГИС ЖКХ</li>}
                <li>config/scoring.json</li>
              </ul>
            </Section>

            {/* Методика подписана как данные: имя, версия, дата и честный
                статус — собственная эвристика, не международный стандарт. */}
            <div
              data-testid="report-methodology"
              className="mt-4 border-t pt-3 text-[10px] leading-relaxed"
              style={{ borderColor: HAIRLINE, color: MUTED }}
            >
              <p>
                {methodology.name} · методика {methodology.version} ·{" "}
                {methodology.date} · {methodology.status}
              </p>
              <p className="mt-1">{methodology.disclaimer}</p>
            </div>

            <p
              data-testid="report-disclaimer"
              className="mt-6 border-t pt-4 text-[11px] leading-relaxed"
              style={{ borderColor: HAIRLINE, color: MUTED }}
            >
              Справочная информация по открытым данным, не является замером
              или оценкой стоимости.
            </p>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
