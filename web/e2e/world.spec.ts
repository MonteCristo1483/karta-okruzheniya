import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world — immersive-прототип M0: ночная сцена Москва-Сити, интро один раз,
// повтор интро и нижняя шторка-каркас разбора дома. Мобильный вьюпорт 9:16.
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

test("Мир: тап по зданию открывает шторку-каркас, «Назад в мир» закрывает", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");

  // Флаг просмотра интро уже стоит — сразу интерактивный мир.
  await page.addInitScript(() => {
    try {
      localStorage.setItem("karta_world_intro_seen", "1");
    } catch {
      // хранилище недоступно — не ломаем сценарий
    }
  });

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
  await expect(sheet).toContainText(
    "Здесь будет заключение V2: балл, достоверность, главные минусы.",
  );
  await expect(sheet).toContainText("ID дома:");
  const address = page.getByTestId("world-sheet-address");
  if ((await address.count()) > 0) {
    expect((await address.innerText()).trim().length).toBeGreaterThan(3);
  }

  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");

  expect(errors).toEqual([]);
});
