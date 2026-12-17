import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world3d — P1: Three.js-сцена v3d на наших PMTiles (Москва-Сити).
// Мобильный 390×844; headless SwiftShader медленный, поэтому таймауты щедрые,
// проверяем функциональность (стрим, жесты, тап/HUD, запросы), а не fps.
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

async function mockWeather(page: Page) {
  await page.route("**/api.open-meteo.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(SUNNY_WEATHER_FIXTURE),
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
type Pick = { id: number; address: string | null; height: number } | null;
type SceneGlobal = {
  ready?: boolean;
  snapshot?: () => { buildings: number; tiles: number; labels: number };
  currentView?: () => View;
  pick?: (clientX: number, clientY: number) => Pick;
  selection?: () => { id: number | null; mode: string };
  layers?: () => { redzones?: boolean; shadows?: boolean };
};

test("/world3d: сцена грузится на наших PMTiles, без maplibre и /puls-moskvy", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await mockWeather(page);

  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto("world3d/");
  const root = page.locator(".world3d-root");
  const canvas = page.locator("[data-v3d-canvas]");
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  await expect(root).toHaveAttribute("data-v3d-ready", "1", { timeout: 120_000 });
  await expect(root).toHaveAttribute("data-scene-ready", "1");
  await expect(root).toContainText("МИР // M3");
  await expect(root).toContainText("МОСКВА-СИТИ");
  await expect(page.getByRole("link", { name: /\/world/ })).toHaveAttribute(
    "href",
    "/karta-okruzheniya/world/",
  );

  const info = await page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal }).__v2Scene3d;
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
  const pmtiles = [...new Set(requests.filter((url) => url.includes(".pmtiles")))].sort();
  expect(pmtiles.length).toBeGreaterThan(0);
  for (const url of pmtiles) {
    const pathname = new URL(url).pathname;
    expect(pathname).toMatch(
      /^\/karta-okruzheniya\/data\/(buildings|basemap|overlays)\.pmtiles$/,
    );
  }
  expect(requests.some((url) => url.includes("puls-moskvy"))).toBe(false);
  expect(requests.some((url) => /maplibre/i.test(url))).toBe(false);

  // Тап по видимому дому → подсветка + HUD-карточка; повторный тап снимает.
  const target = await page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: SceneGlobal }).__v2Scene3d;
    const el = document.querySelector<HTMLCanvasElement>("[data-v3d-canvas]");
    if (!handle?.pick || !el) return null;
    const rect = el.getBoundingClientRect();
    for (let y = 160; y < rect.height - 120; y += 12) {
      for (let x = 16; x < rect.width - 16; x += 12) {
        const hit = handle.pick(rect.left + x, rect.top + y);
        if (hit) return { x: rect.left + x, y: rect.top + y, id: hit.id };
      }
    }
    return null;
  });
  expect(target).not.toBeNull();
  await page.mouse.click(target!.x, target!.y);
  const card = page.locator(`[data-world3d-selected="${target!.id}"]`);
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText(`ДОМ // ${target!.id}`);
  await expect(card).toContainText("Полный разбор — в P2");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
          .__v2Scene3d;
        return handle?.selection?.().id ?? null;
      }),
    )
    .toBe(target!.id);

  // Повторный тап по тому же дому снимает выбор.
  await page.mouse.click(target!.x, target!.y);
  await expect(card).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const handle = (window as unknown as { __v2Scene3d?: SceneGlobal })
          .__v2Scene3d;
        return handle?.selection?.().id ?? null;
      }),
    )
    .toBeNull();

  // Драг — панорама (cx/cz), колесо — зум (height).
  const readView = (target: Page) =>
    target.evaluate(() => {
      const handle = (window as unknown as { __v2Scene3d?: SceneGlobal }).__v2Scene3d;
      return handle?.currentView?.() ?? null;
    });
  const beforeDrag = await readView(page);
  await page.mouse.move(195, 420);
  await page.mouse.down();
  await page.mouse.move(275, 470, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const view = await readView(page);
      if (!view || !beforeDrag) return false;
      return Math.abs(view.cx - beforeDrag.cx) > 1 || Math.abs(view.cz - beforeDrag.cz) > 1;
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
  await expect(page).toHaveURL(/\/karta-okruzheniya\/world\/$/, { timeout: 30_000 });
  await expect(page.locator("[data-v3d-canvas]")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { __v2Scene3d?: unknown }).__v2Scene3d === undefined,
    ),
  ).toBe(true);

  expect(errors).toEqual([]);
});
