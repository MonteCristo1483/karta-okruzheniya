"use client";

import { useEffect, useRef, useState } from "react";
import { BASE_PATH } from "../asset-base";
import { metersAt } from "../world/v3d/projection";
import type {
  Scene3dHandle,
  Scene3dPick,
} from "../world/v3d/scene3d";
import "./world3d.css";

// Москва-Сити: центр кадра в метрах сцены вокруг ORIGIN (projection.ts).
const CITY_CENTER: [number, number] = [37.54, 55.7492];
const [CITY_X, CITY_Z] = metersAt(CITY_CENTER[0], CITY_CENTER[1]);
const CITY_HEIGHT_M = 1150;
const STREAM_TIMEOUT_MS = 60_000;

type Status = "idle" | "loading" | "ready" | "error";

export default function World3dStage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<Scene3dHandle | null>(null);
  const selectedRef = useRef<Scene3dPick | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [statusText, setStatusText] = useState("Загружаю сцену…");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Scene3dPick | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let handle: Scene3dHandle | null = null;

    setStatus("loading");
    setStatusText("Загружаю сцену…");
    setError(null);
    setSelected(null);
    selectedRef.current = null;

    const applyPick = (hit: Scene3dPick | null) => {
      if (cancelled) return;
      const current = selectedRef.current;
      if (hit && current && current.id === hit.id) {
        // Повторный тап по выбранному дому — снять выбор.
        handle?.selectBuilding(null);
        selectedRef.current = null;
        setSelected(null);
        return;
      }
      handle?.selectBuilding(hit?.id ?? null);
      selectedRef.current = hit;
      setSelected(hit);
    };

    void (async () => {
      try {
        // Ленивый импорт: three.js и движок сцены не попадают в общий бандл.
        const mod = await import("../world/v3d/scene3d");
        if (cancelled) return;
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
        handle.setTimeOfDay(null);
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
      selectedRef.current = null;
    };
  }, [retryToken]);

  const ready = status === "ready";

  const closeSelected = () => {
    handleRef.current?.selectBuilding(null);
    selectedRef.current = null;
    setSelected(null);
  };

  return (
    <div
      ref={rootRef}
      className="world3d-root"
      data-scene-ready={ready ? "1" : "0"}
      data-v3d-ready={ready ? "1" : "0"}
      data-map-loaded={ready ? "1" : "0"}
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

      <div className="world3d-hud world3d-hud--hint" aria-hidden={ready}>
        <span className="world3d-mono">ТАП — ДОМ · ДРАГ — ПАНОРАМА · ЩИПОК / КОЛЕСО — ЗУМ</span>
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

      {selected ? (
        <aside
          className="world3d-selected"
          data-world3d-selected={selected.id}
          aria-label="Выбранный дом"
        >
          <div className="world3d-selected__head">
            <span className="world3d-mono world3d-selected__id">
              ДОМ // {selected.id}
            </span>
            <button
              type="button"
              className="world3d-selected__close"
              aria-label="Снять выбор"
              data-world3d-deselect="1"
              onClick={closeSelected}
            >
              ×
            </button>
          </div>
          <div className="world3d-selected__address">
            {selected.address ?? "Адрес в данных не указан"}
          </div>
          <div className="world3d-mono world3d-selected__meta">
            Высота {Math.round(selected.height)} м
            {selected.levels ? ` · ${selected.levels} эт.` : ""}
            {selected.year ? ` · ${selected.year}` : ""}
            {selected.index !== null ? ` · индекс ${selected.index.toFixed(1)}` : ""}
          </div>
          <div className="world3d-mono world3d-selected__note">
            Полный разбор — в P2
          </div>
        </aside>
      ) : null}
    </div>
  );
}
