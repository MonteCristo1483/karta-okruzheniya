import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world/target — внутренний таргет-борд immersive-мира. Мобильный 390×844,
// статичная страница без MapLibre/WebGL: 4 кадра, палитра, DO/DON'T, чеклист.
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
    const failure = req.failure();
    if (failure && /ERR_ABORTED|abort/i.test(failure.errorText)) return;
    errors.push(`${req.method()} ${req.url()}`);
  });
  return errors;
}

test("Таргет-борд: 4 кадра, палитра, DO/DON'T, чеклист, без ошибок и горизонтального скролла", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("world/target/");

  await expect(page.getByTestId("target-board")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: /ЭТАЛОН\s*МИРА/ }),
  ).toBeVisible();

  // Четыре эталонных кадра 390×844 в правильном порядке.
  const frames = page.getByTestId("target-frame");
  await expect(frames).toHaveCount(4);
  await expect(frames.nth(0)).toHaveAttribute("data-frame", "hero");
  await expect(frames.nth(1)).toHaveAttribute("data-frame", "sheet");
  await expect(frames.nth(2)).toHaveAttribute("data-frame", "search");
  await expect(frames.nth(3)).toHaveAttribute("data-frame", "intro");

  // Во втором кадре — реальные тексты шторки V2, а не заглушка.
  const sheet = page.getByTestId("target-frame").nth(1);
  await expect(sheet).toContainText("РАЗБОР ДОМА // M1");
  await expect(sheet).toContainText("Пресненская набережная, 12");
  await expect(sheet).toContainText("5.9");
  await expect(sheet).toContainText("Главные минусы");
  await expect(sheet).toContainText("Проверить лично");
  await expect(sheet).toContainText("OpenStreetMap");

  // Поиск и титр интро.
  const search = page.getByTestId("target-frame").nth(2);
  await expect(search).toContainText("Пресненская 12");
  await expect(search).toContainText("Пресненская набережная, 12");
  const intro = page.getByTestId("target-frame").nth(3);
  await expect(intro).toContainText("МОСКВА-СИТИ");
  await expect(intro).toContainText("НОЧНАЯ ДИОРАМА // M1");
  await expect(intro).toContainText("Пропустить");

  // Палитра и антипример LOD/LED.
  await expect(page.locator(".tb-root")).toContainText("#c0fe04");
  await expect(page.getByTestId("target-antipattern")).toContainText("M2a2");

  // Чеклист приёмки виден и содержит ключевые пункты.
  const checklist = page.getByTestId("target-checklist");
  await expect(checklist).toBeVisible();
  expect(await checklist.locator("li").count()).toBeGreaterThanOrEqual(8);
  await expect(checklist).toContainText("LOD");
  await expect(checklist).toContainText("56dvh");

  // Никакого горизонтального скролла на 390×844.
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

  // WebGL/MapLibre на странице не подключаются.
  await expect(page.locator("canvas")).toHaveCount(0);

  expect(errors).toEqual([]);
});
