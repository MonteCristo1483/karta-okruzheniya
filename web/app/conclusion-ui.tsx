"use client";

import type { ReactNode } from "react";
import type { Conclusion, CompareConclusion } from "./conclusion";
import { methodologyHref } from "./cross-links";

// Светлый экран-заключение для шаринга (/r/?b= и /r/?cmp=). Не тёмный отчёт
// на 3D-карте: тот же смысл и числа, что в терминале, но читаемо на телефоне.
export const CONCLUSION_COLORS = {
  ink: "#111210",
  paper: "#F3F1EC",
  surface: "#FBFAF5",
  acid: "#C2FF00",
  red: "#B42318",
  mute: "#6E6C64",
  soft: "#43423C",
  hair: "rgba(17,18,16,0.14)",
} as const;

const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";
const UI = "var(--font-ui-src, 'Manrope', system-ui, sans-serif)";

const TONE_TEXT: Record<"good" | "warn" | "bad", string> = {
  good: "Сильная сторона",
  warn: "С оговоркой",
  bad: "Ограничение",
};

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
      style={{ borderColor: CONCLUSION_COLORS.hair }}
    >
      <h2
        className="text-[11px] uppercase tracking-[0.14em]"
        style={{ color: CONCLUSION_COLORS.mute, fontFamily: MONO }}
      >
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function ConclusionBody({
  conclusion,
  prefix = "share",
}: {
  conclusion: Conclusion;
  prefix?: string;
}) {
  const { ink, paper, surface, acid, red, mute, soft, hair } = CONCLUSION_COLORS;
  const scoreStyle =
    conclusion.tone === "good"
      ? { background: acid, color: ink }
      : conclusion.tone === "bad"
        ? { background: red, color: paper }
        : conclusion.tone === "mid"
          ? { background: ink, color: paper }
          : { background: "#D8D5CC", color: ink };

  return (
    <div>
      <div
        className="text-[11px] uppercase tracking-[0.12em]"
        style={{ color: mute, fontFamily: MONO }}
      >
        01 · Разбор дома
      </div>
      <h1
        className="mt-2 break-words text-[24px] font-semibold uppercase leading-[1.06] md:text-[32px]"
        style={{ fontFamily: DISPLAY, color: ink }}
      >
        {conclusion.address}
      </h1>
      <p
        data-testid={`${prefix}-meta`}
        className="mt-2 text-[12px] leading-relaxed"
        style={{ color: mute }}
      >
        {conclusion.districtName} · {conclusion.yearLine}
      </p>

      <div
        className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-2"
        data-testid={`${prefix}-score`}
      >
        {conclusion.showScore && conclusion.score !== null ? (
          <>
            <span
              className="inline-block px-3 pb-1 text-[46px] font-semibold leading-[0.85] md:text-[58px]"
              style={{ ...scoreStyle, fontFamily: DISPLAY }}
            >
              {conclusion.score.toFixed(1)}
            </span>
            <span
              className="pb-1 text-[14px] font-semibold"
              style={{ fontFamily: MONO, color: ink }}
            >
              из 10
            </span>
          </>
        ) : (
          <span
            className="inline-block border px-3 py-2 text-[17px] font-semibold leading-tight md:text-[20px]"
            style={{
              borderColor: ink,
              background: "#D8D5CC",
              color: ink,
              fontFamily: DISPLAY,
            }}
          >
            Индекс не считаем: мало данных
          </span>
        )}
      </div>

      <p
        data-testid={`${prefix}-reliability`}
        className="mt-2 max-w-[62ch] text-[11px] leading-relaxed"
        style={{ color: soft, fontFamily: MONO }}
      >
        {conclusion.reliabilityLine}
      </p>
      <p
        data-testid={`${prefix}-verdict`}
        className="mt-2 text-[14px] font-semibold leading-snug"
        style={{ color: ink }}
      >
        {conclusion.verdictTitle}
      </p>
      <p className="mt-1 text-[12px] leading-snug" style={{ color: soft }}>
        {conclusion.verdictText}
        {conclusion.showScore && conclusion.percentile !== null
          ? ` · лучше ${conclusion.percentile}% домов района`
          : ""}
      </p>

      <Section title="Главные минусы" testId={`${prefix}-minuses`}>
        {conclusion.mainMinuses.length > 0 ? (
          <ul className="space-y-2">
            {conclusion.mainMinuses.map((minus) => (
              <li
                key={minus.key}
                className="flex items-start gap-2 text-[14px] leading-snug"
                style={{ color: ink }}
              >
                <span
                  aria-hidden
                  className="shrink-0 font-semibold"
                  style={{ color: red, fontFamily: MONO }}
                >
                  {minus.sign}
                </span>
                <span>{minus.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] leading-snug" style={{ color: soft }}>
            {conclusion.minusesEmptyText}
          </p>
        )}
      </Section>

      <Section
        title="Сильные стороны и ограничения по фактам"
        testId={`${prefix}-strengths`}
      >
        <ul className="space-y-2.5">
          {conclusion.balance.map((row) => {
            const toneColor = row.tone === "bad" ? red : ink;
            const chip =
              row.tone === "good"
                ? { background: acid, color: ink }
                : row.tone === "bad"
                  ? { background: red, color: paper }
                  : { background: ink, color: paper };
            return (
              <li
                key={row.key}
                className="border p-3"
                style={{ borderColor: hair, background: surface }}
              >
                <span
                  className="inline-block border px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em]"
                  style={{ ...chip, borderColor: ink, fontFamily: MONO }}
                >
                  {TONE_TEXT[row.tone]}
                </span>
                <div
                  className="mt-1.5 text-[14px] font-semibold leading-tight"
                  style={{ color: toneColor }}
                >
                  {row.label}
                </div>
                <p
                  className="mt-1 text-[12px] leading-snug"
                  style={{ color: soft }}
                >
                  {row.fact}
                </p>
                <p
                  className="mt-1.5 border-t pt-1.5 text-[11px] leading-snug"
                  style={{ borderColor: hair, color: mute }}
                >
                  Ориентир: {row.norm}
                </p>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Проверить лично" testId={`${prefix}-checks`}>
        <ol className="space-y-2">
          {conclusion.checks.map((check, index) => (
            <li
              key={check.key}
              className="flex items-start gap-2.5 text-[13px] leading-snug"
              style={{ color: ink }}
            >
              <span
                className="shrink-0 text-[11px] font-semibold"
                style={{ color: mute, fontFamily: MONO }}
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{check.text}</span>
            </li>
          ))}
        </ol>
      </Section>

      {conclusion.unknown.length > 0 && (
        <Section title="Что мы не знаем об этом доме" testId={`${prefix}-unknown`}>
          <ul className="space-y-1">
            {conclusion.unknown.map((item) => (
              <li
                key={item.key}
                className="text-[12px] leading-snug"
                style={{ color: soft }}
              >
                {item.text}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {conclusion.whyScore.length > 0 && (
        <details
          data-testid={`${prefix}-why-score`}
          className="mt-5 border p-3"
          style={{ borderColor: hair, background: paper }}
        >
          <summary
            className="cursor-pointer text-[12px] font-semibold leading-snug"
            style={{ fontFamily: MONO, color: ink }}
          >
            Почему такой балл · учтено {conclusion.knownCount} из{" "}
            {conclusion.totalCount}
          </summary>
          <ul className="mt-2">
            {conclusion.whyScore.map((row) => (
              <li
                key={row.key}
                className="border-b py-2 text-[12px] leading-snug last:border-b-0"
                style={{
                  borderColor: hair,
                  color: row.gap ? mute : ink,
                }}
              >
                {row.text}
              </li>
            ))}
          </ul>
          <a
            href={methodologyHref()}
            className="mt-2 inline-block text-[12px] font-semibold underline decoration-dotted underline-offset-4"
            style={{ color: ink }}
          >
            Методика и источники
          </a>
        </details>
      )}
    </div>
  );
}

export function CompareDifferences({
  model,
  prefix = "share",
}: {
  model: CompareConclusion;
  prefix?: string;
}) {
  const { ink, paper, acid } = CONCLUSION_COLORS;
  const listText = (items: string[]) =>
    items.length > 0 ? items.join(", ") : "нет отличий";
  return (
    <section
      data-testid={`${prefix}-differences`}
      aria-label="Чем дома отличаются"
      className="mt-6 border p-4 md:p-6"
      style={{ borderColor: ink, background: ink, color: paper }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em]"
          style={{ background: acid, color: ink, fontFamily: MONO }}
        >
          {model.headline}
        </span>
        <span
          className="text-[11px] tracking-[0.04em]"
          style={{ fontFamily: MONO, color: "#B9B6AD" }}
        >
          {model.a.districtName} vs {model.b.districtName}
        </span>
      </div>
      {model.coverageNote && (
        <p
          data-testid={`${prefix}-coverage`}
          className="mt-3 text-[12px] leading-snug"
          style={{ color: "#EDEAE1", fontFamily: MONO }}
        >
          {model.coverageNote}
          {model.differentCoverage
            ? ` · у дома A известно ${model.aKnownCount}, у дома B — ${model.bKnownCount}`
            : ""}
        </p>
      )}
      <div className="mt-4 space-y-2 text-[14px] leading-snug" style={{ color: "#EDEAE1" }}>
        <p data-testid={`${prefix}-a-stronger`}>
          <b>A сильнее:</b> {listText(model.aStronger)}
        </p>
        <p data-testid={`${prefix}-b-stronger`}>
          <b>B сильнее:</b> {listText(model.bStronger)}
        </p>
        <p data-testid={`${prefix}-same`}>
          <b>Совпадает:</b> {listText(model.same)}
        </p>
        {model.unknown.length > 0 && (
          <p data-testid={`${prefix}-compare-unknown`}>
            <b>Нет данных — не сравниваем:</b> {model.unknown.join(", ")}
          </p>
        )}
      </div>
      <div className="mt-5 border-t pt-4" style={{ borderColor: "#33332F" }}>
        <ul className="space-y-2">
          {model.factors.map((factor) => (
            <li
              key={factor.key}
              className="grid gap-1 border-b pb-2 text-[12px] leading-snug last:border-b-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] md:gap-3"
              style={{ borderColor: "#33332F" }}
            >
              <span className="font-semibold" style={{ color: paper }}>
                {factor.label}
              </span>
              <span style={{ color: factor.aKnown ? "#EDEAE1" : "#B9B6AD", fontFamily: UI }}>
                A: {factor.aText}
              </span>
              <span style={{ color: factor.bKnown ? "#EDEAE1" : "#B9B6AD", fontFamily: UI }}>
                B: {factor.bText}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p
        className="mt-3 text-[11px] leading-relaxed tracking-[0.04em]"
        style={{ fontFamily: MONO, color: "#B9B6AD" }}
      >
        Сравнение по факторам в человеческих формулировках · веса из
        config/scoring.json
      </p>
    </section>
  );
}
