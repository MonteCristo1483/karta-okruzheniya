import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// /world/hero — H1: статичный SVG-кадр 390×844 из реальных данных Пресни/Сити
// в композиции мудборда /world/mood. 6 состояний погоды, ?state=, review-
// кнопки вне кадра, ?state= меняет data-state и HUD; без WebGL/сети/скролла.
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

const STATES: Array<{
  id: string;
  label: string;
  signal: string;
  name: string;
  night: boolean;
}> = [
  { id: "sunny", label: "ЯСНО // ДЕНЬ", signal: "ЯНТАРЬ", name: "Ясный день", night: false },
  { id: "golden", label: "ЗОЛОТО // ВЕЧЕР", signal: "ЯНТАРЬ", name: "Золотой час", night: false },
  { id: "overcast", label: "МГЛА // ДЕНЬ", signal: "ЯНТАРЬ", name: "Пасмурный день", night: false },
  { id: "clear-night", label: "ЯСНО // НОЧЬ", signal: "ЦИАН", name: "Ночь ясная", night: true },
  { id: "night-fog", label: "МГЛА // НОЧЬ", signal: "ЦИАН", name: "Ночь-мгла", night: true },
  { id: "rain", label: "ДОЖДЬ // ДЕНЬ", signal: "ЯНТАРЬ", name: "Дождь", night: false },
];

test("Hero-кадр: дефолт sunny, 390×844, SVG, HUD, окна, без ошибок/скролла", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("world/hero/");

  const root = page.getByTestId("hero-root");
  await expect(root).toHaveAttribute("data-state", "sunny");

  const frame = page.getByTestId("hero-frame");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute("data-state", "sunny");

  const box = await frame.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.round(box!.width)).toBe(390);
  expect(Math.round(box!.height)).toBe(844);

  // Один инлайн-SVG 390×844, без canvas/WebGL.
  const scene = page.getByTestId("hero-scene");
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("viewBox", "0 0 390 844");
  await expect(page.locator("canvas")).toHaveCount(0);

  // HUD: 4 угловые засечки + 2 mono-строки, без топбара/шторки/поиска.
  const hud = page.getByTestId("hero-hud");
  await expect(hud).toBeVisible();
  await expect(hud.locator(".hero-tick")).toHaveCount(4);
  await expect(hud).toContainText("ЯСНО // ДЕНЬ");
  await expect(hud).toContainText("СИГНАЛ // ЯНТАРЬ");
  await expect(hud).toContainText("МОСКВА-СИТИ");
  await expect(page.locator(".hero-sheet, .hero-search, .hero-topbar")).toHaveCount(0);

  // Реальные здания в SVG и окна: в sunny 9–12 видимых, всего ≤ 30.
  const counts = await page.evaluate(() => {
    const all = [...document.querySelectorAll(".hero-win")];
    const visible = all.filter((el) => getComputedStyle(el).display !== "none");
    const rect = visible[0];
    return {
      buildings: document.querySelectorAll(".hero-bld").length,
      totalWins: all.length,
      visibleWins: visible.length,
      winSize: rect
        ? `${rect.getAttribute("width")}x${rect.getAttribute("height")}`
        : null,
    };
  });
  expect(counts.buildings).toBeGreaterThanOrEqual(250);
  expect(counts.totalWins).toBeLessThanOrEqual(30);
  expect(counts.visibleWins).toBeGreaterThanOrEqual(9);
  expect(counts.visibleWins).toBeLessThanOrEqual(12);
  expect(counts.winSize).toBe("2.2x1.6");

  // noindex, review-кнопки вне кадра не перекрывают его.
  const robots = await page
    .locator('meta[name="robots"]')
    .getAttribute("content");
  expect(robots ?? "").toContain("noindex");

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

  expect(errors).toEqual([]);
});

