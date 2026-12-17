"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "../asset-base";
import type { SearchEntry } from "../check/data-loader";
import type { Conclusion } from "../conclusion";
import WorldSearch from "../world/world-search";
import WorldSheet from "../world/world-sheet";
import {
  WORLD_NO_ID_ISSUE,
  describeWorldLoadError,
  parseWorldBuildingId,
} from "../world/world-conclusion";
import type { WorldIssue, WorldSheetDetail } from "../world/world-conclusion";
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
} from "../world/world-weather";
import { metersAt } from "../world/v3d/projection";
import type { Scene3dHandle, Scene3dPick } from "../world/v3d/scene3d";
import { isValidSceneCenter, weatherTimeOfDay } from "./world3d-state";
// World.css переиспользуем для поиска/шторки V2/погодного чипа и day/night
// токенов (.world-root); maplibre/world-map/world-shell сюда не импортируются.
import "../world/world.css";
import "./world3d.css";

// Москва-Сити: центр кадра в метрах сцены вокруг ORIGIN (projection.ts).
const CITY_CENTER: [number, number] = [37.54, 55.7492];
const [CITY_X, CITY_Z] = metersAt(CITY_CENTER[0], CITY_CENTER[1]);
const CITY_HEIGHT_M = 1150;
const STREAM_TIMEOUT_MS = 60_000;

type Status = "idle" | "loading" | "ready" | "error";
type SheetInfo = { id: number | null; address: string | null };
type CachedConclusion = { conclusion: Conclusion; center: [number, number] | null };

