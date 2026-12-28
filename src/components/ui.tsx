import { ArrowLeft, CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "./app-link";
import { ShowActive } from "./show-active";

export type Tone = "neutral" | "good" | "warn" | "danger" | "navy";

const BADGE: Record<Tone, string> = {
  neutral: "border-line bg-wash text-ink",
  good: "border-brand/40 bg-brand-wash text-brand-dark",
  warn: "border-warn-line bg-warn-wash text-warn",
  danger: "border-danger/40 bg-danger-wash text-danger",
  navy: "border-navy bg-navy text-white",
};

/** Status always comes as words. Colour only supports them. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded border px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${BADGE[tone]}`}>{children}</span>;
}

export function PageHeader({
  title,
  lead,
  back,
  actions,
  badge,
}: {
  title: string;
  lead?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <header className="mb-6">
      {back && (
        <AppLink href={back.href} className="no-print mb-2 inline-flex min-h-9 items-center gap-1.5 font-semibold text-brand hover:underline">
          <ArrowLeft aria-hidden className="size-4" />
          {back.label}
        </AppLink>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 grow basis-64">
          <h1 className="text-2xl leading-tight font-bold wrap-anywhere sm:text-3xl">{title}</h1>
          {badge && <div className="mt-2 flex flex-wrap gap-2">{badge}</div>}
          {lead && <div className="mt-1.5 max-w-prose text-muted">{lead}</div>}
        </div>
        {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Section({
  title,
  lead,
  actions,
  children,
  id,
  flush = false,
  className = "",
}: {
  title?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
  /** No inner padding, for tables that run edge to edge. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section id={id} className={`card ${className}`} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5">
          <div>
            {title && (
              <h2 id={id ? `${id}-title` : undefined} className="text-lg font-bold">
                {title}
              </h2>
            )}
            {lead && <p className="mt-0.5 max-w-prose text-sm text-muted">{lead}</p>}
          </div>
          {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "pt-2 pb-1" : "p-4 sm:p-5"}>{children}</div>
    </section>
  );
}

export function ButtonLink({
  href,
  children,
  tone = "secondary",
  icon: Icon,
  small = false,
}: {
  href: string;
  children: ReactNode;
  tone?: "primary" | "secondary";
  icon?: LucideIcon;
  small?: boolean;
}) {
  return (
    <AppLink href={href} className={`btn btn-${tone} ${small ? "btn-small" : ""}`}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      {children}
    </AppLink>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-4 py-8 text-center">
      <p className="font-semibold text-navy">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-prose text-muted">{body}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

const NOTICE: Record<"info" | "good" | "warn" | "danger", { box: string; icon: LucideIcon }> = {
  info: { box: "border-line bg-white text-ink", icon: Info },
  good: { box: "border-brand/40 bg-brand-wash text-brand-dark", icon: CircleCheck },
  warn: { box: "border-warn-line bg-warn-wash text-warn", icon: TriangleAlert },
  danger: { box: "border-danger/40 bg-danger-wash text-danger", icon: CircleAlert },
};

export function Notice({ tone = "info", title, children }: { tone?: keyof typeof NOTICE; title?: string; children?: ReactNode }) {
  const { box, icon: Icon } = NOTICE[tone];
  return (
    <div className={`flex gap-3 rounded-lg border p-3.5 ${box}`}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5 text-ink" : "text-ink"}>{children}</div>}
      </div>
    </div>
  );
}

export interface Column<Row> {
  label: string;
  cell: (row: Row) => ReactNode;
  numeric?: boolean;
  /** Read out as the name of the row. Comes first on a small screen. */
  isHeading?: boolean;
  /** Dates and codes stay on one line. */
  nowrap?: boolean;
}

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  stack = true,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  stack?: boolean;
}) {
  // The roles are written out because some browsers drop them once the rows are laid out as cards.
  return (
    <div className={stack ? "" : "overflow-x-auto"}>
      <table role="table" className={`data-table ${stack ? "stack" : ""}`}>
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th key={column.label} role="columnheader" scope="col" className={column.numeric ? "num" : ""}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr key={rowKey(row)} role="row">
              {columns.map((column) => {
                const content = column.cell(row);
                const filled = content !== null && content !== undefined && content !== "" && content !== false && <div className="min-w-0">{content}</div>;
                const className = column.numeric ? "num" : column.nowrap ? "whitespace-nowrap" : "";
                return column.isHeading ? (
                  <th key={column.label} role="rowheader" scope="row" className={className}>
                    {filled}
                  </th>
                ) : (
                  <td key={column.label} role="cell" data-label={column.label} className={className}>
                    {filled}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Facts({ items, columns = 2 }: { items: { label: string; value: ReactNode }[]; columns?: 1 | 2 | 3 }) {
  const grid = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3" }[columns];
  return (
    <dl className={`grid gap-x-6 gap-y-3 ${grid}`}>
      {items.map((item) => (
        <div key={item.label} className="keep-together min-w-0">
          <dt className="text-sm text-muted">{item.label}</dt>
          <dd className="font-semibold wrap-anywhere">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TabLinks({
  label,
  tabs,
  even = false,
  keepScroll = false,
}: {
  label: string;
  tabs: { href: string; label: string; active: boolean; count?: number }[];
  even?: boolean;
  /** For tabs far down a page, so that changing one does not jump back to the top. */
  keepScroll?: boolean;
}) {
  // On a phone, `even` gives every tab the same width, so none is out of sight.
  const stacked = even && tabs.every((tab) => tab.count !== undefined);
  return (
    <nav aria-label={label} className={`no-print mb-5 border-b border-line ${even ? "grid auto-cols-fr grid-flow-col sm:flex sm:gap-1" : "relative flex gap-1 overflow-x-auto overflow-y-hidden"}`}>
      {!even && <ShowActive active={tabs.find((tab) => tab.active)?.href} />}
      {tabs.map((tab) => (
        <AppLink
          key={tab.href}
          href={tab.href}
          scroll={!keepScroll}
          aria-current={tab.active ? "page" : undefined}
          className={`-mb-px flex min-h-11 items-center gap-2 border-b-3 font-semibold ${
            even ? "justify-center px-1 text-center text-sm leading-tight sm:flex-row sm:px-3 sm:pb-0 sm:text-base sm:whitespace-nowrap" : "px-3 whitespace-nowrap"
          } ${stacked ? "flex-col-reverse justify-end pb-2 sm:justify-center" : ""} ${tab.active ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}
        >
          {tab.label}
          {tab.count !== undefined && <span className={`rounded bg-wash px-1.5 tabular-nums ${stacked ? "text-lg sm:text-sm" : "text-sm"}`}>{tab.count}</span>}
        </AppLink>
      ))}
    </nav>
  );
}
