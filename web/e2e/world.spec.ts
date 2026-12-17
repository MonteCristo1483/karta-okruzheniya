import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world — immersive-мир: ночная сцена Москва-Сити, интро один раз,
// повтор интро и нижняя шторка с реальным V2-разбором дома. Мобильный 9:16.
test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    // Перезагрузка/уход отменяет незавершённые запросы тайлов (ERR_ABORTED).
    const failure = req.failure();
    if (failure && /ERR_ABORTED|abort/i.test(failure.errorText)) return;
    errors.push(`${req.method()} ${req.url()}`);
  });
  return errors;
}

function markIntroSeen(page: Page) {
  return page.addInitScript(() => {
    try {
      localStorage.setItem("karta_world_intro_seen", "1");
    } catch {
      // хранилище недоступно — не ломаем сценарий
    }
  });
}

test("Мир: интро один раз, повторный визит сразу интерактивен, есть «Повторить интро» и «Пропустить»", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");

  await page.goto("world/");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  // Первый визит: интро с кнопкой «Пропустить», затем само приходит в мир.
  await expect(page.getByTestId("world-skip")).toBeVisible({ timeout: 5_000 });
  await expect(root).toHaveAttribute("data-phase", "intro");
  await expect(root).toHaveAttribute("data-phase", "world", { timeout: 12_000 });
  await expect(page.getByTestId("world-repeat-intro")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("karta_world_intro_seen")),
  ).toBe("1");

  // Повторный визит: интро не запускается, интерфейс мира на месте.
  await page.reload();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(page.getByTestId("world-repeat-intro")).toBeVisible();
  await expect(page.getByTestId("world-skip")).toHaveCount(0);

  // «Повторить интро» запускает раскадровку снова; «Пропустить» возвращает в мир.
  await page.getByTestId("world-repeat-intro").click();
  await expect(root).toHaveAttribute("data-phase", "intro");
  await expect(page.getByTestId("world-skip")).toBeVisible();
  await page.getByTestId("world-skip").click();
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(page.getByTestId("world-repeat-intro")).toBeVisible();

  expect(errors).toEqual([]);
});

test("Мир: тап по зданию открывает шторку, нежилой/неизвестный дом — честное состояние без балла", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");

  await markIntroSeen(page);
  await page.goto("world/");
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("world-attribution")).toContainText(
    "OpenStreetMap",
  );

  // Реальный тап по силуэту башни в центре вертикального кадра.
  await page.mouse.click(195, 420);

  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible();
  await expect(root).toHaveAttribute("data-sheet-open", "1");
  await expect(sheet.getByRole("heading", { name: "Разбор дома" })).toBeVisible();
  await expect(sheet).toContainText("ID дома:");

  const issue = page.getByTestId("world-sheet-issue");
  await expect(issue).toBeVisible({ timeout: 25_000 });
  await expect(issue).toContainText(/Нежилое здание|Дом не найден в открытых данных/);
  await expect(page.getByTestId("world-sheet-full-report")).toHaveCount(0);
  await expect(page.getByTestId("world-sheet-score")).toHaveCount(0);
  await expect(sheet).not.toContainText("из 10");
  await expect(sheet).toContainText("OpenStreetMap");
  await expect(sheet).toContainText(
    "Справочная информация по открытым данным, не является замером или оценкой стоимости",
  );

  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");

  expect(errors).toEqual([]);
});

test("Мир: deep-link ?b=28121119 показывает V2-разбор жилого дома и ведёт в /r/", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");

  await markIntroSeen(page);
  await page.goto("world/?b=28121119");
  await expect(root).toHaveAttribute("data-phase", "world");

  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible({ timeout: 25_000 });
  await expect(
    sheet.getByRole("heading", { name: "Разбор дома" }),
  ).toBeVisible();
  await expect(page.getByTestId("world-sheet-address")).toContainText(
    "Пресненская набережная, 12",
    { timeout: 25_000 },
  );
  await expect(sheet).toContainText("ID дома: 28121119");

  await expect(page.getByTestId("world-sheet-score")).toContainText("5.9", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("world-sheet-reliability")).toContainText(
    "авторская эвристика · учтено 5 из 7 · не входит",
  );
  await expect(sheet).toContainText("Индекс окружения");

  const minuses = page.getByTestId("world-sheet-minuses");
  await expect(minuses).toBeVisible();
  await expect(minuses).toContainText("Главные минусы");

  const checks = page.getByTestId("world-sheet-checks");
  await expect(checks).toBeVisible();
  await expect(checks).toContainText("Проверить лично");

  const unknown = page.getByTestId("world-sheet-unknown");
  await expect(unknown).toBeVisible();
  await expect(unknown).toContainText("Что мы не знаем об этом доме");

  await expect(sheet).toContainText("Почему такой балл · учтено 5 из 7");

  const fullReport = page.getByTestId("world-sheet-full-report");
  await expect(fullReport).toHaveAttribute(
    "href",
    "/karta-okruzheniya/r/?b=28121119",
  );

  await expect(page.getByTestId("world-sheet-source")).toContainText(
    "OpenStreetMap",
  );
  await expect(sheet).toContainText(
    "Справочная информация по открытым данным, не является замером или оценкой стоимости",
  );

  // Закрытие сбрасывает состояние разбора.
  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await expect(page.getByTestId("world-sheet-score")).toHaveCount(0);

  // «Повторить интро» тоже сбрасывает шторку и не открывает deep-link заново.
  await page.getByTestId("world-repeat-intro").click();
  await expect(root).toHaveAttribute("data-phase", "intro");
  await expect(sheet).toHaveCount(0);
  await page.getByTestId("world-skip").click();
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(sheet).toHaveCount(0);

  // Полный разбор по той же ссылке открывается на существующей странице /r/.
  await page.goto("r/?b=28121119");
  await expect(page.getByTestId("share-conclusion")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("share-score")).toContainText("5.9");

  expect(errors).toEqual([]);
});
