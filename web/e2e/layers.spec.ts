import { test, expect } from "@playwright/test";

// Слои: одна горизонтальная полоса чипов под поиском, без бургера и панели.
// Все 7 переключателей видны сразу, полоса прокручивается по горизонтали,
// выбор не ломает карту, «Маршруты» переключает aria-checked.
test("Слои: полоса из 7 чипов, горизонтальный скролл, «Маршруты» переключается", async ({
  page,
}) => {
  await page.goto("./");

  // Бургер и выпадающая панель убраны.
  await expect(page.getByRole("button", { name: /^Слои/ })).toHaveCount(0);
  await expect(page.locator('[aria-controls="layers-panel"]')).toHaveCount(0);
  await expect(page.locator("#layers-panel")).toHaveCount(0);

  // Все 7 чипов на месте без кликов.
  const chips = page.getByRole("checkbox");
  await expect(chips).toHaveCount(7);
  for (const label of [
    "Школы",
    "Сады",
    "Парки",
    "Метро",
    "Магазины",
    "Красные зоны",
    "Маршруты",
  ]) {
    await expect(page.getByRole("checkbox", { name: label })).toBeVisible();
  }

  // Полоса — одна строка: все чипы на одной высоте.
  const boxes = await chips.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect()),
  );
  const top = boxes[0].top;
  for (const box of boxes) {
    expect(Math.abs(box.top - top), "чип в той же строке").toBeLessThan(2);
  }

  // Прокрутка по горизонтали, без переноса и без видимого скроллбара.
  const strip = page.locator('[data-layers-strip="1"]');
  await expect(strip).toBeVisible();
  const stripCss = await strip.evaluate((el) => {
    const s = getComputedStyle(el);
    return { overflowX: s.overflowX, flexWrap: s.flexWrap };
  });
  expect(stripCss.overflowX).toBe("auto");
  expect(stripCss.flexWrap).toBe("nowrap");

  // Выбрано по умолчанию 5 из 7 (как в данных).
  const checked = await chips.evaluateAll(
    (els) => els.filter((el) => el.getAttribute("aria-checked") === "true").length,
  );
  expect(checked).toBe(5);

  const routes = page.getByRole("checkbox", { name: "Маршруты" });
  await expect(routes).toHaveAttribute("aria-checked", "false");
  await routes.click();
  await expect(routes).toHaveAttribute("aria-checked", "true");
  // Соседние чипы не сбиваются, полоса не закрывается.
  await expect(chips).toHaveCount(7);
  await expect(page.getByRole("checkbox", { name: "Школы" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Карта не сломана полосой: канвас на месте.
  await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(1);

  await routes.click();
  await expect(routes).toHaveAttribute("aria-checked", "false");

  // На мобиле все 7 чипов в одной прокручиваемой строке: ширина полосы
  // больше экрана, но сама полоса не вылезает за него.
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await strip.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return {
      scrollable: el.scrollWidth > el.clientWidth,
      left: rect.left,
      right: rect.right,
      viewport: document.documentElement.clientWidth,
      height: rect.height,
    };
  });
  expect(mobile.scrollable, "полоса прокручивается").toBe(true);
  expect(mobile.left).toBeGreaterThanOrEqual(0);
  expect(mobile.right).toBeLessThanOrEqual(mobile.viewport);
  expect(mobile.height).toBeLessThanOrEqual(40);
});
