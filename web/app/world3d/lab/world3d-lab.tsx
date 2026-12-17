"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  TILE_EXTENT,
  metersAt,
  tilePointToMeters,
} from "../../world/v3d/projection";
import type { Scene3dHandle } from "../../world/v3d/scene3d";
import {
  LAB_CAMERA,
  LAB_CITY_CENTER,
  LAB_DEFAULT_STATE,
  LAB_HEIGHT_SCALE,
  LAB_LOOK,
  LAB_LOD_HEIGHTS,
  LAB_PALETTE_VARIANT,
  LAB_STATES,
  LAB_STATE_META,
  LAB_TILE_WINDOW,
  LAB_VIEW,
  labHud,
  labTimeOfDay,
  readLabState,
  type LabState,
} from "./lab-state";
import "./lab.css";

// /world3d/lab — Lab-1a: look-dev эксперимент «Тягучая ночь / Мгла» на
// движке v3d и наших PMTiles. Сцена монтируется лениво (three.js не в общем
// бандле), состояния переключают свет setTimeOfDay + краски материалов;
// небо/туман/вода/отражения/HUD — CSS-слои поверх прозрачного canvas.

const STREAM_TIMEOUT_MS = 60_000;

type LookUniforms = Scene3dHandle["debug"]["lod"];

type SceneChildLike = {
  name?: string;
  visible?: boolean;
  scale?: { y: number };
  material?: {
    color?: { set: (value: string) => unknown };
    colorWrite?: boolean;
    depthWrite?: boolean;
    visible?: boolean;
    opacity?: number;
    transparent?: boolean;
    needsUpdate?: boolean;
  };
};

type GlowBase = { x: number; y: number; z: number };

/** Перекраска зданий без пересборки тайлов: uMoodTint/uMoodTintMix + окна. */
function applyLookUniforms(
  lod: LookUniforms,
  state: LabState,
  glowBase: GlowBase | null,
): void {
  const look = LAB_LOOK[state];
  lod.uMoodTint?.value?.set?.(look.tint);
  if (lod.uMoodTintMix) lod.uMoodTintMix.value = look.tintMix;
  if (glowBase && lod.uWindowGlow?.value) {
    lod.uWindowGlow.value.set(
      glowBase.x * look.windowGlow,
      glowBase.y * look.windowGlow,
      glowBase.z * look.windowGlow,
    );
  }
}

/** Материалы Lambert общие на тайл: красим по первому мешу каждого слоя. */
function applySceneColors(scene: Scene3dHandle["debug"]["scene"], state: LabState): void {
  const look = LAB_LOOK[state];
  const children = scene.children as unknown as SceneChildLike[];
  const paint = (prefix: string, color: string) => {
    for (const child of children) {
      const name = child.name;
      if (!name || !name.startsWith(prefix)) continue;
      child.material?.color?.set?.(color);
      return;
    }
  };
  paint("tile-green-", look.green);
  paint("tile-water-", look.water);
  paint("tile-road-", look.road);
  paint("trees-fill", look.tree);
  // Контур тайлов — общий LineMaterial: днём приглушаем чернила, чтобы
  // силуэты читались светом и туманом, а не обводкой.
  for (const child of children) {
    const name = child.name;
    if (!name || !name.startsWith("tile-outline-")) continue;
    const material = child.material;
    if (!material) break;
    material.color?.set?.(look.outline);
    if (typeof material.opacity === "number") material.opacity = look.outlineOpacity;
    if (material.transparent !== true) {
      material.transparent = true;
      material.needsUpdate = true;
    }
    break;
  }
}

/**
 * Вертикальный масштаб силуэта: только стены/контуры тайлов (`tile-<key>` и
 * `tile-outline-<key>`); зелень/вода/дороги (`tile-green-*` и т.д.) не трогаем.
 * Вызывается при изменении набора объектов (не каждый кадр без нужды).
 */
function scaleBuildingMeshes(
  scene: Scene3dHandle["debug"]["scene"],
  scale: number,
): void {
  const children = scene.children as unknown as SceneChildLike[];
  for (const child of children) {
    const name = child.name;
    if (!name || !child.scale) continue;
    if (!name.startsWith("tile-")) continue;
    if (
      name.startsWith("tile-green-") ||
      name.startsWith("tile-water-") ||
      name.startsWith("tile-road-")
    ) {
      continue;
    }
    if (child.scale.y !== scale) child.scale.y = scale;
  }
}

