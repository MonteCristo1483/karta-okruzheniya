import { test, expect } from "@playwright/test";

// Boot-смоук: страница отдаётся, поиск и капсула-селектор слоёв/зон на месте,
// данных хватило, чтобы не показать fatal-баннер. Карта/WebGL не проверяются.
test("Boot: страница, поиск, капсула слоёв и зон, нет fatal-баннера", async ({
  page,
}) => {
  const response = await page.goto("map/");
  expect(response?.status(), "GET /map/ (карта)").toBe(200);

  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  // Одна капсула: два слоя и три времени пешком в общем листбоксе.
  await expect(page.getByRole("listbox", { name: "Селектор слоёв" })).toBeVisible();
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("option")).toHaveCount(5);
  for (const label of [
    "01 // Инфраструктура",
    "02 // Среда и риски",
    "03 // Зона 5 мин",
    "04 // Зона 10 мин",
    "05 // Зона 15 мин",
  ]) {
    await expect(page.getByRole("option", { name: label, exact: true })).toBeVisible();
  }
  // Маршрутов в UI больше нет; тумблеров и чекбоксов слоёв тоже.
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);

  // Splash уходит максимум через 2 с + 350 мс фейда; fatal-баннер возможен
  // только после неудачной загрузки данных, то есть после этого момента.
  await page.waitForTimeout(2_500);
  await expect(page.getByText("Не удалось загрузить данные карты")).toHaveCount(
    0,
  );
  await expect(page.getByText("Ошибка загрузки карты")).toHaveCount(0);
});
