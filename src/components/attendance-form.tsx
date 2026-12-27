"use client";

import { CheckCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ATTENDANCE_STATUSES } from "@/domain/options";
import { AppLink } from "./app-link";
import { ActionForm, SubmitButton, TextField, useFormState, useReady, type FormAction } from "./form";
import { useI18n } from "./i18n-provider";

type Status = (typeof ATTENDANCE_STATUSES)[number];
interface Person {
  enrolmentId: string;
  participantId: string;
  name: string;
  code: string;
  status: Status;
  permitted: boolean;
}

const CHOSEN: Record<Status, string> = {
  present: "has-checked:border-brand has-checked:bg-brand-wash has-checked:text-brand-dark",
  absent: "has-checked:border-danger has-checked:bg-danger-wash has-checked:text-danger",
  excused: "has-checked:border-warn-line has-checked:bg-warn-wash has-checked:text-warn",
  unmarked: "has-checked:border-field has-checked:bg-wash",
};

function Rows({ roster }: { roster: Person[] }) {
  const { t } = useI18n();
  const { touch, pending } = useFormState();
  const ready = useReady();
  const [marks, setMarks] = useState<Record<string, Status>>(() => Object.fromEntries(roster.map((p) => [p.enrolmentId, p.status])));
  const count = (status: Status) => roster.filter((p) => marks[p.enrolmentId] === status).length;
  const correcting = roster.some((p) => p.status !== "unmarked" && marks[p.enrolmentId] !== p.status);
  const unmarked = count("unmarked");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold" role="status">
          {t("sessions.summaryLine", { present: count("present"), absent: count("absent"), excused: count("excused"), unmarked })}
        </p>
        {unmarked > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!ready || pending}
            onClick={() => {
              touch();
              setMarks((old) => Object.fromEntries(Object.entries(old).map(([id, status]) => [id, status === "unmarked" ? "present" : status])));
            }}
          >
            <CheckCheck aria-hidden className="size-4" />
            {t("sessions.markAll")}
          </button>
        )}
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {roster.map((person) => (
          <li key={person.enrolmentId} className="py-3">
            <fieldset className="lg:flex lg:items-center lg:justify-between lg:gap-4">
              <legend className="mb-2 lg:float-left lg:mb-0 lg:w-56">
                <AppLink href={`/participants/${person.participantId}`} className="link">
                  {person.name}
                </AppLink>{" "}
                <span className="text-sm text-muted">{person.code}</span>
                {!person.permitted && (
                  <span className="mt-0.5 flex items-start gap-1 text-sm text-warn">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {t("sessions.noPermission")}
                  </span>
                )}
              </legend>
              <input type="hidden" name={`was.${person.enrolmentId}`} value={person.status} />
              <div className="grid grid-cols-2 gap-2 xs:grid-cols-4 lg:w-[34rem]">
                {ATTENDANCE_STATUSES.map((status) => (
                  <label
                    key={status}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-2.5 has-checked:font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#1d6fe0] ${CHOSEN[status]}`}
                  >
                    <input
                      type="radio"
                      name={`marks.${person.enrolmentId}`}
                      value={status}
                      checked={marks[person.enrolmentId] === status}
                      onChange={() => setMarks((old) => ({ ...old, [person.enrolmentId]: status }))}
                      className="size-4 accent-brand"
                    />
                    {t(`options.attendance.${status}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      {correcting && <TextField name="reason" label={t("sessions.correction")} hint={t("sessions.correctionHint")} maxLength={500} />}
      <SubmitButton>{t("sessions.saveAttendance")}</SubmitButton>
    </>
  );
}

export function AttendanceForm({ action, sessionId, roster }: { action: FormAction; sessionId: string; roster: Person[] }) {
  const { t } = useI18n();
  // Starts again from the saved marks after every save.
  const saved = roster.map((p) => `${p.enrolmentId}${p.status}`).join();
  return (
    <ActionForm action={action} label={t("sessions.attendance")} className="space-y-4">
      <input type="hidden" name="session_id" value={sessionId} />
      <Rows key={saved} roster={roster} />
    </ActionForm>
  );
}
