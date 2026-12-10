"use client";

import { useEffect, useRef } from "react";

export type LayerKey =
  | "schools"
  | "kindergartens"
  | "parks"
  | "metro"
  | "shops"
  | "redzones";

export type Visibility = Record<LayerKey, boolean>;

// По умолчанию активна «Среда и риски»: зелёные зоны и красные — визитная
// карточка карты. Инфраструктура включается слотом 01 в капсуле.
export const DEFAULT_VISIBILITY: Visibility = {
  schools: false,
  kindergartens: false,
  parks: true,
  metro: false,
  shops: false,
  redzones: true,
};

export type LayerCategoryKey = "infra" | "env";

export type LayerCategory = {
  key: LayerCategoryKey;
  label: string;
  short: string;
  num: string;
  // Порядок важен: так пункты идут в ленте и в подписи состава.
  layers: LayerKey[];
};

export const LAYER_CATEGORIES: LayerCategory[] = [
  {
    key: "infra",
    num: "01",
    label: "Инфраструктура",
    short: "Инфра",
    layers: ["metro", "schools", "kindergartens", "shops"],
  },
  {
    key: "env",
    num: "02",
    label: "Среда и риски",
    short: "Среда",
    layers: ["parks", "redzones"],
  },
];

type IsoStatus = "idle" | "loading" | "ready" | "none";

type SlotId = LayerCategoryKey | "iso5" | "iso10" | "iso15";

type Slot = {
  id: SlotId;
  num: string;
  // Полная подпись — на десктопе, короткая — на узком экране.
  label: string;
  short: string;
  group: "layers" | "zone";
  minutes?: number;
};

const SLOTS: Slot[] = [
  {
    id: "infra",
    num: "01",
    label: "Инфраструктура",
    short: "Инфра",
    group: "layers",
  },
  {
    id: "env",
    num: "02",
    label: "Среда и риски",
    short: "Среда",
    group: "layers",
  },
  { id: "iso5", num: "03", label: "Зона 5 мин", short: "5 мин", group: "zone", minutes: 5 },
  {
    id: "iso10",
    num: "04",
    label: "Зона 10 мин",
    short: "10 мин",
    group: "zone",
    minutes: 10,
  },
  {
    id: "iso15",
    num: "05",
    label: "Зона 15 мин",
    short: "15 мин",
    group: "zone",
    minutes: 15,
  },
];

const INFRA = LAYER_CATEGORIES[0];
const ENV = LAYER_CATEGORIES[1];

function layerStateText(visibility: Visibility): string {
  const infraOn = INFRA.layers.every((key) => visibility[key]);
  if (infraOn) return `${INFRA.layers.length} слоя включено`;
  const envOn = ENV.layers.every((key) => visibility[key]);
  if (envOn) return `${ENV.layers.length} слоя включено`;
  const on = LAYER_CATEGORIES.flatMap((category) => category.layers).filter(
    (key) => visibility[key],
  ).length;
  if (on === 0) return "выключено";
  // Частичное состояние: показываем состав инфраструктуры — он самый ёмкий.
  return `${on} из ${INFRA.layers.length}`;
}

function isoStateText(
  contour: number | null,
  hasSelection: boolean,
  status: IsoStatus,
): string {
  if (!hasSelection) return "выберите дом на карте";
  if (contour === null) return "выключено";
  if (status === "loading") return "считаем зону…";
  if (status === "none") return "нет данных для этого дома";
  return `полигон ${contour} мин`;
}

function selectedLayerKey(visibility: Visibility): LayerCategoryKey | null {
  const infraOn = INFRA.layers.every((key) => visibility[key]);
  const envOn = ENV.layers.every((key) => visibility[key]);
  if (infraOn && !envOn) return "infra";
  if (envOn && !infraOn) return "env";
  return null;
}

