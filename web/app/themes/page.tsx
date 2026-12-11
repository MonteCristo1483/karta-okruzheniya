"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";

// Превью светлых палитр карты (?theme=sand|day). Страница живёт отдельно от
// продукта: из карты на неё не ведёт ни одна ссылка. Карта внутри iframe —
// тот же продукт с параметром палитры, без второй реализации слоёв.
const BASE_PATH = "/karta-okruzheniya";
const BUILDING_ID = "28121119";

type PaletteKey = "sand" | "day" | "light";

type Variant = {
  key: PaletteKey;
  tab: string;
  name: string;
  // Локальный override фона страницы: чтобы подложка не спорила с картой.
  bg: [top: string, mid: string, bottom: string];
  note: string;
};

const VARIANTS: Variant[] = [
  {
    key: "sand",
    tab: "A",
    name: "Вечерняя диорама",
    bg: ["#faf4ea", "#f3ebdd", "#ebe2d2"],
    note: "Тёплая песочная бумага, светло-тёплые крыши и мягкая зелень. Дома читаются как макет диорамы в закатном свете.",
  },
  {
    key: "day",
    tab: "B",
    name: "Дневная пастель",
    bg: ["#faf8f3", "#f5f2ea", "#efece3"],
    note: "Прохладная светлая подложка, почти белые крыши, пастельные парки и вода. Самый спокойный и нейтральный вариант.",
  },
  {
    key: "light",
    tab: "C",
    name: "Холодная бумага",
    bg: ["#f7f2e8", "#f1ece1", "#e8e1d4"],
    note: "Текущая светлая палитра: холодная бумажная земля, серо-зелёные дома и белые дороги. Включается параметром ?theme=light.",
  },
];

const themePrefix = (key: PaletteKey) => `theme=${key}&`;
const mapUrl = (key: PaletteKey) =>
  `${BASE_PATH}/map/?${themePrefix(key)}building=${BUILDING_ID}`;
const productHref = () => "/";
const reportHref = (key: PaletteKey) =>
  `${BASE_PATH}/map/?${themePrefix(key)}building=${BUILDING_ID}&view=report`;

export default function ThemesPage() {
  const [active, setActive] = useState<PaletteKey>("sand");
  const variant = VARIANTS.find((v) => v.key === active) ?? VARIANTS[0];
  const pageStyle = {
    "--bg-top": variant.bg[0],
    "--bg-mid": variant.bg[1],
    "--bg-bottom": variant.bg[2],
  } as CSSProperties;

  return (
    <main
      className="map-gradient flex min-h-dvh flex-col items-center px-4 py-6 sm:px-6 sm:py-10"
      style={pageStyle}
    >
      <div className="flex w-full max-w-5xl flex-col gap-4">
        <header className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-600">
            <span className="inline-block size-4 rounded-full border-[5px] border-[#6a9d76]" />
            Карта окружения
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Варианты карты
          </h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Три светлые палитры подложки и домов. Продукт по умолчанию —
            «Вечерняя диорама» (sand); остальные варианты включаются параметром{" "}
            <code className="font-mono text-xs">?theme=</code>.
          </p>
        </header>

        <div
          role="tablist"
          aria-label="Палитры карты"
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-white/60 p-1.5 shadow-sm sm:gap-2"
        >
          {VARIANTS.map((v) => {
            const selected = v.key === active;
            return (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(v.key)}
                className={`rounded-lg px-2 py-2 text-center text-[11px] font-bold transition-colors sm:text-sm ${
                  selected
                    ? "bg-slate-900 text-white shadow"
                    : "text-slate-700 hover:bg-white/80"
                }`}
              >
                <span className="mr-1 font-mono opacity-70">{v.tab}</span>
                {v.name}
              </button>
            );
          })}
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-900/15 bg-white/40 shadow-lg">
          <iframe
            key={variant.key}
            src={mapUrl(variant.key)}
            title={`Карта: ${variant.name}`}
            className="block h-[62dvh] min-h-[360px] w-full border-0"
          />
        </div>

        <section className="rounded-2xl bg-white/60 px-4 py-3 text-sm text-slate-700 shadow-sm">
          <p className="font-bold text-slate-900">
            {variant.tab} · {variant.name}
          </p>
          <p className="mt-1">{variant.note}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={reportHref(variant.key)}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-600"
            >
              Открыть отчёт с этой темой
            </Link>
            <Link
              href={productHref()}
              className="rounded-xl border border-slate-900/15 bg-white/80 px-4 py-2 text-sm font-bold text-slate-800 transition-colors hover:bg-white"
            >
              Вернуться в продукт
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
