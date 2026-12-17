"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import { assetUrl } from "../asset-base";
import {
  getWorldScenePalette,
  type WeatherState,
  type WorldScenePalette,
} from "./world-weather";

// /world M0: лёгкая сцена Москва-Сити на существующих PMTiles.
// Не импортирует тяжёлый map.tsx — только нужные источники/слои.
// Палитра/свет/небо следуют за погодным состоянием (world-weather.ts).

export type WorldPhase = "boot" | "intro" | "world";

export type WorldBuildingInfo = {
  id: number | null;
  address: string | null;
};

export type WorldFocusTarget = {
  id: number;
  lon: number;
  lat: number;
  token: number;
};

type WorldMapProps = {
  phase: WorldPhase;
  introToken: number;
  selectedId: number | null;
  weather: WeatherState;
  focusTarget?: WorldFocusTarget | null;
  onFocusApplied?: (id: number) => void;
  onLoaded: () => void;
  onSceneReady: () => void;
  onIntroStart: () => void;
  onIntroComplete: () => void;
  onBuildingTap: (info: WorldBuildingInfo | null) => void;
  onError: (message: string) => void;
};

const BASEMAP_URL = "data/basemap.pmtiles";
const BUILDINGS_URL = "data/buildings.pmtiles";
const BUILDINGS_SOURCE_LAYER = "buildings";
const BUILDING_LAYER_ID = "world-buildings";

// Кадр 9:16: финальная «плакатная» точка на башнях Сити и старт сверху/издалека.
const FINAL_VIEW = {
  center: [37.5387, 55.7492] as [number, number],
  zoom: 15.05,
  pitch: 56,
  bearing: -22,
};
const START_VIEW = {
  center: [37.5235, 55.7412] as [number, number],
  zoom: 13.0,
  pitch: 14,
  bearing: -34,
};
const CAMERA_MS = 4700;
const HOLD_MS = 1100;

// Границы мира: раньше maxBounds был жёстко вокруг Сити, из-за чего поиск
// дома в другом районе не мог его отцентрировать. Теперь — разумный bbox
// Москвы с запасом вокруг всех адресов индекса (36.80–37.96 / 55.16–56.02).
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [36.7, 55.05],
  [38.05, 56.1],
];

// Подлёт камеры к выбранному из поиска дому: близкий zoom, наклон и ракурс
// как у финального кадра, но без потери контекста района.
const FOCUS_VIEW = {
  zoom: 16.2,
  pitch: 48,
  bearing: -22,
};
const FOCUS_DURATION_MS = 1400;

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Шторка занимает до 56dvh: центрируем дом в видимой полосе между топбаром
// с поиском и шторкой, поднимая камеру выше неё.
function focusPadding(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const height = window.innerHeight || 844;
  const bottom = Math.round(
    Math.min(height * 0.48, Math.max(260, height * 0.45)),
  );
  const top = Math.round(Math.min(140, Math.max(72, height * 0.13)));
  return { top, bottom, left: 0, right: 0 };
}

// Один протокол pmtiles на вкладку. Регистрируем лениво — только на клиенте.
let protocolReady = false;
let pmtilesProtocol: Protocol | null = null;

function ensurePmtilesProtocol(): void {
  if (protocolReady) return;
  const protocol = new Protocol();
  pmtilesProtocol = protocol;
  maplibregl.addProtocol("pmtiles", async (params) => {
    if (params.type === "json" || params.type === "string") {
      const res = await protocol.tile(
        { url: params.url, type: params.type } as never,
        new AbortController(),
      );
      return { data: res.data as never };
    }
    const res = await protocol.tile(
      { url: params.url, type: "arrayBuffer" } as never,
      new AbortController(),
    );
    const raw = (res as { data?: unknown }).data;
    // Копия обязательна: MapLibre отдаёт буфер в worker через transfer.
    if (raw instanceof Uint8Array) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      return { data: copy.buffer };
    }
    if (raw instanceof ArrayBuffer) {
      const copy = new Uint8Array(raw.byteLength);
      copy.set(new Uint8Array(raw));
      return { data: copy.buffer };
    }
    return { data: new ArrayBuffer(0) };
  });
  protocolReady = true;
}

