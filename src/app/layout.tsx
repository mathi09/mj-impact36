import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { I18nProvider } from "@/components/i18n-provider";
import { Toaster } from "@/components/toaster";
import { getI18n } from "@/server/i18n";
import "./globals.css";

// Atkinson Hyperlegible Next keeps similar letters and digits apart on small screens in the field.
// One file for each weight: with a single file for all, Firefox saves bold text in a PDF as shapes that nobody can search or copy.
const atkinson = localFont({
  src: [
    { path: "./fonts/atkinson-hyperlegible-next-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-atkinson",
  display: "swap",
});
const atkinsonExtended = localFont({
  src: [
    { path: "./fonts/atkinson-hyperlegible-next-latin-ext-400-normal.woff2", weight: "400" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-ext-600-normal.woff2", weight: "600" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-ext-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-atkinson-ext",
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: `${t("app.name")} | ${t("app.subtitle")}`, template: `%s | ${t("app.name")}` },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#12294a" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { language } = await getI18n();
  return (
    <html lang={language} className={`${atkinson.variable} ${atkinsonExtended.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <I18nProvider language={language}>
          <Toaster>{children}</Toaster>
        </I18nProvider>
      </body>
    </html>
  );
}
