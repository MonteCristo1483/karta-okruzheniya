import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world/mood — статичный мудборд immersive-мира /world. Мобильный 390×844,
// без MapLibre/WebGL: кадры ночь/пасмурный день/ясный день, состояния времени и
// погоды, две шторки, типографика, палитра, DO/DON'T, чеклист.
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

test("Мудборд: 6 кадров, состояния, шторки, типографика, палитра, DO/DON'T, чеклист, без ошибок", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("world/mood/");

  await expect(page.getByTestId("mood-board")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ТЯГУЧАЯ");

  // Шесть кадров в правильном порядке.
  const frames = page.getByTestId("mood-frame");
  await expect(frames).toHaveCount(6);
  await expect(frames.nth(0)).toHaveAttribute("data-frame", "night");
  await expect(frames.nth(1)).toHaveAttribute("data-frame", "day");
  await expect(frames.nth(2)).toHaveAttribute("data-frame", "sunny");
  await expect(frames.nth(3)).toHaveAttribute("data-frame", "sheet-dark");
  await expect(frames.nth(4)).toHaveAttribute("data-frame", "sheet-light");
  await expect(frames.nth(5)).toHaveAttribute("data-frame", "type");

  // Тексты HUD ночь/пасмурный день/ясный день.
  await expect(frames.nth(0)).toContainText("МГЛА // НОЧЬ");
  await expect(frames.nth(0)).toContainText("ЦИАН");
  await expect(frames.nth(1)).toContainText("МГЛА // ДЕНЬ");
  await expect(frames.nth(1)).toContainText("ЯНТАРЬ");
  await expect(frames.nth(2)).toContainText("ЯСНО // ДЕНЬ");
  await expect(frames.nth(2)).toContainText("ЯНТАРЬ");

  // Компактная полоса состояний времени и погоды.
  const states = page.getByTestId("mood-state");
  await expect(states).toHaveCount(6);
  for (const [index, id] of [
    "sunny",
    "golden",
    "overcast",
    "clear-night",
    "night-fog",
    "rain",
  ].entries()) {
    await expect(states.nth(index)).toHaveAttribute("data-state", id);
  }
  await expect(states.nth(0)).toContainText("Ясный день");
  await expect(states.nth(0)).toContainText("ДЕФОЛТ");
  await expect(states.nth(1)).toContainText("Золотой час");
  await expect(states.nth(2)).toContainText("Пасмурный день");
  await expect(states.nth(3)).toContainText("Ночь ясная");
  await expect(states.nth(4)).toContainText("Ночь-мгла");
  await expect(states.nth(5)).toContainText("Дождь");

  // Обе шторки: анатомия и контент.
  for (const id of ["dark", "light"] as const) {
    const sheet = page.getByTestId(`mood-sheet-${id}`);
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("ДЕЛО // 28121119");
    await expect(sheet).toContainText("Разбор дома");
    await expect(sheet).toContainText("Пресненская набережная, 12");
    await expect(sheet).toContainText("5.9");
    await expect(sheet).toContainText("ДОСТОВЕРНОСТЬ");
    await expect(sheet).toContainText("ГЛАВНЫЕ МИНУСЫ");
    await expect(sheet).toContainText("ПРОВЕРИТЬ ЛИЧНО");
    await expect(sheet).toContainText("Полный разбор ↗");
    await expect(sheet).toContainText("OpenStreetMap");
  }

  // Три типографических варианта с якорем и mono-подписью.
  const variants = page.getByTestId("mood-type-variant");
  await expect(variants).toHaveCount(3);
  await expect(variants.nth(0)).toContainText("МОСКВА-СИТИ");
  await expect(variants.nth(0)).toContainText("ТЯГУЧАЯ НОЧЬ");

  // Палитра: hex ночи, пасмурного и ясного дня.
  const palette = page.getByTestId("mood-palette");
  await expect(palette).toContainText("#58d6d8");
  await expect(palette).toContainText("#070d12");
  await expect(page.locator(".mb-root")).toContainText("#b06a1e");
  await expect(page.locator(".mb-root")).toContainText("#c9cdc4");
  const sunnyPalette = page.getByTestId("mood-palette-sunny");
  await expect(sunnyPalette).toContainText("#a9c4d2");
  await expect(sunnyPalette).toContainText("#4f7a52");
  await expect(sunnyPalette).toContainText("#b5601f");
  // Лайма нет.
  await expect(page.locator(".mb-root")).not.toContainText("#c0fe04");

  // Материалы, DO/DON'T, чеклист.
  await expect(page.getByTestId("mood-do").locator("li")).not.toHaveCount(0);
  await expect(page.getByTestId("mood-dont").locator("li")).not.toHaveCount(0);
  await expect(page.getByTestId("mood-do")).toContainText("Дефолт — ясный день");
  await expect(page.getByTestId("mood-dont")).toContainText("Вечный нуар");
  const checklist = page.getByTestId("mood-checklist");
  expect(await checklist.locator("li").count()).toBeGreaterThanOrEqual(8);
  await expect(checklist).toContainText("Ясный день");

  // Никакого горизонтального скролла на 390×844.
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

  // WebGL/MapLibre на странице не подключаются, сетевых вызовов погоды нет.
  await expect(page.locator("canvas")).toHaveCount(0);

  expect(errors).toEqual([]);
});
