import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import type { ChangeKind } from "@/domain/metrics";
import { getI18n } from "@/server/i18n";

/** The change in points with an arrow and a word, so colour is never the only sign. */
export async function Change({ gain, kind, fixed = false }: { gain: number | null; kind: ChangeKind | null; /** Always two decimals, for means. */ fixed?: boolean }) {
  const { t, number } = await getI18n();
  if (gain === null || kind === null) return <span className="text-muted">–</span>;
  const Icon = kind === "improved" ? ArrowUp : kind === "declined" ? ArrowDown : ArrowRight;
  const tone = kind === "improved" ? "text-brand-dark" : kind === "declined" ? "text-warn" : "text-ink";
  return (
    <span className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${tone}`}>
      <Icon aria-hidden className="size-4" />
      {number(gain, 2, { sign: true, trim: !fixed })}
      <span className="sr-only">({t(`options.change.${kind}`)})</span>
    </span>
  );
}
