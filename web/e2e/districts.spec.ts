import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Районы: на обзорном зуме 12 — бумажные плашки медианы индекса (не больше
// 12, с каллизией), клик по плашке перелетает в район, на уровне дома 16.4
// плашек и контуров нет.
type DistrictSummary = {
  id: number;
  name: string;
  bbox: [number, number, number, number];
  homesV2: number;
  share7: number | null;
  status: string;
};

const PARSED = JSON.parse(
  readFileSync(resolve(process.cwd(), "public", "districts-summary.json"), "utf8"),
) as DistrictSummary[] | { districts: DistrictSummary[] };
const SUMMARY: DistrictSummary[] = Array.isArray(PARSED)
  ? PARSED
  : PARSED.districts;

const CENTER: [number, number] = [37.62, 55.76];

// Плашки районов не должны пересекаться с HUD-капсулой слоёв ([data-layers-capsule]).
const plateHudOverlaps = (page: Page) =>
  page.evaluate(() => {
    const capsule = document.querySelector("[data-layers-capsule]");
    if (!capsule) return [{ id: "no-capsule", left: 0, top: 0, right: 0, bottom: 0 }];
    const hud = capsule.getBoundingClientRect();
    const plates = Array.from(document.querySelectorAll('[data-testid="district-plate"]'));
    return plates
      .filter((plate) => {
        const r = plate.getBoundingClientRect();
        return (
          r.left < hud.right &&
          r.right > hud.left &&
          r.top < hud.bottom &&
          r.bottom > hud.top
        );
      })
      .map((plate) => {
        const r = plate.getBoundingClientRect();
        return {
          id: plate.getAttribute("data-district-id"),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
        };
      });
  });

const jumpTo = (
  page: Page,
  center: [number, number],
  zoom: number,
) =>
  page.evaluate(
    ({ center, zoom }) => {
      const map = (
        window as unknown as {
          __map?: { jumpTo: (options: { center: number[]; zoom: number }) => void };
        }
      ).__map;
      map?.jumpTo({ center, zoom });
    },
    { center, zoom },
  );

test("Районы: плашки медианы на z12, перелёт по клику, пусто на z16.4", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("map/");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForFunction(() =>
    Boolean((window as unknown as { __map?: unknown }).__map),
  );

  await jumpTo(page, CENTER, 12);

  const plates = page.getByTestId("district-plate");
  await expect
    .poll(async () => plates.count(), { timeout: 15_000, intervals: [250] })
    .toBeGreaterThanOrEqual(5);
  const count = await plates.count();
  expect(count, "плашек не больше 12").toBeLessThanOrEqual(12);
  expect(
    await plateHudOverlaps(page),
    "на десктопе плашки не пересекаются с HUD-капсулой",
  ).toEqual([]);

  // Плашка показывает долю домов с индексом ≥7: «≥7» и число 0..100 рядом.
  const plateTexts = await plates.allTextContents();
  const sharePlates = plateTexts.filter((text) => text.includes("≥7"));
  expect(sharePlates.length, "на плашках есть пометка ≥7").toBeGreaterThan(0);
  for (const text of sharePlates) {
    // Текст плашки: «<район>v2<доля>%≥7медиана …». Долю берём из префикса
    // перед «≥7», чтобы «v2» не приклеилась к числу.
    const before = text.slice(0, text.indexOf("≥7"));
    const match = before.match(/v2(\d{1,3})%$/);
    expect(match, `доля с пометкой ≥7 в «${text}»`).toBeTruthy();
    const number = Number(match![1]);
    expect(number, `доля 0..100 в «${text}»`).toBeGreaterThanOrEqual(0);
    expect(number, `доля 0..100 в «${text}»`).toBeLessThanOrEqual(100);
  }

  const districtId = Number(await plates.first().getAttribute("data-district-id"));
  const district = SUMMARY.find((d) => d.id === districtId);
  expect(district, "район первой плашки есть в сводке").toBeTruthy();
  const bbox = district!.bbox;

  await plates.first().click();
  await page.waitForTimeout(1_200);

  await expect
    .poll(
      async () => Number(await page.locator("[data-zoom]").first().getAttribute("data-zoom")),
      { timeout: 10_000, intervals: [200] },
    )
    .toBeGreaterThanOrEqual(11.5);
  const zoom = Number(
    await page.locator("[data-zoom]").first().getAttribute("data-zoom"),
  );
  expect(zoom, "после клика зум района").toBeLessThanOrEqual(13.4);

  const center = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: { getCenter: () => { lng: number; lat: number } };
      }
    ).__map;
    const c = map.getCenter();
    return [c.lng, c.lat];
  });
  expect(Math.abs(center[0] - (bbox[0] + bbox[2]) / 2)).toBeLessThanOrEqual(0.02);
  expect(Math.abs(center[1] - (bbox[1] + bbox[3]) / 2)).toBeLessThanOrEqual(0.02);

  // Уровень выбранного дома: ни плашек, ни контуров районов.
  await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map?: {
          jumpTo: (options: { center: number[]; zoom: number }) => void;
          getLayer: (id: string) => unknown;
        };
      }
    ).__map;
    map?.jumpTo({ center: [37.6, 55.75], zoom: 16.4 });
  });
  await page.waitForTimeout(700);
  await expect(plates).toHaveCount(0);
  const layersVisible = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map?: {
          getLayer: (id: string) => unknown;
          getZoom: () => number;
        };
      }
    ).__map;
    return map
      ? { zoom: map.getZoom(), fill: Boolean(map.getLayer("districts-fill")) }
      : null;
  });
  expect(layersVisible?.zoom ?? 0).toBeGreaterThanOrEqual(13.4);
  expect(layersVisible?.fill).toBe(true);
});

test("Районы: на мобильном 390x844 плашки не перекрываются капсулой слоёв на z12", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("map/");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForFunction(() =>
    Boolean((window as unknown as { __map?: unknown }).__map),
  );
  await expect(page.locator("[data-layers-capsule]")).toBeVisible();

  await jumpTo(page, CENTER, 12);

  const plates = page.getByTestId("district-plate");
  await expect
    .poll(async () => plates.count(), { timeout: 15_000, intervals: [250] })
    .toBeGreaterThanOrEqual(1);
  await expect
    .poll(async () => (await plateHudOverlaps(page)).length, {
      timeout: 5_000,
      intervals: [250],
    })
    .toBe(0);
  expect(
    await plateHudOverlaps(page),
    "на мобильном плашки не пересекаются с HUD-капсулой",
  ).toEqual([]);
});
