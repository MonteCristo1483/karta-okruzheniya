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
  center?: [number, number];
  homesV2: number;
  share7: number | null;
  status: string;
};

type Ring = [number, number][];
type DistrictGeometry =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };
type OutlineFeature = {
  properties: { id: number; center?: [number, number] };
  geometry: DistrictGeometry;
};

const PARSED = JSON.parse(
  readFileSync(resolve(process.cwd(), "public", "districts-summary.json"), "utf8"),
) as DistrictSummary[] | { districts: DistrictSummary[] };
const SUMMARY: DistrictSummary[] = Array.isArray(PARSED)
  ? PARSED
  : PARSED.districts;
const OUTLINES = JSON.parse(
  readFileSync(resolve(process.cwd(), "public", "district-outlines.geojson"), "utf8"),
) as { features: OutlineFeature[] };

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      (yi > lat) !== (yj > lat) &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, rings: Ring[]): boolean {
  if (!pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

function pointInGeometry(lon: number, lat: number, geometry: DistrictGeometry): boolean {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some((rings) => pointInPolygon(lon, lat, rings));
}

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
  const anchor = district!.center ?? [
    (bbox[0] + bbox[2]) / 2,
    (bbox[1] + bbox[3]) / 2,
  ];
  expect(Math.abs(center[0] - anchor[0])).toBeLessThanOrEqual(0.02);
  expect(Math.abs(center[1] - anchor[1])).toBeLessThanOrEqual(0.02);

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
          getLayer: (id: string) => { maxzoom?: number } | undefined;
          getZoom: () => number;
          queryRenderedFeatures: (options: { layers: string[] }) => unknown[];
        };
      }
    ).__map;
    return map
      ? {
          zoom: map.getZoom(),
          fill: Boolean(map.getLayer("districts-fill")),
          line: Boolean(map.getLayer("districts-line")),
          fillMaxzoom: map.getLayer("districts-fill")?.maxzoom,
          lineMaxzoom: map.getLayer("districts-line")?.maxzoom,
          fillRendered: map.queryRenderedFeatures({ layers: ["districts-fill"] }).length,
          lineRendered: map.queryRenderedFeatures({ layers: ["districts-line"] }).length,
        }
      : null;
  });
  expect(layersVisible?.zoom ?? 0).toBeGreaterThanOrEqual(13.4);
  expect(layersVisible?.fill).toBe(true);
  expect(layersVisible?.line).toBe(true);
  // Слои не просто существуют в стиле — за DISTRICT_PLATE_MAX_ZOOM (13.4)
  // они реально скрыты: maxzoom <= 13.45 и на z16.4 ничего не рендерится.
  expect(layersVisible?.fillMaxzoom ?? Infinity).toBeLessThanOrEqual(13.4501);
  expect(layersVisible?.lineMaxzoom ?? Infinity).toBeLessThanOrEqual(13.4501);
  expect(layersVisible?.fillRendered).toBe(0);
  expect(layersVisible?.lineRendered).toBe(0);
});

test("Районы: плашка и flyTo Некрасовки по center внутри полигона, а не по bbox-центру", async ({
  page,
}) => {
  const id = 1255577; // район Некрасовка: bbox-центр вне полигона
  const district = SUMMARY.find((d) => d.id === id);
  const feature = OUTLINES.features.find((f) => f.properties.id === id);
  expect(district, "Некрасовка есть в сводке").toBeTruthy();
  expect(feature, "Некрасовка есть в контурах").toBeTruthy();
  const center = district!.center;
  expect(center, "у Некрасовки есть center").toBeTruthy();
  const bbox = district!.bbox;
  const bboxCenter: [number, number] = [
    (bbox[0] + bbox[2]) / 2,
    (bbox[1] + bbox[3]) / 2,
  ];
  expect(
    pointInGeometry(bboxCenter[0], bboxCenter[1], feature!.geometry),
    "исходный bbox-центр Некрасовки вне её полигона",
  ).toBe(false);
  expect(
    pointInGeometry(center![0], center![1], feature!.geometry),
    "center Некрасовки внутри её полигона",
  ).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("map/");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForFunction(() =>
    Boolean((window as unknown as { __map?: unknown }).__map),
  );

  await jumpTo(page, center!, 13);
  const plate = page.locator(
    `[data-testid="district-plate"][data-district-id="${id}"]`,
  );
  await expect(plate).toBeVisible({ timeout: 15_000 });
  await plate.click();
  await page.waitForTimeout(1_200);

  const mapCenter = await page.evaluate(() => {
    const map = (
      window as unknown as {
        __map: { getCenter: () => { lng: number; lat: number } };
      }
    ).__map;
    const c = map.getCenter();
    return [c.lng, c.lat] as [number, number];
  });
  expect(
    Math.hypot(mapCenter[0] - center![0], mapCenter[1] - center![1]),
    "flyTo встал на center района",
  ).toBeLessThanOrEqual(0.02);
  expect(
    pointInGeometry(mapCenter[0], mapCenter[1], feature!.geometry),
    "центр камеры после клика внутри полигона Некрасовки",
  ).toBe(true);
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
