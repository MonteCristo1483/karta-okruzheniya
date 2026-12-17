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

// Фикстура Open-Meteo: ясный день, −1.2° (никакой реальной сети/флейков).
// Рассвет/закат далеко от текущей даты, чтобы состояние всегда было sunny.
const SUNNY_WEATHER_FIXTURE = {
  current: {
    temperature_2m: -1.2,
    weather_code: 0,
    cloud_cover: 5,
    is_day: 1,
    precipitation: 0,
    wind_speed_10m: 2.1,
    wind_direction_10m: 180,
  },
  daily: {
    sunrise: ["2026-06-01T04:00"],
    sunset: ["2026-06-01T21:00"],
    daylight_duration: [61200],
  },
};

async function mockWeather(
  page: Page,
  options: {
    status?: number;
    body?: unknown;
    abort?: boolean;
    onRequest?: () => void;
  } = {},
) {
  await page.route("**/api.open-meteo.com/**", async (route) => {
    options.onRequest?.();
    if (options.abort) {
      await route.abort("aborted");
      return;
    }
    if (options.status && options.status >= 400) {
      await route.fulfill({
        status: options.status,
        contentType: "text/plain",
        body: "weather unavailable",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(options.body ?? SUNNY_WEATHER_FIXTURE),
    });
  });
}

function parseRgbColor(value: string): [number, number, number] {
  const match = value.match(/\d+(?:\.\d+)?/g) ?? [];
  return [Number(match[0] ?? 0), Number(match[1] ?? 0), Number(match[2] ?? 0)];
}

function contrastRatio(a: string, b: string): number {
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = (rgb: [number, number, number]) =>
    0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const la = luminance(parseRgbColor(a));
  const lb = luminance(parseRgbColor(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test("Мир: интро один раз, повторный визит сразу интерактивен, есть «Повторить интро» и «Пропустить»", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");
  await mockWeather(page);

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
  await mockWeather(page);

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
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");
  const map = page.getByTestId("world-map");
  const indexRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/index.json.gz")) {
      indexRequests.push(request.url());
    }
  });
  await mockWeather(page);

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

  // Подлёт к дому по координатам из dossier.building.center, без индекса поиска.
  await expect(root).toHaveAttribute("data-focused-id", "28121119", {
    timeout: 20_000,
  });
  await expect(map).toHaveAttribute("data-focus-done", "1", {
    timeout: 20_000,
  });
  const focusedZoom = Number(await map.getAttribute("data-map-zoom"));
  expect(focusedZoom).toBeGreaterThan(15.8);
  expect(focusedZoom).toBeLessThan(17);
  expect(indexRequests).toEqual([]);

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

  // Днём шторка — светлая бумага/картон с тёмными чернилами (читаемый контраст),
  // без стеклянного blur.
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  const daySheetTheme = await sheet.evaluate((el) => {
    const style = window.getComputedStyle(el);
    return {
      background: style.backgroundColor,
      color: style.color,
      backdrop: style.backdropFilter,
    };
  });
  expect(daySheetTheme.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(daySheetTheme.backdrop === "none" || daySheetTheme.backdrop === "").toBe(
    true,
  );
  expect(
    contrastRatio(daySheetTheme.background, daySheetTheme.color),
  ).toBeGreaterThanOrEqual(4.5);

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
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await expect(root).toHaveAttribute("data-focused-id", "");
  expect(indexRequests).toEqual([]);

  // Полный разбор по той же ссылке открывается на существующей странице /r/.
  await page.goto("r/?b=28121119");
  await expect(page.getByTestId("share-conclusion")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("share-score")).toContainText("5.9");

  expect(errors).toEqual([]);
});

test("Мир M1b: ленивый поиск адреса, дропдаун, подлёт камеры и разбор дома", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");
  const map = page.getByTestId("world-map");
  const indexRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/index.json.gz")) {
      indexRequests.push(request.url());
    }
  });
  await mockWeather(page);

  await markIntroSeen(page);
  await page.goto("world/");
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  // До фокуса/ввода поиска индекс адресов не запрашивается.
  await page.waitForTimeout(400);
  expect(indexRequests).toEqual([]);
  await expect(map).toHaveAttribute("data-map-zoom", /15\./);

  const initialCenter = await map.getAttribute("data-map-center");
  const input = page.getByTestId("world-search-input");
  await expect(page.getByTestId("world-search")).toBeVisible();
  await expect(input).toHaveAttribute("aria-label", "Поиск дома по адресу");
  await expect(input).toHaveAttribute("autocomplete", "off");
  await expect(input).toHaveAttribute("inputmode", "search");
  const inputStyle = await input.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      userSelect: style.userSelect,
    };
  });
  expect(inputStyle.fontSize).toBeGreaterThanOrEqual(16);
  expect(inputStyle.userSelect).not.toBe("none");

  // Ввод адреса: индекс грузится лениво, один раз, результаты видны.
  await input.fill("Пресненская 12");
  await expect(page.getByTestId("world-search-results")).toBeVisible();
  await expect(
    page.locator('[data-testid="world-search-result"][data-result-id="28121119"]'),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("world-search-result").first()).toContainText(
    "Пресненская набережная, 12",
  );
  expect(indexRequests.length).toBe(1);

  await page.getByTestId("world-search-result").first().click();

  // Дропдаун закрылся, шторка сразу открыта в состоянии загрузки разбора.
  await expect(page.getByTestId("world-search-results")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "1");
  const sheet = page.getByTestId("world-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId("world-sheet-address")).toContainText(
    "Пресненская набережная, 12",
  );

  // Камера подлетела к дому (zoom 16.x, центр/наклон изменились).
  await expect(root).toHaveAttribute("data-focused-id", "28121119", {
    timeout: 20_000,
  });
  await expect(map).toHaveAttribute("data-focus-done", "1", {
    timeout: 20_000,
  });
  const focusedZoom = Number(await map.getAttribute("data-map-zoom"));
  expect(focusedZoom).toBeGreaterThan(15.8);
  expect(focusedZoom).toBeLessThan(17);
  expect(await map.getAttribute("data-map-center")).not.toBe(initialCenter);

  // Реальный V2-разбор дома из поиска.
  await expect(page.getByTestId("world-sheet-score")).toContainText("5.9", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("world-sheet-reliability")).toContainText(
    "авторская эвристика · учтено 5 из 7 · не входит",
  );
  await expect(page.getByTestId("world-sheet-minuses")).toContainText(
    "Главные минусы",
  );
  await expect(page.getByTestId("world-sheet-unknown")).toContainText(
    "Что мы не знаем об этом доме",
  );
  await expect(page.getByTestId("world-sheet-full-report")).toHaveAttribute(
    "href",
    "/karta-okruzheniya/r/?b=28121119",
  );

  // Закрытие шторки сбрасывает поиск; можно искать дом за пределами Сити.
  await page.getByTestId("world-sheet-close").click();
  await expect(sheet).toHaveCount(0);
  await expect(root).toHaveAttribute("data-sheet-open", "0");
  await expect(input).toHaveValue("");

  await input.fill("Крылатские Холмы 34");
  const krylatskoe = page.locator(
    '[data-testid="world-search-result"][data-result-id="107001"]',
  );
  await expect(krylatskoe).toBeVisible({ timeout: 20_000 });
  await krylatskoe.click();
  await expect(root).toHaveAttribute("data-focused-id", "107001", {
    timeout: 20_000,
  });
  await expect(map).toHaveAttribute("data-focus-done", "1", {
    timeout: 20_000,
  });
  // maxBounds расширены до Москвы: центр уехал за старый bbox Сити (lon<37.475).
  await expect
    .poll(async () => Number(await map.getAttribute("data-map-zoom")), {
      timeout: 20_000,
    })
    .toBeGreaterThan(15.8);
  const center = (await map.getAttribute("data-map-center")) ?? "";
  const lon = Number(center.split(",")[0]);
  expect(lon).toBeGreaterThan(37.39);
  expect(lon).toBeLessThan(37.43);
  // Индекс уже в кэше модуля — повторный запрос не нужен.
  expect(indexRequests.length).toBe(1);

  expect(errors).toEqual([]);
});

