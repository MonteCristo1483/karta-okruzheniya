"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import BuildingSilhouette from "./building-silhouette";
import {
  PENALTY_LABELS,
  buildReportModel,
  distancePhrase,
  formatMinutes,
  formatSigned,
  shareUrlForReport,
} from "./report-model";
import type { ReportFactor, SelectedBuilding } from "./report-model";

// P3: инженерный отчёт. Визуал локальный (палитра/типографика), globals.css
// не трогаем. Цифры и тексты — только из buildReportModel.
const BG = "#050505";
const INK = "#F5F5F5";
const MUTED = "#8A8A8A";
const LIME = "#C0FE04";
const HAIRLINE = "#242424";
const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Появление: 480 мс fade + лёгкий scale; при reduced-motion — сразу.
const ANIMATION_CSS = `
@keyframes bld-report-in {
  from { opacity: 0; transform: scale(0.98); }
  to { opacity: 1; transform: scale(1); }
}
.bld-report-panel { animation: bld-report-in 480ms cubic-bezier(0.22, 0.61, 0.36, 1) both; }
@media (prefers-reduced-motion: reduce) {
  .bld-report-panel { animation: none; }
}
`;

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
          color: amount !== null && amount > 0.005 ? LIME : INK,
        }}
      >
        {value}
      </div>
    </div>
  );
}

function DataCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 p-3">
      <div
        className="text-[10px] uppercase tracking-[0.14em]"
        style={{ color: MUTED }}
      >
        {label}
      </div>
      <div className="mt-1 text-sm leading-snug" style={{ color: INK }}>
        {value}
      </div>
    </div>
  );
}

export default function BuildingReport({
  building,
  onClose,
  onShare,
}: {
  building: SelectedBuilding;
  onClose: () => void;
  onShare: () => Promise<boolean> | boolean;
}) {
  const model = buildReportModel(building);
  const silhouette = model.silhouette;
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [shareState, setShareState] = useState<"idle" | "ok" | "fail">("idle");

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

  const share = async () => {
    try {
      const ok = await onShare();
      setShareState(ok ? "ok" : "fail");
    } catch {
      setShareState("fail");
    }
  };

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
        backgroundColor: BG,
        color: INK,
        fontFamily: MONO,
        borderRadius: 0,
        boxShadow: "none",
      }}
    >
      <style>{ANIMATION_CSS}</style>
      <div className="mx-auto w-full max-w-6xl px-5 py-6 md:px-10 md:py-10">
        <header className="flex items-start justify-between gap-4">
          <div
            className="text-[11px] uppercase tracking-[0.18em]"
            style={{ color: MUTED }}
          >
            Инженерный отчёт
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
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
        </header>

        <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12">
          {/* Дом */}
          <section className="min-w-0" aria-label="Дом">
            <h1
              className="break-words text-2xl leading-tight md:text-3xl"
              style={{ fontFamily: DISPLAY, fontWeight: 700, color: INK }}
            >
              {building.address ?? "Адрес не указан"}
            </h1>

            <div
              className="mt-5 grid grid-cols-3 border"
              style={{ borderColor: HAIRLINE, borderRadius: 2 }}
            >
              <DataCell
                label="Год"
                value={
                  building.year === null || building.year === undefined
                    ? "год не указан"
                    : String(building.year)
                }
              />
              <div className="border-l" style={{ borderColor: HAIRLINE }}>
                <DataCell label="Этажей" value={String(silhouette.floors)} />
              </div>
              <div className="border-l" style={{ borderColor: HAIRLINE }}>
                <DataCell
                  label="Высота"
                  value={`${Math.round(silhouette.meters)} м`}
                />
              </div>
            </div>
            {silhouette.heightSource === "fallback" && (
              <div className="mt-2 text-[11px]" style={{ color: MUTED }}>
                высота оценочная — в данных нет высоты здания
              </div>
            )}

            <div
              className="mt-6 border p-4"
              style={{ borderColor: HAIRLINE, borderRadius: 2 }}
            >
              <BuildingSilhouette
                meters={silhouette.meters}
                floors={silhouette.floors}
                heightSource={silhouette.heightSource}
              />
            </div>
          </section>

          {/* Данные */}
          <div
            className="min-w-0 border-t pt-6 md:border-l md:border-t-0 md:pl-12 md:pt-0"
            style={{ borderColor: HAIRLINE }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <SectionLabel>Индекс окружения</SectionLabel>
              {model.hasIndex && model.index !== null && (
                <span className="text-[11px]" style={{ color: MUTED }}>
                  из 10
                </span>
              )}
            </div>
            <div className="mt-2">
              {model.hasIndex && model.index !== null ? (
                <div
                  data-testid="report-index"
                  className="text-[64px] leading-none md:text-[88px]"
                  style={{ fontFamily: DISPLAY, color: LIME }}
                >
                  {model.index.toFixed(1)}
                </div>
              ) : (
                <div
                  data-testid="report-index"
                  className="text-xl leading-snug"
                  style={{ color: INK }}
                >
                  Недостаточно данных
                </div>
              )}
            </div>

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

            <Section title="Разбивка" testId="report-breakdown">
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
                  <span style={{ color: LIME }}>
                    {(checksum.actual ?? checksum.computed).toFixed(1)}
                  </span>
                  {checksumTone && <span>{checksumTone}</span>}
                </div>
              )}

              {model.compact ? (
                <div>
                  {model.factors.map((factor, index) => (
                    <FactorRow
                      key={`${factor.key}-${index}`}
                      factor={factor}
                    />
                  ))}
                </div>
              ) : (
                <>
                  {bonuses.length > 0 && (
                    <div>
                      <div
                        className="mb-1 text-[11px] uppercase tracking-[0.12em]"
                        style={{ color: LIME }}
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
              {model.redFlags.length > 0 ? (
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
                  Существенных минусов не найдено
                </p>
              )}
            </Section>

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
                <li>ГИС ЖКХ</li>
                <li>config/scoring.json</li>
              </ul>
            </Section>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onClose}
                className="flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-semibold"
                style={{
                  borderRadius: 2,
                  backgroundColor: LIME,
                  color: BG,
                }}
              >
                <span aria-hidden>←</span>
                Назад к карте
              </button>
              <button
                type="button"
                onClick={() => void share()}
                className="flex-1 border px-4 py-3 text-sm font-semibold"
                style={{
                  borderColor: LIME,
                  borderRadius: 2,
                  backgroundColor: BG,
                  color: INK,
                }}
              >
                Поделиться
              </button>
            </div>
            {shareState === "ok" && (
              <div
                className="mt-2 text-xs"
                style={{ color: LIME }}
                role="status"
              >
                Ссылка на отчёт скопирована
              </div>
            )}
            {shareState === "fail" && (
              <div
                className="mt-2 break-all text-xs"
                style={{ color: MUTED }}
                role="status"
              >
                Не удалось скопировать — {shareUrlForReport(building.id)}
              </div>
            )}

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
  );
}
