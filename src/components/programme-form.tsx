import { listInstruments } from "@/data/programmes";
import { loadStaff } from "@/data/staff";
import { getI18n } from "@/server/i18n";
import type { MemberSession } from "@/server/session";
import { ActionForm, DateField, SelectField, SubmitButton, TextAreaField, TextField, type FormAction } from "./form";
import { ButtonLink, Section } from "./ui";

export interface ProgrammeValues {
  id: string;
  code: string;
  name: string;
  objectives: string | null;
  location: string | null;
  venue: string | null;
  funder_name: string | null;
  starts_on: string;
  ends_on: string;
  owner_id: string;
  target_enrolment: number | null;
  instrument_id: string | null;
}

export async function ProgrammeForm({ session, action, values }: { session: MemberSession; action: FormAction; values?: ProgrammeValues }) {
  const { t, pick } = await getI18n();
  const [staff, instruments] = await Promise.all([loadStaff(session.db, session.orgId), listInstruments(session.db, session.orgId)]);
  const owners = staff.filter((s) => (s.active && (s.role === "org_admin" || s.role === "programme_manager")) || s.userId === values?.owner_id);
  return (
    <Section>
      <ActionForm action={action} className="grid gap-5 sm:grid-cols-2">
        {values && <input type="hidden" name="id" value={values.id} />}
        <TextField name="name" label={t("programmes.name")} defaultValue={values?.name} maxLength={200} className="sm:col-span-2" />
        <TextField name="code" label={t("programmes.code")} hint={t("programmes.codeHint")} defaultValue={values?.code} maxLength={20} autoCapitalize="characters" />
        <TextField name="target_enrolment" label={t("programmes.target")} inputMode="numeric" defaultValue={values?.target_enrolment ?? ""} optional className="self-end" />
        <DateField name="starts_on" label={t("programmes.startsOn")} defaultValue={values?.starts_on} />
        <DateField name="ends_on" label={t("programmes.endsOn")} defaultValue={values?.ends_on} />
        <TextField name="location" label={t("programmes.location")} defaultValue={values?.location ?? ""} maxLength={200} optional />
        <TextField name="venue" label={t("programmes.venue")} defaultValue={values?.venue ?? ""} maxLength={200} optional />
        <SelectField
          name="owner_id"
          label={t("programmes.owner")}
          hint={t("programmes.ownerHint")}
          defaultValue={values?.owner_id ?? session.userId}
          options={owners.map((o) => ({ value: o.userId, label: `${o.name} (${t(`options.role.${o.role}`)})` }))}
        />
        <TextField name="funder_name" label={t("programmes.funder")} defaultValue={values?.funder_name ?? ""} maxLength={200} optional className="self-end" />
        <SelectField
          name="instrument_id"
          label={t("programmes.instrument")}
          defaultValue={values ? (values.instrument_id ?? "") : (instruments[0]?.id ?? "")}
          placeholder={t("common.notSet")}
          options={instruments.map((i) => ({ value: i.id, label: pick(i, "name") }))}
          optional
          className="sm:col-span-2"
        />
        <TextAreaField name="objectives" label={t("programmes.objectives")} defaultValue={values?.objectives ?? ""} maxLength={4000} rows={5} optional className="sm:col-span-2" />
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <SubmitButton>{t("common.save")}</SubmitButton>
          <ButtonLink href={values ? `/programmes/${values.id}` : "/programmes"}>{t("common.cancel")}</ButtonLink>
        </div>
      </ActionForm>
    </Section>
  );
}