const ROAD_MAJOR = [
  "motorway",
  "motorway_link",
  "trunk",
  "trunk_link",
  "primary",
  "primary_link",
  "secondary",
  "secondary_link",
  "tertiary",
  "tertiary_link",
];
const ROAD_MINOR = [
  "residential",
  "unclassified",
  "living_street",
  "road",
  "service",
  "pedestrian",
];

function roadFilter(...classes: string[]): unknown {
  return [
    "all",
    ["==", ["get", "layer"], "road"],
    ["match", ["get", "roadclass"], classes, true, false],
  ];
}

function heightStopsExpression(
  stops: ReadonlyArray<readonly [number, string]>,
): unknown[] {
  const expr: unknown[] = ["interpolate", ["linear"], ["coalesce", ["get", "height"], 0]];
  for (const [height, color] of stops) {
    expr.push(height, color);
  }
  return expr;
}

function buildingColorExpression(palette: WorldScenePalette): unknown {
  return [
    "case",
    ["to-boolean", ["feature-state", "selected"]],
    palette.selectedBuilding,
    heightStopsExpression(palette.buildingStops),
  ];
}

function roofColorExpression(palette: WorldScenePalette): unknown {
  return [
    "case",
    ["to-boolean", ["feature-state", "selected"]],
    palette.selectedRoof,
    heightStopsExpression(palette.roofStops),
  ];
}