// Капсула-селектор: одна горизонтальная лента из пяти слотов, снап по центру.
// Слоты 01–02 — группы слоёв (взаимоисключающие), 03–05 — зона пешком.
// Выбранный слот — ink с лаймовой точкой, засечкой над шкалой и линией.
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
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const buttonsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const timerRef = useRef<number | null>(null);
  const suppressUntilRef = useRef(0);
  // Слот, который только что сняли: снап не должен включать его снова.
  const lastSelectedRef = useRef<SlotId | null>(null);
  // Снап выбирает слот только после жеста пользователя (колесо/тач/клик-драг),
  // а не после программной центровки.
  const userScrollRef = useRef(false);
  const layerKey = selectedLayerKey(visibility);
  const zoneId: SlotId | null =
    contour === null ? null : (`iso${contour}` as SlotId);
  const isSelected = (id: SlotId) =>
    id === "infra" || id === "env" ? layerKey === id : zoneId === id;
  const currentId = lastSelectedRef.current ?? zoneId ?? layerKey;

  const layerRef = useRef(layerKey);
  layerRef.current = layerKey;
  const zoneRef = useRef(zoneId);
  zoneRef.current = zoneId;
  const onSetLayersRef = useRef(onSetLayers);
  onSetLayersRef.current = onSetLayers;
  const onContourChangeRef = useRef(onContourChange);
  onContourChangeRef.current = onContourChange;
  const contourRef = useRef(contour);
  contourRef.current = contour;

  const isSlotActive = (id: SlotId) =>
    id === "infra" || id === "env" ? layerRef.current === id : zoneRef.current === id;

  const selectSlot = (slot: Slot) => {
    lastSelectedRef.current = slot.id;
    if (slot.group === "layers") {
      // В группе слоёв — максимум одна активная категория: включаем выбранную,
      // остальные её слои гасим. Повторный выбор активной — снимает.
      const active = layerRef.current === slot.id;
      onSetLayersRef.current(INFRA.layers, !active && slot.id === "infra");
      onSetLayersRef.current(ENV.layers, !active && slot.id === "env");
      return;
    }
    const minutes = slot.minutes ?? null;
    onContourChangeRef.current(contourRef.current === minutes ? null : minutes);
  };

  const centerSlot = (id: SlotId) => {
    const el = scrollRef.current;
    const button = buttonsRef.current[id];
    if (!el || !button) return;
    const box = button.getBoundingClientRect();
    const listBox = el.getBoundingClientRect();
    const target =
      el.scrollLeft + (box.left + box.width / 2 - (listBox.left + listBox.width / 2));
    el.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  };

  const pickSlot = (slot: Slot) => {
    suppressUntilRef.current = Date.now() + 600;
    userScrollRef.current = false;
    selectSlot(slot);
    centerSlot(slot.id);
    buttonsRef.current[slot.id]?.focus({ preventScroll: true });
  };

  // Снап: после остановки скролла активным становится слот ближе к центру.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      // Пока идёт программная центровка после выбора, снап не перебивает выбор;
      // продлеваем подавление на каждом кадре анимации.
      if (Date.now() < suppressUntilRef.current) {
        suppressUntilRef.current = Date.now() + 150;
        return;
      }
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (Date.now() < suppressUntilRef.current) return;
        if (!userScrollRef.current) return;
        userScrollRef.current = false;
        const rect = el.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        let best: Slot | null = null;
        let bestDistance = Infinity;
        for (const slot of SLOTS) {
          const button = buttonsRef.current[slot.id];
          if (!button) continue;
          const box = button.getBoundingClientRect();
          const distance = Math.abs(box.left + box.width / 2 - center);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = slot;
          }
        }
        if (!best) return;
        if (isSlotActive(best.id)) return;
        // Только что снятый слот не включаем обратно тем же снапом.
        if (lastSelectedRef.current === best.id) return;
        selectSlot(best);
      }, 80);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const markUserScroll = () => {
      userScrollRef.current = true;
    };
    el.addEventListener("wheel", markUserScroll, { passive: true });
    el.addEventListener("touchstart", markUserScroll, { passive: true });
    el.addEventListener("pointerdown", markUserScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", markUserScroll);
      el.removeEventListener("touchstart", markUserScroll);
      el.removeEventListener("pointerdown", markUserScroll);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // На старте центрируем активный слот, чтобы крайние распорки не вылезали.
  useEffect(() => {
    const id = lastSelectedRef.current ?? zoneId ?? layerKey;
    const el = scrollRef.current;
    const button = id ? buttonsRef.current[id] : null;
    if (!el || !button) return;
    const box = button.getBoundingClientRect();
    const listBox = el.getBoundingClientRect();
    el.scrollLeft = Math.max(
      0,
      el.scrollLeft + (box.left + box.width / 2 - (listBox.left + listBox.width / 2)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const focused = SLOTS.find(
      (slot) => buttonsRef.current[slot.id] === document.activeElement,
    );
    const baseId = focused?.id ?? currentId;
    const current = baseId === null ? -1 : SLOTS.findIndex((s) => s.id === baseId);
    let index = current < 0 ? 0 : current;
    if (event.key === "ArrowRight") index = Math.min(SLOTS.length - 1, index + 1);
    if (event.key === "ArrowLeft") index = Math.max(0, index - 1);
    if (event.key === "Home") index = 0;
    if (event.key === "End") index = SLOTS.length - 1;
    pickSlot(SLOTS[index]);
  };

  const headerParts: string[] = [];
  const layerCategory = LAYER_CATEGORIES.find((c) => c.key === layerKey);
  if (layerCategory) headerParts.push(`${layerCategory.num} ${layerCategory.short}`);
  const zoneSlot = SLOTS.find((slot) => slot.id === zoneId);
  if (zoneSlot?.minutes) headerParts.push(`${zoneSlot.num} Зона ${zoneSlot.minutes}`);
  const activeText =
    headerParts.length > 0 ? `Активно: ${headerParts.join(" · ")}` : "Активно: нет";
  const layerText = layerStateText(visibility);
  const zoneText = isoStateText(contour, hasSelection, isoStatus);

  return (
    <div
      data-layers-capsule="1"
      className="pointer-events-none absolute inset-x-3 top-[5.5rem] z-20 flex flex-col items-center md:top-[4.5rem] md:pr-[calc(clamp(340px,38vw,420px)+1.75rem)]"
    >
      <div className="pointer-events-auto w-[min(94vw,720px)] max-w-full md:w-[min(92vw,720px)] md:max-w-[calc(100vw-460px)]">
        <div className="mb-1 flex items-baseline justify-between gap-2 px-1 font-mono text-[8px] uppercase leading-[1.4] tracking-[0.14em] text-muted sm:text-[9px]">
          <span className="min-w-0 truncate whitespace-nowrap">
            Селектор слоёв · сис // навигация · roll_01
          </span>
          <span data-active-layer="1" className="shrink-0 whitespace-nowrap">
            {activeText}
          </span>
        </div>

        <div className="flex h-[92px] flex-col justify-center rounded-[999px] border border-ink/10 bg-[#fffdf8]/95 shadow-panel backdrop-blur">
          <div
            ref={scrollRef}
            role="listbox"
            aria-label="Селектор слоёв"
            onKeyDown={onKeyDown}
            className="flex snap-x snap-mandatory overflow-x-auto px-[18px] py-[10px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <span
              aria-hidden
              className="h-[10px] w-[calc(50%-4.5rem)] shrink-0 self-start [background-image:repeating-linear-gradient(90deg,rgba(11,11,11,0.25)_0_1px,transparent_1px_5px)] [background-repeat:repeat-x] [background-size:5px_10px]"
            />
            {SLOTS.map((slot) => {
              const active = isSelected(slot.id);
              const focusable =
                active || (currentId === null && slot.id === "infra");
              return (
                <div
                  key={slot.id}
                  className="relative flex shrink-0 snap-center flex-col items-center"
                >
                  <span
                    aria-hidden
                    className="relative h-[10px] w-full [background-image:repeating-linear-gradient(90deg,rgba(11,11,11,0.25)_0_1px,transparent_1px_5px)] [background-repeat:repeat-x] [background-size:5px_10px]"
                  >
                    {active && (
                      <>
                        <span className="absolute left-1/2 top-[-3px] h-[14px] w-[2px] -translate-x-1/2 bg-signal" />
                        <span className="absolute left-1/2 top-[-7px] h-[4px] w-[4px] -translate-x-1/2 rounded-full bg-signal" />
                      </>
                    )}
                  </span>
                  <button
                    ref={(node) => {
                      buttonsRef.current[slot.id] = node;
                    }}
                    type="button"
                    role="option"
                    aria-selected={active}
                    aria-label={`${slot.num} // ${slot.label}`}
                    tabIndex={focusable ? 0 : -1}
                    onClick={() => pickSlot(slot)}
                    className={`mt-1.5 flex items-center gap-1.5 whitespace-nowrap px-2 font-mono text-[11px] uppercase leading-none tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink/30 sm:text-[12px] ${
                      active ? "text-ink" : "text-ink/40 hover:text-ink/70"
                    }`}
                  >
                    {active && (
                      <span aria-hidden className="h-1 w-1 shrink-0 rounded-full bg-signal" />
                    )}
                    <span aria-hidden>
                      {slot.num} //{" "}
                      <span className="hidden sm:inline">{slot.label}</span>
                      <span className="sm:hidden">{slot.short}</span>
                    </span>
                  </button>
                  <span
                    aria-hidden
                    className={`mt-1 h-[2px] w-full ${active ? "bg-signal" : "bg-transparent"}`}
                  />
                </div>
              );
            })}
            <span
              aria-hidden
              className="h-[10px] w-[calc(50%-4.5rem)] shrink-0 self-start [background-image:repeating-linear-gradient(90deg,rgba(11,11,11,0.25)_0_1px,transparent_1px_5px)] [background-repeat:repeat-x] [background-size:5px_10px]"
            />
          </div>
        </div>

        <div
          aria-hidden
          className="mt-1 truncate text-center font-mono text-[8px] uppercase leading-[1.4] tracking-[0.12em] text-ink/35 sm:text-[9px]"
        >
          ◀ прокрутка для выбора ▶
        </div>
        <div className="mt-0.5 flex justify-center gap-1 truncate text-center text-[11px] leading-tight text-muted">
          <span data-layer-state="1" className="truncate">
            {layerText}
          </span>
          {!(layerText === "выключено" && zoneText === "выключено") && (
            <>
              <span aria-hidden>·</span>
              <span data-iso-state="1" className="truncate">
                {zoneText}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
