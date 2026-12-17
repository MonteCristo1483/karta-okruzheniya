import assert from "node:assert/strict";
import test from "node:test";
import {
  LAB_CAMERA,
  LAB_DEFAULT_STATE,
  LAB_HEIGHT_SCALE,
  LAB_LOOK,
  LAB_LOD_HEIGHTS,
  LAB_PALETTE_VARIANT,
  LAB_STATES,
  LAB_STATE_META,
  LAB_TILE_WINDOW,
  LAB_TIME_OF_DAY,
  LAB_VIEW,
  isLabState,
  labHud,
  labTimeOfDay,
  readLabState,
  type LabState,
} from "../app/world3d/lab/lab-state";

test("/world3d/lab Lab-1a: состояния, ?state= и дефолт night-fog", () => {
  assert.deepEqual([...LAB_STATES], ["night-fog", "sunny", "overcast"]);
  assert.equal(LAB_DEFAULT_STATE, "night-fog");
  assert.equal(readLabState(""), "night-fog");
  assert.equal(readLabState("?foo=1"), "night-fog");
  assert.equal(readLabState("?state=night-fog"), "night-fog");
  assert.equal(readLabState("?state=sunny"), "sunny");
  assert.equal(readLabState("?state=overcast"), "overcast");
  // Чужие/некорректные значения — честный фолбэк на дефолт, без исключений.
  assert.equal(readLabState("?state=golden"), "night-fog");
  assert.equal(readLabState("?state=SUNNY"), "night-fog");
  assert.equal(readLabState("?state="), "night-fog");
  assert.equal(isLabState("sunny"), true);
  assert.equal(isLabState("rain"), false);
  assert.equal(isLabState(null), false);
  assert.equal(isLabState(undefined), false);
});

test("/world3d/lab Lab-1a: HUD-мета состояний (монограмма/время/сигнал)", () => {
  assert.deepEqual(LAB_STATE_META["night-fog"], {
    name: "Ночь-мгла",
    label: "МГЛА // НОЧЬ",
    time: "02:14",
    signal: "СИГНАЛ // ЦИАН",
  });
  assert.equal(LAB_STATE_META.sunny.label, "ЯСНО // ДЕНЬ");
  assert.equal(LAB_STATE_META.sunny.time, "10:20");
  assert.equal(LAB_STATE_META.sunny.signal, "СИГНАЛ // ЯНТАРЬ");
  assert.equal(LAB_STATE_META.overcast.label, "МГЛА // ДЕНЬ");
  assert.equal(LAB_STATE_META.overcast.time, "07:40");
  assert.equal(LAB_STATE_META.overcast.signal, "СИГНАЛ // ЯНТАРЬ");

  for (const state of LAB_STATES) {
    const hud = labHud(state);
    assert.equal(hud, LAB_STATE_META[state]);
    assert.match(hud.time, /^\d{2}:\d{2}$/);
    assert.ok(hud.label.includes(" // "));
    assert.ok(hud.signal.startsWith("СИГНАЛ // "));
    // Один сигнал на состояние: ночь — циан, день/overcast — янтарь.
    if (state === "night-fog") assert.match(hud.signal, /ЦИАН/);
    else assert.match(hud.signal, /ЯНТАРЬ/);
  }
});

test("/world3d/lab Lab-1a: тайм-оф-дей (setTimeOfDay) по состояниям", () => {
  assert.deepEqual(LAB_TIME_OF_DAY, {
    "night-fog": 150,
    sunny: 720,
    overcast: 780,
  });
  assert.equal(labTimeOfDay("night-fog"), 150);
  assert.equal(labTimeOfDay("sunny"), 720);
  assert.equal(labTimeOfDay("overcast"), 780);
  // Ночь — 02:30, день — 12:00/13:00 по Москве.
  for (const state of LAB_STATES) {
    const minutes = labTimeOfDay(state);
    assert.ok(minutes >= 0 && minutes < 1440);
    if (state === "night-fog") assert.ok(minutes < 300);
    else assert.ok(minutes >= 720 && minutes <= 900);
  }
});

