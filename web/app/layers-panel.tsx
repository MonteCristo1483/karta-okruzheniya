import { ICON_PATHS, type IconKey } from "./icons";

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

const ITEMS: { key: LayerKey; label: string; code: string; icon: IconKey }[] = [
  { key: "schools", label: "Школы", code: "SCH", icon: "school" },
  { key: "kindergartens", label: "Сады", code: "KID", icon: "kindergarten" },
  { key: "parks", label: "Парки", code: "PRK", icon: "park" },
  { key: "metro", label: "Метро", code: "MET", icon: "subway_entrance" },
  { key: "shops", label: "Магазины", code: "SHP", icon: "shop" },
  { key: "redzones", label: "Красные зоны", code: "RSK", icon: "redzones" },
  { key: "routes", label: "Маршруты", code: "RTE", icon: "routes" },
];

function LayerIcon({ d }: { d: string }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-slate-400 dark:text-slate-500"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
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
    <div className="absolute left-3 top-[4.5rem] z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-1.5 xl:top-3">
      <div className="flex flex-col items-start gap-1.5">
        {ITEMS.map(({ key, label, code, icon }) => {
          const active = visibility[key];
          return (
            <label
              key={key}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium shadow-sm backdrop-blur transition-colors md:px-3 md:py-1.5 md:text-[13px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500/60 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-transparent ${
                active
                  ? "bg-white/85 text-slate-700 dark:bg-slate-900/80 dark:text-slate-200"
                  : "bg-white/55 text-slate-500 dark:bg-slate-900/70 dark:text-slate-300"
              }`}
            >
              <input
                type="checkbox"
                checked={active}
                onChange={() => onToggle(key)}
                className="peer sr-only"
              />
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-white transition-colors peer-checked:border-emerald-500 peer-checked:bg-emerald-500 ${
                  active
                    ? "border-emerald-500 bg-emerald-500"
                    : "border-slate-300 bg-white/60 text-transparent dark:border-slate-500 dark:bg-slate-800/80"
                }`}
                aria-hidden
              >
                <CheckIcon />
              </span>
              <LayerIcon d={ICON_PATHS[icon]} />
              <span>{label}</span>
              <span className="font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                {code}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
