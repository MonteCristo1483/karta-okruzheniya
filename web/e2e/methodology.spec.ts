import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// «Методика и источники»: объясняющий слой про «Индекс окружения».
// Страница доступна по прямой ссылке с basePath и из отчёта/карточки;
// статус — авторская эвристика, 7 факторов, источники и лицензии на месте.
const ID = 1180386050;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    const failure = req.failure();
    if (failure && /ERR_ABORTED|abort/i.test(failure.errorText)) return;
    errors.push(`${req.method()} ${req.url()}`);
  });
  return errors;
}

test("Методика: страница открывается, есть статус, 7 факторов, источники и эвристика", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const response = await page.goto("methodology/");
  expect(response?.status(), "GET /methodology/").toBe(200);

  await expect(page.getByTestId("methodology-page")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Методика и источники" }),
  ).toBeVisible();
  await expect(
    page.getByText("Авторская эвристика, не международный стандарт"),
  ).toBeVisible();
  await expect(page.getByTestId("methodology-meta")).toContainText(
    "не является международным стандартом",
  );
  await expect(page.getByTestId("methodology-disclaimer")).toContainText(
    "Справочная информация по открытым данным",
  );

  await expect(
    page.locator('[data-testid^="methodology-factor-"]'),
  ).toHaveCount(7);
  const factorTable = page.getByTestId("methodology-factors");
  await expect(factorTable).toContainText("Транспорт");
  await expect(factorTable).toContainText("Промышленность");
  await expect(factorTable).toContainText("Доступность");
  await expect(factorTable).toContainText("Зелень");
  await expect(factorTable).toContainText("Дом");
  await expect(factorTable).toContainText("Плотность");
  await expect(factorTable).toContainText("Ветер");
  await expect(factorTable).toContainText("эвристика");
  await expect(factorTable).toContainText("3-30-300");
  await expect(factorTable).toContainText("СанПиН 2.2.1/2.1.1.1200-03");
  await expect(factorTable).toContainText("27");

  await expect(page.getByTestId("methodology-no-data")).toContainText(
    "не штрафуем",
  );
  const osm = page.getByTestId("methodology-osm-attribution");
  await expect(osm).toHaveText("© OpenStreetMap contributors");
  await expect(osm).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  const pageText = await page.getByTestId("methodology-page").innerText();
  for (const needle of [
    "Шум в дБ",
    "Воздух",
    "Инсоляция",
    "ДТП",
    "OpenStreetMap",
    "ODbL",
    "data.mos.ru",
    "CC BY 4.0",
    "ГИС ЖКХ",
    "не подтверждена",
  ]) {
    expect(pageText).toContain(needle);
  }
  expect(errors).toEqual([]);
});

test("Методика: из отчёта ссылка «Как считается индекс» открывает страницу", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto(`map/?building=${ID}&view=report`);

  const report = page.getByTestId("building-report");
  await expect(report).toBeVisible({ timeout: 15_000 });
  const link = report.getByTestId("report-methodology-link");
  await expect(link).toBeVisible({ timeout: 15_000 });
  await expect(link).toContainText("Как считается индекс");
  await expect(link).toHaveAttribute("href", /\/methodology\/$/);

  await link.click();
  await expect(page).toHaveURL(/\/methodology\/$/);
  await expect(
    page.getByRole("heading", { name: "Методика и источники" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("Методика: из карточки ссылка «Как считается индекс» ведёт на страницу", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto(`map/?building=${ID}`);

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 15_000 });
  const link = sheet.getByTestId("sheet-methodology-link");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", /\/methodology\/$/);
  await link.click();
  await expect(page).toHaveURL(/\/methodology\/$/);
  await expect(
    page.getByRole("heading", { name: "Методика и источники" }),
  ).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});
