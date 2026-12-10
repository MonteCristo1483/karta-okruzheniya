"use client";

import { useEffect, useRef, useState } from "react";

export type LayerKey =
  | "schools"
  | "kindergartens"
  | "parks"
  | "metro"
  | "shops"
  | "redzones";

export type Visibility = Record<LayerKey, boolean>;

export const DEFAULT_VISIBILITY: Visibility = {
  schools: true,
  kindergartens: true,
  parks: true,
  metro: true,
  shops: false,
  redzones: true,
};

export type LayerCategoryKey = "infra" | "env";

export type LayerCategory = {
  key: LayerCategoryKey;
  label: string;
  // Порядок важен: так пункты идут в ленте и в подписи состава.
  layers: LayerKey[];
};

export const LAYER_CATEGORIES: LayerCategory[] = [
  {
    key: "infra",
    label: "Инфраструктура",
    layers: ["metro", "schools", "kindergartens", "shops"],
  },
  {
    key: "env",
    label: "Среда и риски",
    layers: ["parks", "redzones"],
  },
];

type IsoStatus = "idle" | "loading" | "ready" | "none";

type CassetteItem = { id: string; label: string };

const CATEGORY_ITEMS: CassetteItem[] = LAYER_CATEGORIES.map((c) => ({
  id: c.key,
  label: c.label,
}));

const ISO_ITEMS: CassetteItem[] = [
  { id: "5", label: "5 мин" },
  { id: "10", label: "10 мин" },
  { id: "15", label: "15 мин" },
];

function pluralLayers(n: number): string {
  return n >= 2 && n <= 4 ? "слоя" : "слоёв";
}

function categoryState(layers: LayerKey[], visibility: Visibility): string {
  const total = layers.length;
  const on = layers.filter((key) => visibility[key]).length;
  if (on === 0) return `${total} ${pluralLayers(total)} · выключено`;
  if (on === total) return `${total} ${pluralLayers(total)} · включено`;
  return `${on} из ${total} · включить ещё`;
}

function isoStateText(
  contour: number | null,
  hasSelection: boolean,
  status: IsoStatus,
): string {
  if (!hasSelection) return "выберите дом на карте";
  if (contour === null) return "зона пешком не выбрана";
  if (status === "loading") return "считаем зону…";
  if (status === "none") return "для этого дома зона не рассчитана";
  return `зона ${contour} мин · на карте`;
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2 6.3 4.7 9 10 3.2"
        stroke="#c0fe04"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Приборная лента: без иконок, снап по центру, выбранный пункт — ink-плашка
// с лайм-указателем слева. Клик по пункту только выбирает (переключение —
// отдельным тумблером категории).
function Cassette({
  label,
  items,
  selected,
  onSelect,
}: {
  label: string;
  items: CassetteItem[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const buttonsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const timerRef = useRef<number | null>(null);
  const suppressUntilRef = useRef(0);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        // Пока идёт программная центровка после клика, снап не перебивает выбор.
        if (Date.now() < suppressUntilRef.current) return;
        const rect = el.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        let best: string | null = null;
        let bestDistance = Infinity;
        for (const item of items) {
          const button = buttonsRef.current[item.id];
          if (!button) continue;
          const box = button.getBoundingClientRect();
          const distance = Math.abs(box.left + box.width / 2 - center);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = item.id;
          }
        }
        if (best !== null && best !== selectedRef.current) onSelectRef.current(best);
      }, 80);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [items]);

  const select = (id: string) => {
    suppressUntilRef.current = Date.now() + 350;
    onSelect(id);
    const el = scrollRef.current;
    const button = buttonsRef.current[id];
    if (el && button) {
      const box = button.getBoundingClientRect();
      const listBox = el.getBoundingClientRect();
      const target =
        el.scrollLeft + (box.left + box.width / 2 - (listBox.left + listBox.width / 2));
      el.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }
    button?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const current = Math.max(
      0,
      items.findIndex((item) => item.id === selected),
    );
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = items[(current + step + items.length) % items.length];
    select(next.id);
  };

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex h-[30px] snap-x snap-mandatory items-start gap-0.5 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, index) => {
          const active = item.id === selected;
          const focusable = active || (selected === null && index === 0);
          return (
            <div
              key={item.id}
              className="relative flex h-[30px] shrink-0 snap-center items-start"
            >
              <button
                ref={(node) => {
                  buttonsRef.current[item.id] = node;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={focusable ? 0 : -1}
                onClick={() => select(item.id)}
                className={`mt-[3px] flex h-[22px] shrink-0 items-center gap-1.5 rounded-[2px] px-2 font-mono text-[9px] uppercase leading-none tracking-[0.16em] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink/30 ${
                  active
                    ? "bg-ink text-[#faf4ea]"
                    : "text-ink/60 hover:text-ink"
                }`}
              >
                <span
                  aria-hidden
                  className={`h-3 w-[2px] ${
                    active ? "bg-[#c0fe04]" : "bg-transparent"
                  }`}
                />
                {item.label}
              </button>
              <span
                aria-hidden
                className="pointer-events-none absolute bottom-0 left-1/2 h-[4px] w-px -translate-x-1/2 bg-ink/25"
              />
            </div>
          );
        })}
      </div>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-ink/10"
      />
    </div>
  );
}

