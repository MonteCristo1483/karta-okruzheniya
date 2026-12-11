import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Капсула-селектор: одна лента из 5 слотов (01–02 — группы слоёв POI,
// 03–05 — зона пешком). В каждой группе максимум один слот, повторный
// выбор активного — снимает. Маршрутов в UI и в запросах нет.
const ID = 49553156;

const layerVisibility = (page: Page, layer: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __map?: { getLayoutProperty: (l: string, p: string) => unknown } })
        .__map?.getLayoutProperty(id, "visibility") ?? null,
    layer,
  );

const isoFeatures = (page: Page) =>
  page.evaluate(() => {
    const map = (
      window as unknown as {
        __map?: { querySourceFeatures: (id: string) => unknown[] };
      }
    ).__map;
    return map ? map.querySourceFeatures("isochrone").length : 0;
  });

const option = (page: Page, name: string) =>
  page.getByRole("option", { name, exact: true });

test("Капсула: 5 слотов, 01 включает 4 POI, повторный выбор — снимает", async ({
  page,
}) => {
  await page.goto("map/");
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  // Одна капсула-листбокс ровно с пятью слотами.
  const capsule = page.getByRole("listbox", { name: "Селектор слоёв" });
  await expect(capsule).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(1);
  await expect(page.getByRole("option")).toHaveCount(5);
  await expect(page.getByRole("switch")).toHaveCount(0);

  // По умолчанию активна «Среда и риски»: парки и красные зоны на карте.
  await expect(option(page, "02 // Среда и риски")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(option(page, "01 // Инфраструктура")).toHaveAttribute(
    "aria-selected",
    "false",
  );
  await expect(page.locator("[data-layer-state]")).toHaveText("2 слоя включено");
  await expect(page.locator("[data-active-layer]")).toContainText("02 Среда");
  await expect.poll(async () => layerVisibility(page, "poi-parks")).toBe("visible");
  await expect.poll(async () => layerVisibility(page, "poi-metro")).toBe("none");

  // 01 переключает группу: инфраструктура целиком включается, среда гаснет.
  await option(page, "01 // Инфраструктура").click();
  await expect(option(page, "01 // Инфраструктура")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(option(page, "02 // Среда и риски")).toHaveAttribute(
    "aria-selected",
    "false",
  );
  await expect(page.locator("[data-layer-state]")).toHaveText("4 слоя включено");
  await expect(page.locator("[data-active-layer]")).toContainText("01 Инфра");
  for (const layer of [
    "poi-metro",
    "poi-schools",
    "poi-kindergartens",
    "poi-shops",
  ]) {
    await expect.poll(async () => layerVisibility(page, layer)).toBe("visible");
  }
  await expect.poll(async () => layerVisibility(page, "poi-parks")).toBe("none");

  // Повторный выбор активного слота снимает группу целиком.
  await option(page, "01 // Инфраструктура").click();
  await expect(option(page, "01 // Инфраструктура")).toHaveAttribute(
    "aria-selected",
    "false",
  );
  await expect(page.locator("[data-layer-state]")).toHaveText("выключено");
  await expect(page.locator("[data-active-layer]")).toContainText("Активно: нет");
  await expect.poll(async () => layerVisibility(page, "poi-metro")).toBe("none");
});

test("Капсула: 04 включает зону 10 мин, повторное нажатие — выключает", async ({
  page,
}) => {
  await page.goto(`map/?building=${ID}`);
  await expect(page.locator("#building-sheet")).toHaveAttribute(
    "data-sheet",
    "open",
    { timeout: 20_000 },
  );
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });

  const ten = option(page, "04 // Зона 10 мин");
  await expect(ten).toHaveAttribute("aria-selected", "false");
  await ten.click();
  await expect(ten).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-iso-state]")).toHaveText("полигон 10 мин");
  await expect(page.locator("[data-active-layer]")).toContainText("04 Зона 10");

  // Полигон изохроны реально попал в источник карты.
  await expect
    .poll(async () => isoFeatures(page), { timeout: 20_000, intervals: [250] })
    .toBeGreaterThan(0);

  // Переключение внутри группы зон: 03 снимает 04.
  await option(page, "03 // Зона 5 мин").click();
  await expect(option(page, "03 // Зона 5 мин")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(ten).toHaveAttribute("aria-selected", "false");
  await expect(page.locator("[data-iso-state]")).toHaveText("полигон 5 мин");
  await expect
    .poll(async () => isoFeatures(page), { timeout: 20_000, intervals: [250] })
    .toBeGreaterThan(0);

  // Повторное нажатие снимает зону.
  await option(page, "03 // Зона 5 мин").click();
  await expect(option(page, "03 // Зона 5 мин")).toHaveAttribute(
    "aria-selected",
    "false",
  );
  await expect(page.locator("[data-iso-state]")).toHaveText("выключено");
  await expect
    .poll(async () => isoFeatures(page), { timeout: 20_000, intervals: [250] })
    .toBe(0);
});

test("Капсула: ←/→ и Home/End ведут выбор по слотам", async ({ page }) => {
  await page.goto("map/");
  const infra = option(page, "01 // Инфраструктура");
  await expect(infra).toBeVisible();

  // Клик по 01 — фокус на слоте; стрелка вправо ведёт к соседнему 02.
  await infra.click();
  await expect(infra).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(option(page, "02 // Среда и риски")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(infra).toHaveAttribute("aria-selected", "false");

  await page.keyboard.press("End");
  await expect(option(page, "05 // Зона 15 мин")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("[data-active-layer]")).toContainText(
    "02 Среда · 05 Зона 15",
  );

  await page.keyboard.press("Home");
  await expect(option(page, "01 // Инфраструктура")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // Слои и зона — независимые группы: зона 15 остаётся включённой.
  await expect(option(page, "05 // Зона 15 мин")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("[data-active-layer]")).toContainText(
    "01 Инфра · 05 Зона 15",
  );
});

test("Маршруты: при выборе дома нет запросов data/routes", async ({ page }) => {
  const routeRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/routes/")) routeRequests.push(request.url());
  });

  await page.goto(`map/?building=${ID}`);
  await expect(page.locator("#building-sheet")).toHaveAttribute(
    "data-sheet",
    "open",
    { timeout: 20_000 },
  );
  await page.waitForTimeout(2_500);

  expect(routeRequests, "запросы маршрутов не уходят").toEqual([]);
  await expect
    .poll(async () => layerVisibility(page, "routes-line"))
    .toBe("none");
  await expect
    .poll(async () => layerVisibility(page, "routes-dots"))
    .toBe("none");
});
