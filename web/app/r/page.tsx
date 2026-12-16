"use client";

import { useEffect, useMemo, useState } from "react";
import { BASE_PATH } from "../asset-base";
import { buildCompareConclusion, buildConclusion } from "../conclusion";
import {
  CONCLUSION_COLORS,
  CompareDifferences,
  ConclusionBody,
} from "../conclusion-ui";
import {
  BuildingLoadError,
  loadBuildingDossier,
} from "../check/data-loader";
import type { BuildingDossier } from "../check/data-loader";
import { parseCompareParam, parseHouseId } from "../check/terminal-helpers";
import { methodologyHref, mapHrefForBuilding, terminalHrefForBuilding } from "../cross-links";
import { shareUrlForBuilding, shareUrlForCompare } from "../share";
import { ShareFeedback, useShareAction } from "../share-ui";
import { ENVIRONMENT_INDEX_TERM, DISCLAIMER_TEXT } from "../check/terminology";

// Экран-заключение для шаринга /r/?b=<id> (и ?id=) и /r/?cmp=<A>,<B>.
// Это не редирект на 3D-карту: получатель видит светлый читаемый разбор
// с теми же числами и формулировками, что автор в терминале.
type LoadState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "issue"; title: string; text: string }
  | { kind: "single"; dossier: BuildingDossier }
  | { kind: "compare"; a: BuildingDossier; b: BuildingDossier };

const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";
const UI = "var(--font-ui-src, 'Manrope', system-ui, sans-serif)";

function issueFor(err: unknown, id: number): { title: string; text: string } {
  if (err instanceof BuildingLoadError) {
    if (err.kind === "non-residential") {
      return {
        title: "Нежилое здание",
        text: "Индекс окружения и разбор считаются только для жилых домов. Найдите жилой дом по адресу.",
      };
    }
    return {
      title: "Дом не найден",
      text: `Дом ${id} не найден в открытых данных. Проверьте ссылку — возможно, она устарела.`,
    };
  }
  return {
    title: "Не удалось загрузить разбор",
    text:
      err instanceof Error
        ? err.message
        : "Проверьте соединение и попробуйте открыть ссылку ещё раз.",
  };
}