function buildWorldStyle(palette: WorldScenePalette): maplibregl.StyleSpecification {
  const basemapUrl = `pmtiles://${new URL(assetUrl(BASEMAP_URL), window.location.origin).href}`;
  const buildingsUrl = `pmtiles://${new URL(assetUrl(BUILDINGS_URL), window.location.origin).href}`;

  const buildingColor = buildingColorExpression(palette);
  const roofColor = roofColorExpression(palette);

  const layers: unknown[] = [
    {
      id: "world-bg",
      type: "background",
      paint: { "background-color": palette.bg },
    },
    {
      id: "world-landuse",
      type: "fill",
      source: "basemap",
      "source-layer": "landuse",
      minzoom: 12,
      filter: ["==", ["get", "layer"], "landuse"],
      paint: { "fill-color": palette.landuse, "fill-opacity": 0.9 },
    },
    {
      id: "world-green",
      type: "fill",
      source: "basemap",
      "source-layer": "green",
      filter: ["==", ["get", "layer"], "green"],
      paint: {
        "fill-color": [
          "match",
          ["get", "class"],
          "wood",
          palette.greenWood,
          palette.greenPark,
        ],
        "fill-opacity": 0.92,
      },
    },
    {
      id: "world-water",
      type: "fill",
      source: "basemap",
      "source-layer": "water",
      filter: ["==", ["get", "layer"], "water"],
      paint: {
        "fill-color": palette.water,
        "fill-outline-color": palette.waterOutline,
      },
    },
    {
      id: "world-river",
      type: "line",
      source: "basemap",
      "source-layer": "river",
      filter: ["==", ["get", "layer"], "river"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.water,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          12,
          8,
          14,
          26,
          15,
          54,
          16,
          106,
          17,
          200,
        ],
        "line-blur": ["step", ["zoom"], 0, 13, 1.5],
      },
    },
    {
      // Дешёвое отражение огней на воде: тёплый размытый след поверх русла.
      id: "world-river-reflection",
      type: "line",
      source: "basemap",
      "source-layer": "river",
      filter: ["==", ["get", "layer"], "river"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.riverReflection,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          12,
          6,
          14,
          18,
          15,
          38,
          16,
          72,
          17,
          130,
        ],
        "line-blur": [
          "interpolate",
          ["linear"],
          ["zoom"],
          12,
          12,
          15,
          24,
          17,
          36,
        ],
        "line-opacity": palette.riverReflectionOpacity,
      },
    },
    {
      id: "world-waterway",
      type: "line",
      source: "basemap",
      "source-layer": "waterway",
      filter: ["==", ["get", "layer"], "waterway"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.waterway,
        "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 2.6],
      },
    },
    {
      // Световые магистрали: тёплый размытый ореол под линиями дорог.
      id: "world-roads-glow",
      type: "line",
      source: "basemap",
      "source-layer": "road",
      minzoom: 12,
      filter: roadFilter(...ROAD_MAJOR) as never,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.roadGlow,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          12,
          4,
          14,
          9,
          15.5,
          16,
          18,
          26,
        ],
        "line-blur": [
          "interpolate",
          ["linear"],
          ["zoom"],
          12,
          4,
          15.5,
          10,
          18,
          14,
        ],
        "line-opacity": palette.roadGlowOpacity,
      },
    },
    {
      id: "world-roads-minor",
      type: "line",
      source: "basemap",
      "source-layer": "road",
      minzoom: 14,
      filter: roadFilter(...ROAD_MINOR) as never,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.roadMinor,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          14,
          0.5,
          15.5,
          1.1,
          18,
          3,
        ],
        "line-opacity": palette.roadMinorOpacity,
      },
    },
    {
      id: "world-roads-major",
      type: "line",
      source: "basemap",
      "source-layer": "road",
      minzoom: 11,
      filter: roadFilter(...ROAD_MAJOR) as never,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.roadMajor,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          0.9,
          14,
          2.2,
          15.5,
          4,
          18,
          8,
        ],
        "line-opacity": palette.roadMajorOpacity,
      },
    },
    {
      // Горячее ядро световых магистралей: узкая яркая тёплая нить.
      id: "world-roads-core",
      type: "line",
      source: "basemap",
      "source-layer": "road",
      minzoom: 13,
      filter: roadFilter(...ROAD_MAJOR) as never,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.roadCore,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          13,
          0.4,
          14,
          0.8,
          15.5,
          1.5,
          16,
          1.9,
          17,
          2.5,
          18,
          3.2,
        ],
        "line-opacity": palette.roadCoreOpacity,
      },
    },
    {
      id: BUILDING_LAYER_ID,
      type: "fill-extrusion",
      source: "buildings",
      "source-layer": BUILDINGS_SOURCE_LAYER,
      paint: {
        "fill-extrusion-color": buildingColor,
        "fill-extrusion-height": [
          "max",
          10,
          ["coalesce", ["get", "height"], 0],
        ],
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": 0.96,
        "fill-extrusion-vertical-gradient": true,
      },
    },
    {
      // Тонкий акцентный контур выбранного дома по footprint.
      id: "world-selected-outline",
      type: "line",
      source: "buildings",
      "source-layer": BUILDINGS_SOURCE_LAYER,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": palette.outline,
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          13,
          1.8,
          16,
          2.6,
          18,
          3.4,
        ],
        "line-blur": 0.5,
        "line-opacity": [
          "case",
          ["to-boolean", ["feature-state", "selected"]],
          0.9,
          0,
        ],
      },
    },
    {
      // Светящиеся короны высотных башен — тёплый акцент ночной диорамы.
      id: "world-roofs",
      type: "fill-extrusion",
      source: "buildings",
      "source-layer": BUILDINGS_SOURCE_LAYER,
      filter: [">=", ["coalesce", ["get", "height"], 0], 120],
      paint: {
        "fill-extrusion-color": roofColor,
        "fill-extrusion-base": ["coalesce", ["get", "height"], 0],
        "fill-extrusion-height": ["+", ["coalesce", ["get", "height"], 0], 1.4],
        "fill-extrusion-opacity": 0.88,
        "fill-extrusion-vertical-gradient": false,
      },
    },
  ];

  return {
    version: 8,
    light: {
      anchor: "viewport",
      color: palette.light.color,
      intensity: palette.light.intensity,
      position: palette.light.position,
    },
    sky: {
      "sky-color": palette.sky.skyColor,
      "horizon-color": palette.sky.horizonColor,
      "fog-color": palette.sky.fogColor,
      "sky-horizon-blend": palette.sky.skyHorizonBlend,
      "horizon-fog-blend": palette.sky.horizonFogBlend,
      "fog-ground-blend": palette.sky.fogGroundBlend,
      "atmosphere-blend": palette.sky.atmosphereBlend,
    },
    sources: {
      basemap: {
        type: "vector",
        url: basemapUrl,
        minzoom: 6,
        maxzoom: 14,
      },
      buildings: {
        type: "vector",
        url: buildingsUrl,
        minzoom: 9,
        maxzoom: 14,
      },
    },
    layers,
  } as unknown as maplibregl.StyleSpecification;
}

