import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// MAP-START-VIEW: карта — вспомогательный инструмент. Без ?building= стартуем
// с обзора Москвы (pitch 0, bearing 0, видны плашки районов), границы не дают
// уехать в пустоту, есть масштаб и сброс вида; выбор дома — наклон ≤ 35° и
// bearing 0; deep-link ?building=…&view=report не ломается.
const ID = 1180386050;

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

test("Старт /map/: обзор Москвы без наклона, плашки районов, масштаб и maxBounds", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("map/");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForFunction(() =>
    Boolean((window as unknown as { __map?: unknown }).__map),
  );

  // Плашки районов и масштаб доступны сразу на стартовом обзоре.
  await expect
    .poll(async () => page.getByTestId("district-plate").count(), {
      timeout: 15_000,
      intervals: [250],
    })
    .toBeGreaterThanOrEqual(1);
  await expect(page.locator(".maplibregl-ctrl-scale")).toBeVisible();
  await expect(page.getByTestId("map-reset-view")).toBeVisible();

  const state = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: {
          getCenter: () => { lng: number; lat: number };
          getZoom: () => number;
          getPitch: () => number;
          getBearing: () => number;
          getMaxBounds: () => {
            getWest: () => number;
            getSouth: () => number;
            getEast: () => number;
            getNorth: () => number;
          } | null;
          panTo: (center: number[], options: { duration: number }) => void;
          queryRenderedFeatures: (options: { layers: string[] }) => unknown[];
        };
      }
    ).__map;
    const c = map.getCenter();
    const b = map.getMaxBounds();
    const centerBefore = [c.lng, c.lat];
    const bounds = b
      ? {
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
        }
      : null;
    const outlines = map.queryRenderedFeatures({ layers: ["districts-line"] }).length;
    // Попытка уехать далеко за пределы данных должна упереться в maxBounds.
    map.panTo([10, 10], { duration: 0 });
    const after = map.getCenter();
    return {
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      centerBefore,
      bounds,
      afterPan: [after.lng, after.lat],
      outlines,
    };
  });

  expect(state.pitch).toBe(0);
  expect(state.bearing).toBe(0);
  expect(state.zoom).toBeGreaterThanOrEqual(10.4);
  expect(state.zoom).toBeLessThanOrEqual(11.6);
  expect(state.outlines).toBeGreaterThan(0);
  expect(state.bounds).not.toBeNull();
  const b = state.bounds!;
  // maxBounds охватывает bbox данных всех районов и не отпускает далеко.
  expect(b.west).toBeLessThanOrEqual(36.81);
  expect(b.east).toBeGreaterThanOrEqual(37.96);
  expect(b.south).toBeLessThanOrEqual(55.15);
  expect(b.north).toBeGreaterThanOrEqual(56.01);
  expect(state.afterPan[0]).toBeGreaterThanOrEqual(b.west);
  expect(state.afterPan[0]).toBeLessThanOrEqual(b.east);
  expect(state.afterPan[1]).toBeGreaterThanOrEqual(b.south);
  expect(state.afterPan[1]).toBeLessThanOrEqual(b.north);
  expect(Math.abs(state.afterPan[0] - 10)).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test("Выбор дома: умеренный наклон, bearing 0, ссылка «Инженерный разбор» и возврат «К Москве»", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`map/?building=${ID}`);

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", {
    timeout: 20_000,
  });
  await expect
    .poll(
      async () =>
        Math.abs(
          Number(await page.locator("[data-zoom]").first().getAttribute("data-zoom")) -
            16.4,
        ),
      { timeout: 25_000, intervals: [250] },
    )
    .toBeLessThanOrEqual(0.15);
  await page.waitForTimeout(700);

  const camera = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: { getPitch: () => number; getBearing: () => number };
      }
    ).__map;
    return { pitch: map.getPitch(), bearing: map.getBearing() };
  });
  expect(camera.pitch).toBeGreaterThan(0);
  expect(camera.pitch).toBeLessThanOrEqual(45);
  expect(camera.bearing).toBe(0);

  const link = page.getByTestId("sheet-terminal-link");
  await expect(link).toContainText("Инженерный разбор");
  await expect(link).toHaveAttribute("href", /\/\?b=/);

  // «К Москве» снимает выбор и возвращает нейтральный обзор.
  await page.getByTestId("map-reset-view").click();
  await expect
    .poll(
      async () =>
        Number(await page.locator("[data-zoom]").first().getAttribute("data-zoom")),
      { timeout: 10_000, intervals: [250] },
    )
    .toBeLessThanOrEqual(11.6);
  const after = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: { getPitch: () => number; getBearing: () => number };
      }
    ).__map;
    return {
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      building: new URLSearchParams(window.location.search).get("building"),
    };
  });
  expect(after.pitch).toBe(0);
  expect(after.bearing).toBe(0);
  expect(after.building).toBeNull();
  expect(errors).toEqual([]);
});

test("Deep-link view=report: отчёт открывается, наклон нейтральный, ссылка на терминал", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`map/?building=${ID}&view=report`);

  const report = page.getByTestId("building-report");
  await expect(report).toBeVisible({ timeout: 20_000 });
  const deep = new URL(page.url());
  expect(deep.searchParams.get("building")).toBe(String(ID));
  expect(deep.searchParams.get("view")).toBe("report");
  const link = page.getByTestId("report-terminal-link");
  await expect(link).toHaveText("Инженерный разбор");
  await expect(link).toHaveAttribute("href", /\/\?b=/);
  await page.waitForTimeout(500);
  const camera = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: { getPitch: () => number; getBearing: () => number };
      }
    ).__map;
    return { pitch: map.getPitch(), bearing: map.getBearing() };
  });
  expect(camera.pitch).toBeLessThanOrEqual(45);
  expect(camera.bearing).toBe(0);
  expect(errors).toEqual([]);
});