export default function World3dStage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<Scene3dHandle | null>(null);
  const sceneModRef = useRef<typeof import("../world/v3d/scene3d") | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [statusText, setStatusText] = useState("Загружаю сцену…");
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [sheet, setSheet] = useState<SheetInfo | null>(null);
  const [detail, setDetail] = useState<WorldSheetDetail | null>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const [searchResetToken, setSearchResetToken] = useState(0);
  const [weather, setWeather] = useState<WeatherState>("sunny");
  const [weatherInfo, setWeatherInfo] = useState<WeatherInfo>(() =>
    fallbackWeatherInfo(),
  );
  const [weatherPanelOpen, setWeatherPanelOpen] = useState(false);

  // seq-guard: быстрый повторный тап/закрытие не дают устаревшему ответу
  // загрузки перезаписать состояние шторки. Кэш — по id дома.
  const seqRef = useRef(0);
  const focusSeqRef = useRef(0);
  const sheetRef = useRef<SheetInfo | null>(null);
  const cacheRef = useRef<Map<number, CachedConclusion>>(new Map());
  const deepLinkCheckedRef = useRef(false);
  const weatherSeqRef = useRef(0);
  const weatherRequestedRef = useRef(false);
  const weatherPanelRef = useRef<HTMLDivElement | null>(null);

  const setSheetState = useCallback((info: SheetInfo | null) => {
    sheetRef.current = info;
    setSheet(info);
  }, []);

  // Переезд к дому по координатам ([lon, lat]) с проверкой контура города.
  // focusBuilding сам ждёт нужный тайл и стабилизацию камеры; null — дом не
  // появился в потоке, честно оставляем шторку с разбором без фокуса.
  const focusNow = useCallback(
    (id: number, coords: [number, number] | null | undefined) => {
      if (!isValidSceneCenter(coords)) return;
      const handle = handleRef.current;
      if (!handle) return;
      const mod = sceneModRef.current;
      if (mod && !mod.isInSceneCity(coords[0], coords[1])) return;
      const token = ++focusSeqRef.current;
      void handle
        .focusBuilding(id, [coords[0], coords[1]])
        .then((hit) => {
          if (token !== focusSeqRef.current) return;
          if (hit) setFocusedId(id);
        })
        .catch(() => {
          // Ошибка перелёта не должна ломать шторку/сцену.
        });
    },
    [],
  );

  const closeSheet = useCallback(() => {
    seqRef.current += 1;
    focusSeqRef.current += 1;
    setSheetState(null);
    setDetail(null);
    setFocusedId(null);
    handleRef.current?.selectBuilding(null);
    setSearchResetToken((token) => token + 1);
    setWeatherPanelOpen(false);
  }, [setSheetState]);

  const openBuilding = useCallback(
    (
      info: SheetInfo,
      options?: {
        focus?: boolean;
        coords?: [number, number] | null;
        selectOnSuccess?: boolean;
      },
    ) => {
      const shouldFocus = options?.focus === true;
      const knownCoords = options?.coords ?? null;
      const selectOnSuccess = options?.selectOnSuccess === true;
      const seq = ++seqRef.current;
      setSheetState(info);
      if (info.id === null) {
        focusSeqRef.current += 1;
        setFocusedId(null);
        setDetail({ kind: "issue", issue: WORLD_NO_ID_ISSUE });
        return;
      }
      const id = info.id;
      if (shouldFocus && knownCoords) {
        focusNow(id, knownCoords);
      }
      const cached = cacheRef.current.get(id);
      if (cached) {
        setSheet((prev) => {
          if (prev && prev.id === id && !prev.address) {
            const next = { ...prev, address: cached.conclusion.address };
            sheetRef.current = next;
            return next;
          }
          return prev;
        });
        setDetail({ kind: "ready", conclusion: cached.conclusion });
        if (shouldFocus && !knownCoords) {
          if (selectOnSuccess) handleRef.current?.selectBuilding(id);
          focusNow(id, cached.center);
        } else if (selectOnSuccess) {
          handleRef.current?.selectBuilding(id);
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
          const center = isValidSceneCenter(dossier.building.center)
            ? dossier.building.center
            : null;
          cacheRef.current.set(id, { conclusion, center });
          if (seqRef.current !== seq) return;
          setSheet((prev) => {
            if (prev && prev.id === id && !prev.address) {
              const next = { ...prev, address: conclusion.address };
              sheetRef.current = next;
              return next;
            }
            return prev;
          });
          setDetail({ kind: "ready", conclusion });
          if (selectOnSuccess) handleRef.current?.selectBuilding(id);
          if (shouldFocus) {
            focusNow(id, knownCoords ?? center);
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
    [focusNow, setSheetState],
  );

  const handleSearchSelect = useCallback(
    (entry: SearchEntry) => {
      const mod = sceneModRef.current;
      if (mod && !mod.isInSceneCity(entry.lon, entry.lat)) {
        seqRef.current += 1;
        focusSeqRef.current += 1;
        handleRef.current?.selectBuilding(null);
        setFocusedId(null);
        setSheetState({ id: entry.id, address: entry.address });
        const issue: WorldIssue = {
          kind: "load-error",
          title: "Дом вне 3D-сцены Москвы",
          text: `Этот адрес за пределами контура города в 3D-сцене. Полный разбор доступен по ссылке ${BASE_PATH}/r/?b=${entry.id}.`,
          retry: false,
        };
        setDetail({ kind: "issue", issue });
        return;
      }
      handleRef.current?.selectBuilding(entry.id);
      openBuilding(
        { id: entry.id, address: entry.address },
        { focus: true, coords: [entry.lon, entry.lat] },
      );
    },
    [openBuilding, setSheetState],
  );

  const retryLoad = useCallback(() => {
    const current = sheetRef.current;
    if (!current || current.id === null) return;
    openBuilding({ id: current.id, address: current.address });
  }, [openBuilding]);

  // v3d-сцена: ленивый импорт three.js/движка, стрим тайлов, cleanup destroy.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let handle: Scene3dHandle | null = null;

    setStatus("loading");
    setStatusText("Загружаю сцену…");
    setError(null);

    const applyPick = (hit: Scene3dPick | null) => {
      if (cancelled) return;
      if (!hit) {
        closeSheet();
        return;
      }
      if (sheetRef.current && sheetRef.current.id === hit.id) {
        // Повторный тап по выбранному дому — закрыть шторку и снять выбор.
        closeSheet();
        return;
      }
      handle?.selectBuilding(hit.id);
      setSearchResetToken((token) => token + 1);
      openBuilding(
        { id: hit.id, address: hit.address },
        { focus: false },
      );
    };

    void (async () => {
      try {
        // Ленивый импорт: three.js и движок сцены не попадают в общий бандл.
        const mod = await import("../world/v3d/scene3d");
        if (cancelled) return;
        sceneModRef.current = mod;
        handle = await mod.mountScene3d(host, {
          labels: false,
          plates: false,
          debug: false,
          selectionMode: "outline",
          palette: null,
          view: { cx: CITY_X, cz: CITY_Z, height: CITY_HEIGHT_M },
          onStatus: (text) => {
            if (!cancelled && text) setStatusText(text);
          },
          onPick: applyPick,
        });
        if (cancelled) {
          handle.destroy();
          handle = null;
          return;
        }
        handleRef.current = handle;
        handle.setLayers({ redzones: true, shadows: false });
        await handle.waitForStream(STREAM_TIMEOUT_MS);
        if (cancelled) return;
        const snap = handle.snapshot();
        if (!(snap.buildings > 0)) {
          throw new Error("данные не загрузились: в кадре нет домов");
        }
        setStatusText("");
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : "не удалось загрузить 3D-сцену";
        setError(message);
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      handleRef.current?.destroy();
      handleRef.current = null;
      sceneModRef.current = null;
    };
  }, [retryToken, closeSheet, openBuilding]);

  // Размонтирование: гасим незавершённые async-ответы (погода/шторка/фокус).
  useEffect(
    () => () => {
      seqRef.current += 1;
      focusSeqRef.current += 1;
      weatherSeqRef.current += 1;
    },
    [],
  );

  // Погода/время: лениво после готовности сцены, ручной выбор главнее сети.
  const syncWeather = useCallback(async () => {
    const seq = ++weatherSeqRef.current;
    const manual = readManualWeather();
    if (manual) {
      setWeather(manual);
      setWeatherInfo((prev) =>
        manualWeatherInfo(manual, prev.tempC, prev.updatedAt),
      );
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
    if (status !== "ready") return;
    if (weatherRequestedRef.current) return;
    weatherRequestedRef.current = true;
    void syncWeather();
  }, [status, syncWeather]);

  // Состояние погоды → время суток сцены (v3d: только солнце/освещение).
  useEffect(() => {
    if (status !== "ready") return;
    const handle = handleRef.current;
    if (!handle) return;
    handle.setTimeOfDay(weatherTimeOfDay(weather, Date.now()));
  }, [status, weather]);

  const handleWeatherSelect = useCallback(
    (next: WeatherState | "auto") => {
      setWeatherPanelOpen(false);
      if (next === "auto") {
        weatherSeqRef.current += 1;
        writeManualWeather("auto");
        void syncWeather();
        return;
      }
      weatherSeqRef.current += 1;
      writeManualWeather(next);
      setWeather(next);
      setWeatherInfo((prev) =>
        manualWeatherInfo(next, prev.tempC, prev.updatedAt),
      );
    },
    [syncWeather],
  );

  // Клик/тап вне панели погоды закрывает список, не трогая сцену.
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

  // Deep-link /world3d/?b=<id>: после готовности сцены открываем шторку;
  // координаты берём из dossier.building.center (индекс поиска не грузим).
  useEffect(() => {
    if (deepLinkCheckedRef.current) return;
    if (status !== "ready") return;
    deepLinkCheckedRef.current = true;
    const raw = new URLSearchParams(window.location.search).get("b");
    const id = parseWorldBuildingId(raw);
    if (id !== null) {
      openBuilding(
        { id, address: null },
        { focus: true, selectOnSuccess: true },
      );
    }
  }, [status, openBuilding]);

  const ready = status === "ready";
  const sheetOpen = Boolean(sheet && detail);

  return (
    <div
      ref={rootRef}
      className="world-root world3d-root"
      data-scene-ready={ready ? "1" : "0"}
      data-v3d-ready={ready ? "1" : "0"}
      data-map-loaded={ready ? "1" : "0"}
      data-sheet-open={sheetOpen ? "1" : "0"}
      data-focused-id={focusedId !== null ? String(focusedId) : ""}
      data-weather={weather}
      data-weather-theme={weatherTheme(weather)}
      data-weather-source={weatherInfo.source}
      data-weather-manual={weatherInfo.manual ? "1" : "0"}
    >
      <div ref={hostRef} className="world3d-stage" aria-label="3D-сцена Москвы" />

      <header className="world3d-hud world3d-hud--top">
        <a className="world3d-back" href={`${BASE_PATH}/world/`}>
          ← /world
        </a>
        <div className="world3d-brand">
          <span className="world3d-brand__title">МИР // M3</span>
          <span className="world3d-brand__sub">МОСКВА-СИТИ</span>
        </div>
      </header>

      {ready ? (
        <WorldSearch
          onSelect={handleSearchSelect}
          resetToken={searchResetToken}
        />
      ) : null}

      {ready ? (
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
                  aria-selected={weatherInfo.manual && weather === state}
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
      ) : null}

      <div className="world3d-hud world3d-hud--hint" aria-hidden="true">
        <span className="world3d-mono">
          ТАП — ДОМ · ДРАГ — ПАНОРАМА · ЩИПОК / КОЛЕСО — ЗУМ
        </span>
      </div>

      {status !== "ready" && status !== "error" ? (
        <div className="world3d-status" role="status" data-world3d-status="loading">
          <span className="world3d-status__dot" aria-hidden />
          <span className="world3d-mono">{statusText || "Загружаю сцену…"}</span>
        </div>
      ) : null}

      {status === "error" ? (
        <div className="world3d-error" role="alert" data-world3d-error="1">
          <div className="world3d-error__title">Сцена не загрузилась</div>
          <div className="world3d-mono world3d-error__text">{error}</div>
          <button
            type="button"
            className="world3d-retry"
            data-world3d-retry="1"
            onClick={() => setRetryToken((value) => value + 1)}
          >
            Повторить
          </button>
        </div>
      ) : null}

      {sheet && detail ? (
        <WorldSheet
          building={sheet}
          detail={detail}
          onClose={closeSheet}
          onRetry={retryLoad}
        />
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
    </div>
  );
}