test("Hero-кадр: все 6 состояний через ?state= переключают палитру, HUD и окна", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const external: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/^https?:\/\//.test(url) && !/^http:\/\/127\.0\.0\.1/.test(url)) {
      external.push(url);
    }
  });

  for (const state of STATES) {
    await page.goto(`world/hero/?state=${state.id}`);
    await expect(page.getByTestId("hero-root")).toHaveAttribute("data-state", state.id);
    await expect(page.getByTestId("hero-frame")).toHaveAttribute("data-state", state.id);

    const hud = page.getByTestId("hero-hud");
    await expect(hud).toContainText(state.label);
    await expect(hud).toContainText(`СИГНАЛ // ${state.signal}`);
    await expect(hud).toContainText("МОСКВА-СИТИ");

    const info = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="hero-root"]');
      const wins = [...document.querySelectorAll<SVGElement>(".hero-win")];
      const visible = wins.filter((el) => getComputedStyle(el).display !== "none");
      const frame = document.querySelector('[data-testid="hero-frame"]')!;
      const scene = document.querySelector('[data-testid="hero-scene"]')!;
      return {
        visibleWins: visible.length,
        sky: root ? getComputedStyle(root).getPropertyValue("--h-sky-0").trim() : "",
        // На ночных состояниях видна луна/звёзды только у clear-night.
        stars: getComputedStyle(document.querySelector(".hero-stars")!).opacity,
        frameW: Math.round(frame.getBoundingClientRect().width),
        sceneViewBox: scene.getAttribute("viewBox"),
        wins: wins.length,
      };
    });
    expect(info.wins).toBeLessThanOrEqual(30);
    expect(info.frameW).toBe(390);
    expect(info.sceneViewBox).toBe("0 0 390 844");
    expect(info.sky.length).toBeGreaterThan(0);
    if (state.id === "sunny" || state.id === "overcast" || state.id === "golden") {
      expect(info.visibleWins).toBeGreaterThanOrEqual(9);
      expect(info.visibleWins).toBeLessThanOrEqual(12);
    } else {
      expect(info.visibleWins).toBeGreaterThan(12);
      expect(info.visibleWins).toBeLessThanOrEqual(30);
    }
    if (state.id === "clear-night") {
      expect(Number(info.stars)).toBeGreaterThan(0.5);
    } else {
      expect(Number(info.stars)).toBeLessThan(0.2);
    }

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
  }

  // Никаких внешних запросов (шрифты/картинки/погода) и console-ошибок.
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("Hero-кадр: review-кнопки вне кадра переключают состояние и URL", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("world/hero/");

  const buttons = page.getByTestId("hero-state-btn");
  await expect(buttons).toHaveCount(6);
  for (const [index, state] of STATES.entries()) {
    await expect(buttons.nth(index)).toHaveAttribute("data-state", state.id);
    await expect(buttons.nth(index)).toContainText(state.name);
  }
  await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "true");

  // Кнопки находятся вне кадра (ниже него), а не поверх мира.
  const frameBox = await page.getByTestId("hero-frame").boundingBox();
  const reviewBox = await page.getByTestId("hero-review").boundingBox();
  expect(frameBox).not.toBeNull();
  expect(reviewBox).not.toBeNull();
  expect(reviewBox!.y).toBeGreaterThanOrEqual(frameBox!.y + frameBox!.height - 1);

  await buttons.nth(4).click(); // night-fog
  await expect(page.getByTestId("hero-root")).toHaveAttribute("data-state", "night-fog");
  await expect(page.getByTestId("hero-hud")).toContainText("МГЛА // НОЧЬ");
  await expect(buttons.nth(4)).toHaveAttribute("aria-pressed", "true");
  await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "false");
  expect(page.url()).toContain("state=night-fog");

  await buttons.nth(0).click(); // обратно sunny — параметр убирается
  await expect(page.getByTestId("hero-root")).toHaveAttribute("data-state", "sunny");
  expect(page.url()).not.toContain("state=");

  // Перезагрузка с ?state=rain сохраняет состояние.
  await page.goto("world/hero/?state=rain");
  await expect(page.getByTestId("hero-root")).toHaveAttribute("data-state", "rain");
  await expect(page.getByTestId("hero-hud")).toContainText("ДОЖДЬ // ДЕНЬ");
  await expect(page.locator(".hero-rain-line").first()).toBeVisible();

  expect(errors).toEqual([]);
});
