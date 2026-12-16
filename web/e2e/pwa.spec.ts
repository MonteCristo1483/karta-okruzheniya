import { test, expect } from "@playwright/test";

const BASE = "/karta-okruzheniya";

test("PWA: manifest, PNG-иконки, maskable и apple-touch-icon", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("./");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    `${BASE}/manifest.json`,
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    `${BASE}/apple-touch-icon.png`,
  );

  const info = await page.evaluate(async () => {
    type IconItem = {
      src: string;
      sizes: string;
      type: string;
      purpose?: string;
    };
    const manifestHref = document
      .querySelector('link[rel="manifest"]')
      ?.getAttribute("href");
    const manifest = (await (await fetch(manifestHref!)).json()) as {
      icons: IconItem[];
    };
    const checks = [];
    for (const icon of manifest.icons) {
      const response = await fetch(icon.src);
      const view = new DataView(await response.arrayBuffer());
      checks.push({
        src: icon.src,
        sizes: icon.sizes,
        type: icon.type,
        purpose: icon.purpose ?? "any",
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        width: view.getUint32(16),
        height: view.getUint32(20),
      });
    }
    const appleHref = document
      .querySelector('link[rel="apple-touch-icon"]')
      ?.getAttribute("href");
    const appleResponse = await fetch(appleHref!);
    const appleView = new DataView(await appleResponse.arrayBuffer());
    return {
      checks,
      apple: {
        href: appleHref,
        status: appleResponse.status,
        contentType: appleResponse.headers.get("content-type") ?? "",
        width: appleView.getUint32(16),
        height: appleView.getUint32(20),
      },
    };
  });

  const byKey = new Map(
    info.checks.map((item) => [`${item.sizes}:${item.purpose}`, item]),
  );
  const expected: Array<[string, string, number, number]> = [
    ["192x192", "any", 192, 192],
    ["512x512", "any", 512, 512],
    ["192x192", "maskable", 192, 192],
    ["512x512", "maskable", 512, 512],
  ];
  for (const [sizes, purpose, width, height] of expected) {
    const icon = byKey.get(`${sizes}:${purpose}`);
    expect(icon, `нет PNG ${sizes} (${purpose}) в manifest`).toBeTruthy();
    expect(icon!.src.startsWith(BASE + "/")).toBe(true);
    expect(icon!.status).toBe(200);
    expect(icon!.contentType).toContain("image/png");
    expect(icon!.width).toBe(width);
    expect(icon!.height).toBe(height);
  }
  expect(info.apple.href).toBe(`${BASE}/apple-touch-icon.png`);
  expect(info.apple.status).toBe(200);
  expect(info.apple.contentType).toContain("image/png");
  expect(info.apple.width).toBe(180);
  expect(info.apple.height).toBe(180);
  expect(errors).toEqual([]);
});

test("PWA: офлайн-фолбэк для /map/ и /r/, сохранённый терминал открывается", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/karta-okruzheniya/sw.js");
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(
    () => Boolean(navigator.serviceWorker.controller),
    null,
    { timeout: 10_000 },
  );
  // Перезагрузка под контролем SW кладёт чанки терминала в runtime-кэш.
  await page.reload();
  await page.waitForLoadState("networkidle");

  await context.setOffline(true);
  try {
    await page.goto("map/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("offline-fallback")).toBeVisible();
    await expect(page.getByText(/офлайн-карты нет/i)).toBeVisible();

    await page.goto("r/?b=1180386050", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("offline-fallback")).toBeVisible();
    await expect(
      page.getByText("Ссылка ведёт на карту или отчёт"),
    ).toBeVisible();

    await page.goto("./", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("offline-fallback")).toHaveCount(0);
    await expect(page.getByLabel("Поиск дома по адресу")).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await context.setOffline(false);
  }
});
