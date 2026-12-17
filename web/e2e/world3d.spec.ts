import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world3d — P2: Three.js-сцена v3d на наших PMTiles + поиск, шторка V2,
// deep-link ?b= и погода/время/HUD. Мобильный 390×844; headless SwiftShader
// медленный, поэтому таймауты щедрые, проверяем функциональность, а не fps.
test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const SUNNY_WEATHER_FIXTURE = {
  current: {
    temperature_2m: -1.2,
    weather_code: 0,
    cloud_cover: 5,
    is_day: 1,
    precipitation: 0,
    wind_speed_10m: 2.1,
    wind_direction_10m: 180,
  },
  daily: {
    sunrise: ["2026-06-01T04:00"],
    sunset: ["2026-06-01T21:00"],
    daylight_duration: [61200],
  },
};

async function mockWeather(
  page: Page,
  options: {
    status?: number;
    body?: unknown;
    abort?: boolean;
    onRequest?: () => void;
  } = {},
) {
  await page.route("**/api.open-meteo.com/**", async (route) => {
    options.onRequest?.();
    if (options.abort) {
      await route.abort("aborted");
      return;
    }
    if (options.status && options.status >= 400) {
      await route.fulfill({
        status: options.status,
        contentType: "text/plain",
        body: "weather unavailable",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(options.body ?? SUNNY_WEATHER_FIXTURE),
    });
  });
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    const failure = req.failure();
    if (failure && /ERR_ABORTED|abort/i.test(failure.errorText)) return;
    errors.push(`${req.method()} ${req.url()}`);
  });
  return errors;
}

type View = { cx: number; cz: number; height: number; settled: boolean };
type Pick = {
  id: number;
  address: string | null;
  height: number;
  isHome?: boolean | null;
} | null;
type SceneGlobal = {
  ready?: boolean;
  snapshot?: () => {
    buildings: number;
    tiles: number;
    labels: number;
  };
  currentView?: () => View;
  pick?: (clientX: number, clientY: number) => Pick;
  selection?: () => { id: number | null; mode: string };
  layers?: () => { redzones?: boolean; shadows?: boolean };
  debug?: {
    lod?: {
      uWindowNight?: { value: number };
    };
  };
};

async function waitSceneReady(page: Page) {
  const root = page.locator(".world3d-root");
  await expect(page.locator("[data-v3d-canvas]")).toBeVisible({
    timeout: 60_000,
  });
  await expect(root).toHaveAttribute("data-v3d-ready", "1", {
    timeout: 120_000,
  });
  await expect(root).toHaveAttribute("data-scene-ready", "1");
  await expect(root).toHaveAttribute("data-map-loaded", "1");
  return root;
}

async function readView(page: Page): Promise<View | null> {
  return page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
      .__v2Scene3d;
    return handle?.currentView?.() ?? null;
  });
}

async function readSelectionId(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
      .__v2Scene3d;
    return handle?.selection?.().id ?? null;
  });
}

async function readNightMix(page: Page): Promise<number> {
  return page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
      .__v2Scene3d;
    return handle?.debug?.lod?.uWindowNight?.value ?? -1;
  });
}

// Ищем на canvas точку тапа по известному нежилому дому из тайла (в тайлах
// v3d is_home не проставлен — null, поэтому сверяем id с данными района Сити).
const KNOWN_NON_RESIDENTIAL_IDS = [105858736, 20264961, 74897886];

async function findPickTarget(page: Page): Promise<{
  x: number;
  y: number;
  id: number;
} | null> {
  return page.evaluate((knownIds: number[]) => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
      .__v2Scene3d;
    const el = document.querySelector<HTMLCanvasElement>("[data-v3d-canvas]");
    if (!handle?.pick || !el) return null;
    const rect = el.getBoundingClientRect();
    const wanted = new Set(knownIds);
    for (let y = 140; y < rect.height - 140; y += 8) {
      for (let x = 16; x < rect.width - 16; x += 8) {
        const hit = handle.pick(rect.left + x, rect.top + y);
        if (!hit) continue;
        if (wanted.has(hit.id)) {
          return { x: rect.left + x, y: rect.top + y, id: hit.id };
        }
      }
    }
    return null;
  }, KNOWN_NON_RESIDENTIAL_IDS);
}

