"use client";

import { Smartphone } from "lucide-react";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { confirmTwoStep, enterCode, startTwoStep } from "@/server/actions/access";
import { CopyField } from "./copy-field";
import { ActionForm, SubmitButton, TextField } from "./form";
import { useI18n } from "./i18n-provider";

/** Phones offer the number keys, and some fill in the code by themselves. */
const CODE = { name: "code", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 9, className: "max-w-48" } as const;

export function CodeForm() {
  const { t } = useI18n();
  return (
    <ActionForm action={enterCode} guard={false}>
      <TextField {...CODE} label={t("twoStep.code")} autoFocus />
      <SubmitButton className="w-full">{t("twoStep.continue")}</SubmitButton>
    </ActionForm>
  );
}

interface NewDevice {
  id: string;
  picture: string;
  key: string;
  link: string;
}
const isNewDevice = (data: unknown): data is NewDevice => typeof data === "object" && data !== null && "picture" in data && "key" in data;

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-wash font-bold text-brand-dark">
        {number}
      </span>
      <div className="min-w-0 grow">
        <h2 className="font-bold">{title}</h2>
        <div className="mt-1 space-y-3">{children}</div>
      </div>
    </li>
  );
}

/** First the password, then the app on the phone. The device counts only once its first code was right. */
export function SetUpTwoStep({ suggestedName }: { suggestedName: string }) {
  const { t } = useI18n();
  const [device, setDevice] = useState<NewDevice | null>(null);
  if (!device) {
    return (
      <ActionForm
        action={startTwoStep}
        guard={false}
        onDone={({ data }) => {
          if (isNewDevice(data)) setDevice(data);
        }}
      >
        <TextField name="name" label={t("twoStep.deviceName")} hint={t("twoStep.deviceNameHint")} defaultValue={suggestedName} maxLength={40} />
        <TextField name="current" type="password" label={t("twoStep.password")} autoComplete="current-password" />
        <SubmitButton>{t("twoStep.next")}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <ol className="space-y-6">
      <Step number={1} title={t("twoStep.openAppTitle")}>
        <p className="text-muted">{t("twoStep.openAppBody")}</p>
      </Step>
      <Step number={2} title={t("twoStep.addTitle")}>
        {/* Nobody can scan the picture with the phone that shows it. */}
        <a href={device.link} className="btn btn-secondary hidden pointer-coarse:inline-flex">
          <Smartphone aria-hidden className="size-4" />
          {t("twoStep.openHere")}
        </a>
        <p>{t("twoStep.scan")}</p>
        <Image src={device.picture} alt={t("twoStep.picture")} width={280} height={280} unoptimized className="rounded border border-line bg-white" />
        <p>{t("twoStep.key")}</p>
        <CopyField value={device.key} label={t("twoStep.key")} button={t("common.copy")} done={t("common.copied")} inGroups testId="two-step-key" />
      </Step>
      <Step number={3} title={t("twoStep.typeTitle")}>
        <ActionForm action={confirmTwoStep} guard={false}>
          <input type="hidden" name="factor" value={device.id} />
          <TextField {...CODE} label={t("twoStep.code")} />
          <SubmitButton>{t("twoStep.switchOn")}</SubmitButton>
        </ActionForm>
      </Step>
    </ol>
  );
}
