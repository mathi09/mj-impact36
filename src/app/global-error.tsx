"use client";

import { createI18n } from "@/i18n";

/**
 * The last safety net, for a failure in the outermost layout. The person's
 * language and the style sheet are unknown here, so both languages are shown
 * and the page brings its own few styles.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const languages = [createI18n("en"), createI18n("ms")];
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#f1f5f8", color: "#12294a", fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
        <title>MJ Impact360</title>
        <main style={{ maxWidth: "36rem", margin: "0 auto", padding: "4rem 1rem", textAlign: "center" }}>
          {languages.map(({ language, t }) => (
            <div key={language} lang={language} style={{ marginBottom: "2rem" }}>
              <h1 style={{ fontSize: "1.5rem", margin: 0 }}>{t("errors.pageTitle")}</h1>
              <p style={{ margin: "0.5rem 0 0" }}>{t("errors.pageBody")}</p>
            </div>
          ))}
          <button
            type="button"
            onClick={retry}
            style={{ minHeight: "2.75rem", padding: "0 1.25rem", border: 0, borderRadius: "0.375rem", background: "#0b5f59", color: "#fff", font: "inherit", fontWeight: 600, cursor: "pointer" }}
          >
            {languages.map(({ t }) => t("errors.retry")).join(" / ")}
          </button>
        </main>
      </body>
    </html>
  );
}
