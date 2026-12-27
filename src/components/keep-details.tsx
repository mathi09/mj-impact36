import { addDays, malaysianDate } from "@/domain/dates";
import { endKeeping, keepLonger } from "@/server/actions/settings";
import { getI18n } from "@/server/i18n";
import { DateField, DialogButton, TextAreaField } from "./form";

interface Person {
  participantId: string;
  code: string;
}

/** Asks how long and why. The same form changes a decision that was made earlier. */
export async function KeepDetails({ participantId, code, current }: Person & { current?: { keep_until: string; reason: string } }) {
  const { t } = await getI18n();
  const label = t(current ? "retention.changeFor" : "retention.keepFor", { code });
  return (
    <DialogButton
      action={keepLonger}
      fields={{ id: participantId }}
      trigger={t(current ? "retention.change" : "retention.keep")}
      label={label}
      title={label}
      body={<p>{t("retention.keepBody")}</p>}
      confirm={t("common.save")}
    >
      <DateField name="keep_until" label={t("retention.keepUntil")} defaultValue={current?.keep_until} min={addDays(malaysianDate(), 1)} />
      <TextAreaField name="reason" label={t("retention.keepReason")} hint={t("retention.keepReasonHint")} defaultValue={current?.reason} rows={2} maxLength={300} />
    </DialogButton>
  );
}

export async function EndKeeping({ participantId, code }: Person) {
  const { t } = await getI18n();
  return (
    <DialogButton
      action={endKeeping}
      fields={{ id: participantId }}
      trigger={t("retention.end")}
      label={t("retention.endFor", { code })}
      title={t("retention.endFor", { code })}
      body={<p>{t("retention.endBody")}</p>}
      confirm={t("retention.end")}
    />
  );
}