export default function SharePage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const { result: shareResult, share: shareAction } = useShareAction();

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const pair = parseCompareParam(params);
    const raw = (params.get("b") ?? params.get("id") ?? "").trim();

    if (pair) {
      const [aId, bId] = pair;
      type Loaded =
        | { ok: true; dossier: BuildingDossier }
        | { ok: false; err: unknown; id: number };
      const load = (id: number): Promise<Loaded> =>
        loadBuildingDossier(id).then(
          (dossier) => ({ ok: true as const, dossier }),
          (err: unknown) => ({ ok: false as const, err, id }),
        );
      Promise.all([load(aId), load(bId)]).then(([a, b]) => {
        if (cancelled) return;
        if (!a.ok) {
          setState({ kind: "issue", ...issueFor(a.err, a.id) });
          return;
        }
        if (!b.ok) {
          setState({ kind: "issue", ...issueFor(b.err, b.id) });
          return;
        }
        setState({ kind: "compare", a: a.dossier, b: b.dossier });
      });
      return () => {
        cancelled = true;
      };
    }

    if (!raw) {
      setState({ kind: "missing" });
      return;
    }
    const id = parseHouseId(raw);
    if (id === null) {
      setState({ kind: "missing" });
      return;
    }
    loadBuildingDossier(id)
      .then((dossier) => {
        if (!cancelled) setState({ kind: "single", dossier });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({ kind: "issue", ...issueFor(err, id) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const singleConclusion = useMemo(
    () => (state.kind === "single" ? buildConclusion(state.dossier) : null),
    [state],
  );
  const compareConclusion = useMemo(
    () =>
      state.kind === "compare"
        ? buildCompareConclusion(state.a, state.b)
        : null,
    [state],
  );

  const palette = CONCLUSION_COLORS;

  return (
    <main
      className="min-h-dvh px-4 py-6 md:px-8 md:py-10"
      style={{
        backgroundColor: palette.paper,
        backgroundImage:
          "radial-gradient(rgba(17,18,16,0.06) 0.7px, transparent 0.7px)",
        backgroundSize: "22px 22px",
        color: palette.ink,
        fontFamily: UI,
      }}
    >
      <div className="mx-auto max-w-[920px]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: palette.ink }}>
          <a
            href={`${BASE_PATH}/`}
            className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.02em]"
            style={{ fontFamily: DISPLAY, color: palette.ink }}
          >
            <span
              className="inline-block size-4 rounded-full border-[5px]"
              style={{ borderColor: "#6a9d76" }}
            />
            Карта окружения
          </a>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]" style={{ fontFamily: MONO }}>
            <a href={methodologyHref()} style={{ color: palette.soft }}>
              Методика
            </a>
            <a href={mapHrefForBuilding(null)} style={{ color: palette.soft }}>
              3D-карта
            </a>
          </nav>
        </header>

        <div
          data-testid="share-recipient-banner"
          className="mt-4 border p-3 text-[12px] leading-relaxed md:p-4"
          style={{ borderColor: palette.ink, background: palette.surface, color: palette.soft }}
        >
          Вам прислали разбор дома. Проверьте сами: данные открытые, часть из
          них неполная.{" "}
          <a
            href={methodologyHref()}
            className="font-semibold underline decoration-dotted underline-offset-4"
            style={{ color: palette.ink }}
          >
            Методика и источники
          </a>
        </div>

        {state.kind === "loading" && (
          <p
            className="mt-8 text-[13px]"
            style={{ color: palette.mute, fontFamily: MONO }}
            role="status"
          >
            Загружаем разбор дома…
          </p>
        )}

        {state.kind === "missing" && (
          <section data-testid="share-missing" className="mt-8 text-center">
            <h1
              className="text-[20px] font-bold uppercase md:text-[26px]"
              style={{ fontFamily: DISPLAY }}
            >
              Ссылка неполная
            </h1>
            <p className="mt-2 text-[14px] leading-snug" style={{ color: palette.soft }}>
              В ней нет номера дома. Найдите дом по адресу или откройте карту.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <a
                href={`${BASE_PATH}/`}
                className="rounded-xl px-5 py-3 text-[13px] font-bold text-white"
                style={{ background: "#059669" }}
              >
                Найти дом по адресу
              </a>
              <a
                href={mapHrefForBuilding(null)}
                className="rounded-xl border px-5 py-3 text-[13px] font-bold"
                style={{ borderColor: palette.ink, color: palette.ink }}
              >
                Открыть карту
              </a>
            </div>
          </section>
        )}

        {state.kind === "issue" && (
          <section
            data-testid="share-issue"
            role="status"
            className="mt-8 border p-5 md:p-6"
            style={{ borderColor: palette.ink, background: palette.surface }}
          >
            <div
              className="text-[11px] uppercase tracking-[0.12em]"
              style={{ color: palette.mute, fontFamily: MONO }}
            >
              Разбор недоступен
            </div>
            <h1
              className="mt-2 text-[20px] font-semibold uppercase leading-tight md:text-[26px]"
              style={{ fontFamily: DISPLAY }}
            >
              {state.title}
            </h1>
            <p className="mt-2 text-[13px] leading-snug" style={{ color: palette.soft }}>
              {state.text}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a
                href={`${BASE_PATH}/`}
                className="border px-4 py-2.5 text-[12px] font-semibold"
                style={{ borderColor: palette.ink, fontFamily: MONO }}
              >
                Найти дом по адресу
              </a>
              <a
                href={mapHrefForBuilding(null)}
                className="border px-4 py-2.5 text-[12px] font-semibold"
                style={{ borderColor: palette.ink, fontFamily: MONO }}
              >
                Открыть карту
              </a>
            </div>
          </section>
        )}

        {state.kind === "single" && singleConclusion && (
          <article
            data-testid="share-conclusion"
            className="mt-5 border p-5 md:p-8"
            style={{ borderColor: palette.ink, background: palette.surface }}
          >
            <ConclusionBody conclusion={singleConclusion} prefix="share" />
            <div
              data-testid="share-actions"
              className="mt-6 flex flex-wrap items-center gap-3 border-t pt-5"
              style={{ borderColor: palette.ink }}
            >
              <a
                href={mapHrefForBuilding(singleConclusion.id)}
                data-testid="share-open-map"
                className="px-4 py-3 text-[12px] font-semibold"
                style={{ background: palette.ink, color: palette.acid, fontFamily: MONO }}
              >
                Открыть на карте
              </a>
              <a
                href={terminalHrefForBuilding(singleConclusion.id)}
                data-testid="share-open-terminal"
                className="border px-4 py-3 text-[12px] font-semibold"
                style={{ borderColor: palette.ink, fontFamily: MONO }}
              >
                Разбор и сравнение
              </a>
              <button
                type="button"
                data-testid="share-conclusion-share"
                onClick={() =>
                  void shareAction({
                    url: shareUrlForBuilding(singleConclusion.id),
                    title: `${singleConclusion.address} — Карта окружения`,
                    text:
                      singleConclusion.showScore && singleConclusion.score !== null
                        ? `${ENVIRONMENT_INDEX_TERM} ${singleConclusion.score.toFixed(1)}/10`
                        : "Индекс не считаем: мало данных",
                  })
                }
                className="border px-4 py-3 text-[12px] font-semibold tracking-[0.04em]"
                style={{ borderColor: palette.ink, fontFamily: MONO }}
              >
                Поделиться
              </button>
              <a
                href={methodologyHref()}
                className="underline decoration-dotted underline-offset-4 text-[12px] font-semibold"
                style={{ color: palette.ink }}
              >
                Почему такой балл — методика
              </a>
            </div>
            <ShareFeedback result={shareResult} testId="share-conclusion-share-feedback" />
            <p className="mt-4 text-[11px] leading-relaxed" style={{ color: palette.soft }}>
              {DISCLAIMER_TEXT}
            </p>
            <p className="mt-3 text-[11px] leading-relaxed" style={{ color: palette.mute }}>
              Данные: OSM · data.mos.ru · ГИС ЖКХ ·{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted underline-offset-2"
              >
                © OpenStreetMap contributors
              </a>
            </p>
          </article>
        )}

        {state.kind === "compare" && compareConclusion && (
          <article data-testid="share-compare" className="mt-5">
            <h1
              className="text-[24px] font-semibold uppercase leading-tight md:text-[32px]"
              style={{ fontFamily: DISPLAY }}
            >
              Чем дома отличаются
            </h1>
            <p className="mt-2 text-[12px]" style={{ color: palette.soft }}>
              {compareConclusion.headline}. Сравниваем по фактам и человеческим
              причинам, без общего победителя и дельт.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {(
                [
                  ["A", compareConclusion.a, "share-a"],
                  ["B", compareConclusion.b, "share-b"],
                ] as const
              ).map(([slot, conclusion, prefix]) => (
                <div
                  key={slot}
                  data-testid={`share-compare-${slot.toLowerCase()}`}
                  className="border p-4 md:p-5"
                  style={{ borderColor: palette.ink, background: palette.surface }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: palette.mute, fontFamily: MONO }}
                    >
                      Дом {slot}
                    </span>
                    <a
                      href={mapHrefForBuilding(conclusion.id)}
                      className="text-[11px] font-semibold underline decoration-dotted underline-offset-2"
                      style={{ color: palette.soft, fontFamily: MONO }}
                    >
                      На карте ↗
                    </a>
                  </div>
                  <div className="mt-2">
                    <ConclusionBody conclusion={conclusion} prefix={prefix} />
                  </div>
                </div>
              ))}
            </div>
            <CompareDifferences model={compareConclusion} prefix="share" />
            <div
              data-testid="share-actions"
              className="mt-6 flex flex-wrap items-center gap-3 border-t pt-5"
              style={{ borderColor: palette.ink }}
            >
              <a
                href={`${BASE_PATH}/?cmp=${compareConclusion.a.id},${compareConclusion.b.id}`}
                data-testid="share-open-terminal"
                className="px-4 py-3 text-[12px] font-semibold"
                style={{ background: palette.ink, color: palette.acid, fontFamily: MONO }}
              >
                Открыть в разборе
              </a>
              <button
                type="button"
                data-testid="share-compare-share"
                onClick={() =>
                  void shareAction({
                    url: shareUrlForCompare(
                      compareConclusion.a.id,
                      compareConclusion.b.id,
                    ),
                    title: `Сравнение домов: ${compareConclusion.a.address} и ${compareConclusion.b.address}`,
                    text: `Чем дома отличаются: ${compareConclusion.a.address} и ${compareConclusion.b.address}`,
                  })
                }
                className="border px-4 py-3 text-[12px] font-semibold tracking-[0.04em]"
                style={{ borderColor: palette.ink, fontFamily: MONO }}
              >
                Поделиться
              </button>
              <a
                href={methodologyHref()}
                className="underline decoration-dotted underline-offset-4 text-[12px] font-semibold"
                style={{ color: palette.ink }}
              >
                Методика и источники
              </a>
            </div>
            <ShareFeedback result={shareResult} testId="share-compare-share-feedback" />
            <p className="mt-4 text-[11px] leading-relaxed" style={{ color: palette.soft }}>
              {DISCLAIMER_TEXT}
            </p>
            <p className="mt-3 text-[11px] leading-relaxed" style={{ color: palette.mute }}>
              Данные: OSM · data.mos.ru · ГИС ЖКХ ·{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted underline-offset-2"
              >
                © OpenStreetMap contributors
              </a>
            </p>
          </article>
        )}
      </div>
    </main>
  );
}
