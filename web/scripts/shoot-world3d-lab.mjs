import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Скриншоты /world3d/lab (Lab-1a) 390×844 без коммита: web/.shot/world3d-lab-*.png.
// Запуск из web/: `node scripts/shoot-world3d-lab.mjs` (нужен `npm run build`).
const WEB_ROOT = process.cwd();
const ROOT = join(WEB_ROOT, ".shot");
const SITE_ROOT = join(ROOT, "lab-site");
const SITE = join(SITE_ROOT, "karta-okruzheniya");
const PORT = 4197;
const BASE = `http://127.0.0.1:${PORT}/karta-okruzheniya/world3d/lab/`;

if (!existsSync(join(WEB_ROOT, "dist", "index.html"))) {
  throw new Error("нет web/dist — сначала `npm run build`");
}
rmSync(SITE_ROOT, { recursive: true, force: true });
mkdirSync(SITE, { recursive: true });
cpSync(join(WEB_ROOT, "dist"), SITE, { recursive: true });

const server = spawn(
  process.execPath,
  [join(WEB_ROOT, "scripts", "serve-test.mjs"), SITE_ROOT, String(PORT)],
  { cwd: WEB_ROOT, stdio: "ignore" },
);

async function waitServer() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server timeout");
}

const SHOTS = [
  ["night-fog", "world3d-lab-night-fog.png"],
  ["sunny", "world3d-lab-sunny.png"],
  ["overcast", "world3d-lab-overcast.png"],
];

let browser;
try {
  await waitServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [state, file] of SHOTS) {
    await page.goto(`${BASE}?state=${state}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="world3d-lab"]')
          ?.getAttribute("data-v3d-ready") === "1",
      null,
      { timeout: 120_000 },
    );
    // Даём сцене дорисовать кадр на SwiftShader.
    await page.waitForTimeout(1_500);
    await page.screenshot({ path: join(ROOT, file) });
    const info = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="world3d-lab"]');
      const handle = window.__v2Scene3d;
      const snap = handle?.snapshot?.();
      const view = handle?.currentView?.();
      return {
        state: root?.getAttribute("data-state"),
        ready: root?.getAttribute("data-v3d-ready"),
        buildings: snap?.buildings ?? 0,
        tiles: snap?.tiles ?? 0,
        heightMix: snap?.heightMix ?? 0,
        view: view
          ? `${Math.round(view.cx)},${Math.round(view.cz)} H=${Math.round(view.height)}`
          : null,
        canvas: (() => {
          const el = document.querySelector("[data-v3d-canvas]");
          const r = el?.getBoundingClientRect();
          return r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null;
        })(),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });
    console.log(file, JSON.stringify(info));
  }
  console.log("errors:", JSON.stringify(errors));
} finally {
  await browser?.close();
  server.kill();
  rmSync(SITE_ROOT, { recursive: true, force: true });
}
