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

// Семантика кольца: < 5 — alarm, 5..7 — ink/70, >= 7 — тёмный ink-зелёный.
// Лайм остаётся только табу уровня и стрелке CTA.
function indexColor(index: number | null): string {
  if (index === null) return "rgba(11,11,11,0.1)";
  if (index < 5) return "#f24723";
  if (index < 7) return "rgba(11,11,11,0.7)";
  return "#2f4a37";
}

function Ring({ index, size = 84 }: { index: number | null; size?: number }) {
  const stroke = size > 60 ? 9 : 7;
  const r = (size - stroke * 2 - 4) / 2;
  const c = 2 * Math.PI * r;
  const frac = index === null ? 0 : Math.max(0, Math.min(1, index / 10));
  const fsMain = size > 60 ? 22 : 13;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(11,11,11,0.1)" strokeWidth={stroke} />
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
      <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" fill="#0b0b0b" fontSize={fsMain} fontWeight="600" style={{ fontFamily: "var(--font-mono)" }}>
        {index === null ? "—" : index.toFixed(1)}
      </text>
      <text x="50%" y="66%" textAnchor="middle" fill="#717171" fontSize={size > 60 ? 10 : 8} style={{ fontFamily: "var(--font-mono)" }}>
        /10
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
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 transition-[height,transform] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] ${heightClass} md:bottom-auto md:left-auto md:right-4 md:top-4 md:h-auto md:w-[clamp(340px,38vw,420px)] xl:w-[420px] ${
        building
          ? "translate-y-0"
          : "translate-y-full md:translate-y-0 md:translate-x-[calc(100%+32px)]"
      }`}
    >
      <div
        id="building-sheet"
        data-sheet={building ? "open" : "closed"}
        className="pointer-events-auto mx-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-t-card border border-ink/10 bg-white/92 font-ui text-ink shadow-panel backdrop-blur-xl md:mx-0 md:h-auto md:max-h-[calc(100dvh-2rem)] md:max-w-none md:rounded-card"
      >
        <div
          className="mx-auto mb-1 mt-2 h-1.5 w-12 shrink-0 touch-none rounded-full bg-ink/15 md:hidden"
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
            {/* Лаймовый таб уровня: документный чип 2 px, без pill */}
            <div
              className={`shrink-0 px-5 pt-3 ${snap === "min" ? "hidden md:block" : "block"}`}
            >
              <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-signal px-2.5 py-1 font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.14em] text-ink">
                <span className="h-1 w-1 rounded-full bg-ink" aria-hidden />
                Индекс окружения
              </span>
            </div>

            {/* Минимальный вид (мобильный): адрес + кольцо, тап — развернуть */}
            <button
              type="button"
              onClick={() => setSnap("mid")}
              className={`flex shrink-0 items-center gap-3 px-5 pb-2 pt-2 text-left md:hidden ${snap === "min" ? "" : "hidden"}`}
            >
              <span className="line-clamp-2 min-w-0 flex-1 font-display text-base font-bold leading-snug tracking-tight text-ink">
                {building.address ?? "Адрес не указан"}
              </span>
              <Ring index={score} size={44} />
            </button>

            {/* Полный вид: скрыт в минимальном на мобильном, скролл внутри */}
            <div
              className={`min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 md:block md:overflow-y-auto md:pt-3 ${snap === "min" ? "hidden" : ""}`}
            >
              {/* Документная шапка: одна строка над адресом */}
              <div className="mb-2 flex items-center gap-3">
                <span className="shrink-0 font-mono text-[9px] uppercase leading-none tracking-[0.16em] text-ink/60">
                  Карточка объекта
                </span>
                <span className="h-px flex-1 bg-ink/10" aria-hidden />
                <span className="shrink-0 font-mono text-[9px] leading-none text-muted">
                  {compactInfo ? "v2 · config/scoring.json" : "v1 · scoring.json"}
                </span>
              </div>
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="line-clamp-2 break-words font-display text-xl font-bold leading-tight tracking-tight text-ink">
                    {building.address ?? "Адрес не указан"}
                  </h2>
                  {building.year !== null && (
                    <div className="mt-1 font-mono text-[11px] leading-relaxed text-ink/60">
                      Год постройки — {building.year}
                      <span
                        className="ml-1 text-[10px] text-ink/40"
                        title="Источник: ГИС ЖКХ (dom.gosuslugi.ru)"
                      >
                        · ГИС ЖКХ
                      </span>
                    </div>
                  )}
                  <div className="mt-2.5 text-[15px] font-semibold leading-tight text-ink">
                    {verdict?.title}
                  </div>
                  <div className="mt-0.5 text-[13px] leading-snug text-muted">
                    {verdict?.text}
                  </div>
                  {percentileLine && (
                    <div className="mt-1 font-mono text-[10px] leading-snug text-muted">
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
                    className="absolute -right-1 -top-1 rounded-[2px] border border-ink/10 bg-white/80 p-1.5 text-ink/50 transition-colors duration-200 ease-[cubic-bezier(.2,.8,.2,1)] hover:bg-white hover:text-ink"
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
                <ul className="mt-2 divide-y divide-ink/[0.08]">
                  {reasonLines.map((reason) => (
                    <li
                      key={reason.key}
                      className="flex items-start gap-2 py-2 text-[13px] leading-snug text-ink/80"
                    >
                      <span
                        className={`mt-[5px] h-[5px] w-[5px] shrink-0 rounded-[1px] ${
                          reason.tone === "good"
                            ? "bg-ink"
                            : reason.tone === "bad"
                              ? "bg-alarm"
                              : "bg-ink/25"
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
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-[2px] bg-ink px-5 py-3.5 text-[15px] font-semibold text-[#faf4ea] transition-colors duration-200 ease-[cubic-bezier(.2,.8,.2,1)] hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span>Полная информация</span>
                <span aria-hidden className="text-lg leading-none text-signal">
                  →
                </span>
              </button>

              <button
                type="button"
                onClick={() => void share()}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-[2px] border border-ink/15 bg-transparent px-5 py-3 text-sm font-semibold text-ink transition-colors duration-200 ease-[cubic-bezier(.2,.8,.2,1)] hover:bg-ink/[0.04] active:bg-ink/[0.07]"
              >
                <span>Поделиться</span>
              </button>
              {notice === "copied" && (
                <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-[2px] bg-ink px-4 py-2 text-[13px] font-medium text-[#faf4ea] shadow-panel">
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
                className="mt-3 text-center text-[11px] leading-tight text-muted"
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
