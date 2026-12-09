import type { SkySpecification } from "maplibre-gl";

// Светлая тема карты зафиксирована: переключателя день/ночь в UI больше нет.
// Тип оставлен, чтобы не переписывать палитры и слои в map.tsx одним пакетом.
export type Theme = "light" | "dark";

export const MAP_FOG: Record<Theme, SkySpecification> = {
  light: {
    "sky-color": "#f7f3ea",
    "horizon-color": "#efe9dd",
    "fog-color": "#efe9dd",
    "sky-horizon-blend": 0.45,
    "horizon-fog-blend": 0.45,
    "fog-ground-blend": 0.72,
    "atmosphere-blend": 0.25,
  },
  dark: {
    "sky-color": "#111822",
    "horizon-color": "#1c2635",
    "fog-color": "#1c2635",
    "sky-horizon-blend": 0.45,
    "horizon-fog-blend": 0.45,
    "fog-ground-blend": 0.72,
    "atmosphere-blend": 0.25,
  },
};