test("Мир M1b: ошибка загрузки индекса адресов показывает «Повторить» и восстанавливается", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const root = page.getByTestId("world-root");
  await mockWeather(page);
  let failedOnce = false;
  await page.route("**/data/index.json.gz", async (route) => {
    if (!failedOnce) {
      failedOnce = true;
      await route.fulfill({
        status: 500,
        contentType: "text/plain",
        body: "index unavailable",
      });
      return;
    }
    await route.continue();
  });

  await markIntroSeen(page);
  await page.goto("world/");
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });

  const input = page.getByTestId("world-search-input");
  await input.fill("Пресненская 12");
  const errorBox = page.getByTestId("world-search-error");
  await expect(errorBox).toBeVisible({ timeout: 20_000 });
  await expect(errorBox).toContainText("HTTP 500");
  const retry = page.getByTestId("world-search-retry");
  await expect(retry).toBeVisible();
  await expect(retry).toContainText("Повторить");

  await retry.click();
  await expect(
    page.locator('[data-testid="world-search-result"][data-result-id="28121119"]'),
  ).toBeVisible({ timeout: 20_000 });
  await expect(errorBox).toHaveCount(0);
});

test("Мир M3a: погода/время — дефолт sunny, HUD-чип, ручной выбор сохраняется, «Авто» возвращает", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");
  let weatherCalls = 0;
  await mockWeather(page, {
    onRequest: () => {
      weatherCalls += 1;
    },
  });
  await markIntroSeen(page);
  await page.goto("world/");
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });
  await expect(root).toHaveAttribute("data-weather", "sunny");
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-source", "live", {
    timeout: 10_000,
  });
  await expect(root).toHaveAttribute("data-weather-manual", "0");
  expect(weatherCalls).toBe(1);

  const attribution = page.getByTestId("world-attribution");
  await expect(attribution).toContainText("OpenStreetMap");
  await expect(attribution).toContainText("PMTiles");
  await expect(attribution).toContainText("Погода: Open-Meteo (CC BY 4.0)");

  const chip = page.getByTestId("world-weather-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("ПОГОДА // ЯСНО");
  await expect(chip).toContainText("−1°");
  const toggle = page.getByTestId("world-weather-toggle");
  const toggleBox = await toggle.boundingBox();
  expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await toggle.click();
  await expect(page.getByTestId("world-weather-panel")).toBeVisible();
  await expect(page.getByTestId("world-weather-option")).toHaveCount(6);
  await expect(page.getByTestId("world-weather-auto")).toBeVisible();
  const optionBox = await page
    .getByTestId("world-weather-option")
    .first()
    .boundingBox();
  expect(optionBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // Ручной выбор overcast → data-weather/theme меняются и сохраняются.
  await page
    .locator('[data-testid="world-weather-option"][data-state="overcast"]')
    .click();
  await expect(root).toHaveAttribute("data-weather", "overcast");
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-manual", "1");
  await expect(root).toHaveAttribute("data-weather-source", "manual");
  await expect(page.getByTestId("world-weather-panel")).toHaveCount(0);
  await expect(chip).toContainText("ПОГОДА // ПАСМУРНО");
  await expect(chip).toContainText("РУЧН");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_manual"),
    ),
  ).toBe("overcast");

  // Ручная ночь → ночная тема и циановый сигнал фундамента (не лайм).
  await toggle.click();
  await page
    .locator('[data-testid="world-weather-option"][data-state="clear-night"]')
    .click();
  await expect(root).toHaveAttribute("data-weather", "clear-night");
  await expect(root).toHaveAttribute("data-weather-theme", "night");
  const nightSignal = await root.evaluate((el) =>
    window.getComputedStyle(el).getPropertyValue("--w-signal").trim(),
  );
  expect(nightSignal.toLowerCase()).toBe("#7fe7ff");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_manual"),
    ),
  ).toBe("clear-night");

  // Reload: ручной выбор не перезаписывается автосинхронизацией, сеть не зовётся.
  await page.reload();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
    timeout: 20_000,
  });
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });
  await expect(root).toHaveAttribute("data-weather", "clear-night");
  await expect(root).toHaveAttribute("data-weather-theme", "night");
  await expect(root).toHaveAttribute("data-weather-manual", "1");
  await expect(root).toHaveAttribute("data-weather-source", "manual");
  await expect(chip).toContainText("ЯСНАЯ НОЧЬ");
  expect(weatherCalls).toBe(1);

  // Сброс на «Авто»: снова sunny/дневная тема, кэш не требует второго запроса.
  await toggle.click();
  await page.getByTestId("world-weather-auto").click();
  await expect(root).toHaveAttribute("data-weather", "sunny", {
    timeout: 10_000,
  });
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-manual", "0");
  await expect(root).toHaveAttribute("data-weather-source", "cache");
  await expect(chip).toContainText("ПОГОДА // ЯСНО");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_manual"),
    ),
  ).toBe("auto");
  expect(weatherCalls).toBe(1);
  await expect(page.getByTestId("world-weather-panel")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("Мир M3a: ошибка Open-Meteo → позитивный фолбэк sunny без ошибок и падений", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  const root = page.getByTestId("world-root");
  let weatherCalls = 0;
  await mockWeather(page, {
    abort: true,
    onRequest: () => {
      weatherCalls += 1;
    },
  });
  await markIntroSeen(page);
  await page.goto("world/");
  await expect(root).toHaveAttribute("data-phase", "world");
  await expect(root).toHaveAttribute("data-scene-ready", "1", {
    timeout: 20_000,
  });
  await expect.poll(() => weatherCalls, { timeout: 10_000 }).toBe(1);
  await expect(root).toHaveAttribute("data-weather", "sunny");
  await expect(root).toHaveAttribute("data-weather-theme", "day");
  await expect(root).toHaveAttribute("data-weather-source", "fallback");
  await expect(page.getByTestId("world-repeat-intro")).toBeVisible();
  await expect(page.getByTestId("world-weather-chip")).toContainText(
    "ПОГОДА // ЯСНО",
  );
  expect(
    await page.evaluate(() =>
      localStorage.getItem("karta_world_weather_cache_v1"),
    ),
  ).toBeNull();
  expect(errors).toEqual([]);
});
