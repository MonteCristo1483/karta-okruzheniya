import type { NextConfig } from "next";

// Статический экспорт для GitHub Pages: сайт живёт в подпапке репозитория
// (/karta-okruzheniya), поэтому все ресурсы в коде — относительные пути
// (map.tsx: fetch GeoJSON и setWorkerUrl).
// assetPrefix равен basePath: без него Turbopack оставляет часть ссылок на
// чанки абсолютными (/_next/static/...) — они 404 в подпапке Pages.
// Дата отчёта фиксируется при сборке (статический экспорт): значения
// подставляются в клиентский бандл, hydration mismatch исключён.
// DISPLAY — та же дата в формате DD.MM.YYYY: она попадает в собранный
// артефакт, поэтому дату сборки можно проверить grep-ом по dist.
const buildDate = new Date().toISOString().slice(0, 10);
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
  },
};

export default nextConfig;