test("/world3d: сцена грузится на наших PMTiles, без maplibre и /puls-moskvy, жесты и cleanup", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);

  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto("world3d/");
  const root = await waitSceneReady(page);
  await expect(root).toContainText("МИР // M3");
  await expect(root).toContainText("МОСКВА-СИТИ");
  await expect(page.getByRole("link", { name: /\/world/ })).toHaveAttribute(
    "href",
    "/karta-okruzheniya/world/",
  );
  // Атрибуция: OSM/PMTiles + Open-Meteo (CC BY 4.0).
  const attribution = page.getByTestId("world-attribution");
  await expect(attribution).toContainText("OpenStreetMap");
  await expect(attribution).toContainText("PMTiles");
  await expect(attribution).toContainText("Погода: Open-Meteo (CC BY 4.0)");

  const info = await page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
      .__v2Scene3d;
    const snap = handle?.snapshot?.();
    return {
      ready: handle?.ready === true,
      buildings: snap?.buildings ?? 0,
      tiles: snap?.tiles ?? 0,
      labels: snap?.labels ?? -1,
      layers: handle?.layers?.(),
      view: handle?.currentView?.(),
      hasMapLibreCanvas: document.querySelectorAll(".maplibregl-canvas").length,
    };
  });
  expect(info.ready).toBe(true);
  expect(info.buildings).toBeGreaterThan(0);
  expect(info.tiles).toBeGreaterThan(0);
  expect(info.labels).toBe(0);
  expect(info.layers?.redzones).toBe(true);
  expect(info.hasMapLibreCanvas).toBe(0);

  // Только наши PMTiles под basePath; без maplibre и чужих маршрутов.
  const pmtiles = [
    ...new Set(requests.filter((url) => url.includes(".pmtiles"))),
  ].sort();
  expect(pmtiles.length).toBeGreaterThan(0);
  for (const url of pmtiles) {
    const pathname = new URL(url).pathname;
    expect(pathname).toMatch(
      /^\/karta-okruzheniya\/data\/(buildings|basemap|overlays)\.pmtiles$/,
    );
  }
  expect(requests.some((url) => url.includes("puls-moskvy"))).toBe(false);
  expect(requests.some((url) => /maplibre/i.test(url))).toBe(false);

  // Драг — панорама (cx/cz), колесо — зум (height).
  const beforeDrag = await readView(page);
  await page.mouse.move(195, 420);
  await page.mouse.down();
  await page.mouse.move(275, 470, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const view = await readView(page);
      if (!view || !beforeDrag) return false;
      return (
        Math.abs(view.cx - beforeDrag.cx) > 1 ||
        Math.abs(view.cz - beforeDrag.cz) > 1
      );
    })
    .toBe(true);

  const beforeWheel = await readView(page);
  await page.mouse.move(195, 420);
  await page.mouse.wheel(0, -500);
  await expect
    .poll(async () => {
      const view = await readView(page);
      if (!view || !beforeWheel) return false;
      return view.height < beforeWheel.height - 1;
    })
    .toBe(true);

  // Pinch: два синтетических указателя расходятся → height уменьшается.
  const beforePinch = await readView(page);
  await page.evaluate(() => {
    const el = document.querySelector<HTMLCanvasElement>("[data-v3d-canvas]");
    if (!el) return;
    const fire = (type: string, pointerId: number, clientX: number, clientY: number) => {
      el.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: "touch",
          isPrimary: pointerId === 1,
          clientX,
          clientY,
          bubbles: true,
          cancelable: true,
          button: 0,
        }),
      );
    };
    fire("pointerdown", 1, 150, 400);
    fire("pointerdown", 2, 250, 400);
    fire("pointermove", 1, 100, 400);
    fire("pointermove", 2, 300, 400);
    fire("pointerup", 1, 100, 400);
    fire("pointerup", 2, 300, 400);
  });
  await expect
    .poll(async () => {
      const view = await readView(page);
      if (!view || !beforePinch) return false;
      return view.height < beforePinch.height - 1;
    })
    .toBe(true);

  // Уход на другую страницу: canvas и window-глобал исчезают.
  await page.getByRole("link", { name: /\/world/ }).click();
  await expect(page).toHaveURL(/\/karta-okruzheniya\/world\/$/, {
    timeout: 30_000,
  });
  await expect(page.locator("[data-v3d-canvas]")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __v2Scene3d?: unknown }).__v2Scene3d ===
        undefined,
    ),
  ).toBe(true);

  expect(errors).toEqual([]);
});