export default function LayersPanel({
  visibility,
  onSetLayers,
  contour,
  onContourChange,
  hasSelection,
  isoStatus,
}: {
  visibility: Visibility;
  onSetLayers: (keys: LayerKey[], value: boolean) => void;
  contour: number | null;
  onContourChange: (minutes: number | null) => void;
  hasSelection: boolean;
  isoStatus: IsoStatus;
}) {
  // Выбранная категория — состояние панели: снап/клик меняют только выбор,
  // тумблер — видимость слоёв.
  const [selectedCategory, setSelectedCategory] =
    useState<LayerCategoryKey>("infra");
  const category =
    LAYER_CATEGORIES.find((item) => item.key === selectedCategory) ??
    LAYER_CATEGORIES[0];
  const allOn = category.layers.every((key) => visibility[key]);
  const isoSelected =
    contour === null ? null : String(contour);

  return (
    <div
      data-layers-strip="1"
      className="absolute left-3 top-[4.5rem] z-30 w-[min(92vw,520px)] max-w-[min(92vw,520px)] xl:top-3"
    >
      <Cassette
        label="Слои карты"
        items={CATEGORY_ITEMS}
        selected={selectedCategory}
        onSelect={(id) => setSelectedCategory(id as LayerCategoryKey)}
      />
      <div className="mt-1 flex items-center justify-between gap-2">
        <span
          data-category-state="1"
          className="min-w-0 truncate text-[11px] leading-none text-muted"
        >
          {categoryState(category.layers, visibility)}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={allOn}
          aria-label={`Слои категории «${category.label}»`}
          onClick={() => onSetLayers(category.layers, !allOn)}
          className={`flex h-5 w-8 shrink-0 items-center justify-center rounded-[2px] border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink/30 ${
            allOn
              ? "border-ink bg-ink"
              : "border-ink/20 bg-transparent hover:border-ink/40"
          }`}
        >
          {allOn && <CheckIcon />}
        </button>
      </div>

      <div className="mt-2.5">
        <div className="mb-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-ink/45">
          Зона пешком
        </div>
        <Cassette
          label="Зона пешком"
          items={ISO_ITEMS}
          selected={isoSelected}
          onSelect={(id) => {
            const minutes = Number(id);
            onContourChange(contour === minutes ? null : minutes);
          }}
        />
        <div
          data-iso-state="1"
          className="mt-1 min-w-0 truncate text-[11px] leading-none text-muted"
        >
          {isoStateText(contour, hasSelection, isoStatus)}
        </div>
      </div>
    </div>
  );
}
