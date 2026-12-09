import { test, expect } from "@playwright/test";

// Страниц на дом больше нет: /r/ — одна страница приложения, которая читает
// ?b=<id> и уводит на отчёт ?building=<id>&view=report. Старые ссылки /r/<id>/
// ловит public/404.html (GitHub Pages отдаёт его на неизвестный путь;
// serve-test.mjs имитирует).
const ID = 49553156;

// После редиректа открывается третий уровень — отчёт по дому. Карточку на
// карте не показываем: проверяем адрес и что отрисовался сам отчёт.
test("Поделиться: /r/?b=<id> открывает отчёт", async ({ page }) => {
  await page.goto(`r/?b=${ID}`);
  await page.waitForURL((url) => url.searchParams.get("view") === "report");

  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/$/);
  expect(url.searchParams.get("building")).toBe(String(ID));
  expect(url.searchParams.get("view")).toBe("report");
  await expect(page.getByTestId("building-report")).toBeVisible({
    timeout: 15_000,
  });
});

test("Поделиться: старая ссылка /r/<id>/ открывает тот же дом", async ({
  page,
}) => {
  await page.goto(`r/${ID}/`);
  await page.waitForURL((url) => url.searchParams.get("view") === "report");

  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/$/);
  expect(url.searchParams.get("building")).toBe(String(ID));
  expect(url.searchParams.get("view")).toBe("report");
  await expect(page.getByTestId("building-report")).toBeVisible({
    timeout: 15_000,
  });
});

test("Поделиться: /r/ без параметра — «Ссылка неполная» и ссылка на карту", async ({
  page,
}) => {
  await page.goto("r/");

  await expect(page.getByText("Ссылка неполная")).toBeVisible();
  const link = page.getByRole("link", { name: "Открыть карту" });
  await expect(link).toHaveAttribute("href", /\/$/);
  await link.click();
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();
});