// Soft-переключение палитры/света/неба при смене погодного состояния.
// MapLibre 6.17: setLight + setSky (fog-поля входят в sky) + paint-слои.
function applyWorldWeatherPalette(
  map: maplibregl.Map,
  palette: WorldScenePalette,
): void {
  const setPaint = (layerId: string, prop: string, value: unknown): void => {
    try {
      if (!map.getLayer(layerId)) return;
      map.setPaintProperty(layerId, prop as never, value as never);
    } catch {
      // Палитра не должна ломать сцену.
    }
  };
  setPaint("world-bg", "background-color", palette.bg);
  setPaint("world-landuse", "fill-color", palette.landuse);
  setPaint("world-green", "fill-color", [
    "match",
    ["get", "class"],
    "wood",
    palette.greenWood,
    palette.greenPark,
  ]);
  setPaint("world-water", "fill-color", palette.water);
  setPaint("world-water", "fill-outline-color", palette.waterOutline);
  setPaint("world-river", "line-color", palette.water);
  setPaint("world-river-reflection", "line-color", palette.riverReflection);
  setPaint("world-river-reflection", "line-opacity", palette.riverReflectionOpacity);
  setPaint("world-waterway", "line-color", palette.waterway);
  setPaint("world-roads-glow", "line-color", palette.roadGlow);
  setPaint("world-roads-glow", "line-opacity", palette.roadGlowOpacity);
  setPaint("world-roads-minor", "line-color", palette.roadMinor);
  setPaint("world-roads-minor", "line-opacity", palette.roadMinorOpacity);
  setPaint("world-roads-major", "line-color", palette.roadMajor);
  setPaint("world-roads-major", "line-opacity", palette.roadMajorOpacity);
  setPaint("world-roads-core", "line-color", palette.roadCore);
  setPaint("world-roads-core", "line-opacity", palette.roadCoreOpacity);
  setPaint(BUILDING_LAYER_ID, "fill-extrusion-color", buildingColorExpression(palette));
  setPaint("world-roofs", "fill-extrusion-color", roofColorExpression(palette));
  setPaint("world-selected-outline", "line-color", palette.outline);
  try {
    map.setLight({
      anchor: "viewport",
      color: palette.light.color,
      intensity: palette.light.intensity,
      position: palette.light.position,
    });
  } catch {
    // Старый/неполный стиль — достаточно paint-слоёв.
  }
  try {
    map.setSky({
      "sky-color": palette.sky.skyColor,
      "horizon-color": palette.sky.horizonColor,
      "fog-color": palette.sky.fogColor,
      "sky-horizon-blend": palette.sky.skyHorizonBlend,
      "horizon-fog-blend": palette.sky.horizonFogBlend,
      "fog-ground-blend": palette.sky.fogGroundBlend,
      "atmosphere-blend": palette.sky.atmosphereBlend,
    });
  } catch {
    // Небо не критично для интерактива.
  }
}

