import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Отчёт (третий уровень): жилой дом «улица Фадеева, 4» из share-спек.
// Deep link ?building=<id>&view=report открывает отчёт сразу; Esc и «Назад
// к карте» возвращают на карту с сохранённым выбором (чистый URL).
const ID = 49553156;

const reportDialog = (page: Page) => page.getByTestId("building-report");

test("Отчёт: deep link открывает отчёт с индексом или «Недостаточно данных»", async ({
  page,
}) => {
  await page.goto(`map/?building=${ID}&view=report`);

  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 15_000 });

  const url = new URL(page.url());
  expect(url.searchParams.get("building")).toBe(String(ID));
  expect(url.searchParams.get("view")).toBe("report");

  // Не хардкодим значение: либо число (одна цифра после точки), либо текст.
  await expect(page.getByTestId("report-index")).toHaveText(
    /^(Недостаточно данных|Индекс не считаем: мало данных|\d+[.,]\d+)$/,
  );
  await expect(report.getByTestId("report-reliability")).toContainText(
    /авторская эвристика · учтено \d из 7/,
  );
  await expect(report.getByTestId("report-reliability")).toContainText(
    /не входит: шум, воздух, солнце, парковка, ДТП, капремонт/,
  );

  // fatal/error-баннеры, как в boot-спеке, не должны появиться.
  await page.waitForTimeout(2_500);
  await expect(page.getByText("Не удалось загрузить данные карты")).toHaveCount(
    0,
  );
  await expect(page.getByText("Ошибка загрузки карты")).toHaveCount(0);
});

test("Отчёт: Esc закрывает отчёт, дом остаётся выбранным на карте", async ({
  page,
}) => {
  await page.goto(`map/?building=${ID}&view=report`);

  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);

  // Семантика «Назад к карте»: URL чистый, карточка закрыта, выбор сохранён.
  const url = new URL(page.url());
  expect(url.searchParams.get("view")).toBeNull();
  expect(url.searchParams.get("building")).toBeNull();

  await expect(page.locator("#building-sheet")).toHaveAttribute(
    "data-sheet",
    "closed",
  );
  await expect(page.locator("[data-selected-building]")).toHaveAttribute(
    "data-selected-building",
    String(ID),
  );
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 15_000,
  });
});

test("Отчёт: карточка → «Полная информация» → «Назад к карте»", async ({
  page,
}) => {
  await page.goto(`map/?building=${ID}`);

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", {
    timeout: 15_000,
  });

  await page.getByRole("button", { name: "Полная информация" }).click();

  const report = reportDialog(page);
  await expect(report).toBeVisible();
  expect(new URL(page.url()).searchParams.get("view")).toBe("report");

  await page.getByRole("button", { name: /Назад к карте/ }).click();
  await expect(report).toHaveCount(0);
  await expect(sheet).toHaveAttribute("data-sheet", "closed");
  await expect(page.locator("[data-selected-building]")).toHaveAttribute(
    "data-selected-building",
    String(ID),
  );
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 15_000,
  });
});

// Корешок связывает уровни: текст карточки и отчёта — один и тот же.
test("Отчёт: корешок карточки и отчёта совпадает", async ({ page }) => {
  await page.goto(`map/?building=${ID}`);

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", {
    timeout: 15_000,
  });

  const cardSpine = sheet.getByTestId("spine");
  await expect(cardSpine).toBeVisible();
  const cardText = (await cardSpine.textContent())?.trim() ?? "";
  expect(cardText).toMatch(
    new RegExp(`^ОБЪЕКТ ${ID} · v[12] · (\\d{2}\\.\\d{2}\\.\\d{4}|дата неизвестна)$`),
  );

  await page.getByRole("button", { name: "Полная информация" }).click();

  const report = reportDialog(page);
  await expect(report).toBeVisible();
  const reportText =
    (await report.getByTestId("spine").textContent())?.trim() ?? "";
  expect(reportText).toBe(cardText);
});

