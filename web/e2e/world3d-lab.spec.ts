import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world3d/lab — Lab-1a: look-dev «Тягучая ночь / Мгла» на движке v3d и
// наших PMTiles. Мобильный 390×844; headless SwiftShader медленный, поэтому
// таймауты щедрые, проверяем функциональность, а не fps.
test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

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

type LabGlobal = {
  ready?: boolean;
  snapshot?: () => { buildings: number; tiles: number; labels: number };
  currentView?: () => { cx: number; cz: number; height: number; settled: boolean };
  layers?: () => { redzones?: boolean; shadows?: boolean };
  debug?: {
    scene?: { background?: unknown };
    lod?: { uMoodTintMix?: { value: number }; uWindowNight?: { value: number } };
  };
};

async function waitLabReady(page: Page) {
  const root = page.locator('[data-testid="world3d-lab"]');
  await expect(page.locator("[data-v3d-canvas]")).toBeVisible({ timeout: 90_000 });
  await expect(root).toHaveAttribute("data-v3d-ready", "1", {
    timeout: 120_000,
  });
  return root;
}

test("/world3d/lab: night-fog грузится на наших PMTiles, HUD, переключение состояний", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto("world3d/lab/?state=night-fog");
  const root = await waitLabReady(page);
  await expect(root).toHaveAttribute("data-state", "night-fog");

  // Кадр 390×844: canvas занимает весь кадр, горизонтального скролла нет.
  const layout = await page.evaluate(() => {
    const canvas = document.querySelector("[data-v3d-canvas]");
    const rect = canvas?.getBoundingClientRect();
    return {
      canvasW: rect ? Math.round(rect.width) : 0,
      canvasH: rect ? Math.round(rect.height) : 0,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    };
  });
  expect(layout.canvasW).toBe(390);
  expect(layout.canvasH).toBe(844);
  expect(layout.scrollWidth).toBe(layout.innerWidth);

  // HUD ночи: «МГЛА // НОЧЬ», 02:14, сигнал — циан (без лайма).
  await expect(page.getByTestId("lab-hud-label")).toBeVisible();
  await expect(page.getByTestId("lab-hud-label")).toHaveText("МГЛА // НОЧЬ");
  await expect(page.getByTestId("lab-hud-time")).toHaveText("02:14");
  await expect(page.getByTestId("lab-hud-signal")).toHaveText("СИГНАЛ // ЦИАН");
  await expect(page.getByTestId("lab-hud-signal")).toHaveCSS(
    "color",
    "rgb(88, 214, 216)",
  );
  await expect(root).toContainText("МОСКВА-СИТИ");

  // Сцена v3d: наш handle, дома/тайлы на месте, без выносок и redzones.
  const info = await page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: LabGlobal })
      .__v2Scene3d;
    const snap = handle?.snapshot?.();
    return {
      ready: handle?.ready === true,
      buildings: snap?.buildings ?? 0,
      tiles: snap?.tiles ?? 0,
      labels: snap?.labels ?? -1,
      layers: handle?.layers?.(),
      view: handle?.currentView?.(),
      transparent: handle?.debug?.scene?.background === null,
      hasMapLibreCanvas: document.querySelectorAll(".maplibregl-canvas").length,
    };
  });
  expect(info.ready).toBe(true);
  expect(info.buildings).toBeGreaterThan(0);
  expect(info.tiles).toBeGreaterThan(0);
  expect(info.labels).toBe(0);
  expect(info.layers?.redzones).toBe(false);
  expect(info.layers?.shadows).toBe(false);
  expect(info.transparent).toBe(true);
  expect(info.hasMapLibreCanvas).toBe(0);
  expect(info.view?.height).toBe(1900);

  // Только наши PMTiles под basePath; без maplibre, Open-Meteo и index.json.gz.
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
  expect(requests.some((url) => /open-meteo/i.test(url))).toBe(false);
  expect(requests.some((url) => url.includes("/data/index.json.gz"))).toBe(false);
  // Никаких сторонних origin: все http(s)-запросы — к нашему сайту.
  const origin = new URL(page.url()).origin;
  for (const url of requests) {
    if (!/^https?:/i.test(url)) continue;
    expect(new URL(url).origin, url).toBe(origin);
    expect(new URL(url).pathname.startsWith("/karta-okruzheniya/")).toBe(true);
  }

  // Кнопки состояний — вне кадра, тач-цели ≥ 44px.
  const sunnyBtn = page.locator(
    '[data-testid="lab-state-btn"][data-state="sunny"]',
  );
  const overcastBtn = page.locator(
    '[data-testid="lab-state-btn"][data-state="overcast"]',
  );
  const nightBtn = page.locator(
    '[data-testid="lab-state-btn"][data-state="night-fog"]',
  );
  await expect(page.getByTestId("lab-state-btn")).toHaveCount(3);
  for (const btn of [nightBtn, sunnyBtn, overcastBtn]) {
    const box = await btn.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expect(root).toHaveAttribute("data-state", "night-fog");
  await expect(nightBtn).toHaveAttribute("aria-pressed", "true");

  // sunny: HUD, свет и URL меняются синхронно.
  await sunnyBtn.click();
  await expect(root).toHaveAttribute("data-state", "sunny");
  await expect(page.getByTestId("lab-hud-label")).toHaveText("ЯСНО // ДЕНЬ");
  await expect(page.getByTestId("lab-hud-time")).toHaveText("10:20");
  await expect(page.getByTestId("lab-hud-signal")).toHaveText("СИГНАЛ // ЯНТАРЬ");
  await expect(page.getByTestId("lab-hud-signal")).toHaveCSS(
    "color",
    "rgb(181, 96, 31)",
  );
  await expect(sunnyBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/[?&]state=sunny/);

  // overcast: «МГЛА // ДЕНЬ», 07:40, сигнал — янтарь.
  await overcastBtn.click();
  await expect(root).toHaveAttribute("data-state", "overcast");
  await expect(page.getByTestId("lab-hud-label")).toHaveText("МГЛА // ДЕНЬ");
  await expect(page.getByTestId("lab-hud-time")).toHaveText("07:40");
  await expect(page.getByTestId("lab-hud-signal")).toHaveText("СИГНАЛ // ЯНТАРЬ");
  await expect(page.getByTestId("lab-hud-signal")).toHaveCSS(
    "color",
    "rgb(176, 106, 30)",
  );
  await expect(page).toHaveURL(/[?&]state=overcast/);

  // Возврат в ночь: uMoodTintMix снова полный (силуэт), HUD ночи.
  await nightBtn.click();
  await expect(root).toHaveAttribute("data-state", "night-fog");
  await expect(page.getByTestId("lab-hud-label")).toHaveText("МГЛА // НОЧЬ");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const handle = (window as unknown as { __v2Scene3d?: LabGlobal })
          .__v2Scene3d;
        return handle?.debug?.lod?.uMoodTintMix?.value ?? -1;
      }),
    )
    .toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const handle = (window as unknown as { __v2Scene3d?: LabGlobal })
          .__v2Scene3d;
        return handle?.debug?.lod?.uWindowNight?.value ?? -1;
      }),
    )
    .toBeGreaterThan(0.9);

  expect(errors).toEqual([]);
});

test("/world3d/lab: ?state=sunny открывается сразу, HUD и сцена без ошибок", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);

  await page.goto("world3d/lab/?state=sunny");
  const root = await waitLabReady(page);
  await expect(root).toHaveAttribute("data-state", "sunny");
  await expect(page.getByTestId("lab-hud-label")).toHaveText("ЯСНО // ДЕНЬ");
  await expect(page.getByTestId("lab-hud-time")).toHaveText("10:20");
  await expect(page.getByTestId("lab-hud-signal")).toHaveText("СИГНАЛ // ЯНТАРЬ");

  const info = await page.evaluate(() => {
    const handle = (window as unknown as { __v2Scene3d?: LabGlobal })
      .__v2Scene3d;
    const snap = handle?.snapshot?.();
    return {
      ready: handle?.ready === true,
      buildings: snap?.buildings ?? 0,
      transparent: handle?.debug?.scene?.background === null,
      state: document
        .querySelector('[data-testid="world3d-lab"]')
        ?.getAttribute("data-state"),
    };
  });
  expect(info.ready).toBe(true);
  expect(info.buildings).toBeGreaterThan(0);
  expect(info.transparent).toBe(true);
  expect(info.state).toBe("sunny");

  expect(errors).toEqual([]);
});
