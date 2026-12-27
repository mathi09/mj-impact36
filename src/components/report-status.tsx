import type { I18n } from "@/i18n";
import type { Enums } from "@/lib/database.types";
import { Badge, type Tone } from "./ui";

const TONE: Record<Enums<"report_status">, Tone> = { draft: "neutral", in_review: "navy", approved: "good", revoked: "danger" };

export function ReportStatus({ i18n: { t }, status, needsReview = false }: { i18n: I18n; status: Enums<"report_status">; needsReview?: boolean }) {
  return (
    <span className="flex flex-wrap gap-2">
      <Badge tone={TONE[status]}>{t(`options.reportStatus.${status}`)}</Badge>
      {needsReview && status === "approved" && <Badge tone="warn">{t("reports.needsReview")}</Badge>}
    </span>
  );
}