test("/world3d: ленивый поиск → V2-шторка 28121119, подлёт камеры и выделение", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);
  const indexRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/index.json.gz")) {
      indexRequests.push(request.url());
    }
  });

  await page.goto("world3d/");
  const root = await waitSceneReady(page);
  // До фокуса/ввода поиска индекс адресов не запрашивается.
  await page.waitForTimeout(500);
  expect(indexRequests).toEqual([]);

  const input = page.getByTestId("world-search-input");
  await expect(page.getByTestId("world-search")).toBeVisible();
  await expect(input).toHaveAttribute("aria-label", "Поиск дома по адресу");
  const inputStyle = await input.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      userSelect: style.userSelect,
    };
  });
  expect(inputStyle.fontSize).toBeGreaterThanOrEqual(16);
  expect(inputStyle.userSelect).not.toBe("none");

  await input.fill("Пресненская 12");
  await expect(page.getByTestId("world-search-results")).toBeVisible();
  const result = page.locator(
    '[data-testid="world-search-result"][data-result-id="28121119"]',
  );
  await expect(result).toBeVisible({ timeout: 20_000 });
  await expect(result).toContainText("Пресненская набережная, 12");
  expect(indexRequests.length).toBe(1);

  await result.click();

  // Дропдаун закрылся, шторка V2 открыта сразу в loading/ready.
  await expect(page.getByTestId("world-search-results")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "1");
  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId("world-sheet-address")).toContainText(
    "Пресненская набережная, 12",
  );
  await expect(sheet).toContainText("ID дома: 28121119");

  // Выделение и подлёт камеры к дому (focusBuilding, высота ~520 м).
  await expect
    .poll(() => readSelectionId(page), { timeout: 15_000 })
    .toBe(28121119);
  await expect(root).toHaveAttribute("data-focused-id", "28121119", {
    timeout: 30_000,
  });
  await expect
    .poll(async () => {
      const view = await readView(page);
      return view?.settled === true && view.height;
    })
    .toBeGreaterThan(300);
  const focusedView = await readView(page);
  expect(focusedView?.height ?? 0).toBeLessThan(800);

  // Реальный V2-разбор дома из поиска.
  await expect(page.getByTestId("world-sheet-score")).toContainText("5.9", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("world-sheet-reliability")).toContainText(
    "авторская эвристика · учтено 5 из 7 · не входит",
  );
  await expect(page.getByTestId("world-sheet-minuses")).toContainText(
    "Главные минусы",
  );
  await expect(page.getByTestId("world-sheet-checks")).toContainText(
    "Проверить лично",
  );
  await expect(page.getByTestId("world-sheet-unknown")).toContainText(
    "Что мы не знаем об этом доме",
  );
  await expect(sheet).toContainText("Почему такой балл");
  await expect(page.getByTestId("world-sheet-full-report")).toHaveAttribute(
    "href",
    "/karta-okruzheniya/r/?b=28121119",
  );
  await expect(page.getByTestId("world-sheet-source")).toContainText(
    "OpenStreetMap",
  );

  // Закрытие: шторка снята, выделение сброшено, поиск очищен.
  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await expect(root).toHaveAttribute("data-focused-id", "");
  await expect.poll(() => readSelectionId(page)).toBeNull();
  await expect(input).toHaveValue("");

  expect(errors).toEqual([]);
});

