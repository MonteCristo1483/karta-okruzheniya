"use client";

import { useEffect, useRef, useState } from "react";
import {
  BONUS_LABELS,
  PENALTY_LABELS,
  buildReportModel,
  distancePhrase,
  formatSigned,
  shareUrlForReport,
} from "./report-model";
import type { SelectedBuilding } from "./report-model";

// Реэкспорт контракта дома: map.tsx импортирует типы и порог отсюда,
// поэтому точки импорта не меняются.
export {
  RED_FLAG_PENALTY,
  SEVERE_PENALTY,
  VERDICT_HIGH,
  VERDICT_MID,
  isCompactBreakdown,
} from "./report-model";
export type {
  BonusEntry,
  BuildingBreakdown,
  PenaltyEntry,
  Percentiles,
  SelectedBuilding,
} from "./report-model";

// Публичный URL статического экспорта на GitHub Pages (basePath из next.config).
function indexColor(index: number | null): string {
  if (index === null) return "#c9ced3";
  if (index < 5) return "#d98f86";
  if (index < 7) return "#c9bf9e";
  return "#7fb069";
}

function Ring({ index, size = 84 }: { index: number | null; size?: number }) {
  const stroke = size > 60 ? 9 : 7;
  const r = (size - stroke * 2 - 4) / 2;
  const c = 2 * Math.PI * r;
  const frac = index === null ? 0 : Math.max(0, Math.min(1, index / 10));
  const fsMain = size > 60 ? 22 : 13;
  const fsSub = size > 60 ? 10 : 7;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeOpacity="0.8" strokeWidth={stroke} className="dark:stroke-slate-700 dark:stroke-opacity-40" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={indexColor(index)}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${frac * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" className="fill-slate-800 dark:fill-slate-100" fontSize={fsMain} fontWeight="600" style={{ fontFamily: "var(--font-mono)" }}>
        {index === null ? "—" : index.toFixed(1)}
      </text>
      <text x="50%" y="66%" textAnchor="middle" className="fill-slate-400 dark:fill-slate-500" fontSize={fsSub} style={{ fontFamily: "var(--font-mono)" }}>
        / 10
      </text>
    </svg>
  );
}

