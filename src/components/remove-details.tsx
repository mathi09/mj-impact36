import { removePersonalDetails } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { DialogButton, TextAreaField } from "./form";

/** Explains what goes, what stays and that there is no way back, then asks for a reason. */
export async function RemoveDetails({ participantId, code }: { participantId: string; code: string }) {
  const { t } = await getI18n();
  return (
    <DialogButton
      action={removePersonalDetails}
      fields={{ id: participantId }}
      tone="danger"
      trigger={t("retention.remove")}
      label={t("retention.removeFor", { code })}
      title={t("retention.removeFor", { code })}
      body={
        <>
          <p>{t("retention.removes")}</p>
          <p>{t("retention.keeps")}</p>
          <p className="font-semibold">{t("retention.final")}</p>
        </>
      }
      confirm={t("retention.remove")}
    >
      <TextAreaField name="reason" label={t("common.reason")} hint={t("retention.reasonHint")} rows={2} maxLength={300} />
    </DialogButton>
  );
}
