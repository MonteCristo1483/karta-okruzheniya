import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// Главная — терминал проверки дома; 3D-карта переехала на /map/ и
// открывается кнопкой «3D-КАРТА» в шапке. Прямая ссылка ?b=<id> сразу
// открывает выбранный дом (её же копирует «Поделиться»).
const CITY_ID = 28121119;

test("Главная: терминал и кнопка 3D-КАРТА ведёт на карту", async ({ page }) => {
  await page.goto("./");

  await expect(
    page.getByRole("heading", { name: /Что не так с домом/i }),
  ).toBeVisible();
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();
  await expect(page.getByRole("button", { name: "Сравнить 2 дома" })).toHaveCount(0);

  // Ссылка есть в шапке и в подвале — берём шапку (первую).
  const mapLink = page.getByRole("link", { name: "3D-КАРТА" }).first();
  await expect(mapLink).toHaveAttribute("href", /\/map\/?$/);
  await mapLink.click();

  await expect(page).toHaveURL(/\/map\/$/);
  await expect(
    page.getByRole("listbox", { name: "Селектор слоёв" }),
  ).toBeVisible({ timeout: 20_000 });
});

test("Главная: ?b=<id> сразу открывает дом", async ({ page }) => {
  await page.goto(`?b=${CITY_ID}`);

  // Интро сменяется паспортом дома: появляется блок «Паспорт дома».
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).searchParams.get("b")).toBe(String(CITY_ID));
});

test("Главная: ?b=1180386050 — сводка, aria и сценарные карточки «Куда выходят окна» согласованы", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({ timeout: 20_000 });
  const syntheticDetails = page.getByTestId("synthetic-details");
  await expect(syntheticDetails).toBeVisible();
  expect(await syntheticDetails.evaluate((el) => el.hasAttribute("open"))).toBe(false);
  await syntheticDetails.locator("summary").first().click();
  const radar = page.getByRole("img", { name: /Куда выходят окна/ });
  await expect(radar).toBeVisible({ timeout: 20_000 });
  const aria = (await radar.getAttribute("aria-label")) ?? "";
  expect(aria).toContain("свет и простор");

  const wrapper = radar.locator("xpath=..");
  const summary = await wrapper.getByTestId("radar-summary").innerText();
  const part = (line: RegExp) => {
    const match = summary.match(line);
    return (match?.[1] ?? "нет").split("·")[0].trim();
  };
  const quiet = part(/Тихая сторона \(во двор\):\s*([^\n]+)/i);
  if (quiet !== "—") expect(aria.toLowerCase()).toContain(quiet.toLowerCase());
  const road = part(/На дорогу:\s*([^\n]+)/i);
  expect(aria.toLowerCase()).toContain(road.toLowerCase());
  const rail = part(/К ж\/д:\s*([^\n]+)/i);
  expect(aria.toLowerCase()).toContain(rail.toLowerCase());
  const tight = part(/стена впритык:\s*([^\n]+)/i);
  if (tight !== "нет") expect(aria.toLowerCase()).toContain(tight.toLowerCase());
  const soft = part(/меньше солнца:\s*([^\n]+)/i);
  if (soft !== "нет") expect(aria.toLowerCase()).toContain(soft.toLowerCase());

  const cards = wrapper.locator('[data-testid^="radar-side-"]');
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    const text = await card.innerText();
    // Свободный сектор — открытый простор, а не «во двор».
    if (/Свободно/.test(text)) expect(text).not.toMatch(/во двор/i);
    // Одна карточка не может одновременно утверждать «тихо» и «шум ближе 100 м».
    expect(text).not.toMatch(/тихо[^]*шум ближе 100|шум ближе 100[^]*тихо/i);
  }
  expect(errors).toEqual([]);
});