/**
 * Донорская обвязка плиты наружу: прячем торцы/кромку/линию и внешнюю
 * землю; верх плиты остаётся маской stencil (colorWrite=false, без глубины) —
 * иначе вода/дороги/зелень пропадут, а небо окажется закрыто землёй.
 * Деревья — общий InstancedMesh на все стримленные тайлы: на 9° дальние
 * тайлы улетают в небо, поэтому слой скрыт (Lab-1b/P3 — деревья по тайлам).
 */
function prepareScene(scene: Scene3dHandle["debug"]["scene"]): void {
  const ground = scene.getObjectByName("ground");
  if (ground) ground.visible = false;
  for (const name of ["plate-sides", "plate-rim", "plate-rim-line"]) {
    const obj = scene.getObjectByName(name);
    if (obj) obj.visible = false;
  }
  const top = scene.getObjectByName("plate-top") as unknown as
    | SceneChildLike
    | undefined;
  if (top?.material) {
    top.material.colorWrite = false;
    top.material.depthWrite = false;
  }
  // Деревья: InstancedMesh/Lines лежат в группе "trees" (общие на все
  // стримленные тайлы); на низком подъёме дальние тайлы улетают в небо,
  // поэтому слой скрыт (Lab-1b/P3 — деревья по тайлам). Материал гасим,
  // т.к. treeLayer переключает line.visible в update/setLod.
  for (const name of ["trees-fill", "trees-ink"]) {
    const obj = scene.getObjectByName(name) as unknown as
      | SceneChildLike
      | undefined;
    if (!obj) continue;
    obj.visible = false;
    if (obj.material) obj.material.visible = false;
  }
}

type TileBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type WorldRect = { minX: number; maxX: number; minZ: number; maxZ: number };

/**
 * Окно тайлов кадра: меши `tile-*` (дома/контуры/зелень/вода/дороги) вне
 * прямоугольника скрываются, чтобы глубокие северные тайлы не закрывали небо
 * на низком подъёме ортокамеры. Границы считаются один раз на ключ тайла.
 */
function applyTileWindow(
  scene: Scene3dHandle["debug"]["scene"],
  windowRect: WorldRect,
  cache: Map<string, TileBounds>,
): void {
  const children = scene.children as unknown as SceneChildLike[];
  for (const child of children) {
    const name = child.name;
    if (!name || !name.startsWith("tile-")) continue;
    const match = /(\d+)\/(\d+)\/(\d+)$/.exec(name);
    if (!match) continue;
    const key = `${match[1]}/${match[2]}/${match[3]}`;
    let bounds = cache.get(key);
    if (!bounds) {
      const [x0, z0] = tilePointToMeters(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
        TILE_EXTENT,
        0,
        0,
      );
      const [x1, z1] = tilePointToMeters(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
        TILE_EXTENT,
        TILE_EXTENT,
        TILE_EXTENT,
      );
      bounds = {
        minX: Math.min(x0, x1),
        maxX: Math.max(x0, x1),
        minZ: Math.min(z0, z1),
        maxZ: Math.max(z0, z1),
      };
      cache.set(key, bounds);
    }
    const visible =
      bounds.minX < windowRect.maxX &&
      bounds.maxX > windowRect.minX &&
      bounds.minZ < windowRect.maxZ &&
      bounds.maxZ > windowRect.minZ;
    if (child.visible !== visible) child.visible = visible;
  }
}

type Status = "loading" | "ready" | "error";

