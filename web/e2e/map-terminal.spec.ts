import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Связка «карта ↔ инженерный разбор» (пакет 3 Волны 1):
// терминал передаёт выбранный дом в ?building=<id>, шторка/отчёт карты
// ведут обратно в терминал ?b=<id>; без выбранного дома — чистый /map/.
const ID = 1180386050;
const BASE = "/karta-okruzheniya";

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    // Уход со страницы карты отменяет незавершённые запросы тайлов
    // (ERR_ABORTED) — это не ошибка загрузки.
    const failure = req.failure();
    if (failure && /ERR_ABORTED|abort/i.test(failure.errorText)) return;
    errors.push(`${req.method()} ${req.url()}`);
  });
  return errors;
}

test("Связка: терминал ?b=<id> → ссылка на карту открывает /map/?building=<id> и шторку дома", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(
    requests.some((url) => url.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);

  const mapLink = page.getByRole("link", { name: "3D-КАРТА" }).first();
  await expect(mapLink).toHaveAttribute("href", `${BASE}/map/?building=${ID}`);
  await mapLink.click();

  await expect(page).toHaveURL(new RegExp(`/map/\\?building=${ID}$`));
  const url = new URL(page.url());
  expect(url.pathname).toBe(`${BASE}/map/`);
  expect(url.searchParams.get("building")).toBe(String(ID));

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 20_000 });
  await expect(page.locator("[data-selected-building]")).toHaveAttribute(
    "data-selected-building",
    String(ID),
  );
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  expect(errors).toEqual([]);
});

test("Связка: из шторки карты «Инженерный разбор» ведёт в терминал ?b=<id> с паспортом", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto(`map/?building=${ID}`);
  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 20_000 });
  // Дожидаемся тишины сети: переход по ссылке не должен обрывать загрузку тайлов.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});

  const link = page.getByTestId("sheet-terminal-link");
  await expect(link).toContainText("Инженерный разбор");
  await expect(link).toHaveAttribute("href", `${BASE}/?b=${ID}`);
  await link.click();

  await expect(page).toHaveURL(new RegExp(`/\\?b=${ID}$`));
  const url = new URL(page.url());
  expect(url.pathname).toBe(`${BASE}/`);
  expect(url.searchParams.get("b")).toBe(String(ID));
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  expect(requests.filter((item) => /\/buildings\.geojson$/.test(item))).toEqual([]);
  expect(
    requests.some((item) => item.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("Связка: из отчёта карты «Инженерный разбор» ведёт в терминал, deep-link view=report не ломается", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto(`map/?building=${ID}&view=report`);
  const report = page.getByTestId("building-report");
  await expect(report).toBeVisible({ timeout: 20_000 });
  const deep = new URL(page.url());
  expect(deep.searchParams.get("building")).toBe(String(ID));
  expect(deep.searchParams.get("view")).toBe("report");
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});

  const link = page.getByTestId("report-terminal-link");
  await expect(link).toHaveText("Инженерный разбор");
  await expect(link).toHaveAttribute("href", `${BASE}/?b=${ID}`);
  await link.click();

  await expect(page).toHaveURL(new RegExp(`/\\?b=${ID}$`));
  expect(new URL(page.url()).searchParams.get("b")).toBe(String(ID));
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  expect(requests.filter((item) => /\/buildings\.geojson$/.test(item))).toEqual([]);
  expect(
    requests.some((item) => item.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("Связка: без выбранного дома ссылки терминала ведут на /map/ без building", async ({
  page,
}) => {
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: /Что не так с домом/i }),
  ).toBeVisible();

  const links = page.locator(`a[href="${BASE}/map/"]`);
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) {
    await expect(link).not.toHaveAttribute("href", /building=/);
  }
});
