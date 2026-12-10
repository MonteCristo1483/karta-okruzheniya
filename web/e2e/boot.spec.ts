import { test, expect } from "@playwright/test";

// Boot-смоук: страница отдаётся, поиск и кассеты слоёв/зон на месте, данных
// хватило, чтобы не показать fatal-баннер. Карта/WebGL не проверяются.
test("Boot: страница, поиск, кассеты слоёв и зон, нет fatal-баннера", async ({
  page,
}) => {
  const response = await page.goto("./");
  expect(response?.status(), "GET / (главная)").toBe(200);

  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  // Две ленты: категории слоёв (2) и зона пешком (3 времени).
  await expect(page.getByRole("tablist")).toHaveCount(2);
  for (const label of ["Инфраструктура", "Среда и риски"]) {
    await expect(page.getByRole("tab", { name: label })).toBeVisible();
  }
  for (const label of ["5 мин", "10 мин", "15 мин"]) {
    await expect(
      page.getByRole("tab", { name: label, exact: true }),
    ).toBeVisible();
  }
  // Маршрутов в UI больше нет; тумблер категории — role=switch.
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(1);

  // Splash уходит максимум через 2 с + 350 мс фейда; fatal-баннер возможен
  // только после неудачной загрузки данных, то есть после этого момента.
  await page.waitForTimeout(2_500);
  await expect(page.getByText("Не удалось загрузить данные карты")).toHaveCount(
    0,
  );
  await expect(page.getByText("Ошибка загрузки карты")).toHaveCount(0);
});