test("/world3d/lab Lab-1a: параметры камеры, LOD, масштаб и окно тайлов", () => {
  // Низкий подъём и азимут с юга/набережной (0° ± 20°).
  assert.ok(LAB_CAMERA.elevationDeg >= 8 && LAB_CAMERA.elevationDeg <= 14);
  assert.ok(Math.abs(LAB_CAMERA.azimuthDeg) <= 20);
  assert.equal(LAB_CAMERA.azimuthDeg, 0);
  assert.ok(LAB_CAMERA.targetY > 0 && LAB_CAMERA.targetY < LAB_VIEW.height);
  assert.ok(LAB_CAMERA.distance > LAB_VIEW.height);
  assert.ok(LAB_VIEW.height >= 900 && LAB_VIEW.height <= 2500);

  // LOD: opt-in пороги 4500/1800 дают почти полную экструзию при H кадра;
  // дефолтные P2 (2000/700) на этой высоте схлопнули бы город в план.
  assert.deepEqual(LAB_LOD_HEIGHTS, { far: 4500, near: 1800 });
  assert.ok(LAB_LOD_HEIGHTS.far > LAB_LOD_HEIGHTS.near);
  const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  const labMix = smoothstep(LAB_LOD_HEIGHTS.far, LAB_LOD_HEIGHTS.near, LAB_VIEW.height);
  const p2Mix = smoothstep(2000, 700, LAB_VIEW.height);
  assert.ok(labMix > 0.99, `heightMix=${labMix}`);
  assert.ok(p2Mix < 0.05, `p2Mix=${p2Mix}`);

  // Вертикальный масштаб силуэта — в заявленном коридоре 1.5–2.2.
  assert.ok(LAB_HEIGHT_SCALE >= 1.5 && LAB_HEIGHT_SCALE <= 2.2);

  // Окно тайлов — непустой прямоугольник.
  assert.ok(LAB_TILE_WINDOW.minX < LAB_TILE_WINDOW.maxX);
  assert.ok(LAB_TILE_WINDOW.minZ < LAB_TILE_WINDOW.maxZ);

  // Палитра движка — из существующих вариантов palette-3d.
  assert.equal(LAB_PALETTE_VARIANT, "clair2");
});

test("/world3d/lab Lab-1a: краски состояний без лайма и перекосов", () => {
  const hex = /^#[0-9a-f]{6}$/;
  for (const state of LAB_STATES) {
    const look = LAB_LOOK[state];
    for (const key of [
      "tint",
      "water",
      "green",
      "road",
      "tree",
      "outline",
    ] as const) {
      assert.match(look[key], hex, `${state}.${key}`);
      // Лайм/кислота (§10 мудборда) запрещены в любом виде.
      assert.notEqual(look[key].toLowerCase(), "#c0fe04");
      assert.notEqual(look[key].toLowerCase(), "#c9dd41");
    }
    assert.ok(look.tintMix >= 0 && look.tintMix <= 1);
    assert.ok(look.outlineOpacity >= 0 && look.outlineOpacity <= 1);
    assert.ok(look.windowGlow > 0 && look.windowGlow <= 1);
  }
  // Ночь — холодный тёмный силуэт целиком; день — приглушённый контур.
  assert.equal(LAB_LOOK["night-fog"].tintMix, 1);
  assert.ok(LAB_LOOK.sunny.outlineOpacity < 0.5);
  assert.ok(LAB_LOOK.overcast.outlineOpacity < 0.5);
  // Состояния действительно различаются краской.
  const states: LabState[] = [...LAB_STATES];
  const tints = new Set(states.map((state) => LAB_LOOK[state].tint));
  assert.equal(tints.size, states.length);
});
