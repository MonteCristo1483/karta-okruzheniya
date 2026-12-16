import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Страниц на дом больше нет: /r/ — одна страница приложения-заключения.
// ?b=<id> открывает светлый разбор на месте (без редиректа на 3D-карту),
// старые ссылки /r/<id>/ ловит public/404.html и переводит в /r/?b=<id>.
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

test("Поделиться: /r/?b=<id> показывает заключение на месте", async ({ page }) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  await page.goto(`r/?b=${ID}`);

  await expect(page.getByTestId("share-conclusion")).toBeVisible({
    timeout: 25_000,
  });
  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(
    requests.some((url) => url.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);
  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/r\/$/);
  expect(url.searchParams.get("b")).toBe(String(ID));
  expect(url.searchParams.get("view")).toBeNull();
  await expect(page.getByTestId("share-open-map")).toHaveAttribute(
    "href",
    `/karta-okruzheniya/map/?building=${ID}`,
  );
  expect(errors).toEqual([]);
});

test("Поделиться: старая ссылка /r/<id>/ открывает тот же разбор", async ({
  page,
}) => {
  // GitHub Pages отдаёт на /r/<id>/ 404.html (статус 404 ожидаем) — он
  // перенаправляет на /r/?b=<id>, поэтому console-ошибку 404 не считаем.
  await page.goto(`r/${ID}/`);
  await page.waitForURL((url) => url.searchParams.get("b") === String(ID));

  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/r\/$/);
  expect(url.searchParams.get("b")).toBe(String(ID));
  await expect(page.getByTestId("share-conclusion")).toBeVisible({
    timeout: 25_000,
  });
});

test("Поделиться: /r/ без параметра — «Ссылка неполная» и действия на поиск/карту", async ({
  page,
}) => {
  await page.goto("r/");

  await expect(page.getByText("Ссылка неполная")).toBeVisible();
  const find = page.getByRole("link", { name: "Найти дом по адресу" });
  await expect(find).toHaveAttribute("href", /\/$/);
  await expect(page.getByRole("link", { name: "Открыть карту" })).toHaveAttribute(
    "href",
    /\/map\/$/,
  );
  await find.click();
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();
});

test("Поделиться: битый id — честное «Дом не найден», а не пустой экран", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("r/?b=999999999999");

  const issue = page.getByTestId("share-issue");
  await expect(issue).toBeVisible({ timeout: 25_000 });
  await expect(issue).toContainText("Дом не найден");
  await expect(issue.getByRole("link", { name: "Найти дом по адресу" })).toBeVisible();
  await expect(issue.getByRole("link", { name: "Открыть карту" })).toBeVisible();
  await expect(page.getByTestId("share-conclusion")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Поделиться: сравнение и заключение без горизонтального скролла на 390 и 1440", async ({
  page,
}) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const url of [`r/?b=${ID}`, `r/?cmp=${ID},56131648`]) {
      await page.goto(url);
      await expect(
        page.getByTestId(url.includes("cmp=") ? "share-compare" : "share-conclusion"),
      ).toBeVisible({ timeout: 25_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(
        overflow,
        `горизонтальный скролл на ${url} ${viewport.width}px`,
      ).toBeLessThanOrEqual(1);
    }
  }
});