function Bars({
  title,
  rows,
  colorClass,
  trackValue,
}: {
  title: string;
  rows: { label: string; value: number }[];
  colorClass: string;
  trackValue: (v: number) => string;
}) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </div>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <div className="w-28 shrink-0 truncate text-sm text-slate-700 dark:text-slate-300">
              {row.label}
            </div>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full ${colorClass}`}
                style={{ width: `${(Math.abs(row.value) / max) * 100}%` }}
              />
            </div>
            <div className={`w-12 shrink-0 text-right font-mono text-sm font-semibold tabular-nums ${colorClass.replace("bg-", "text-")}`}>
              {trackValue(row.value)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type Snap = "min" | "mid" | "max";

function ScoreChip({
  label,
  value,
  max,
}: {
  label: string;
  value: number;
  max: number;
}) {
  const positive = value > 0;
  const width = Math.max(6, Math.min(100, (Math.abs(value) / max) * 100));
  return (
    <div
      className={`rounded-lg border px-2 py-1.5 ${
        positive
          ? "border-emerald-900/10 bg-emerald-50/70 dark:border-emerald-100/10 dark:bg-emerald-950/40"
          : "border-red-900/10 bg-red-50/70 dark:border-red-100/10 dark:bg-red-950/50"
      }`}
    >
      <div className="flex items-baseline justify-between gap-1">
        <span
          className={`truncate text-[11px] font-medium ${
            positive
              ? "text-emerald-900 dark:text-emerald-200"
              : "text-red-900/80 dark:text-red-200/80"
          }`}
        >
          {label}
        </span>
        <span
          className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
            positive
              ? "text-emerald-700 dark:text-emerald-300"
              : "text-red-700 dark:text-red-300"
          }`}
        >
          {formatSigned(value)}
        </span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
        <div
          className={`h-full rounded-full ${
            positive ? "bg-emerald-400" : "bg-red-400"
          }`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

export default function BuildingSheet({
  building,
  onClose,
  onOpenReport,
  contour,
  onContourChange,
}: {
  building: SelectedBuilding | null;
  onClose: () => void;
  onOpenReport: () => void;
  contour: number | null;
  onContourChange: (minutes: number | null) => void;
}) {
  const touchStartY = useRef<number | null>(null);
  const [snap, setSnap] = useState<Snap>("mid");
  const [notice, setNotice] = useState<"idle" | "copied" | "manual">("idle");
  const [shareUrl, setShareUrl] = useState("");
  const noticeTimer = useRef<number | null>(null);

  // Новый выбор — шторка в среднее положение.
  useEffect(() => {
    setSnap("mid");
  }, [building?.id]);

  const model = building ? buildReportModel(building) : null;
  const breakdown = model?.breakdown ?? null;
  const compact = model?.compact ?? false;
  const score = model?.score ?? null;
  const compactInfo = model?.compactInfo ?? null;
  const verdict = model?.verdict ?? null;
  const redFlags = model?.redFlags ?? [];
  const greenFacts = model?.greenFacts ?? [];
  const softMinuses = model?.softMinuses ?? [];
  const checks = model?.checks ?? [];
  const percentileLine = model?.percentileLine ?? null;
  const bonusRows = model?.bonusRows ?? [];
  const penaltyRows = model?.penaltyRows ?? [];
  const scoreChips = model?.scoreChips ?? [];
  const hiddenCount = model?.hiddenCount ?? 0;
  const base = model?.base ?? 5;
  const checksum = model?.checksum ?? null;
  const bonusSum = checksum?.bonusSum ?? 0;
  const penaltySum = checksum?.penaltySum ?? 0;
  const rawTotal = checksum?.raw ?? base;
  const clamped = checksum?.clamped ?? false;

  const share = async () => {
    if (!building) return;
    const url = shareUrlForReport(building.id);
    const facts = redFlags
      .slice(0, 2)
      .map(
        ([kind, entry]) =>
          `${PENALTY_LABELS[kind]?.toLowerCase() ?? kind} ${distancePhrase(entry.distance_m)}`,
      )
      .join(", ");
    const text = `${building.address ?? "Дом"} — индекс окружения ${
      score?.toFixed(1) ?? "—"
    }/10${facts ? `. ${facts}` : ""}. ${url}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard недоступен");
      await navigator.clipboard.writeText(text);
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
      setNotice("copied");
      noticeTimer.current = window.setTimeout(() => setNotice("idle"), 2500);
    } catch {
      // http без secure-контекста (например, по IP в локальной сети) —
      // буфер обмена недоступен, показываем ссылку для ручного копирования.
      setShareUrl(url);
      setNotice("manual");
    }
  };

  // Мобильные высоты (<768px): 45% по умолчанию, свайп вверх → 85%,
  // свайп вниз → минимальный вид. Десктоп (md:) — правый док фиксированной
  // ширины во всю высоту экрана, скролл внутри панели.
  const heightClass =
    snap === "min"
      ? "h-[92px]"
      : snap === "max"
        ? "h-[85dvh]"
        : "h-[45dvh]";

  const swipe = (dy: number) => {
    if (dy > 60) setSnap((s) => (s === "max" ? "mid" : "min"));
    else if (dy < -60) setSnap((s) => (s === "min" ? "mid" : "max"));
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 transition-[height,transform] duration-300 ease-out ${heightClass} md:left-auto md:inset-y-4 md:right-4 md:h-auto md:w-[clamp(340px,38vw,420px)] xl:w-[420px] ${
        building
          ? "translate-y-0"
          : "translate-y-full md:translate-y-0 md:translate-x-[calc(100%+32px)]"
      }`}
    >
      <div
        id="building-sheet"
        data-sheet={building ? "open" : "closed"}
        className="pointer-events-auto mx-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-t-card border border-white/70 bg-white/92 font-ui text-slate-900 shadow-[0_-8px_32px_-16px_rgba(15,23,42,0.28),0_24px_64px_-28px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/85 dark:text-slate-100 md:absolute md:inset-0 md:mx-0 md:h-auto md:max-w-none md:rounded-card"
      >
        <div
          className="mx-auto mb-1 mt-2 h-1.5 w-12 shrink-0 touch-none rounded-full bg-slate-900/15 dark:bg-white/20 md:hidden"
          onTouchStart={(e) => {
            touchStartY.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchStartY.current;
            touchStartY.current = null;
            const end = e.changedTouches[0]?.clientY;
            if (start != null && end != null) swipe(end - start);
          }}
        />
        {building && (
          <>
            {/* Лаймовый таб уровня: подпись «Индекс окружения» на стекле */}
            <div
              className={`shrink-0 px-5 pt-3 ${snap === "min" ? "hidden md:block" : "block"}`}
            >
              <span className="inline-flex items-center gap-1.5 rounded-pill bg-signal px-2.5 py-1 text-[10px] font-semibold uppercase leading-none tracking-[0.16em] text-ink">
                <span className="h-1.5 w-1.5 rounded-full bg-ink/70" aria-hidden />
                Индекс окружения
              </span>
            </div>

            {/* Минимальный вид (мобильный): адрес + кольцо, тап — развернуть */}
            <button
              type="button"
              onClick={() => setSnap("mid")}
              className={`flex shrink-0 items-center gap-3 px-5 pb-2 pt-2 text-left md:hidden ${snap === "min" ? "" : "hidden"}`}
            >
              <span className="min-w-0 flex-1 truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {building.address ?? "Адрес не указан"}
              </span>
              <Ring index={score} size={44} />
            </button>

            {/* Полный вид: скрыт в минимальном на мобильном */}
            <div
              className={`min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 md:block md:overflow-y-auto md:pt-3 ${snap === "min" ? "hidden" : ""}`}
            >
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-xl font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-100">
                    {building.address ?? "Адрес не указан"}
                  </h2>
                  {building.year !== null && (
                    <div className="mt-1 font-mono text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Год постройки — {building.year}
                      <span
                        className="ml-1 text-[10px] text-slate-400 dark:text-slate-500"
                        title="Источник: ГИС ЖКХ (dom.gosuslugi.ru)"
                      >
                        · ГИС ЖКХ
                      </span>
                    </div>
                  )}
                  <div className="mt-2.5 text-base font-bold leading-tight text-slate-900 dark:text-slate-100">
                    {verdict?.title}
                  </div>
                  <div className="mt-0.5 text-sm leading-snug text-slate-600 dark:text-slate-300">
                    {verdict?.text}
                  </div>
                  {percentileLine && (
                    <div className="mt-1 font-mono text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                      {percentileLine}
                    </div>
                  )}
                </div>
                <div className="relative shrink-0 pt-2">
                  <Ring index={score} />
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Закрыть"
                    className="absolute -right-1 -top-1 rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                      <path
                        d="M1 1l12 12M13 1L1 13"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              {compactInfo && (
                <div className="mt-3">
                  <ul className="space-y-1.5">
                    {compactInfo.reasons.map((reason) => (
                      <li key={reason.key} className="flex items-start gap-2 text-sm leading-snug text-slate-700 dark:text-slate-200">
                        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${reason.tone === "good" ? "bg-emerald-400" : reason.tone === "bad" ? "bg-red-400" : "bg-slate-300 dark:bg-slate-600"}`} />
                        <span>{reason.text}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 text-[11px] leading-tight text-slate-400 dark:text-slate-500">
                    {compactInfo.missing.length > 0 ? `Данные: ${compactInfo.missing.join(" · ")}` : "Данные по дому и окружению полные"}
                  </div>
                </div>
              )}

              {!compact && scoreChips.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  {scoreChips.map((item) => (
                    <ScoreChip
                      key={item.key}
                      label={item.label}
                      value={item.value}
                      max={item.max}
                    />
                  ))}
                </div>
              )}
              {!compact && hiddenCount > 0 && (
                <div className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                  Ещё {hiddenCount} — в «Почему такой балл»
                </div>
              )}

              <div className="mt-3">
                <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                  Зона пешком
                </div>
                <div className="flex rounded-pill bg-slate-900/5 p-0.5 dark:bg-white/10">
                  {[5, 10, 15].map((minutes) => {
                    const active = contour === minutes;
                    return (
                      <button
                        key={minutes}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onContourChange(active ? null : minutes)}
                        className={`flex-1 rounded-pill py-1 font-mono text-xs font-medium transition-colors ${
                          active
                            ? "bg-ink text-signal shadow-sm"
                            : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        }`}
                      >
                        {minutes} мин
                      </button>
                    );
                  })}
                </div>
              </div>

              {!compact && breakdown && (
                <details className="group mt-3 rounded-card border border-slate-900/10 bg-white/55 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-700 dark:text-slate-200 [&::-webkit-details-marker]:hidden">
                    <span>Почему такой балл</span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      aria-hidden
                      className="shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                    >
                      <path
                        d="M3.5 5.25 7 8.75l3.5-3.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="font-mono text-[11px] leading-tight text-slate-400 dark:text-slate-500">
                      Из чего: {base.toFixed(1)} + {bonusSum.toFixed(1)} −{" "}
                      {Math.abs(penaltySum).toFixed(1)} = {rawTotal.toFixed(1)}
                      {clamped && building.index !== null
                        ? ` → ${building.index.toFixed(1)}`
                        : ""}
                    </div>
                    <Bars
                      title="Бонусы"
                      rows={bonusRows}
                      colorClass="bg-emerald-400"
                      trackValue={(v) => formatSigned(v)}
                    />
                    <Bars
                      title="Штрафы"
                      rows={penaltyRows}
                      colorClass="bg-red-400"
                      trackValue={(v) => formatSigned(v)}
                    />
                    <div className="border-t border-slate-900/10 pt-2 font-mono text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
                      База {base.toFixed(1)} + бонусы {bonusSum.toFixed(1)} − штрафы{" "}
                      {Math.abs(penaltySum).toFixed(1)} = {rawTotal.toFixed(1)}
                      {clamped && building.index !== null && (
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {" "}
                          → ограничено {building.index.toFixed(1)} (шкала 0…10)
                        </span>
                      )}
                    </div>
                  </div>
                </details>
              )}

              {!compact && (redFlags.length > 0 ? (
                <details className="group mt-3 rounded-card border border-red-900/15 bg-red-50/60 px-4 py-3 dark:border-red-100/10 dark:bg-red-950/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-red-700 dark:text-red-300 [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                        <path
                          d="M8 1.5 15 14H1L8 1.5Z"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinejoin="round"
                        />
                        <path d="M8 6.5v3.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        <circle cx="8" cy="11.6" r="0.9" fill="currentColor" />
                      </svg>
                      Главные минусы
                    </span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      aria-hidden
                      className="shrink-0 text-red-500/80 transition-transform group-open:rotate-180 dark:text-red-300/80"
                    >
                      <path
                        d="M3.5 5.25 7 8.75l3.5-3.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {redFlags.map(([kind, entry]) => (
                      <li
                        key={kind}
                        className="flex items-baseline justify-between gap-3 text-sm text-red-900/80 dark:text-red-200/80"
                      >
                        <span>{PENALTY_LABELS[kind] ?? kind}</span>
                        <span className="shrink-0 font-mono text-[13px] font-medium tabular-nums">
                          {distancePhrase(entry.distance_m)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <div className="mt-3 rounded-card border border-emerald-900/10 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-100/10 dark:bg-emerald-950/40 dark:text-emerald-200">
                  Явных красных флагов рядом нет — но проверьте лично.
                </div>
              ))}

              {!compact && greenFacts.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {greenFacts.map(([kind, entry]) => (
                    <span
                      key={kind}
                      className="rounded-pill border border-signal/60 bg-signal/15 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-800 dark:border-signal/40 dark:bg-signal/15 dark:text-slate-100"
                    >
                      {BONUS_LABELS[kind] ?? kind} · {Math.round(entry.minutes)} мин
                    </span>
                  ))}
                </div>
              )}

              {!compact && softMinuses.length > 0 && (
                <div className="mt-2 font-mono text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                  Далеко: {softMinuses.join(" · ")}
                </div>
              )}

              <details className="group mt-3 rounded-card border border-slate-900/10 bg-white/55 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-slate-700 dark:text-slate-200 [&::-webkit-details-marker]:hidden">
                  <span>Что проверить лично</span>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    aria-hidden
                    className="shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                  >
                    <path
                      d="M3.5 5.25 7 8.75l3.5-3.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-600 dark:text-slate-300">
                  {checks.slice(0, 3).map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              </details>

              <button
                type="button"
                onClick={onOpenReport}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-pill bg-ink px-5 py-3.5 text-base font-semibold text-signal transition-colors hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink dark:bg-signal dark:text-ink dark:hover:bg-signal/90"
              >
                <span>Полная информация</span>
                <span aria-hidden className="text-lg leading-none">
                  →
                </span>
              </button>

              <button
                type="button"
                onClick={() => void share()}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-pill border border-slate-900/20 bg-white/70 px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-white active:bg-slate-100 dark:border-white/20 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
              >
                <span>Поделиться</span>
              </button>
              {notice === "copied" && (
                <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-full bg-slate-800 px-4 py-2 text-sm font-medium text-white shadow-lg dark:bg-slate-100 dark:text-slate-800">
                  Ссылка и факты скопированы
                </div>
              )}
              {notice === "manual" && (
                <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 dark:bg-amber-950/50">
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                    Автокопирование недоступно в этом браузере — скопируйте ссылку вручную:
                  </p>
                  <input
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.target.select()}
                    className="mt-2 w-full rounded-lg border border-amber-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700 dark:border-amber-900 dark:bg-slate-900 dark:text-slate-200"
                  />
                </div>
              )}
              <p
                data-testid="sheet-disclaimer"
                className="mt-3 text-center text-[11px] leading-tight text-slate-400 dark:text-slate-500"
              >
                Справочная информация по открытым данным, не является замером
                или оценкой стоимости.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
