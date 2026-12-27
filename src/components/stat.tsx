import type { ReactNode } from "react";
import { AppLink } from "./app-link";

/** One headline number. The whole tile opens the records behind it. */
export function Stat({ label, value, detail, href, tone = "plain" }: { label: string; value: ReactNode; detail?: ReactNode; href?: string; tone?: "plain" | "warn" }) {
  return (
    <div className={`card relative flex min-w-0 flex-col p-4 sm:p-5 ${tone === "warn" ? "border-l-4 border-l-warn-line" : ""} ${href ? "hover:border-field" : ""}`}>
      <h2 className="font-semibold text-muted">
        {href ? (
          <AppLink href={href} className="underline after:absolute after:inset-0">
            {label}
          </AppLink>
        ) : (
          label
        )}
      </h2>
      <p className={`mt-1 text-3xl leading-tight font-bold wrap-anywhere sm:text-4xl ${tone === "warn" ? "text-warn" : "text-navy"}`}>{value}</p>
      {detail && <div className="mt-1 text-sm text-muted">{detail}</div>}
    </div>
  );
}
