import { test, expect } from "@playwright/test";

// MAP-SELECT-ZOOM: выбор дома по deep link ставит камеру на абсолютный зум
// 16.4 (дом в кадре с окружением), а карточка за счёт padding не накрывает
// сам дом. Точка дома = нижний центр бейджа индекса (map.project(center)).
const ID = 28121119;

test("Зум выбора: deep link даёт 16.4 и карточка не накрывает дом", async ({
  page,
}) => {
  await page.goto(`map/?building=${ID}`);

  const sheet = page.locator("#building-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "open", {
    timeout: 20_000,
  });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });

  // data-zoom пишется на moveend/zoomend; ждём, пока flyTo доедет до 16.4.
  const mapBox = page.locator("[data-zoom]").first();
  await expect
    .poll(
      async () =>
        Math.abs(Number(await mapBox.getAttribute("data-zoom")) - 16.4),
      { timeout: 25_000, intervals: [250] },
    )
    .toBeLessThanOrEqual(0.1);

  // Даём панели и перемещению камеры устояться после последнего moveend.
  await page.waitForTimeout(700);

  const badge = page.locator("[data-index-badge]");
  await expect(badge).toBeVisible({ timeout: 10_000 });
  const badgeBox = await badge.boundingBox();
  const sheetBox = await sheet.boundingBox();
  expect(badgeBox, "бейдж дома").not.toBeNull();
  expect(sheetBox, "панель дома").not.toBeNull();

  if (badgeBox && sheetBox) {
    const home = {
      x: badgeBox.x + badgeBox.width / 2,
      y: badgeBox.y + badgeBox.height,
    };
    const covered =
      home.x >= sheetBox.x &&
      home.x <= sheetBox.x + sheetBox.width &&
      home.y >= sheetBox.y &&
      home.y <= sheetBox.y + sheetBox.height;
    expect(covered, "карточка перекрывает центр выбранного дома").toBe(false);
  }

  const noHScroll = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );
  expect(noHScroll, "горизонтальный скролл от padding").toBe(true);
});
