import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// PNG-постер для режима сравнения ?cmp=<A>,<B>: кнопка рядом с «Поделиться»,
// скачивание файла karta-sravnenie-<idA>-<idB>.png 1080×1350, без ошибок
// консоли и горизонтального скролла на 390x844.
const ID = 1180386050;
const OTHER = 56131648;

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

test("ПНГ сравнения: кнопка скачивает karta-sravnenie-<A>-<B>.png 1080×1350", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`?cmp=${ID},${OTHER}`);
  await expect(
    page.getByText("Вердикт: какой дом лучше").first(),
  ).toBeVisible({ timeout: 25_000 });

  const button = page.getByTestId("compare-poster");
  await expect(button).toBeVisible();
  await expect(button).toHaveText("Скачать PNG для сравнения");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button.click(),
  ]);
  expect(download.suggestedFilename()).toBe(
    `karta-sravnenie-${ID}-${OTHER}.png`,
  );

  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const png = readFileSync(filePath as string);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
  expect(errors).toEqual([]);
});

test("ПНГ сравнения: на 390x844 и 1440x900 нет горизонтального скролла", async ({
  page,
}) => {
  const errors = watchErrors(page);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`?cmp=${ID},${OTHER}`);
    await expect(
      page.getByText("Вердикт: какой дом лучше").first(),
    ).toBeVisible({ timeout: 25_000 });

    const button = page.getByTestId("compare-poster");
    await expect(button).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(
      overflow,
      `горизонтальный скролл на ${viewport.width}px`,
    ).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});
