import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "./app-link";

export interface DueItem {
  key: string;
  name: string;
  detail: string;
  badge: ReactNode;
  href: string;
}

/** Large rows for use on a phone. Each opens the form for one person. */
export function DueList({ items, label }: { items: DueItem[]; label: string }) {
  return (
    <ul aria-label={label} className="card divide-y divide-line overflow-hidden">
      {items.map((item) => (
        <li key={item.key}>
          <AppLink href={item.href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-wash">
            <span className="flex min-w-0 grow flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
              <span>
                <span className="block font-semibold text-brand wrap-anywhere underline">{item.name}</span>
                <span className="block text-sm text-muted">{item.detail}</span>
              </span>
              {item.badge}
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
          </AppLink>
        </li>
      ))}
    </ul>
  );
}
