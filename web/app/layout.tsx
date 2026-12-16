import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Manrope, Unbounded } from "next/font/google";
import Script from "next/script";
import type { ReactNode } from "react";
import "./globals.css";

// Шрифты уровня «документ»: Unbounded — заголовки (display), IBM Plex Mono —
// цифры и данные, Manrope — интерфейс/вердикт. Переменные читаются в
// globals.css (@theme inline) и в building-report.tsx (--font-*-src).
const display = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: "variable",
  variable: "--font-display-src",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

const mono = IBM_Plex_Mono({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-src",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "monospace"],
});

const ui = Manrope({
  subsets: ["latin", "cyrillic"],
  weight: "variable",
  variable: "--font-ui-src",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "sans-serif"],
});

const SITE_URL = "https://montecristo1483.github.io";
const OG_IMAGE = "/karta-okruzheniya/og.jpg";
const DESCRIPTION =
  "Индекс окружения дома 0–10 по открытым данным: доступность, зелень, транспорт, промышленность, дом, плотность и ветер. Авторская эвристика, не оценка стоимости. Жилые дома Москвы.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Карта окружения — Москва",
  description: DESCRIPTION,
  manifest: "/karta-okruzheniya/manifest.json",
  icons: {
    icon: [
      { url: "/karta-okruzheniya/icon.svg", type: "image/svg+xml" },
      { url: "/karta-okruzheniya/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/karta-okruzheniya/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/karta-okruzheniya/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "Карта окружения",
    url: "/karta-okruzheniya/",
    title: "Карта окружения — Москва",
    description: DESCRIPTION,
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: "Карта окружения: индекс окружения дома и главные минусы",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Карта окружения — Москва",
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#6a9d76",
};

// В dev (localhost) SW не регистрируем — кэширование чанков ломает HMR.
const swRegister = `if ("serviceWorker" in navigator && !["localhost","127.0.0.1"].includes(location.hostname)) { navigator.serviceWorker.register("/karta-okruzheniya/sw.js"); }`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ru"
      suppressHydrationWarning
      className={`${display.variable} ${mono.variable} ${ui.variable}`}
    >
      <body className="h-full">
        <Script
          id="sw-register"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{ __html: swRegister }}
        />
        {children}
      </body>
    </html>
  );
}
