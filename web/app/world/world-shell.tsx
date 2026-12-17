"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { WorldBuildingInfo, WorldPhase } from "./world-map";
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

export default function WorldShell() {
  const [phase, setPhase] = useState<WorldPhase>("boot");
  const [introToken, setIntroToken] = useState(0);
  const [introStarted, setIntroStarted] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sheet, setSheet] = useState<WorldBuildingInfo | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    setSheet(null);
    setSelectedId(null);
    setError(null);
    setIntroStarted(false);
    setIntroToken((token) => token + 1);
    setPhase("intro");
  }, []);
  const handleBuildingTap = useCallback((info: WorldBuildingInfo | null) => {
    if (info) {
      setSheet(info);
      setSelectedId(info.id);
    } else {
      setSheet(null);
      setSelectedId(null);
    }
  }, []);
  const closeSheet = useCallback(() => {
    setSheet(null);
    setSelectedId(null);
  }, []);
  const handleError = useCallback((message: string) => setError(message), []);

  return (
    <main
      className="world-root"
      data-phase={phase}
      data-map-loaded={mapLoaded ? "1" : "0"}
      data-scene-ready={sceneReady ? "1" : "0"}
      data-sheet-open={sheet ? "1" : "0"}
      data-testid="world-root"
    >
      <div className="world-backdrop" aria-hidden />
      <div className="world-map-layer">
        <WorldMap
          phase={phase}
          introToken={introToken}
          selectedId={selectedId}
          onLoaded={handleLoaded}
          onSceneReady={handleSceneReady}
          onIntroStart={handleIntroStart}
          onIntroComplete={handleIntroComplete}
          onBuildingTap={handleBuildingTap}
          onError={handleError}
        />
      </div>
      <div className="world-fx" aria-hidden />

      {phase === "intro" && introStarted ? (
        <div key={introToken} className="world-veil" aria-hidden />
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
              <span className="world-brand-title">МОСКВА</span>
              <span className="world-brand-sub">МИР · СИТИ</span>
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

          {sheet ? (
            <section
              className="world-sheet"
              role="dialog"
              aria-modal="false"
              aria-labelledby="world-sheet-title"
              data-testid="world-sheet"
            >
              <div className="world-sheet-handle" aria-hidden />
              <div className="world-sheet-head">
                <h2 id="world-sheet-title" className="world-sheet-title">
                  Разбор дома
                </h2>
                <button
                  type="button"
                  className="world-sheet-close"
                  data-testid="world-sheet-close"
                  onClick={closeSheet}
                >
                  Назад в мир
                </button>
              </div>
              {sheet.address ? (
                <p className="world-sheet-address" data-testid="world-sheet-address">
                  {sheet.address}
                </p>
              ) : null}
              <p className="world-sheet-meta">
                {sheet.id !== null
                  ? `ID дома: ${sheet.id}`
                  : "ID дома в тайлах не указан"}
              </p>
              <p className="world-sheet-stub">
                Здесь будет заключение V2: балл, достоверность, главные минусы.
              </p>
              <p className="world-sheet-note">
                Каркас M0. Честный разбор дома подключим на следующем шаге — без
                выдуманных оценок.
              </p>
              <p className="world-sheet-source">
                Данные: © OpenStreetMap contributors
              </p>
            </section>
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
        · PMTiles
      </div>
    </main>
  );
}
