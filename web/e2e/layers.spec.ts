import { test, expect } from "@playwright/test";

// Слои: чипы убраны в кнопку «Слои · N» с подменю. Кнопка открывает панель
// с 7 переключателями (role=checkbox, aria-checked), выбор не закрывает
// панель, Esc и клик вне — закрывают; карта при этом остаётся на месте.
test("Слои: кнопка открывает подменю, 7 переключателей, «Маршруты» переключается", async ({
  page,
}) => {
  await page.goto("./");

  const toggle = page.getByRole("button", { name: /Слои/ });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toContainText("Слои · 5");
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("checkbox")).toHaveCount(7);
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

  const routes = page.getByRole("checkbox", { name: "Маршруты" });
  await expect(routes).toHaveAttribute("aria-checked", "false");

  await routes.click();
  await expect(routes).toHaveAttribute("aria-checked", "true");
  // Выбор не закрывает панель: можно включить несколько слоёв подряд.
  await expect(page.getByRole("checkbox")).toHaveCount(7);
  await expect(toggle).toContainText("Слои · 6");

  // Карта не сломана панелью: канвас на месте.
  await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(1);

  await routes.click();
  await expect(routes).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toContainText("Слои · 5");

  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});
