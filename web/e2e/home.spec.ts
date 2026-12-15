import { test, expect } from "@playwright/test";

// Главная — терминал проверки дома; 3D-карта переехала на /map/ и
// открывается кнопкой «3D-КАРТА» в шапке. Прямая ссылка ?b=<id> сразу
// открывает выбранный дом (её же копирует «Поделиться»).
const CITY_ID = 28121119;

test("Главная: терминал и кнопка 3D-КАРТА ведёт на карту", async ({ page }) => {
  await page.goto("./");

  await expect(
    page.getByRole("heading", { name: /Инженерный разбор дома/i }),
  ).toBeVisible();
  await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible();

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

test("Главная: ?b=1180386050 — сводка, aria и карточки «Куда выходят окна» согласованы", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("?b=1180386050");
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({ timeout: 20_000 });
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
  await page.getByRole("button", { name: /Показать все измерения/i }).click();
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