function setInteractive(map: maplibregl.Map, enabled: boolean): void {
  const handlers: Array<{ enable: () => void; disable: () => void }> = [
    map.dragPan,
    map.dragRotate,
    map.touchZoomRotate,
    map.touchPitch,
    map.keyboard,
    map.scrollZoom,
    map.doubleClickZoom,
  ];
  for (const handler of handlers) {
    if (enabled) handler.enable();
    else handler.disable();
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export default function WorldMap({
  phase,
  introToken,
  selectedId,
  weather,
  focusTarget,
  onFocusApplied,
  onLoaded,
  onSceneReady,
  onIntroStart,
  onIntroComplete,
  onBuildingTap,
  onError,
}: WorldMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [loaded, setLoaded] = useState(false);

  const callbacksRef = useRef({
    onFocusApplied,
    onLoaded,
    onSceneReady,
    onIntroStart,
    onIntroComplete,
    onBuildingTap,
    onError,
  });
  useEffect(() => {
    callbacksRef.current = {
      onFocusApplied,
      onLoaded,
      onSceneReady,
      onIntroStart,
      onIntroComplete,
      onBuildingTap,
      onError,
    };
  });

  const phaseRef = useRef<WorldPhase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const weatherRef = useRef<WeatherState>(weather);
  useEffect(() => {
    weatherRef.current = weather;
  }, [weather]);

  const timersRef = useRef<number[]>([]);
  const appliedTokenRef = useRef(-1);
  const appliedFocusTokenRef = useRef<number | null>(null);
  const selectedStateRef = useRef<number | null>(null);

  const stopTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    ensurePmtilesProtocol();
    maplibregl.setWorkerUrl(assetUrl("maplibre-gl-worker.mjs"));
    const mobile =
      window.matchMedia("(pointer: coarse)").matches ||
      window.innerWidth < 768 ||
      window.devicePixelRatio >= 2;
    maplibregl.setWorkerCount(
      mobile ? 2 : Math.min(3, navigator.hardwareConcurrency || 1),
    );

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        canvasContextAttributes: {
          antialias: window.devicePixelRatio < 1.5,
        },
        style: buildWorldStyle(getWorldScenePalette(weatherRef.current)),
        center: FINAL_VIEW.center,
        zoom: FINAL_VIEW.zoom,
        pitch: FINAL_VIEW.pitch,
        bearing: FINAL_VIEW.bearing,
        minZoom: 12.4,
        maxZoom: 18,
        maxPitch: 70,
        maxBounds: MAX_BOUNDS,
        attributionControl: false,
      });
    } catch (err) {
      callbacksRef.current.onError(
        err instanceof Error
          ? `Не удалось запустить сцену: ${err.message}`
          : "Не удалось запустить сцену",
      );
      return;
    }
    mapRef.current = map;
    setInteractive(map, false);

    let readySent = false;
    const markReady = () => {
      if (readySent || !map) return;
      readySent = true;
      callbacksRef.current.onSceneReady();
    };

    map.on("load", () => {
      callbacksRef.current.onLoaded();
      setLoaded(true);
    });
    map.on("idle", markReady);
    // Диагностика камеры для e2e: актуальный центр/зум после каждого moveend.
    const syncCamera = () => {
      try {
        const center = map.getCenter();
        container.dataset.mapCenter = `${center.lng.toFixed(5)},${center.lat.toFixed(5)}`;
        container.dataset.mapZoom = map.getZoom().toFixed(2);
        container.dataset.mapPitch = map.getPitch().toFixed(1);
      } catch {
        // Диагностические атрибуты не критичны для сцены.
      }
    };
    map.on("moveend", syncCamera);
    map.on("load", syncCamera);
    syncCamera();
    map.on("error", (event) => {
      const message =
        (event as unknown as { error?: Error }).error?.message ?? "map error";
      console.warn("[world]", message);
    });

    map.on("click", (event) => {
      if (!map || phaseRef.current !== "world") return;
      if (!map.getLayer(BUILDING_LAYER_ID)) return;
      const features = map.queryRenderedFeatures(event.point, {
        layers: [BUILDING_LAYER_ID],
      });
      if (!features.length) {
        callbacksRef.current.onBuildingTap(null);
        return;
      }
      const feature = features[0];
      const props = (feature.properties ?? {}) as Record<string, unknown>;
      const rawId = feature.id ?? props.id;
      const numericId =
        typeof rawId === "number"
          ? rawId
          : typeof rawId === "string" && rawId.trim() !== ""
            ? Number(rawId)
            : null;
      const id =
        numericId !== null && Number.isFinite(numericId) ? numericId : null;
      const rawAddress = props.address ?? props.addr;
      const address =
        typeof rawAddress === "string" && rawAddress.trim()
          ? rawAddress.trim()
          : null;
      callbacksRef.current.onBuildingTap({ id, address });
    });

    return () => {
      stopTimers();
      mapRef.current = null;
      selectedStateRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Погодная палитра сцены: применяется после загрузки стиля и при смене
  // состояния (ясный день/золотой час/пасмурно/ночь/мгла/дождь).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    applyWorldWeatherPalette(map, getWorldScenePalette(weather));
  }, [weather, loaded]);

  // Камера и интро: запускаются после загрузки стиля/источников.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    if (phase === "boot") return;

    if (phase === "intro") {
      if (appliedTokenRef.current === introToken) return;
      appliedTokenRef.current = introToken;
      stopTimers();
      setInteractive(map, false);
      map.stop();
      map.jumpTo(START_VIEW);
      delete map.getContainer().dataset.focusDone;
      callbacksRef.current.onIntroStart();

      const easeTimer = window.setTimeout(() => {
        if (phaseRef.current !== "intro" || mapRef.current !== map) return;
        map.easeTo({
          ...FINAL_VIEW,
          duration: CAMERA_MS,
          easing: easeInOutCubic,
          essential: true,
        });
      }, 160);
      const doneTimer = window.setTimeout(() => {
        if (phaseRef.current !== "intro" || mapRef.current !== map) return;
        callbacksRef.current.onIntroComplete();
      }, 160 + CAMERA_MS + HOLD_MS);
      timersRef.current = [easeTimer, doneTimer];
      return;
    }

    // phase === "world": пропуск/завершение интро или повторный визит.
    appliedTokenRef.current = introToken;
    stopTimers();
    map.stop();
    map.jumpTo(FINAL_VIEW);
    delete map.getContainer().dataset.focusDone;
    setInteractive(map, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, phase, introToken]);

  // Подлёт к дому, выбранному в поиске: только в мире, после загрузки сцены.
  // map.stop() глушит интро/предыдущий перелёт; padding поднимает дом выше
  // открытой шторки; reduce-motion — мгновенный jumpTo.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || phase !== "world" || !focusTarget) return;
    const token = focusTarget.token;
    if (appliedFocusTokenRef.current === token) return;
    appliedFocusTokenRef.current = token;

    stopTimers();
    map.stop();
    setInteractive(map, true);

    const container = map.getContainer();
    container.dataset.focusDone = "0";
    const padding = focusPadding();
    const target = {
      center: [focusTarget.lon, focusTarget.lat] as [number, number],
      zoom: FOCUS_VIEW.zoom,
      pitch: FOCUS_VIEW.pitch,
      bearing: FOCUS_VIEW.bearing,
      padding,
    };

    if (prefersReducedMotion()) {
      map.jumpTo(target);
      container.dataset.focusDone = "1";
      callbacksRef.current.onFocusApplied?.(focusTarget.id);
      return;
    }

    const onMoveEnd = () => {
      if (mapRef.current !== map) return;
      if (appliedFocusTokenRef.current !== token) return;
      if (phaseRef.current !== "world") return;
      container.dataset.focusDone = "1";
      callbacksRef.current.onFocusApplied?.(focusTarget.id);
    };
    map.once("moveend", onMoveEnd);
    map.flyTo({
      ...target,
      duration: FOCUS_DURATION_MS,
      essential: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, phase, focusTarget]);

  // Подсветка выбранного здания через feature-state.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !map.getSource("buildings")) return;
    const prev = selectedStateRef.current;
    if (prev !== null && prev !== selectedId) {
      try {
        map.setFeatureState(
          {
            source: "buildings",
            sourceLayer: BUILDINGS_SOURCE_LAYER,
            id: prev,
          },
          { selected: false },
        );
      } catch {
        // Тайл мог выгрузиться — подсветка не критична.
      }
      selectedStateRef.current = null;
    }
    if (selectedId !== null && prev !== selectedId) {
      try {
        map.setFeatureState(
          {
            source: "buildings",
            sourceLayer: BUILDINGS_SOURCE_LAYER,
            id: selectedId,
          },
          { selected: true },
        );
        selectedStateRef.current = selectedId;
      } catch {
        // Игнорируем: каркас шторки важнее подсветки.
      }
    }
  }, [selectedId, loaded]);

  return (
    <div
      ref={containerRef}
      className="world-map"
      data-testid="world-map"
      data-pmtiles-ready={protocolReady && pmtilesProtocol ? "1" : "0"}
    />
  );
}
