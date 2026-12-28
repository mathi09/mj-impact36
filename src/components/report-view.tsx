import type { Block, ReportDocument } from "@/domain/report/document";
import { createI18n } from "@/i18n";
import { ChangeBarChart } from "./charts/change-bar";
import { PairedTable } from "./charts/paired-table";
import { PrintRules } from "./print-rules";
import { DataTable, Facts, Notice } from "./ui";

export type ReportState = { kind: "draft" } | { kind: "approved" | "withdrawn"; on: string };

/**
 * Draws a finished report in the language of the report, on screen and on A4.
 * It reads nothing but the document, so the same copy always looks the same.
 */
export function ReportView({ report, state, level = 2 }: { report: ReportDocument; state: ReportState; level?: 1 | 2 }) {
  const { t, date } = createI18n(report.language);
  const Title = `h${level}` as const;
  const Heading = `h${level + 1}` as "h2" | "h3";
  return (
    <article lang={report.language} className="card print-plain mx-auto max-w-4xl p-4 sm:p-8" data-testid="report-copy">
      <PrintRules />
      <header className="border-b-2 border-navy pb-4">
        <p className="text-sm font-semibold text-muted">
          {report.organisation}. {report.programme}
        </p>
        <Title className="mt-1 text-2xl leading-tight font-bold wrap-anywhere">{report.title}</Title>
        <p className="mt-2 text-sm font-semibold">
          {[
            t(report.audience === "internal" ? "report.internal" : "report.external"),
            t("report.version", { n: report.version }),
            t("report.prepared", { date: date(report.preparedOn) }),
            state.kind === "approved" && t("report.approved", { date: date(state.on) }),
          ]
            .filter(Boolean)
            .map((part) => `${part}.`)
            .join(" ")}
        </p>
        <p className="mt-1 text-sm text-muted">{report.audience === "internal" ? t("report.internalNote") : t("report.externalNote", { min: report.minGroupSize })}</p>
        {(state.kind !== "approved" || report.synthetic) && (
          <div className="mt-3 space-y-2">
            {state.kind === "draft" && <Notice tone="warn">{t("report.draft")}</Notice>}
            {state.kind === "withdrawn" && <Notice tone="danger">{t("report.withdrawn", { date: date(state.on) })}</Notice>}
            {report.synthetic && <Notice>{t("report.synthetic")}</Notice>}
          </div>
        )}
      </header>
      {report.sections.map((section) => (
        <section key={section.id} aria-labelledby={`report-${section.id}`} className="mt-8">
          <div className="space-y-4">
            {section.blocks.map((block, index) => (
              <div key={index} className={isShort(block) ? "keep-together" : ""}>
                {/* In one piece with what follows, so that no heading is left alone at the end of a page. */}
                {index === 0 && (
                  <Heading id={`report-${section.id}`} className="mb-3 text-lg font-bold text-navy">
                    {section.title}
                  </Heading>
                )}
                <BlockView block={block} heading={section.title} />
              </div>
            ))}
          </div>
        </section>
      ))}
      <footer className="mt-8 border-t border-line pt-3 text-sm text-muted">
        {t("app.name")}. {t("app.subtitle")}.
      </footer>
    </article>
  );
}

/** Short enough to stay on one page. A longer block may go on over the next one. */
function isShort(block: Block): boolean {
  switch (block.type) {
    case "text":
      return block.text.length <= 900;
    case "facts":
      return block.items.length <= 6;
    case "table":
      return block.rows.length <= 12;
    case "paired":
      return block.chart.rows.length <= 12;
    case "list":
      return block.items.length <= 12;
    default:
      return true;
  }
}

function BlockView({ block, heading }: { block: Block; heading: string }) {
  switch (block.type) {
    case "text":
      return <p className={`whitespace-pre-line ${block.muted ? "text-sm text-muted" : "max-w-prose"}`}>{block.text}</p>;
    case "notice":
      return <Notice tone={block.tone}>{block.text}</Notice>;
    case "stats":
      return (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          {block.items.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col">
              <dt className="order-2 font-semibold">{item.label}</dt>
              <dd className="text-2xl leading-tight font-bold wrap-anywhere text-navy">{item.value}</dd>
              <dd className="order-3 text-sm text-muted">{item.detail}</dd>
            </div>
          ))}
        </dl>
      );
    case "facts":
      return <Facts columns={block.columns} items={block.items.map((item) => ({ label: item.label, value: <span className="whitespace-pre-line">{item.value}</span> }))} />;
    case "table":
      return (
        <div>
          {block.caption !== heading && (
            <p aria-hidden className="keep-with-next mb-1 font-bold">
              {block.caption}
            </p>
          )}
          <DataTable<{ cells: string[]; index: number }>
            caption={block.caption}
            rows={block.rows.map((cells, index) => ({ cells, index }))}
            rowKey={(row) => String(row.index)}
            columns={block.columns.map((column, at) => ({
              label: column.label,
              numeric: column.numeric,
              isHeading: at === 0,
              cell: (row) => (at === 0 ? <span className="font-semibold">{row.cells[at]}</span> : row.cells[at]),
            }))}
          />
        </div>
      );
    case "paired":
      return (
        <div>
          <p aria-hidden className="keep-with-next mb-2 font-bold">
            {block.caption}
          </p>
          <PairedTable chart={block.chart} caption={block.caption} />
        </div>
      );
    case "change":
      return <ChangeBarChart chart={block.chart} />;
    case "list":
      return (
        <ul className="max-w-prose list-disc space-y-1 pl-5">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
  }
}
