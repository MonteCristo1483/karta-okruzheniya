import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Статический экспорт для GitHub Pages: сайт живёт в подпапке репозитория
// (/karta-okruzheniya), поэтому все ресурсы в коде — относительные пути
// (map.tsx: fetch GeoJSON и setWorkerUrl).
// assetPrefix равен basePath: без него Turbopack оставляет часть ссылок на
// чанки абсолютными (/_next/static/...) — они 404 в подпапке Pages.
// Дата отчёта фиксируется при сборке (статический экспорт): значения
// подставляются в клиентский бандл, hydration mismatch исключён.
// DISPLAY — та же дата в формате DD.MM.YYYY: она попадает в собранный
// артефакт, поэтому дату сборки можно проверить grep-ом по dist.
// Дата снимка данных — generatedAt из districts-summary.json (если есть);
// в корешке показываем её вместо даты сборки, а в подвале — рядом.
function dataSnapshotDate(): string {
  try {
    const raw = readFileSync(
      join(process.cwd(), "public", "districts-summary.json"),
      "utf8",
    );
    const parsed: unknown = JSON.parse(raw);
    const generatedAt =
      parsed && typeof parsed === "object" && "generatedAt" in parsed
        ? (parsed as { generatedAt?: unknown }).generatedAt
        : null;
    if (typeof generatedAt !== "string") return "";
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(generatedAt);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : "";
  } catch {
    return "";
  }
}

const buildDate = new Date().toISOString().slice(0, 10);
const snapshotDate = dataSnapshotDate();
const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  devIndicators: false,
  basePath: "/karta-okruzheniya",
  assetPrefix: "/karta-okruzheniya",
  trailingSlash: true,
  env: {
    NEXT_PUBLIC_REPORT_DATE: buildDate,
    NEXT_PUBLIC_REPORT_DATE_DISPLAY: buildDate.split("-").reverse().join("."),
    NEXT_PUBLIC_DATA_SNAPSHOT_DATE_DISPLAY: snapshotDate,
  },
};

export default nextConfig;
