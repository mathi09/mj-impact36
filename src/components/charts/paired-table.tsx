import type { PairedChart } from "@/domain/report/charts";

const MARK = { improved: "bg-mark-up", unchanged: "bg-mark-flat", declined: "bg-mark-down" } as const;

const Dot = ({ at, tone, small = false }: { at: number; tone: string; small?: boolean }) => (
  <span className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${small ? "size-3" : "size-3.5"} ${tone}`} style={{ left: `${at}%` }} />
);

const placeOn = (chart: PairedChart) => (value: number) => (100 * (value - chart.min)) / (chart.max - chart.min);

function Ticks({ chart }: { chart: PairedChart }) {
  const place = placeOn(chart);
  return (
    <div className="relative h-5 tabular-nums">
      {chart.ticks.map((tick) => (
        <span key={tick.at} className="absolute -translate-x-1/2" style={{ left: `${place(tick.at)}%` }}>
          {tick.label}
        </span>
      ))}
    </div>
  );
}

function Drawing({ chart, row }: { chart: PairedChart; row: PairedChart["rows"][number] }) {
  const place = placeOn(chart);
  const [a, b] = [place(row.pre), place(row.post)];
  return (
    <div className="relative h-10">
      {chart.ticks.map((tick) => (
        <span key={tick.at} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${place(tick.at)}%` }} />
      ))}
      <span className={`absolute top-1/2 h-0.75 -translate-y-1/2 ${MARK[row.change]}`} style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }} />
      {row.change !== "unchanged" && <Dot at={a} tone="bg-mark-start" small />}
      <Dot at={b} tone={MARK[row.change]} />
    </div>
  );
}

const Score = ({ row }: { row: PairedChart["rows"][number] }) => (
  <td className="py-2 text-right whitespace-nowrap">
    <span aria-hidden>
      {row.from} → {row.to}
    </span>
    <span className="sr-only">{row.spoken}</span>
  </td>
);

/**
 * Before and after for the same people. The chart is a table with a drawing in
 * one column, so the exact numbers are always there, on paper too. Named groups
 * get a line of their own above the drawing: their names need the width.
 */
export function PairedTable({ chart, caption }: { chart: PairedChart; caption: string }) {
  const { labels } = chart;
  const groups = chart.kind === "groups";
  const banded = !groups && chart.rows.some((r) => r.start);
  const legend = [
    { label: labels.before, mark: "size-3 bg-mark-start" },
    { label: labels.after, mark: "size-3.5 bg-mark-up", change: "improved" },
    { label: labels.flat, mark: "size-3.5 bg-mark-flat", change: "unchanged" },
    { label: labels.down, mark: "size-3.5 bg-mark-down", change: "declined" },
  ].filter((entry) => !entry.change || chart.rows.some((r) => r.change === entry.change));
  return (
    <figure>
      <div aria-hidden className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {legend.map((entry) => (
          <span key={entry.label} className="inline-flex items-center gap-2">
            <span className={`rounded-full ${entry.mark}`} />
            {entry.label}
          </span>
        ))}
      </div>
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          {!groups && <col className={banded ? "w-28" : "w-14 sm:w-20"} />}
          <col />
          <col className={groups || banded ? "w-26 sm:w-32" : "w-16 sm:w-24"} />
          <col className={groups ? "w-14 sm:w-16" : "w-12 sm:w-16"} />
        </colgroup>
        <thead>
          <tr className="align-bottom text-sm text-muted">
            {!groups && (
              <th scope="col" className="pb-2 text-left font-semibold">
                {labels.people}
              </th>
            )}
            <td className="px-3 pb-2" aria-hidden>
              <Ticks chart={chart} />
            </td>
            <th scope="col" className="pb-2 text-right font-semibold">
              {labels.score}
            </th>
            <th scope="col" className="pb-2 text-right font-semibold">
              {labels.gain}
            </th>
          </tr>
        </thead>
        {groups ? (
          chart.rows.map((row) => (
            <tbody key={row.people} className="keep-together border-t border-line tabular-nums hover:bg-wash">
              <tr>
                <th scope="rowgroup" colSpan={3} className="pt-2 text-left font-semibold">
                  {row.people}
                  {row.start && <span className="ml-2 text-sm font-normal text-muted">{row.start}</span>}
                </th>
              </tr>
              <tr>
                <td className="px-3 py-0" aria-hidden>
                  <Drawing chart={chart} row={row} />
                </td>
                <Score row={row} />
                <td className="py-2 text-right font-semibold">{row.gain}</td>
              </tr>
            </tbody>
          ))
        ) : (
          <tbody className="tabular-nums">
            {chart.rows.map((row) => (
              <tr key={`${row.people}-${row.start}-${row.pre}-${row.post}`} className="border-t border-line hover:bg-wash">
                <th scope="row" className="py-2 text-left font-semibold">
                  {row.people}
                  {row.start && <span className="block text-sm font-normal text-muted">{row.start}</span>}
                </th>
                <td className="px-3 py-0" aria-hidden>
                  <Drawing chart={chart} row={row} />
                </td>
                <Score row={row} />
                <td className="py-2 text-right font-semibold">{row.gain}</td>
              </tr>
            ))}
          </tbody>
        )}
      </table>
      <figcaption className="mt-3 text-sm text-muted">{chart.note}</figcaption>
    </figure>
  );
}