test("/world3d: deep-link ?b=28121119 открывает V2-разбор и фокусирует дом без index.json.gz", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);
  const indexRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/index.json.gz")) {
      indexRequests.push(request.url());
    }
  });

  await page.goto("world3d/?b=28121119");
  const root = await waitSceneReady(page);
  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("world-sheet-address")).toContainText(
    "Пресненская набережная, 12",
    { timeout: 40_000 },
  );
  await expect(sheet).toContainText("ID дома: 28121119");
  await expect(page.getByTestId("world-sheet-score")).toContainText("5.9", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("world-sheet-full-report")).toHaveAttribute(
    "href",
    "/karta-okruzheniya/r/?b=28121119",
  );
  await expect(root).toHaveAttribute("data-focused-id", "28121119", {
    timeout: 30_000,
  });
  await expect.poll(() => readSelectionId(page)).toBe(28121119);
  expect(indexRequests).toEqual([]);

  // Повторный вход/закрытие: шторка закрывается, ?b= не открывает её заново.
  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await page.waitForTimeout(300);
  await expect(sheet).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("/world3d: deep-link на нежилой дом — честный issue без выдуманного балла", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);
  const indexRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/index.json.gz")) {
      indexRequests.push(request.url());
    }
  });

  // 105858736 — нежилое здание (is_home=false) в данных района Сити.
  await page.goto("world3d/?b=105858736");
  const root = await waitSceneReady(page);
  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const issue = page.getByTestId("world-sheet-issue");
  await expect(issue).toBeVisible({ timeout: 60_000 });
  // Нежилой дом вне индекса жилых: честный отказ загрузки/не найден/нежилое,
  // без выдуманного балла (зависит от того, успел ли скан районов до дедлайна).
  await expect(issue).toContainText(
    /Нежилое здание|Дом не найден в открытых данных|Не удалось загрузить/,
  );
  await expect(page.getByTestId("world-sheet-score")).toHaveCount(0);
  await expect(page.getByTestId("world-sheet-full-report")).toHaveCount(0);
  await expect(sheet).not.toContainText("из 10");
  await expect(root).toHaveAttribute("data-sheet-open", "1");
  expect(indexRequests).toEqual([]);

  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("/world3d: тап по нежилому/неизвестному дому открывает шторку issue без балла", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);

  await page.goto("world3d/");
  const root = await waitSceneReady(page);
  const target = await findPickTarget(page);
  expect(target).not.toBeNull();

  // Мы специально ищем известный нежилой дом из данных района Сити —
  // в тайлах v3d is_home не проставлен, поэтому сверяем id.
  await page.mouse.click(target!.x, target!.y);
  await expect(root).toHaveAttribute("data-sheet-open", "1");
  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(`ID дома: ${target!.id}`);
  await expect.poll(() => readSelectionId(page)).toBe(target!.id);

  const issue = page.getByTestId("world-sheet-issue");
  await expect(issue).toBeVisible({ timeout: 40_000 });
  await expect(issue).toContainText(
    /Нежилое здание|Дом не найден в открытых данных|Не удалось загрузить/,
  );
  await expect(page.getByTestId("world-sheet-score")).toHaveCount(0);
  await expect(page.getByTestId("world-sheet-full-report")).toHaveCount(0);
  await expect(sheet).not.toContainText("из 10");

  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await expect.poll(() => readSelectionId(page)).toBeNull();

  expect(errors).toEqual([]);
});

