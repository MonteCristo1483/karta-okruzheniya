"use client";

import { useEffect, useRef, useState } from "react";
import type { IconKey } from "./icons";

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

// Порядок строк внутри группы — по ITEMS, не по порядку ключей.
const GROUPS: { title: string; keys: LayerKey[] }[] = [
  {
    title: "Инфраструктура",
    keys: ["metro", "schools", "kindergartens", "shops"],
  },
  { title: "Среда", keys: ["parks", "redzones"] },
  { title: "Слои", keys: ["routes"] },
];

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

function LayersIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      className="shrink-0 text-ink/70"
      aria-hidden
    >
      <path d="M2.5 5h11M2.5 8h11M2.5 11h11" />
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const activeCount = ITEMS.reduce(
    (count, { key }) => count + (visibility[key] ? 1 : 0),
    0,
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="absolute left-3 top-[4.5rem] z-30 flex flex-col items-start xl:top-3"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="layers-panel"
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-[12px] border border-ink/10 bg-[#fffdf8]/95 px-2.5 py-2 text-ink shadow-panel backdrop-blur transition-colors hover:bg-[#fffdf8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
      >
        <LayersIcon />
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em]">
          Слои · {activeCount}
        </span>
      </button>

      {open && (
        <div
          id="layers-panel"
          className="mt-2 max-h-[60dvh] w-[min(88vw,300px)] overflow-y-auto overscroll-contain rounded-[12px] border border-ink/10 bg-[#fffdf8]/95 shadow-panel backdrop-blur"
        >
          {GROUPS.map((group) => (
            <div
              key={group.title}
              className="border-b border-ink/[0.08] px-3 pb-1 pt-2.5 last:border-b-0 last:pb-1.5"
            >
              <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                {group.title}
              </div>
              <div className="mt-1 divide-y divide-ink/[0.08]">
                {ITEMS.filter((item) => group.keys.includes(item.key)).map(
                  ({ key, label, code }) => {
                    const active = visibility[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        role="checkbox"
                        aria-checked={active}
                        aria-label={label}
                        onClick={() => onToggle(key)}
                        className="flex h-10 w-full items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/20"
                      >
                        <span
                          className={`w-7 shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] ${
                            active ? "text-ink" : "text-muted"
                          }`}
                          aria-hidden
                        >
                          {code}
                        </span>
                        <span className="flex-1 text-[13px] text-ink">
                          {label}
                        </span>
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border transition-colors ${
                            active
                              ? "border-ink bg-ink text-signal"
                              : "border-ink/20 text-transparent"
                          }`}
                          aria-hidden
                        >
                          <CheckIcon />
                        </span>
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
