"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  WorldBuildingInfo,
  WorldFocusTarget,
  WorldPhase,
} from "./world-map";
import WorldSearch from "./world-search";
import WorldSheet from "./world-sheet";
import {
  WORLD_NO_ID_ISSUE,
  describeWorldLoadError,
  parseWorldBuildingId,
} from "./world-conclusion";
import type { WorldSheetDetail } from "./world-conclusion";
import type { BuildingDossier, SearchEntry } from "../check/data-loader";
import type { Conclusion } from "../conclusion";
import {
  WEATHER_LABELS,
  WEATHER_MENU_LABELS,
  WEATHER_STATES,
  fallbackWeatherInfo,
  formatWeatherChip,
  loadMoscowWeather,
  manualWeatherInfo,
  readManualWeather,
  weatherTheme,
  writeManualWeather,
  type WeatherInfo,
  type WeatherState,
} from "./world-weather";
import "./world.css";

// Тяжёлый MapLibre грузим лениво (ssr: false): статический экспорт отдаёт
// тёмную подложку сразу, карта подключается после гидратации.
const WorldMap = dynamic(() => import("./world-map"), {
  ssr: false,
  loading: () => <div className="world-map-placeholder" aria-hidden />,
});

const INTRO_KEY = "karta_world_intro_seen";

function readIntroSeen(): boolean {
  try {
    return window.localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    // Хранилище недоступно — ведём себя как при первом визите.
    return false;
  }
}

function markIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_KEY, "1");
  } catch {
    // Без хранилища интро покажется снова — без падений.
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

type CachedConclusion = {
  dossier: BuildingDossier;
  conclusion: Conclusion;
};

// Координаты из dossier.building.center ([lon, lat]): отсекаем NaN/мусор,
// оставляя запас вокруг bbox Москвы (maxBounds сцены — 36.7–38.05 / 55.05–56.1).
function isValidWorldCenter(
  center: [number, number] | null | undefined,
): center is [number, number] {
  if (!center || center.length < 2) return false;
  const [lon, lat] = center;
  return (
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= 36.5 &&
    lon <= 38.3 &&
    lat >= 54.9 &&
    lat <= 56.3
  );
}

export default function WorldShell() {
  const [phase, setPhase] = useState<WorldPhase>("boot");
  const [introToken, setIntroToken] = useState(0);
  const [introStarted, setIntroStarted] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sheet, setSheet] = useState<WorldBuildingInfo | null>(null);
  const [detail, setDetail] = useState<WorldSheetDetail | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<WorldFocusTarget | null>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const [searchResetToken, setSearchResetToken] = useState(0);
  const [weather, setWeather] = useState<WeatherState>("sunny");
  const [weatherInfo, setWeatherInfo] = useState<WeatherInfo>(() =>
    fallbackWeatherInfo(),
  );
  const [weatherPanelOpen, setWeatherPanelOpen] = useState(false);

  // seq-guard: быстрый повторный тап/закрытие/повтор интро не дают
  // устаревшему ответу загрузки перезаписать состояние шторки.
  const seqRef = useRef(0);
  const cacheRef = useRef<Map<number, CachedConclusion>>(new Map());
  const deepLinkCheckedRef = useRef(false);
  const focusTokenRef = useRef(0);
  const weatherSeqRef = useRef(0);
  const weatherRequestedRef = useRef(false);
  const weatherPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const seen = readIntroSeen();
    if (!seen && !prefersReducedMotion()) {
      setPhase("intro");
    } else {
      if (!seen) markIntroSeen();
      setPhase("world");
    }
  }, []);

  const handleLoaded = useCallback(() => setMapLoaded(true), []);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  const handleIntroStart = useCallback(() => setIntroStarted(true), []);

  const closeSheet = useCallback(() => {
    seqRef.current += 1;
    setSheet(null);
    setDetail(null);
    setSelectedId(null);
    setSearchResetToken((token) => token + 1);
  }, []);

  // Подлёт по координатам из dossier.building.center (не из index.json.gz).
  const focusOnDossierCenter = useCallback(
    (id: number, center: [number, number] | null | undefined) => {
      if (!isValidWorldCenter(center)) return;
      focusTokenRef.current += 1;
      setFocusTarget({
        id,
        lon: center[0],
        lat: center[1],
        token: focusTokenRef.current,
      });
    },
    [],
  );

  const openBuilding = useCallback(
    (info: WorldBuildingInfo, options?: { focus?: boolean }) => {
      const shouldFocus = options?.focus === true;
      const seq = ++seqRef.current;
      setSheet(info);
      setSelectedId(info.id);
      if (info.id === null) {
        setDetail({ kind: "issue", issue: WORLD_NO_ID_ISSUE });
        return;
      }
      const id = info.id;
      const cached = cacheRef.current.get(id);
      if (cached) {
        setSheet((prev) =>
          prev && prev.id === id && !prev.address
            ? { ...prev, address: cached.conclusion.address }
            : prev,
        );
        setDetail({ kind: "ready", conclusion: cached.conclusion });
        if (shouldFocus) {
          focusOnDossierCenter(id, cached.dossier.building.center);
        }
        return;
      }
      setDetail({ kind: "loading" });
      void (async () => {
        try {
          // Тяжёлые модули грузим только при первом выборе дома/по ?b=.
          const [loader, conclusionModule] = await Promise.all([
            import("../check/data-loader"),
            import("../conclusion"),
          ]);
          if (seqRef.current !== seq) return;
          const dossier = await loader.loadBuildingDossier(id);
          if (seqRef.current !== seq) return;
          const conclusion = conclusionModule.buildConclusion(dossier);
          cacheRef.current.set(id, { dossier, conclusion });
          if (seqRef.current !== seq) return;
          setSheet((prev) =>
            prev && prev.id === id && !prev.address
              ? { ...prev, address: conclusion.address }
              : prev,
          );
          setDetail({ kind: "ready", conclusion });
          if (shouldFocus) {
            focusOnDossierCenter(id, dossier.building.center);
          }
        } catch (loadError: unknown) {
          if (seqRef.current !== seq) return;
          setDetail({
            kind: "issue",
            issue: describeWorldLoadError(loadError),
          });
        }
      })();
    },
    [focusOnDossierCenter],
  );

  const handleIntroComplete = useCallback(() => {
    markIntroSeen();
    setIntroStarted(false);
    setPhase("world");
  }, []);
  const handleSkip = useCallback(() => {
    markIntroSeen();
    setIntroStarted(false);
    setPhase("world");
  }, []);
  const handleRepeat = useCallback(() => {
    seqRef.current += 1;
    setSheet(null);
    setDetail(null);
    setSelectedId(null);
    setError(null);
    setFocusTarget(null);
    setFocusedId(null);
    setSearchResetToken((token) => token + 1);
    setIntroStarted(false);
    setIntroToken((token) => token + 1);
    setPhase("intro");
  }, []);
  const handleBuildingTap = useCallback(
    (info: WorldBuildingInfo | null) => {
      if (info) {
        setSearchResetToken((token) => token + 1);
        openBuilding(info);
      } else closeSheet();
    },
    [openBuilding, closeSheet],
  );
  // Выбор из поиска: шторка сразу в loading, камера получает цель подлёта.
  const handleSearchSelect = useCallback(
    (entry: SearchEntry) => {
      focusTokenRef.current += 1;
      setFocusTarget({
        id: entry.id,
        lon: entry.lon,
        lat: entry.lat,
        token: focusTokenRef.current,
      });
      openBuilding({ id: entry.id, address: entry.address });
    },
    [openBuilding],
  );
  const handleFocusApplied = useCallback((id: number) => setFocusedId(id), []);
  const retryLoad = useCallback(() => {
    if (!sheet || sheet.id === null) return;
    openBuilding({ id: sheet.id, address: sheet.address });
  }, [sheet, openBuilding]);
  const handleError = useCallback((message: string) => setError(message), []);

  // Погода/время: лениво после готовности сцены и phase==="world", чтобы не
  // блокировать интро/первый кадр. Ручной выбор в localStorage главнее сети.
  const syncWeather = useCallback(async () => {
    const seq = ++weatherSeqRef.current;
    const manual = readManualWeather();
    if (manual) {
      setWeather(manual);
      setWeatherInfo((prev) => manualWeatherInfo(manual, prev.tempC, prev.updatedAt));
      return;
    }
    const info = await loadMoscowWeather();
    if (weatherSeqRef.current !== seq) return;
    const manualNow = readManualWeather();
    if (manualNow) {
      setWeather(manualNow);
      setWeatherInfo((prev) =>
        manualWeatherInfo(manualNow, info.tempC ?? prev.tempC, info.updatedAt),
      );
      return;
    }
    setWeather(info.state);
    setWeatherInfo(info);
  }, []);

  useEffect(() => {
    if (phase !== "world" || !sceneReady) return;
    if (weatherRequestedRef.current) return;
    weatherRequestedRef.current = true;
    void syncWeather();
  }, [phase, sceneReady, syncWeather]);

  const handleWeatherSelect = useCallback(
    (next: WeatherState | "auto") => {
      setWeatherPanelOpen(false);
      if (next === "auto") {
        // Сброс ручного режима → снова автосинхронизация (кэш/сеть/фолбэк).
        weatherSeqRef.current += 1;
        writeManualWeather("auto");
        void syncWeather();
        return;
      }
      // Ручной выбор: отменяем возможный авто-ответ и не перезаписываем его.
      weatherSeqRef.current += 1;
      writeManualWeather(next);
      setWeather(next);
      setWeatherInfo((prev) =>
        manualWeatherInfo(next, prev.tempC, prev.updatedAt),
      );
    },
    [syncWeather],
  );

  // Клик/тап вне панели погоды закрывает список, не трогая карту.
  useEffect(() => {
    if (!weatherPanelOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const root = weatherPanelRef.current;
      if (!root) return;
      if (event.target instanceof Node && root.contains(event.target)) return;
      setWeatherPanelOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [weatherPanelOpen]);

  // Deep-link /world/?b=<id>: открываем шторку после готовности сцены,
  // не вмешиваясь в интро и повторный запуск интро. Подлёт — по координатам
  // из загруженного dossier.building.center (индекс поиска не грузим).
  useEffect(() => {
    if (deepLinkCheckedRef.current) return;
    if (phase !== "world" || !sceneReady) return;
    deepLinkCheckedRef.current = true;
    const raw = new URLSearchParams(window.location.search).get("b");
    const id = parseWorldBuildingId(raw);
    if (id !== null) openBuilding({ id, address: null }, { focus: true });
  }, [phase, sceneReady, openBuilding]);

  return (
    <main
      className="world-root"
      data-phase={phase}
      data-map-loaded={mapLoaded ? "1" : "0"}
      data-scene-ready={sceneReady ? "1" : "0"}
      data-sheet-open={sheet ? "1" : "0"}
      data-focused-id={focusedId !== null ? String(focusedId) : ""}
      data-weather={weather}
      data-weather-theme={weatherTheme(weather)}
      data-weather-source={weatherInfo.source}
      data-weather-manual={weatherInfo.manual ? "1" : "0"}
      data-testid="world-root"
    >
      <div className="world-backdrop" aria-hidden />
      <div className="world-map-layer">
        <WorldMap
          phase={phase}
          introToken={introToken}
          selectedId={selectedId}
          weather={weather}
          focusTarget={focusTarget}
          onFocusApplied={handleFocusApplied}
          onLoaded={handleLoaded}
          onSceneReady={handleSceneReady}
          onIntroStart={handleIntroStart}
          onIntroComplete={handleIntroComplete}
          onBuildingTap={handleBuildingTap}
          onError={handleError}
        />
      </div>
      <div className="world-fx" aria-hidden />

      <div className="world-hud" aria-hidden>
        <span className="world-hud-corner world-hud-corner--tl" />
        <span className="world-hud-corner world-hud-corner--tr" />
        <span className="world-hud-corner world-hud-corner--bl" />
        <span className="world-hud-corner world-hud-corner--br" />
        <span className="world-hud-tick world-hud-tick--top" />
        <span className="world-hud-tick world-hud-tick--bottom" />
        <span className="world-hud-tick world-hud-tick--left" />
        <span className="world-hud-tick world-hud-tick--right" />
        <span className="world-hud-label world-hud-label--sector">
          СЕКТОР // МОСКВА-СИТИ
        </span>
        <span className="world-hud-label world-hud-label--proto">
          M1 // ПРОТОТИП
        </span>
        <span className="world-hud-label world-hud-label--data">
          ДАННЫЕ // 15.12.2026
        </span>
      </div>

      {phase === "intro" && introStarted ? (
        <div key={introToken} className="world-intro" aria-hidden>
          <div className="world-veil" />
          <div className="world-intro-bit world-intro-sector">
            <span className="world-intro-mark" />
            СЕКТОР // МОСКВА-СИТИ
          </div>
          <div className="world-intro-bit world-intro-coords">
            55.7492° N / 37.5387° E
          </div>
          <div className="world-intro-bit world-intro-poster">
            <span className="world-intro-title">МОСКВА-СИТИ</span>
            <span className="world-intro-sub">ЖИВОЙ МИР // M1</span>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="world-error" role="alert">
          {error}
        </div>
      ) : null}

      {phase === "intro" ? (
        <button
          type="button"
          className="world-skip"
          data-testid="world-skip"
          onClick={handleSkip}
        >
          Пропустить
        </button>
      ) : null}

      {phase === "world" ? (
        <>
          <header className="world-topbar">
            <div className="world-brand" aria-label="Мир: Москва-Сити">
              <span className="world-brand-eyebrow">МИР // M1</span>
              <span className="world-brand-title">МОСКВА</span>
            </div>
            <button
              type="button"
              className="world-repeat"
              data-testid="world-repeat-intro"
              onClick={handleRepeat}
            >
              ↺ Повторить интро
            </button>
          </header>

          <WorldSearch
            onSelect={handleSearchSelect}
            resetToken={searchResetToken}
          />

          <div
            ref={weatherPanelRef}
            className="world-weather"
            data-testid="world-weather"
          >
            <button
              type="button"
              className="world-weather-toggle"
              data-testid="world-weather-toggle"
              aria-expanded={weatherPanelOpen}
              aria-haspopup="listbox"
              aria-controls="world-weather-panel"
              aria-label={`Погода и время суток: ${WEATHER_LABELS[weather]}`}
              onClick={() => setWeatherPanelOpen((open) => !open)}
            >
              <span className="world-weather-chip" data-testid="world-weather-chip">
                {formatWeatherChip(weatherInfo)}
              </span>
              <span className="world-weather-caret" aria-hidden>
                {weatherPanelOpen ? "▴" : "▾"}
              </span>
            </button>
            {weatherPanelOpen ? (
              <div
                className="world-weather-panel"
                id="world-weather-panel"
                data-testid="world-weather-panel"
                role="listbox"
                aria-label="Состояние погоды"
              >
                <button
                  type="button"
                  className="world-weather-option world-weather-auto"
                  data-testid="world-weather-auto"
                  role="option"
                  aria-selected={!weatherInfo.manual}
                  onClick={() => handleWeatherSelect("auto")}
                >
                  <span>Авто</span>
                  <span className="world-weather-option-mark" aria-hidden>
                    {!weatherInfo.manual ? "●" : ""}
                  </span>
                </button>
                {WEATHER_STATES.map((state) => (
                  <button
                    key={state}
                    type="button"
                    className="world-weather-option"
                    data-testid="world-weather-option"
                    data-state={state}
                    role="option"
                    aria-selected={
                      weatherInfo.manual && weather === state
                    }
                    onClick={() => handleWeatherSelect(state)}
                  >
                    <span>{WEATHER_MENU_LABELS[state]}</span>
                    <span className="world-weather-option-mark" aria-hidden>
                      {weatherInfo.manual && weather === state ? "●" : ""}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {sheet && detail ? (
            <WorldSheet
              building={sheet}
              detail={detail}
              onClose={closeSheet}
              onRetry={retryLoad}
            />
          ) : null}
        </>
      ) : null}

      <div className="world-attribution" data-testid="world-attribution">
        ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap contributors
        </a>{" "}
        · PMTiles ·{" "}
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noreferrer"
        >
          Погода: Open-Meteo (CC BY 4.0)
        </a>
      </div>
    </main>
  );
}