test("Главная: ?b=1180386050 — карточка парковки честная и согласована со сводкой", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({ timeout: 20_000 });

  const conclusion = await page.getByTestId("conclusion-parking").innerText();
  await page.getByTestId("synthetic-details").locator("summary").first().click();
  const card = page.getByTestId("parking-card");
  await expect(card).toBeVisible({ timeout: 20_000 });
  const cardText = await card.innerText();

  // Это оценка окружения, а не факт про двор; «двор занят застройкой» без жилых не пишем.
  expect(cardText).toMatch(/оценк/i);
  expect(cardText).not.toMatch(/двор занят застройкой/i);
  expect(conclusion).not.toMatch(/двор занят застройкой/i);

  if (/нет жилых корпусов/i.test(cardText)) {
    expect(cardText).not.toMatch(/\b10\s+из\s+10\b/i);
    expect(conclusion).toMatch(/нет жилых корпусов/i);
    expect(conclusion).not.toMatch(/\b10\s+из\s+10\b/i);
  } else if (/нет достоверной оценки/i.test(cardText)) {
    expect(cardText).not.toMatch(/\b10\s+из\s+10\b/i);
    expect(cardText).not.toMatch(/свободно/i);
    expect(cardText).toMatch(/слишком мало данных о застройке|нет данных о высоте/i);
    expect(conclusion).toMatch(/нет достоверной оценки/i);
    expect(conclusion).not.toMatch(/\b10\s+из\s+10\b/i);
    expect(conclusion).not.toMatch(/свободно/i);
  } else {
    const cardScore = cardText.match(/(\d{1,2})\s+из\s+10/i);
    const conclusionScore = conclusion.match(/(\d{1,2})\s+из\s+10/i);
    expect(cardScore).not.toBeNull();
    expect(conclusionScore).not.toBeNull();
    const score = Number(cardScore?.[1]);
    expect(score).toBeGreaterThanOrEqual(1);
    expect(score).toBeLessThanOrEqual(10);
    expect(Number(conclusionScore?.[1])).toBe(score);
  }

  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test("Главная: ?b=2502658094 и контрольные дома — парковка без ложных 10/10, с причиной", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  const cases: { id: number; reason: RegExp }[] = [
    { id: 2502658094, reason: /нет данных о высоте|слишком мало данных о застройке/i },
    { id: 49640870, reason: /слишком мало данных о застройке/i },
    { id: 1240765032, reason: /слишком мало данных о застройке|нет данных о высоте/i },
  ];
  for (const item of cases) {
    await page.goto(`?b=${item.id}`);
    await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
      timeout: 20_000,
    });
    const conclusion = await page.getByTestId("conclusion-parking").innerText();
    expect(conclusion, `вывод парковки ${item.id}`).toMatch(/нет достоверной оценки/i);
    expect(conclusion, `причина ${item.id}`).toMatch(item.reason);
    expect(conclusion).not.toMatch(/\b10\s+из\s+10\b/i);
    expect(conclusion).not.toMatch(/свободно/i);

    await page.getByTestId("synthetic-details").locator("summary").first().click();
    const card = page.getByTestId("parking-card");
    await expect(card).toBeVisible({ timeout: 20_000 });
    const cardText = await card.innerText();
    expect(cardText, `карточка парковки ${item.id}`).toMatch(/нет достоверной оценки/i);
    expect(cardText, `причина в карточке ${item.id}`).toMatch(item.reason);
    expect(cardText).not.toMatch(/\b10\s+из\s+10\b/i);
    expect(cardText).not.toMatch(/свободно/i);
  }

  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test("Главная: ?b=1180386050 — «Почему такой балл» раскрывается и ведёт к методике", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  const why = page.getByTestId("passport-why-score");
  await expect(why).toBeVisible();
  // Свёрнут по умолчанию — паспорт не перегружен.
  expect(await why.evaluate((el) => el.hasAttribute("open"))).toBe(false);

  const summary = why.locator("summary").first();
  await expect(summary).toContainText("Почему такой балл");
  await summary.click();
  expect(await why.evaluate((el) => el.hasAttribute("open"))).toBe(true);

  // Основной вид — человеческие причины без сырых 0.00.
  const humanText = await why.innerText();
  expect(humanText).toMatch(/[−+·]\s/);
  expect(humanText).not.toContain("0.00");

  // Техническая таблица (вес, значения 0–1) — за «Показать расчёт».
  const calculation = why.getByTestId("why-calculation");
  await expect(calculation).toBeVisible();
  expect(await calculation.evaluate((el) => el.hasAttribute("open"))).toBe(false);
  await calculation.locator("summary").first().click();

  for (const label of [
    "Транспорт",
    "Промышленность",
    "Доступность",
    "Зелень",
    "Дом",
    "Плотность",
    "Ветер",
  ]) {
    await expect(why).toContainText(label);
  }
  const calcText = await why.innerText();
  expect(calcText).toMatch(/вес\s+\d/);
  expect(calcText).toContain("config/scoring.json");

  const link = page.getByTestId("passport-methodology-link");
  await expect(link).toBeVisible();
  await expect(link).toContainText("Методика и источники");
  await expect(link).toHaveAttribute("href", /\/methodology\/$/);

  const disclaimer = (await page.locator("body").innerText()).includes(
    "не является замером или оценкой стоимости",
  );
  expect(disclaimer).toBe(true);

  await link.click();
  await expect(page).toHaveURL(/\/methodology\/$/);
  await expect(
    page.getByRole("heading", { name: "Методика и источники" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("Главная: строка достоверности рядом с баллом и «Что мы не знаем» без нулевых полос", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  const reliability = page.getByTestId("score-reliability");
  await expect(reliability).toBeVisible();
  await expect(reliability).toContainText(/≈ 6\.1 · авторская эвристика · учтено 7 из 7/);
  await expect(reliability).toContainText(
    "не входит: шум, воздух, солнце, парковка, ДТП, капремонт",
  );
  await expect(reliability).toContainText(/данные на \d{2}\.\d{2}\.\d{4}/);

  // Дом с неклассифицированным годом и транспортом вне радиуса: нет данных — не ноль.
  await page.goto("?b=28121119");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId("score-reliability")).toContainText(
    /учтено 5 из 7/,
  );
  const why = page.getByTestId("passport-why-score");
  await why.locator("summary").first().click();
  const whyText = await why.innerText();
  expect(whyText).toContain("фактор не участвует");
  expect(whyText).not.toContain("0.00");
  const unknown = page.getByTestId("passport-unknown");
  await expect(unknown).toContainText("Что мы не знаем об этом доме");
  await expect(unknown).toContainText("Дом");
  await expect(unknown).toContainText("Транспорт");

  // В технической таблице отсутствующие факторы — бейдж, а не нулевая полоса.
  await why.getByTestId("why-calculation").locator("summary").first().click();
  const calcText = await why.innerText();
  expect(calcText).toMatch(/нет данных — не учтено|не классифицировано/);
  expect(errors).toEqual([]);
});

test("Главная: терминология SPEC и дисклеймер видны на desktop и mobile", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("./");
    await expect(
      page.getByRole("heading", { name: /Что не так с домом/i }),
    ).toBeVisible();

    const body = await page.locator("body").innerText();
    expect(body).toContain("Индекс окружения");
    expect(body).not.toMatch(/Оценка окружения/i);
    expect(body).not.toMatch(/(?<![\p{L}])замер(?![\p{L}])/iu);
    expect(body).not.toMatch(/Подводные камни/i);

    const disclaimer = page.getByTestId("terminal-disclaimer");
    await expect(disclaimer).toBeVisible();
    await expect(disclaimer).toHaveText(
      "Справочная информация по открытым данным, не является замером или оценкой стоимости.",
    );
  }
});

