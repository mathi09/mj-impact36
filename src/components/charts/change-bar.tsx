import type { ChangeBar } from "@/domain/report/charts";
import { AppLink } from "../app-link";

const FILL = { up: "bg-mark-up", flat: "bg-mark-flat", down: "bg-mark-down" } as const;

/** One bar for the whole group. The counts below it name every part, so colour is never needed to read it. */
export function ChangeBarChart({ chart, links = {} }: { chart: ChangeBar; links?: Partial<Record<"up" | "flat" | "down", string>> }) {
  return (
    <figure>
      <div aria-hidden className="flex h-5 gap-0.5 overflow-hidden rounded">
        {chart.items
          .filter((i) => i.count > 0)
          .map((i) => (
            <span key={i.key} title={`${i.label}: ${i.text}`} className={`${FILL[i.key]}`} style={{ flexGrow: i.count, flexBasis: 0 }} />
          ))}
      </div>
      <figcaption>
        <ul aria-label={chart.label} className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {chart.items.map((i) => (
            <li key={i.key} className="flex items-start gap-2">
              <span aria-hidden className={`mt-1.5 size-3 shrink-0 rounded-sm ${FILL[i.key]}`} />
              <span>
                <span className="block text-sm text-muted">{i.label}</span>
                {links[i.key] && i.count > 0 ? (
                  <AppLink href={links[i.key]!} className="link">
                    {i.text}
                  </AppLink>
                ) : (
                  <span className="font-semibold">{i.text}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
