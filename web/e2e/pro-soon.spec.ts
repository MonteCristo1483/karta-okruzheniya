import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Волна 1, пакет 5: до реальной оплаты Pro/PDF помечены «скоро», а демо-лимит
// не блокирует сравнение и отчёт.
const ID = 1180386050;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

test("Pro/PDF: нет активной мёртвой оплаты, PDF и Pro помечены «скоро»", async ({
  page,
}) => {
  const errors = watchErrors(page);

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  const pdf = page.getByTestId("pdf-soon");
  await expect(pdf).toBeVisible();
  await expect(pdf).toBeDisabled();
  await expect(pdf).toContainText(/PDF/i);
  await expect(pdf).toContainText(/скоро/i);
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

  // Витрина Pro остаётся, но без ложного CTA оплаты; фокус заперт в окне.
  await page.getByTestId("pro-soon-open").click();
  const dialog = page.getByRole("dialog", { name: /Полный доступ/i });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/скоро/i);
  await expect(dialog.getByRole("button", { name: /Оплатить/i })).toHaveCount(0);
  await expect(dialog.getByText(/оплата не подключена/i)).toHaveCount(0);

  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => {
        const active = document.activeElement;
        const dialogEl = document.querySelector('[role="dialog"]');
        return Boolean(active && dialogEl && dialogEl.contains(active));
      }),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("лимит: после 2+ проверок сравнение и отчёт остаются доступны", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    window.localStorage.setItem("check-demo-scans", "5");
  });

  await page.goto(`?b=${ID}`);
  await expect(page.getByText("01 · Паспорт дома").first()).toBeVisible({
    timeout: 20_000,
  });

  // Отчёт открывается, хотя счётчик проверок уже превышен.
  await page.getByRole("button", { name: "Полный отчёт о доме" }).click();
  const report = page.getByTestId("building-report");
  await expect(report).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);

  // Сравнение: второй дом выбираем из пресетов, вердикт появляется без paywall.
  await page.getByRole("button", { name: "Сравнить 2 дома" }).click();
  await page.getByRole("button", { name: /01 \/\// }).click();
  await expect(
    page.getByText("Вердикт: какой дом лучше").first(),
  ).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/демо-лимит исчерпан/i)).toHaveCount(0);
  await expect(page.getByText(/СРАВНЕНИЕ · ЗАКРЫТО/)).toHaveCount(0);

  expect(errors).toEqual([]);
});
