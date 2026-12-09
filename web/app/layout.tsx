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

export const metadata: Metadata = {
  title: "Карта окружения — Пресненский",
  manifest: "/karta-okruzheniya/manifest.json",
  icons: { icon: "/karta-okruzheniya/icon.svg" },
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
