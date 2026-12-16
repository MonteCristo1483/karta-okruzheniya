import type { CSSProperties, ReactNode } from "react";
import methodology from "../../config/methodology.json";
import { DISCLAIMER_TEXT, ENVIRONMENT_INDEX_TERM } from "../check/terminology";
import { mapHrefForBuilding } from "../cross-links";
import {
  FORMULA_TEXT,
  METHODOLOGY_FACTORS,
  METHODOLOGY_INTRO,
  METHODOLOGY_SOURCES,
  METHODOLOGY_STATUS_LABEL,
  NO_DATA_RULE,
  NORM_VS_HEURISTIC,
  NOT_INCLUDED,
  factorSignLabel,
  factorWeight,
} from "../methodology-content";

// Пользовательская страница «Методика и источники»: объясняющий слой,
// формула и числа не меняются (они в config/scoring.json). Тёмный режим
// чтения — как у инженерного отчёта, чтобы ссылка из отчёта не мигала темой.
const BG = "#050505";
const INK = "#F5F5F5";
const MUTED = "#8A8A8A";
const LIME = "#C0FE04";
const PAPER = "#faf4ea";
const HAIRLINE = "#242424";
const MONO = "var(--font-mono-src, 'IBM Plex Mono', ui-monospace, monospace)";
const DISPLAY = "var(--font-display-src, 'Unbounded', system-ui, sans-serif)";

const BASIS_LABEL: Record<string, string> = {
  norm: "норматив",
  heuristic: "эвристика",
  mixed: "норматив + эвристика",
};

const sectionStyle: CSSProperties = { borderColor: HAIRLINE };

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

export const metadata = {
  title: "Методика и источники — Индекс окружения",
  description:
    "Как считается «Индекс окружения»: 7 факторов, веса, источники, лицензии и честный статус — авторская эвристика, не международный стандарт.",
};