test("/world3d: погода/время — sunny live, ручной выбор сохраняется, «Авто» и setTimeOfDay", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  const root = page.locator(".world3d-root");
  let weatherCalls = 0;
  await mockWeather(page, {
    onRequest: () => {
      weatherCalls += 1;
    },
  });

  await page.goto("world3d/");
  await waitSceneReady(page);
  await expect(root).toHaveAttribute("data-weather", "sunny");
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-source", "live", {
    timeout: 15_000,
  });
  await expect(root).toHaveAttribute("data-weather-manual", "0");
  expect(weatherCalls).toBe(1);
  await expect.poll(() => readNightMix(page)).toBeLessThan(0.1);

  const chip = page.getByTestId("world-weather-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("ПОГОДА // ЯСНО");
  await expect(chip).toContainText("−1°");

  const toggle = page.getByTestId("world-weather-toggle");
  const toggleBox = await toggle.boundingBox();
  expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await toggle.click();
  await expect(page.getByTestId("world-weather-panel")).toBeVisible();
  await expect(page.getByTestId("world-weather-option")).toHaveCount(6);
  await expect(page.getByTestId("world-weather-auto")).toBeVisible();
  const optionBox = await page
    .getByTestId("world-weather-option")
    .first()
    .boundingBox();
  expect(optionBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // Ручная ночь → ночная тема, сохранение, сцена уходит в ночь (02:30).
  await page
    .locator('[data-testid="world-weather-option"][data-state="clear-night"]')
    .click();
  await expect(root).toHaveAttribute("data-weather", "clear-night");
  await expect(root).toHaveAttribute("data-weather-theme", "night");
  await expect(root).toHaveAttribute("data-weather-manual", "1");
  await expect(root).toHaveAttribute("data-weather-source", "manual");
  await expect(page.getByTestId("world-weather-panel")).toHaveCount(0);
  await expect(chip).toContainText("ЯСНАЯ НОЧЬ");
  await expect(chip).toContainText("РУЧН");
  await expect
    .poll(() => readNightMix(page), { timeout: 10_000 })
    .toBeGreaterThan(0.9);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_manual"),
    ),
  ).toBe("clear-night");

  // Reload: ручной выбор не перезаписывается автосинхронизацией, сеть не зовётся.
  await page.reload();
  await waitSceneReady(page);
  await expect(root).toHaveAttribute("data-weather", "clear-night", {
    timeout: 15_000,
  });
  await expect(root).toHaveAttribute("data-weather-theme", "night");
  await expect(root).toHaveAttribute("data-weather-manual", "1");
  await expect(root).toHaveAttribute("data-weather-source", "manual");
  await expect
    .poll(() => readNightMix(page), { timeout: 15_000 })
    .toBeGreaterThan(0.9);
  expect(weatherCalls).toBe(1);

  // Сброс на «Авто»: снова sunny/день из кэша, сеть не нужна.
  await toggle.click();
  await page.getByTestId("world-weather-auto").click();
  await expect(root).toHaveAttribute("data-weather", "sunny", {
    timeout: 10_000,
  });
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-manual", "0");
  await expect(root).toHaveAttribute("data-weather-source", "cache");
  await expect(chip).toContainText("ПОГОДА // ЯСНО");
  await expect
    .poll(() => readNightMix(page), { timeout: 10_000 })
    .toBeLessThan(0.1);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_manual"),
    ),
  ).toBe("auto");
  expect(weatherCalls).toBe(1);
  await expect(page.getByTestId("world-weather-panel")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("/world3d: ошибка Open-Meteo 500/abort → позитивный фолбэк sunny", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  const root = page.locator(".world3d-root");
  let weatherCalls = 0;
  await page.route("**/api.open-meteo.com/**", async (route) => {
    weatherCalls += 1;
    if (weatherCalls === 1) {
      await route.fulfill({
        status: 500,
        contentType: "text/plain",
        body: "weather unavailable",
      });
      return;
    }
    await route.abort("aborted");
  });

  await page.goto("world3d/");
  await waitSceneReady(page);
  await expect.poll(() => weatherCalls, { timeout: 15_000 }).toBe(1);
  await expect(root).toHaveAttribute("data-weather", "sunny");
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-source", "fallback");
  await expect(page.getByTestId("world-weather-chip")).toContainText(
    "ПОГОДА // ЯСНО",
  );
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_cache_v1"),
    ),
  ).toBeNull();

  // «Авто» после ошибки: второй запрос (abort) — снова честный sunny.
  await page.getByTestId("world-weather-toggle").click();
  await page.getByTestId("world-weather-auto").click();
  await expect.poll(() => weatherCalls, { timeout: 15_000 }).toBe(2);
  await expect(root).toHaveAttribute("data-weather", "sunny");
  await expect(root).toHaveAttribute("data-weather-source", "fallback");
  await expect(root).toHaveAttribute("data-weather-manual", "0");

  // Мок 500 браузер пишет в консоль как сетевую ошибку ресурса; своих
  // console.error/pageerror/неожиданных requestfailed быть не должно.
  const unexpected = errors.filter(
    (line) => !/Failed to load resource.*500/.test(line),
  );
  expect(unexpected).toEqual([]);
});