// «Зелень рядом»: список зелени в 600 м, тип — эвристика по имени и форме.
test("Отчёт: «Зелень рядом» — пункт с типом, расстояние и сноска", async ({
  page,
}) => {
  await page.goto("map/?building=28121119&view=report");

  const report = reportDialog(page);
  await expect(report).toBeVisible({ timeout: 15_000 });

  const green = report.getByTestId("report-green-near");
  await expect(green).toBeVisible({ timeout: 20_000 });
  await expect(green.getByText("Зелень рядом")).toBeVisible();
  await expect(
    green
      .locator("li")
      .filter({ hasText: /Парк|Сквер|Бульвар|Озеленение|Роща|Лесопарк/ })
      .first(),
  ).toBeVisible();
  await expect(
    green.getByText(
      "тип определён по названию и форме полигона: в исходных данных OSM-теги не сохранены",
    ),
  ).toBeVisible();
});

test("Отчёт: deep link на нежилой id — дружелюбное сообщение, отчёт не открывается", async ({
  page,
}) => {
  // Нежилое здание из Пресненского района (is_home: false, в индексе жилых его нет).
  await page.goto("map/?building=11015383&view=report");

  await expect(page.getByText(/Дом не найден|Нежилое/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(reportDialog(page)).toHaveCount(0);
});

test("Год постройки: дом без года честно пишет «нет данных» в шторке и отчёте, без ГИС ЖКХ", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("map/?building=28121119");
  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 15_000 });
  await expect(sheet.getByTestId("sheet-year")).toHaveText(
    "Год постройки — нет данных",
  );
  await expect(sheet).not.toContainText("ГИС ЖКХ");

  await page.getByRole("button", { name: "Полная информация" }).click();
  const report = reportDialog(page);
  await expect(report).toBeVisible();
  await expect(report.getByText("Год постройки", { exact: true })).toBeVisible();
  await expect(report.getByTestId("report-year")).toHaveText("нет данных");
  await expect(report).not.toContainText("ГИС ЖКХ");
  expect(errors).toEqual([]);
});

test("Год постройки: дом с годом по-прежнему показывает год и источник ГИС ЖКХ", async ({
  page,
}) => {
  await page.goto("map/?building=1180386050");
  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 15_000 });
  await expect(sheet.getByTestId("sheet-year")).toContainText("Год постройки — 1974");
  await expect(sheet.getByTestId("sheet-year")).toContainText("ГИС ЖКХ");

  await page.getByRole("button", { name: "Полная информация" }).click();
  const report = reportDialog(page);
  await expect(report).toBeVisible();
  await expect(report.getByTestId("report-year")).toHaveText("1974");
});

test("Год постройки: дом с годом из OSM показывает год и источник OSM, не ГИС ЖКХ", async ({
  page,
}) => {
  // 1-я Мытищинская улица, 23 к1: year = 1928, year_source = osm_start_date.
  const OSM_ID = 166268146;
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto(`map/?building=${OSM_ID}`);
  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 15_000 });
  const sheetYear = sheet.getByTestId("sheet-year");
  await expect(sheetYear).toContainText("Год постройки — 1928");
  await expect(sheetYear).toContainText("OSM");
  await expect(sheet).not.toContainText("ГИС ЖКХ");

  await page.getByRole("button", { name: "Полная информация" }).click();
  const report = reportDialog(page);
  await expect(report).toBeVisible();
  await expect(report.getByTestId("report-year")).toHaveText("1928");
  await expect(report.getByTestId("report-year-source")).toContainText("OSM");
  await expect(report).not.toContainText("ГИС ЖКХ");
  expect(errors).toEqual([]);
});

test("Год постройки: operation_year fallback honest — шторка и отчёт показывают ввод в эксплуатацию, а не год постройки", async ({
  page,
}) => {
  // Новокосинская улица, 10 к2 с1: year_source = gis_operation_year (1996).
  const OPERATION_ID = 86811774;
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto(`map/?building=${OPERATION_ID}`);
  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", { timeout: 15_000 });
  const sheetYear = sheet.getByTestId("sheet-year");
  await expect(sheetYear).toContainText("Год постройки — нет данных");
  await expect(sheetYear).toContainText("В эксплуатации с 1996");
  await expect(sheetYear).toContainText("ГИС ЖКХ");

  await page.getByRole("button", { name: "Полная информация" }).click();
  const report = reportDialog(page);
  await expect(report).toBeVisible();
  await expect(report.getByTestId("report-year")).toHaveText("нет данных");
  await expect(report.getByTestId("report-operation-year")).toHaveText("1996");
  await expect(report).not.toContainText("Год постройки — 1996");
  expect(errors).toEqual([]);
});