export default function MethodologyPage() {
  return (
    <main
      data-testid="methodology-page"
      className="min-h-dvh"
      style={{ backgroundColor: BG, color: INK }}
    >
      <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10 md:py-12">
        <header className="border-b pb-6" style={sectionStyle}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <a
              href={mapHrefForBuilding(null)}
              className="text-[11px] uppercase tracking-[0.16em] underline decoration-dotted underline-offset-4"
              style={{ color: MUTED, fontFamily: MONO }}
            >
              ← К карте
            </a>
            <span
              className="rounded-[2px] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
              style={{ backgroundColor: LIME, color: BG, fontFamily: MONO }}
            >
              {METHODOLOGY_STATUS_LABEL}
            </span>
          </div>
          <h1
            className="mt-4 text-3xl leading-tight md:text-4xl"
            style={{ fontFamily: DISPLAY, color: INK }}
          >
            Методика и источники
          </h1>
          <p
            data-testid="methodology-meta"
            className="mt-3 text-[12px] leading-relaxed"
            style={{ color: MUTED, fontFamily: MONO }}
          >
            {methodology.name} · методика {methodology.version} ·{" "}
            {methodology.date} · {methodology.status}
          </p>
          <p className="mt-4 max-w-3xl text-[15px] leading-relaxed" style={{ color: PAPER }}>
            {METHODOLOGY_INTRO}
          </p>
          <p
            data-testid="methodology-disclaimer"
            className="mt-3 max-w-3xl text-[12px] leading-relaxed"
            style={{ color: MUTED }}
          >
            {DISCLAIMER_TEXT} {methodology.disclaimer}
          </p>
        </header>

        <section className="mt-7 border-b pb-6" style={sectionStyle}>
          <SectionLabel>Как считается</SectionLabel>
          <p
            data-testid="methodology-formula"
            className="mt-2 max-w-3xl text-[13px] leading-relaxed"
            style={{ color: PAPER, fontFamily: MONO }}
          >
            {FORMULA_TEXT}
          </p>
          <ul className="mt-3 space-y-2">
            {NORM_VS_HEURISTIC.map((line) => (
              <li
                key={line}
                className="flex items-start gap-2 text-[13px] leading-snug"
                style={{ color: INK }}
              >
                <span aria-hidden style={{ color: LIME }}>
                  —
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-7 border-b pb-6" style={sectionStyle}>
          <SectionLabel>7 факторов {methodology.version}</SectionLabel>
          <p className="mt-2 text-[12px]" style={{ color: MUTED }}>
            Таблица собирается из config/scoring.json (веса, знаки и порядок) —
            вручную числа не дублируются.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table
              data-testid="methodology-factors"
              className="w-full min-w-[760px] border-collapse text-left text-[12px] leading-snug"
            >
              <thead>
                <tr style={{ color: MUTED, fontFamily: MONO }}>
                  <th className="border-b py-2 pr-3 font-medium" style={sectionStyle}>
                    Фактор
                  </th>
                  <th className="border-b py-2 pr-3 font-medium" style={sectionStyle}>
                    Вес
                  </th>
                  <th className="border-b py-2 pr-3 font-medium" style={sectionStyle}>
                    Что измеряется
                  </th>
                  <th className="border-b py-2 pr-3 font-medium" style={sectionStyle}>
                    Данные и источник
                  </th>
                  <th className="border-b py-2 font-medium" style={sectionStyle}>
                    Норматив или эвристика
                  </th>
                </tr>
              </thead>
              <tbody>
                {METHODOLOGY_FACTORS.map((factor) => (
                  <tr
                    key={factor.key}
                    data-testid={`methodology-factor-${factor.key}`}
                    style={{ color: INK, verticalAlign: "top" }}
                  >
                    <td className="border-b py-3 pr-3" style={sectionStyle}>
                      <div className="font-semibold">{factor.label}</div>
                      <div className="mt-0.5 text-[11px]" style={{ color: MUTED }}>
                        {factorSignLabel(factor.key)}
                      </div>
                    </td>
                    <td
                      className="border-b py-3 pr-3"
                      style={{ ...sectionStyle, color: PAPER, fontFamily: MONO }}
                    >
                      {factorWeight(factor.key)}
                    </td>
                    <td className="border-b py-3 pr-3" style={sectionStyle}>
                      {factor.measured}
                    </td>
                    <td
                      className="border-b py-3 pr-3"
                      style={{ ...sectionStyle, color: MUTED }}
                    >
                      {factor.source}
                    </td>
                    <td className="border-b py-3" style={sectionStyle}>
                      <div
                        className="mb-1 inline-block border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]"
                        style={{
                          borderColor: HAIRLINE,
                          color: factor.basisKind === "heuristic" ? MUTED : LIME,
                          fontFamily: MONO,
                        }}
                      >
                        {BASIS_LABEL[factor.basisKind]}
                      </div>
                      <div>{factor.basisText}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-7 border-b pb-6" style={sectionStyle}>
          <SectionLabel>Правило «нет данных»</SectionLabel>
          <p
            data-testid="methodology-no-data"
            className="mt-2 max-w-3xl text-[13px] leading-relaxed"
            style={{ color: PAPER }}
          >
            {NO_DATA_RULE}
          </p>
        </section>

        <section className="mt-7 border-b pb-6" style={sectionStyle}>
          <SectionLabel>Что не входит в балл</SectionLabel>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {NOT_INCLUDED.map((item) => (
              <div
                key={item.title}
                className="border p-3"
                style={sectionStyle}
              >
                <div className="text-[13px] font-semibold" style={{ color: INK }}>
                  {item.title}
                </div>
                <p className="mt-1 text-[12px] leading-snug" style={{ color: MUTED }}>
                  {item.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-7 border-b pb-6" style={sectionStyle}>
          <SectionLabel>Источники и лицензии</SectionLabel>
          <ul className="mt-3 space-y-3">
            {METHODOLOGY_SOURCES.map((source) => (
              <li
                key={source.name}
                data-testid="methodology-source"
                className="border p-3"
                style={sectionStyle}
              >
                <div className="text-[13px] font-semibold" style={{ color: INK }}>
                  {source.name}
                </div>
                <p className="mt-1 text-[12px] leading-snug" style={{ color: PAPER }}>
                  {source.use}
                </p>
                <p className="mt-1 text-[11px] leading-snug" style={{ color: MUTED }}>
                  {source.license}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] leading-relaxed" style={{ color: MUTED }}>
            {ENVIRONMENT_INDEX_TERM} · методика {methodology.version} ·{" "}
            {methodology.date} ·{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="methodology-osm-attribution"
              className="underline decoration-dotted underline-offset-4"
              style={{ color: MUTED }}
            >
              © OpenStreetMap contributors
            </a>
          </p>
          <a
            href={mapHrefForBuilding(null)}
            className="text-[12px] font-semibold underline decoration-dotted underline-offset-4"
            style={{ color: LIME }}
          >
            Открыть карту →
          </a>
        </footer>
      </div>
    </main>
  );
}
