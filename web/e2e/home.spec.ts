import { test, expect } from "@playwright/test";

// Главная — терминал проверки дома; 3D-карта переехала на /map/ и
// открывается кнопкой «3D-КАРТА» в шапке. Прямая ссылка ?b=<id> сразу
// открывает выбранный дом (её же копирует «Поделиться»).
const CITY_ID = 28121119;

test("Главная: терминал и кнопка 3D-КАРТА ведёт на карту", async ({ page }) => {
  await page.goto("./");

  await expect(
    page.getByRole("heading", { name: "Инженерный рентген дома" }),
  ).toBeVisible();
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

  // Ссылка есть в шапке и в подвале — берём шапку (первую).
  const mapLink = page.getByRole("link", { name: "3D-КАРТА" }).first();
  await expect(mapLink).toHaveAttribute("href", /\/map\/?$/);
  await mapLink.click();

  await expect(page).toHaveURL(/\/map\/$/);
  await expect(
    page.getByRole("listbox", { name: "Селектор слоёв" }),
  ).toBeVisible({ timeout: 20_000 });
});

test("Главная: ?b=<id> сразу открывает дом", async ({ page }) => {
  await page.goto(`?b=${CITY_ID}`);

  // Интро сменяется паспортом дома: появляется шкала индекса и заголовок.
  await expect(page.getByText("Индекс 0–10").first()).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).searchParams.get("b")).toBe(String(CITY_ID));
});