export default function World3dLab() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<Scene3dHandle | null>(null);
  const stateRef = useRef<LabState>(LAB_DEFAULT_STATE);
  const glowBaseRef = useRef<GlowBase | null>(null);
  const [state, setState] = useState<LabState>(LAB_DEFAULT_STATE);
  const [status, setStatus] = useState<Status>("loading");
  const [statusText, setStatusText] = useState("Загружаю сцену…");
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // ?state=<state> читаем до монтирования сцены: ref обновляется синхронно,
  // поэтому mount/onFrame сразу видят нужное состояние (без мига дефолта).
  useEffect(() => {
    const fromQuery = readLabState(window.location.search);
    stateRef.current = fromQuery;
    setState(fromQuery);
  }, []);

  // v3d-сцена: ленивый импорт three.js/движка, cleanup destroy (StrictMode-safe).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let handle: Scene3dHandle | null = null;
    let prepared = false;
    let lastCount = -1;
    let lastScan = 0;
    glowBaseRef.current = null;

    setStatus("loading");
    setStatusText("Загружаю сцену…");
    setError(null);

    const [cityX, cityZ] = metersAt(LAB_CITY_CENTER[0], LAB_CITY_CENTER[1]);
    const tileCache = new Map<string, TileBounds>();
    const windowRect: WorldRect = {
      minX: cityX + LAB_TILE_WINDOW.minX,
      maxX: cityX + LAB_TILE_WINDOW.maxX,
      minZ: cityZ + LAB_TILE_WINDOW.minZ,
      maxZ: cityZ + LAB_TILE_WINDOW.maxZ,
    };

    const onFrame = (ctx: {
      scene: Scene3dHandle["debug"]["scene"];
      renderer: Scene3dHandle["debug"]["renderer"];
      lod: LookUniforms;
    }) => {
      const { scene, renderer, lod } = ctx;
      if (!prepared) {
        prepared = true;
        prepareScene(scene);
        const glow = lod.uWindowGlow?.value;
        glowBaseRef.current = glow
          ? { x: glow.x, y: glow.y, z: glow.z }
          : null;
        applyLookUniforms(lod, stateRef.current, glowBaseRef.current);
        applySceneColors(scene, stateRef.current);
        scaleBuildingMeshes(scene, LAB_HEIGHT_SCALE);
        applyTileWindow(scene, windowRect, tileCache);
      }
      // Прозрачный canvas под CSS-небо: держим каждый кадр (applyTimeOfDay
      // при Color-фоне мог бы вернуть заливку — фон у нас null).
      if (scene.background !== null) scene.background = null;
      if (renderer.getClearAlpha() !== 0) renderer.setClearColor(0x000000, 0);
      const now = performance.now();
      const count = scene.children.length;
      if (count !== lastCount || now - lastScan > 250) {
        lastCount = count;
        lastScan = now;
        scaleBuildingMeshes(scene, LAB_HEIGHT_SCALE);
        applyTileWindow(scene, windowRect, tileCache);
        // Материалы слоёв могли появиться позже первого кадра потока.
        applySceneColors(scene, stateRef.current);
      }
    };

    void (async () => {
      try {
        const mod = await import("../../world/v3d/scene3d");
        if (cancelled) return;
        handle = await mod.mountScene3d(host, {
          labels: false,
          plates: false,
          debug: false,
          selectionMode: "outline",
          palette: LAB_PALETTE_VARIANT,
          view: {
            cx: cityX + LAB_VIEW.offsetX,
            cz: cityZ + LAB_VIEW.offsetZ,
            height: LAB_VIEW.height,
          },
          camera: {
            elevationDeg: LAB_CAMERA.elevationDeg,
            azimuthDeg: LAB_CAMERA.azimuthDeg,
            targetY: LAB_CAMERA.targetY,
            distance: LAB_CAMERA.distance,
          },
          lodHeights: {
            far: LAB_LOD_HEIGHTS.far,
            near: LAB_LOD_HEIGHTS.near,
          },
          onStatus: (text) => {
            if (!cancelled && text) setStatusText(text);
          },
          onFrame,
        });
        if (cancelled) {
          handle.destroy();
          handle = null;
          return;
        }
        handleRef.current = handle;
        handle.setLayers({ redzones: false, shadows: false });
        handle.setTimeOfDay(labTimeOfDay(stateRef.current));
        // Небо рисует CSS-слой .lab-sky — canvas прозрачный.
        handle.debug.scene.background = null;
        handle.debug.renderer.setClearColor(0x000000, 0);
        await handle.waitForStream(STREAM_TIMEOUT_MS);
        if (cancelled) return;
        const snap = handle.snapshot();
        if (!(snap.buildings > 0)) {
          throw new Error("данные не загрузились: в кадре нет домов");
        }
        applyLookUniforms(handle.debug.lod, stateRef.current, glowBaseRef.current);
        applySceneColors(handle.debug.scene, stateRef.current);
        scaleBuildingMeshes(handle.debug.scene, LAB_HEIGHT_SCALE);
        applyTileWindow(handle.debug.scene, windowRect, tileCache);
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
    };
  }, [retryToken]);

  // Смена состояния: свет таймлайна + настроенческие краски материалов.
  // stateRef ведёт selectState/URL-эффект; здесь только применяем к сцене.
  useEffect(() => {
    const handle = handleRef.current;
    if (!handle || status !== "ready") return;
    const current = stateRef.current;
    handle.setTimeOfDay(labTimeOfDay(current));
    applyLookUniforms(handle.debug.lod, current, glowBaseRef.current);
    applySceneColors(handle.debug.scene, current);
  }, [state, status]);

  const selectState = useCallback((next: LabState) => {
    stateRef.current = next;
    setState(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("state", next);
      window.history.replaceState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }, []);

  const ready = status === "ready";
  const meta = labHud(state);

  return (
    <div className="lab-page">
      <div
        ref={rootRef}
        className="lab-root"
        data-testid="world3d-lab"
        data-state={state}
        data-v3d-ready={ready ? "1" : "0"}
      >
        <div className="lab-sky" aria-hidden />
        <div
          ref={hostRef}
          className="lab-host"
          aria-label="3D-сцена Москвы: Москва-Сити в мгле"
        />

        <div className="lab-overlays" aria-hidden>
          <div className="lab-sun" />
          <div className="lab-cloud lab-cloud--a" />
          <div className="lab-cloud lab-cloud--b" />
          <div className="lab-cloud lab-cloud--c" />
          <div className="lab-neon-source lab-neon-source--cyan" />
          <div className="lab-neon-source lab-neon-source--mag" />

          <div className="lab-haze lab-haze--high" />
          <div className="lab-haze lab-haze--mid" />
          <div className="lab-haze lab-haze--low" />

          <div className="lab-ground">
            <div className="lab-quay" />
            <div className="lab-water">
              <div className="lab-refl lab-refl--d" />
              <div className="lab-refl lab-refl--a">
                <span className="lab-refl-warm" />
              </div>
              <div className="lab-refl lab-refl--b">
                <span className="lab-refl-warm" />
              </div>
              <div className="lab-refl lab-refl--c">
                <span className="lab-refl-warm" />
              </div>
              <div className="lab-refl-cyan" />
              <div className="lab-refl-mag" />
              <div className="lab-sunpath" />
            </div>
            <div className="lab-road">
              <span className="lab-road-streak lab-road-streak--a" />
              <span className="lab-road-streak lab-road-streak--b" />
              <span className="lab-road-streak lab-road-streak--c" />
            </div>
          </div>

          <div className="lab-fog lab-fog--a" />
          <div className="lab-fog lab-fog--b" />
          <div className="lab-fog lab-fog--c" />
          <div className="lab-vignette" />
        </div>

        <div className="lab-hud" aria-hidden>
          <span className="lab-tick lab-tick--tl" />
          <span className="lab-tick lab-tick--tr" />
          <span className="lab-tick lab-tick--bl" />
          <span className="lab-tick lab-tick--br" />
          <div className="lab-hud-row lab-hud-row--top">
            <span data-testid="lab-hud-label">{meta.label}</span>
            <span data-testid="lab-hud-time">{meta.time}</span>
          </div>
          <div className="lab-hud-row lab-hud-row--bottom">
            <span className="lab-hud-signal" data-testid="lab-hud-signal">
              {meta.signal}
            </span>
            <span>МОСКВА-СИТИ</span>
          </div>
        </div>

        {status === "loading" ? (
          <div className="lab-status" role="status" data-testid="lab-status">
            <span className="lab-status__dot" aria-hidden />
            <span>{statusText || "Загружаю сцену…"}</span>
          </div>
        ) : null}

        {status === "error" ? (
          <div className="lab-error" role="alert" data-testid="lab-error">
            <span className="lab-error__title">Сцена не загрузилась</span>
            <span className="lab-error__text">{error}</span>
            <button
              type="button"
              className="lab-retry"
              data-testid="lab-retry"
              onClick={() => setRetryToken((value) => value + 1)}
            >
              Повторить
            </button>
          </div>
        ) : null}
      </div>

      <div className="lab-review" data-testid="lab-review">
        <p className="lab-review-note">
          LAB-1a // LOOK-DEV // МОСКВА-СИТИ · 390×844 · {meta.name}
        </p>
        <div
          className="lab-buttons"
          role="group"
          aria-label="Состояние погоды lab-кадра"
        >
          {LAB_STATES.map((id) => (
            <button
              key={id}
              type="button"
              className={
                id === state
                  ? "lab-state-btn lab-state-btn--active"
                  : "lab-state-btn"
              }
              data-testid="lab-state-btn"
              data-state={id}
              aria-pressed={id === state}
              aria-label={`Показать состояние: ${LAB_STATE_META[id].name}`}
              onClick={() => selectState(id)}
            >
              {LAB_STATE_META[id].name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
