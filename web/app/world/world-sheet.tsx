"use client";

import { DISCLAIMER_TEXT } from "../check/terminology";
import type { WorldBuildingInfo } from "./world-map";
import { worldReportHref } from "./world-conclusion";
import type { WorldIssue, WorldSheetDetail } from "./world-conclusion";

const BALANCE_TONE_LABEL: Record<"good" | "warn" | "bad", string> = {
  good: "Сильная сторона",
  warn: "С оговоркой",
  bad: "Ограничение",
};

type WorldSheetProps = {
  building: WorldBuildingInfo;
  detail: WorldSheetDetail;
  onClose: () => void;
  onRetry: () => void;
};

function SheetLoading() {
  return (
    <div
      className="world-sheet-loading"
      data-testid="world-sheet-loading"
      role="status"
      aria-live="polite"
    >
      <p className="world-sheet-loading-text">Загружаем разбор дома…</p>
      <div className="world-sheet-skeleton" aria-hidden>
        <span className="world-sheet-skeleton-num" />
        <span className="world-sheet-skeleton-line" />
        <span className="world-sheet-skeleton-line world-sheet-skeleton-line--short" />
      </div>
    </div>
  );
}

function SheetIssue({
  issue,
  onRetry,
}: {
  issue: WorldIssue;
  onRetry: () => void;
}) {
  return (
    <div
      className="world-sheet-issue"
      data-testid="world-sheet-issue"
      data-kind={issue.kind}
      role="status"
    >
      <p className="world-sheet-issue-eyebrow">РАЗБОР НЕДОСТУПЕН</p>
      <p className="world-sheet-issue-title">{issue.title}</p>
      <p className="world-sheet-issue-text">{issue.text}</p>
      {issue.retry ? (
        <button
          type="button"
          className="world-sheet-retry"
          data-testid="world-sheet-retry"
          onClick={onRetry}
        >
          Повторить
        </button>
      ) : null}
    </div>
  );
}

