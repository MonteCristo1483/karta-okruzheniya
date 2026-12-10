import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Кассета слоёв: две ленты-таба (категории и зона пешком), тумблер включает
// всю категорию, пункт ленты только выбирает. Маршрутов в UI и в запросах нет.
const ID = 49553156;

const layerVisibility = (page: Page, layer: string) =>
  page.evaluate(
    (id) =>
      (window as unknown as { __map?: { getLayoutProperty: (l: string, p: string) => unknown } })
        .__map?.getLayoutProperty(id, "visibility") ?? null,
    layer,
  );

test("Слои: кассета категорий, тумблер включает все 4 слоя", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  // Две ленты, в первой — ровно две категории.
  await expect(page.getByRole("tablist")).toHaveCount(2);
  const categories = page
    .getByRole("tablist", { name: "Слои карты" })
    .getByRole("tab");
  await expect(categories).toHaveCount(2);
  await expect(page.getByRole("tab", { name: "Инфраструктура" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "Среда и риски" })).toHaveAttribute(
    "aria-selected",
    "false",
  );

  // По умолчанию инфраструктура включена не целиком: магазины выключены.
  const toggle = page.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-category-state]")).toHaveText(
    "3 из 4 · включить ещё",
  );

  // Клик по пункту — только выбор: состав и слои не меняются.
  await page.getByRole("tab", { name: "Среда и риски" }).click();
  await expect(page.getByRole("tab", { name: "Среда и риски" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-category-state]")).toHaveText(
    "2 слоя · включено",
  );
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  // Стрелки переключают пункт ленты, не трогая видимость слоёв.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Инфраструктура" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  // Тумблер включает категорию целиком, затем выключает.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-category-state]")).toHaveText(
    "4 слоя · включено",
  );
  await expect
    .poll(async () => layerVisibility(page, "poi-metro"))
    .toBe("visible");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-category-state]")).toHaveText(
    "4 слоя · выключено",
  );
  await expect
    .poll(async () => layerVisibility(page, "poi-metro"))
    .toBe("none");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-category-state]")).toHaveText(
    "4 слоя · включено",
  );
});

test("Зона: «10 мин» включает изохрону, повторное нажатие — выключает", async ({
  page,
}) => {
  await page.goto(`?building=${ID}`);
  await expect(page.locator("#building-sheet")).toHaveAttribute(
    "data-sheet",
    "open",
    { timeout: 20_000 },
  );
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });

  const ten = page.getByRole("tab", { name: "10 мин" });
  await expect(ten).toHaveAttribute("aria-selected", "false");
  await ten.click();
  await expect(ten).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-iso-state]")).toContainText("10 мин");

  // Полигон изохроны реально попал в источник карты.
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const map = (
            window as unknown as {
              __map?: { querySourceFeatures: (id: string) => unknown[] };
            }
          ).__map;
          return map ? map.querySourceFeatures("isochrone").length : 0;
        }),
      { timeout: 20_000, intervals: [250] },
    )
    .toBeGreaterThan(0);

  // Повторное нажатие снимает зону.
  await ten.click();
  await expect(ten).toHaveAttribute("aria-selected", "false");
  await expect(page.locator("[data-iso-state]")).toHaveText(
    "зона пешком не выбрана",
  );
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const map = (
            window as unknown as {
              __map?: { querySourceFeatures: (id: string) => unknown[] };
            }
          ).__map;
          return map ? map.querySourceFeatures("isochrone").length : 0;
        }),
      { timeout: 20_000, intervals: [250] },
    )
    .toBe(0);
});

test("Маршруты: при выборе дома нет запросов data/routes", async ({ page }) => {
  const routeRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/routes/")) routeRequests.push(request.url());
  });

  await page.goto(`?building=${ID}`);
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
