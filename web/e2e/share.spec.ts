import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Единый share (Волна 1, пакет 4): паспорт терминала, сравнение ?cmp= и отчёт.
// В headless Chromium нет navigator.share, поэтому проверяем clipboard-fallback:
// копируется канонический URL /r/?b=<id> или /r/?cmp=<A>,<B> с basePath.
const ID = 1180386050;
const OTHER = 56131648;
const PUBLIC_BASE = "https://montecristo1483.github.io/karta-okruzheniya";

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

async function mockShareClipboard(page: Page, mode: "copy" | "deny") {
  await page.addInitScript((m: "copy" | "deny") => {
    const w = window as unknown as { __copied: string[] };
    w.__copied = [];
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });
    const clipboard = {
      writeText: async (text: string) => {
        if (m === "deny") throw new Error("clipboard denied");
        w.__copied.push(text);
      },
      readText: async () => w.__copied[w.__copied.length - 1] ?? "",
    };
    Object.defineProperty(navigator, "clipboard", {
      value: clipboard,
      configurable: true,
    });
  }, mode);
}

async function lastCopied(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      (window as unknown as { __copied?: string[] }).__copied?.at(-1) ?? null,
  );
}

test("share: паспорт терминала копирует канонический /r/?b=<id>", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  await mockShareClipboard(page, "copy");

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(
    requests.some((url) => url.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);
  expect(
    requests.some((url) => url.includes(`/data/report/1255704/breakdown/2.json.gz`)),
  ).toBe(true);

  const button = page.getByTestId("passport-share");
  await expect(button).toBeVisible();
  await expect(button).toHaveText("Поделиться");
  await button.click();

  await expect(page.getByTestId("passport-share-feedback")).toContainText(
    "Ссылка скопирована",
  );
  expect(await lastCopied(page)).toBe(`${PUBLIC_BASE}/r/?b=${ID}`);
  expect(errors).toEqual([]);
});

test("share: сравнение копирует рабочий /r/?cmp=<A>,<B> и /r/ ведёт в сравнение", async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  await mockShareClipboard(page, "copy");

  await page.goto(`?cmp=${ID},${OTHER}`);
  await expect(
    page.getByText("Чем дома отличаются").first(),
  ).toBeVisible({ timeout: 25_000 });

  expect(requests.filter((url) => /\/buildings\.geojson$/.test(url))).toEqual([]);
  expect(
    requests.some((url) => url.includes(`/data/report/1255704/buildings.json.gz`)),
  ).toBe(true);
  expect(
    requests.some((url) => url.includes(`/data/report/1250526/buildings.json.gz`)),
  ).toBe(true);

  const button = page.getByTestId("compare-share");
  await expect(button).toBeVisible();
  await button.click();

  await expect(page.getByTestId("compare-share-feedback")).toContainText(
    "Ссылка скопирована",
  );
  const copied = await lastCopied(page);
  expect(copied).toBe(`${PUBLIC_BASE}/r/?cmp=${ID},${OTHER}`);

  // Каноническая ссылка не битая: /r/?cmp= показывает заключение сравнения
  // на месте, а не уводит на карту/в терминал.
  await page.goto(`r/?cmp=${ID},${OTHER}`);
  await expect(page.getByTestId("share-compare")).toBeVisible({
    timeout: 25_000,
  });
  await expect(
    page.getByText("Чем дома отличаются").first(),
  ).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/r\/$/);
  expect(url.searchParams.get("cmp")).toBe(`${ID},${OTHER}`);
  await expect(page.getByTestId("share-compare-a")).toBeVisible();
  await expect(page.getByTestId("share-compare-b")).toBeVisible();
  await expect(page.getByTestId("share-differences")).toBeVisible();
  await expect(page.getByTestId("share-recipient-banner")).toContainText(
    "Вам прислали разбор дома",
  );
  expect(errors).toEqual([]);
});

test("share: отчёт из терминала копирует ссылку своего дома", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await mockShareClipboard(page, "copy");

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Полный отчёт о доме" }).click();
  await expect(page.getByTestId("building-report")).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId("report-share").click();

  await expect(page.getByTestId("report-share-feedback")).toContainText(
    "Ссылка скопирована",
  );
  expect(await lastCopied(page)).toBe(`${PUBLIC_BASE}/r/?b=${ID}`);
  expect(errors).toEqual([]);
});

test("share: fallback без clipboard показывает видимую ссылку, а не чужой URL", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await mockShareClipboard(page, "deny");

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Полный отчёт о доме" }).click();
  await expect(page.getByTestId("building-report")).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId("report-share").click();

  const feedback = page.getByTestId("report-share-feedback");
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText("скопируйте ссылку вручную");
  const input = page.getByTestId("report-share-feedback-url");
  await expect(input).toBeVisible();
  await expect(input).toHaveValue(`${PUBLIC_BASE}/r/?b=${ID}`);
  expect(errors).toEqual([]);
});

test("share: каноническая /r/?b=<id> показывает светлое заключение, а не тёмный отчёт на карте", async ({
  page,
}) => {
  const errors = watchErrors(page);

  await page.goto(`r/?b=${ID}`);
  const conclusion = page.getByTestId("share-conclusion");
  await expect(conclusion).toBeVisible({ timeout: 25_000 });
  const url = new URL(page.url());
  expect(url.pathname).toMatch(/\/r\/$/);
  expect(url.searchParams.get("b")).toBe(String(ID));
  expect(url.searchParams.get("view")).toBeNull();

  await expect(page.getByTestId("share-recipient-banner")).toContainText(
    "Вам прислали разбор дома. Проверьте сами: данные открытые, часть из них неполная",
  );
  await expect(page.getByTestId("share-recipient-banner").getByRole("link", { name: /Методика/ })).toBeVisible();
  await expect(page.getByTestId("share-score")).toBeVisible();
  await expect(page.getByTestId("share-reliability")).toContainText(
    /авторская эвристика · учтено \d из 7/,
  );
  await expect(page.getByTestId("share-minuses")).toContainText("Главные минусы");
  await expect(page.getByTestId("share-strengths")).toContainText("Сильные стороны");
  await expect(page.getByTestId("share-checks")).toContainText("Проверить лично");
  await expect(page.getByTestId("share-open-map")).toHaveAttribute(
    "href",
    `/karta-okruzheniya/map/?building=${ID}`,
  );
  await expect(page.getByTestId("building-report")).toHaveCount(0);
  expect(errors).toEqual([]);
});