test("Главная: meta и общий OG указывают на Москву и og.jpg", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveTitle("Карта окружения — Москва");
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute("content");
  expect(description).toMatch(/Индекс окружения/);
  expect(description).not.toMatch(/Пресненский/);
  const ogImage = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  expect(ogImage).toMatch(/\/karta-okruzheniya\/og\.jpg$/);
  const ogTitle = await page
    .locator('meta[property="og:title"]')
    .getAttribute("content");
  expect(ogTitle).toBe("Карта окружения — Москва");
});

test("Главная: до ввода поиска index.json.gz не запрашивается", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto("./");
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();
  await page.waitForTimeout(1_200);

  expect(requests.filter((url) => url.endsWith("/data/index.json.gz"))).toEqual([]);
  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(requests.filter((url) => url.includes("/data/report/"))).toEqual([]);
});

test("Главная: ввод адреса лениво грузит индекс и находит дом", async ({ page }) => {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()}`);
  });

  await page.goto("./");
  const input = page.getByLabel("Поиск дома по адресу");
  await input.fill("Капранова 4");
  await expect
    .poll(() => requests.filter((url) => url.endsWith("/data/index.json.gz")).length, {
      timeout: 15_000,
    })
    .toBe(1);
  await expect(
    page.getByRole("button", { name: /переулок Капранова,\s*4\s*→/ }),
  ).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test("Главная: ?b=1180386050 — report-payload одного района вместо geojson, без index.json.gz", async ({
  page,
}) => {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()}`);
  });

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({ timeout: 20_000 });

  const payloadUrls = requests.filter((url) => url.includes("/data/report/")).sort();
  expect(payloadUrls).toHaveLength(2);
  expect(payloadUrls[0]).toMatch(/\/data\/report\/1255704\/breakdown\/2\.json\.gz$/);
  expect(payloadUrls[1]).toMatch(/\/data\/report\/1255704\/buildings\.json\.gz$/);
  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(requests.filter((url) => url.endsWith("/data/index.json.gz"))).toEqual([]);
  expect(errors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test("Главная: ?b=<несуществующий id> — дружелюбное «Дом не найден» без лишних geojson", async ({
  page,
}) => {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()}`);
  });

  await page.goto("?b=999999999999");
  const issue = page.getByTestId("house-load-issue");
  await expect(issue).toBeVisible({ timeout: 20_000 });
  await expect(issue).toContainText("Дом не найден");
  await expect(page.getByText(/индексе адресов|HTTP \d+|Не удалось загрузить/i)).toHaveCount(0);
  await expect(page.getByTestId("building-report")).toHaveCount(0);
  await expect(page.getByText("01 · Паспорт дома")).toHaveCount(0);
  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(requests.filter((url) => url.endsWith("/data/index.json.gz"))).toEqual([]);
  expect(errors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test("Главная: первый экран — h1, поиск и примеры видны, на мобильном без скролла", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("./");

    const h1 = page.getByRole("heading", { name: /Что не так с домом/i });
    await expect(h1).toBeVisible();
    const search = page.getByLabel("Поиск дома по адресу");
    await expect(search).toBeVisible();
    const firstPreset = page.getByRole("button", { name: /^01 \/\// });
    await expect(firstPreset).toBeVisible();

    const art = page.getByRole("img", { name: /Топографическая композиция/ });
    if (viewport.width < 1024) {
      await expect(art).toBeHidden();
      // Поиск и первый пример видны сразу, без прокрутки.
      await expect(search).toBeInViewport();
      await expect(firstPreset).toBeInViewport();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } else {
      await expect(art).toBeVisible();
      const metrics = await h1.evaluate((el) => {
        const style = getComputedStyle(el);
        const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize);
        return {
          fontSize: parseFloat(style.fontSize),
          lines: Math.round(el.getBoundingClientRect().height / lineHeight),
        };
      });
      expect(metrics.fontSize).toBeLessThanOrEqual(34);
      expect(metrics.lines).toBeLessThanOrEqual(2);
    }
  }
  expect(errors).toEqual([]);
});

test("Главная: футер — снимок данных виден, детали спрятаны в «О данных»", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("./");
  const snapshot = page.getByTestId("data-snapshot-date");
  await expect(snapshot).toBeVisible();
  await expect(snapshot).toHaveText(/^СНИМОК ДАННЫХ: \d{2}\.\d{2}\.\d{4}$/);

  const footer = page.locator("footer");
  const footerText = await footer.innerText();
  expect(footerText).not.toContain("MVP // ПРОВЕРЕНО");
  expect(footerText).not.toContain("MVP · проверено");
  expect(footerText).not.toMatch(/[⌜⌝]/);

  const osm = page.getByTestId("osm-attribution");
  await expect(osm).toBeVisible();
  await expect(osm).toHaveText("© OpenStreetMap contributors");
  await expect(osm).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");

  const details = footer.locator("details");
  await expect(details).toHaveCount(1);
  await expect(details.locator("summary")).toHaveText("О данных");
  expect(await details.evaluate((el) => el.hasAttribute("open"))).toBe(false);
  await details.locator("summary").click();
  expect(await details.evaluate((el) => el.hasAttribute("open"))).toBe(true);
  await expect(details).not.toContainText("MVP · проверено:");
  await expect(details).toContainText("Объектов в индексе:");
  await expect(details).toContainText("Данные: OSM · data.mos.ru · ГИС ЖКХ");
  expect(errors).toEqual([]);
});

test("Главная: дом без года — «Год постройки — нет данных», с годом — год на месте", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=28121119");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Год постройки — нет данных").first()).toBeVisible();
  await expect(page.getByTestId("data-snapshot-date")).toHaveText(
    /^СНИМОК ДАННЫХ: \d{2}\.\d{2}\.\d{4}$/,
  );
  expect(errors).toEqual([]);

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("1974 год").first()).toBeVisible();
  await expect(page.getByText("Год постройки — нет данных")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Главная: микротекст HTML не меньше 11px и нет горизонтального скролла на 390 и 1440", async ({
  page,
}) => {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()}`);
  });

  const scan = () =>
    page.evaluate(() => {
      const small: { text: string; px: number; tag: string; cls: string }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = (node.nodeValue ?? "").replace(/\s+/g, " ").trim();
        const el = node.parentElement;
        if (text && el) {
          // Исключения: SVG-схемы/портрет/шкалы (у них свой viewBox) и явно
          // декоративные aria-hidden элементы.
          const excluded =
            Boolean(el.closest("svg")) ||
            el.closest("script, style, noscript") !== null ||
            el.getAttribute("aria-hidden") === "true" ||
            el.closest('[aria-hidden="true"]') !== null;
          if (!excluded) {
            const style = getComputedStyle(el);
            const visible =
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              style.visibility !== "collapse" &&
              parseFloat(style.opacity) > 0;
            const range = document.createRange();
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            const size = parseFloat(style.fontSize);
            if (visible && rect.width > 0 && rect.height > 0 && size < 11) {
              small.push({
                text: text.slice(0, 60),
                px: Math.round(size * 10) / 10,
                tag: el.tagName,
                cls: typeof el.className === "string" ? el.className : "",
              });
            }
          }
        }
        node = walker.nextNode();
      }
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      return { small, overflow, width: window.innerWidth };
    });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const url of ["./", "?b=1180386050"]) {
      await page.goto(url);
      if (url.includes("b=")) {
        await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
          timeout: 20_000,
        });
      } else {
        await expect(
          page.getByRole("heading", { name: /Что не так с домом/i }),
        ).toBeVisible();
      }

      const initial = await scan();
      expect(initial.small, `маленький текст на ${url} ${viewport.width}px`).toEqual([]);
      expect(initial.overflow, `горизонтальный скролл на ${url} ${viewport.width}px`).toBeLessThanOrEqual(1);

      if (url.includes("b=")) {
        await page.getByTestId("synthetic-details").locator("summary").first().click();
        await expect(page.getByTestId("parking-card")).toBeVisible({ timeout: 20_000 });
        const expanded = await scan();
        expect(expanded.small, `маленький текст в подробностях ${viewport.width}px`).toEqual([]);
        expect(expanded.overflow, `горизонтальный скролл в подробностях ${viewport.width}px`).toBeLessThanOrEqual(1);

        // «Почему такой балл» и расчёт тоже без мелкого текста и скролла в раскрытом виде.
        const why = page.getByTestId("passport-why-score");
        await expect(why).toBeVisible();
        await why.locator("summary").first().click();
        await why.getByTestId("why-calculation").locator("summary").first().click();
        const whyScan = await scan();
        expect(whyScan.small, `маленький текст в «Почему такой балл» ${viewport.width}px`).toEqual([]);
        expect(whyScan.overflow, `горизонтальный скролл в «Почему такой балл» ${viewport.width}px`).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(errors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test("Главная: PNG-карточка дома скачивается 1080×1350 и строится без ошибок", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  const button = page.getByRole("button", { name: /Скачать карточку дома/ });
  await expect(button).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button.click(),
  ]);
  expect(download.suggestedFilename()).toBe("dossier-1180386050.png");
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const png = readFileSync(filePath as string);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
  expect(errors).toEqual([]);
});
