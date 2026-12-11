import { test, expect } from "@playwright/test";

// Тема: тумблер дня/ночи убран, карта всегда светлая, глобального
// data-theme="dark" на странице нет. Проверяем именно отсутствие, поэтому
// тест не зависит от наличия конкретных элементов.
test("Тема: переключателя нет, глобального data-theme=dark нет", async ({
  page,
}) => {
  await page.goto("map/");
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  await expect(
    page.getByRole("button", { name: /тем[ауы]|dark|light|sun|moon/i }),
  ).toHaveCount(0);
  await expect(page.locator('html[data-theme="dark"]')).toHaveCount(0);
  await expect(page.locator('[data-theme="dark"]')).toHaveCount(0);
});
