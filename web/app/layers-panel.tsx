"use client";

export type LayerKey =
  | "schools"
  | "kindergartens"
  | "parks"
  | "metro"
  | "shops"
  | "redzones"
  | "routes";

export type Visibility = Record<LayerKey, boolean>;

export const DEFAULT_VISIBILITY: Visibility = {
  schools: true,
  kindergartens: true,
  parks: true,
  metro: true,
  shops: false,
  redzones: true,
  routes: false,
};

// Название — на десктопе, короткое имя — на мобиле (без иконок).
const ITEMS: {
  key: LayerKey;
  label: string;
  short: string;
  code: string;
}[] = [
  { key: "schools", label: "Школы", short: "Школы", code: "SCH" },
  { key: "kindergartens", label: "Сады", short: "Сады", code: "KID" },
  { key: "parks", label: "Парки", short: "Парки", code: "PRK" },
  { key: "metro", label: "Метро", short: "Метро", code: "MET" },
  { key: "shops", label: "Магазины", short: "Магазины", code: "SHP" },
  { key: "redzones", label: "Красные зоны", short: "Красные", code: "RSK" },
  { key: "routes", label: "Маршруты", short: "Маршруты", code: "RTE" },
];

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2 6.3 4.7 9 10 3.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function LayersPanel({
  visibility,
  onToggle,
}: {
  visibility: Visibility;
  onToggle: (key: LayerKey) => void;
}) {
  return (
    <div
      data-layers-strip="1"
      className="absolute left-3 right-3 top-[4.5rem] z-30 flex h-[34px] items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:left-4 md:right-auto md:max-w-[min(92vw,760px)] xl:top-3 xl:max-w-[calc(50vw_-_15rem)]"
    >
      <div className="flex h-7 flex-nowrap items-center gap-1.5">
        {ITEMS.map(({ key, label, short, code }) => {
          const active = visibility[key];
          return (
            <button
              key={key}
              type="button"
              role="checkbox"
              aria-checked={active}
              aria-label={label}
              onClick={() => onToggle(key)}
              className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[12px] border px-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 ${
                active
                  ? "border-ink bg-ink text-[#faf4ea]"
                  : "border-ink/10 bg-white/80 text-ink backdrop-blur hover:bg-white"
              }`}
            >
              {active && (
                <span className="shrink-0 text-[#c0fe04]" aria-hidden>
                  <CheckIcon />
                </span>
              )}
              <span
                className={`font-mono text-[9px] uppercase tracking-[0.08em] ${
                  active ? "text-[#c0fe04]" : "text-muted"
                }`}
                aria-hidden
              >
                {code}
              </span>
              <span className="text-[12px] leading-none sm:hidden">{short}</span>
              <span className="hidden text-[12px] leading-none sm:inline">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
