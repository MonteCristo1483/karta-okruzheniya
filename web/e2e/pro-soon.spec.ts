import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// V2 B1/B3: с первого экрана, из шапки и из отчёта убраны Pro/PDF/цена/
// «скоро» и локальный промокод Pro Pass; сравнение и отчёт доступны без
// оплаты и лимитов.
const ID = 1180386050;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

test("Первый экран и шапка: нет Pro/PDF/цены/«скоро» и дев-строки, отчёт доступен", async ({
  page,
}) => {
  const errors = watchErrors(page);

  await page.goto("./");
  await expect(page.getByRole("heading", { name: /Что не так с домом/i })).toBeVisible();
  const intro = await page.locator("body").innerText();
  expect(intro).not.toMatch(/\bPro\b/i);
  expect(intro).not.toMatch(/\bPDF\b/i);
  expect(intro).not.toMatch(/скоро/i);
  expect(intro).not.toMatch(/\b(49|290)\s*₽/);
  expect(intro).not.toContain("MVP · проверено");
  expect(page.getByTestId("pro-soon-open")).toHaveCount(0);
  expect(page.getByTestId("pdf-soon")).toHaveCount(0);
  expect(page.getByRole("button", { name: "Сравнить 2 дома" })).toHaveCount(0);

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/\bPro\b/i);
  expect(body).not.toMatch(/\bPDF\b/i);
  expect(body).not.toMatch(/скоро/i);
  expect(body).not.toMatch(/\b(49|290)\s*₽/);
  expect(body).not.toContain("Полный доступ");
  expect(body).not.toContain("MVP · проверено");
  expect(page.getByTestId("pro-soon-open")).toHaveCount(0);
  expect(page.getByTestId("pdf-soon")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Оплатить/i })).toHaveCount(0);
  await expect(page.getByText(/оплата не подключена/i)).toHaveCount(0);

  // Отчёт: внутри тоже нет активной оплаты/PDF и тупиковых заглушек.
  await page.getByRole("button", { name: "Полный отчёт о доме" }).click();
  const report = page.getByTestId("building-report");
  await expect(report).toBeVisible({ timeout: 15_000 });
  await expect(report.getByRole("button", { name: /Оплатить/i })).toHaveCount(0);
  await expect(report.getByText(/оплата не подключена/i)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("Pro Pass удалён: нет промокода/модалок/хранения, сравнение доступно без paywall", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    try {
      window.localStorage.removeItem("check-pro-pass");
      window.localStorage.removeItem("check-demo-scans");
    } catch {
      // localStorage может быть недоступен в песочнице
    }
  });

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  // Сравнение: второй дом выбираем из пресетов, вердикт появляется без paywall.
  await page.getByRole("button", { name: "Сравнить 2 дома" }).click();
  await page.getByRole("button", { name: /01 \/\// }).click();
  await expect(
    page.getByText("Чем дома отличаются").first(),
  ).toBeVisible({ timeout: 25_000 });

  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/Pro Pass/i);
  expect(body).not.toMatch(/\bPro\b/i);
  expect(body).not.toMatch(/промокод/i);
  expect(body).not.toMatch(/демо-лимит исчерпан/i);
  expect(body).not.toMatch(/СРАВНЕНИЕ · ЗАКРЫТО/);
  await expect(page.getByTestId("pro-soon-open")).toHaveCount(0);
  await expect(page.getByTestId("pro-pass-modal")).toHaveCount(0);
  const stored = await page.evaluate(() =>
    Object.keys(window.localStorage).filter((key) => /pro|promo|pass/i.test(key)),
  );
  expect(stored).toEqual([]);

  expect(errors).toEqual([]);
});
