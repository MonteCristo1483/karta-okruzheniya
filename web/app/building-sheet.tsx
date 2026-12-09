"use client";

import { useEffect, useRef, useState } from "react";
import {
  BONUS_LABELS,
  PENALTY_LABELS,
  buildReportModel,
  distancePhrase,
  formatReason,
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

// Семантика кольца: < 5 — терракота, 5..7 — тёмный ink-зелёный,
// >= 7 — тёмно-зелёный. Лайм остаётся только табу уровня и CTA.
function indexColor(index: number | null): string {
  if (index === null) return "#c9ced3";
  if (index < 5) return "#d98f86";
  if (index < 7) return "#2f4a37";
  return "#3f6b4a";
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

type Snap = "min" | "mid" | "max";

export default function BuildingSheet({
  building,
  onClose,
  onOpenReport,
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
  const score = model?.score ?? null;
  const compactInfo = model?.compactInfo ?? null;
  const verdict = model?.verdict ?? null;
  const redFlags = model?.redFlags ?? [];
  const greenFacts = model?.greenFacts ?? [];
  const percentileLine = model?.percentileLine ?? null;

  // Три коротких факта: сначала минусы, потом плюсы. v2-данные берём из
  // compactInfo; для старого формата разбивки — те же минусы/плюсы из модели.
  const toneRank = { bad: 0, good: 1, neutral: 2 } as const;
  const reasonLines = (() => {
    if (compactInfo) {
      return [...compactInfo.reasons]
        .sort((a, b) => toneRank[a.tone] - toneRank[b.tone])
        .slice(0, 3)
        .map((reason) => ({
          key: reason.key,
          tone: reason.tone,
          text: formatReason(reason),
        }));
    }
    const bad = redFlags.slice(0, 3).map(([kind, entry]) => ({
      key: `p-${kind}`,
      tone: "bad" as const,
      text: `${PENALTY_LABELS[kind] ?? kind} — ${distancePhrase(entry.distance_m)}`,
    }));
    const good = greenFacts
      .slice(0, Math.max(0, 3 - bad.length))
      .map(([kind, entry]) => ({
        key: `b-${kind}`,
        tone: "good" as const,
        text: `${BONUS_LABELS[kind] ?? kind} — ${Math.round(entry.minutes)} мин`,
      }));
    return [...bad, ...good];
  })();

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
  // свайп вниз → минимальный вид. Десктоп (md:) — правый верхний док
  // по контенту, max-h ограничивает длинный контент и скроллит его внутри.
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
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 transition-[height,transform] duration-300 ease-out ${heightClass} md:bottom-auto md:left-auto md:right-4 md:top-4 md:h-auto md:w-[clamp(340px,38vw,420px)] xl:w-[420px] ${
        building
          ? "translate-y-0"
          : "translate-y-full md:translate-y-0 md:translate-x-[calc(100%+32px)]"
      }`}
    >
      <div
        id="building-sheet"
        data-sheet={building ? "open" : "closed"}
        className="pointer-events-auto mx-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-t-card border border-white/70 bg-white/92 font-ui text-slate-900 shadow-[0_-8px_32px_-16px_rgba(15,23,42,0.28),0_24px_64px_-28px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/85 dark:text-slate-100 md:mx-0 md:h-auto md:max-h-[calc(100dvh-2rem)] md:max-w-none md:rounded-card"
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
              <span className="line-clamp-2 min-w-0 flex-1 font-display text-base font-bold leading-snug tracking-tight text-slate-900 dark:text-slate-100">
                {building.address ?? "Адрес не указан"}
              </span>
              <Ring index={score} size={44} />
            </button>

            {/* Полный вид: скрыт в минимальном на мобильном, скролл внутри */}
            <div
              className={`min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 md:block md:overflow-y-auto md:pt-3 ${snap === "min" ? "hidden" : ""}`}
            >
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="line-clamp-2 break-words font-display text-xl font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-100">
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

              {reasonLines.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {reasonLines.map((reason) => (
                    <li
                      key={reason.key}
                      className="flex items-start gap-2 text-sm leading-snug text-slate-700 dark:text-slate-200"
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          reason.tone === "good"
                            ? "bg-emerald-400"
                            : reason.tone === "bad"
                              ? "bg-red-400"
                              : "bg-slate-300 dark:bg-slate-600"
                        }`}
                      />
                      <span>{reason.text}</span>
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                onClick={onOpenReport}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-pill border border-white/10 bg-ink px-5 py-3.5 text-base font-semibold text-white transition-colors hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span>Полная информация</span>
                <span aria-hidden className="text-lg leading-none text-signal">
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