function SheetConclusion({ detail }: { detail: Extract<WorldSheetDetail, { kind: "ready" }> }) {
  const conclusion = detail.conclusion;
  const showScore = conclusion.showScore && conclusion.score !== null;

  return (
    <div className="world-sheet-report" data-testid="world-sheet-report">
      <div className="world-sheet-score-block">
        <p className="world-sheet-score-term">Индекс окружения</p>
        <div className="world-sheet-score" data-testid="world-sheet-score">
          {showScore ? (
            <>
              <span className="world-sheet-score-num">
                {conclusion.score!.toFixed(1)}
              </span>
              <span className="world-sheet-score-unit">из 10</span>
            </>
          ) : (
            <span className="world-sheet-score-low">
              Индекс не считаем: мало данных
            </span>
          )}
        </div>
      </div>

      <p
        className="world-sheet-reliability"
        data-testid="world-sheet-reliability"
      >
        {conclusion.reliabilityLine}
      </p>

      <div className="world-sheet-verdict" data-testid="world-sheet-verdict">
        <p className="world-sheet-verdict-title">{conclusion.verdictTitle}</p>
        <p className="world-sheet-verdict-text">
          {conclusion.verdictText}
          {showScore && conclusion.percentile !== null
            ? ` · лучше ${conclusion.percentile}% домов района`
            : ""}
        </p>
      </div>

      <a
        className="world-sheet-full-report"
        data-testid="world-sheet-full-report"
        href={worldReportHref(conclusion.id)}
      >
        Полный разбор ↗
      </a>

      <section
        className="world-sheet-section"
        aria-label="Главные минусы"
        data-testid="world-sheet-minuses"
      >
        <h3 className="world-sheet-section-title">Главные минусы</h3>
        {conclusion.mainMinuses.length > 0 ? (
          <ul className="world-sheet-list">
            {conclusion.mainMinuses.map((minus) => (
              <li key={minus.key} className="world-sheet-list-item">
                <span className="world-sheet-minus-sign" aria-hidden>
                  {minus.sign}
                </span>
                <span>{minus.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="world-sheet-section-empty">
            {conclusion.minusesEmptyText}
          </p>
        )}
      </section>

      {conclusion.balance.length > 0 ? (
        <section
          className="world-sheet-section"
          aria-label="Сильные стороны и ограничения"
          data-testid="world-sheet-balance"
        >
          <h3 className="world-sheet-section-title">
            Сильные стороны и ограничения
          </h3>
          <ul className="world-sheet-balance-list">
            {conclusion.balance.map((row) => (
              <li key={row.key} className="world-sheet-balance-item">
                <div className="world-sheet-balance-head">
                  <span
                    className={`world-sheet-tone world-sheet-tone--${row.tone}`}
                  >
                    {BALANCE_TONE_LABEL[row.tone]}
                  </span>
                  <span className="world-sheet-balance-label">
                    {row.label}
                  </span>
                </div>
                <p className="world-sheet-balance-fact">{row.fact}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        className="world-sheet-section"
        aria-label="Проверить лично"
        data-testid="world-sheet-checks"
      >
        <h3 className="world-sheet-section-title">Проверить лично</h3>
        <ol className="world-sheet-list">
          {conclusion.checks.map((check, index) => (
            <li key={check.key} className="world-sheet-list-item">
              <span className="world-sheet-check-index" aria-hidden>
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{check.text}</span>
            </li>
          ))}
        </ol>
      </section>

      {conclusion.unknown.length > 0 ? (
        <section
          className="world-sheet-section"
          aria-label="Что мы не знаем об этом доме"
          data-testid="world-sheet-unknown"
        >
          <h3 className="world-sheet-section-title">
            Что мы не знаем об этом доме
          </h3>
          <ul className="world-sheet-unknown-list">
            {conclusion.unknown.map((item) => (
              <li key={item.key} className="world-sheet-unknown-item">
                {item.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {conclusion.whyScore.length > 0 ? (
        <details
          className="world-sheet-why"
          data-testid="world-sheet-why"
        >
          <summary className="world-sheet-why-summary">
            Почему такой балл · учтено {conclusion.knownCount} из{" "}
            {conclusion.totalCount}
          </summary>
          <ul className="world-sheet-why-list">
            {conclusion.whyScore.map((row) => (
              <li
                key={row.key}
                className={
                  row.gap
                    ? "world-sheet-why-item world-sheet-why-item--gap"
                    : "world-sheet-why-item"
                }
              >
                {row.text}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export default function WorldSheet({
  building,
  detail,
  onClose,
  onRetry,
}: WorldSheetProps) {
  const conclusion =
    detail.kind === "ready" ? detail.conclusion : null;
  const address = building.address ?? conclusion?.address ?? null;

  return (
    <section
      className="world-sheet"
      role="dialog"
      aria-modal="false"
      aria-labelledby="world-sheet-title"
      data-testid="world-sheet"
    >
      <div className="world-sheet-handle" aria-hidden />
      <p className="world-sheet-eyebrow">РАЗБОР ДОМА // M1 · V2</p>
      <div className="world-sheet-head">
        <h2 id="world-sheet-title" className="world-sheet-title">
          Разбор дома
        </h2>
        <button
          type="button"
          className="world-sheet-close"
          data-testid="world-sheet-close"
          onClick={onClose}
        >
          Назад в мир
        </button>
      </div>
      {address ? (
        <p className="world-sheet-address" data-testid="world-sheet-address">
          {address}
        </p>
      ) : null}
      <p className="world-sheet-meta">
        {building.id !== null
          ? `ID дома: ${building.id}`
          : "ID дома в тайлах не указан"}
      </p>

      {detail.kind === "loading" ? <SheetLoading /> : null}
      {detail.kind === "issue" ? (
        <SheetIssue issue={detail.issue} onRetry={onRetry} />
      ) : null}
      {detail.kind === "ready" ? <SheetConclusion detail={detail} /> : null}

      <p
        className="world-sheet-source"
        data-testid="world-sheet-source"
      >
        ДАННЫЕ // © OpenStreetMap contributors
      </p>
      <p className="world-sheet-disclaimer">{DISCLAIMER_TEXT}</p>
    </section>
  );
}
