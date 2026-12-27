"use client";

import { Copy } from "lucide-react";
import { useRef } from "react";
import { useReady } from "./form";
import { useI18n } from "./i18n-provider";
import { useToast } from "./toaster";

/** Text to pass on, such as a link, with a button that copies it. */
export function CopyField({
  value,
  label,
  button,
  done,
  tone = "secondary",
  inGroups = false,
  testId,
}: {
  value: string;
  label: string;
  button: string;
  /** What the confirmation says after copying. */
  done: string;
  tone?: "primary" | "secondary";
  /** Shows the whole text in groups of four, for somebody who has to type it. */
  inGroups?: boolean;
  testId?: string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const ready = useReady();
  const field = useRef<HTMLElement>(null);
  const mark = () => {
    if (field.current instanceof HTMLInputElement) field.current.select();
    else if (field.current) window.getSelection()?.selectAllChildren(field.current);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast(done);
    } catch {
      // Browsers allow copying only on a secure address.
      mark();
      toast(t("common.copyManually"));
    }
  };
  const look = "input min-w-0 flex-1 basis-56 font-mono text-sm";
  return (
    <div className="flex flex-wrap gap-3">
      {inGroups ? (
        <p ref={(element) => void (field.current = element)} data-testid={testId} className={`${look} h-auto leading-relaxed`}>
          {value.match(/.{1,4}/g)?.join(" ")}
        </p>
      ) : (
        <input ref={(element) => void (field.current = element)} readOnly value={value} aria-label={label} data-testid={testId} className={look} onFocus={mark} />
      )}
      <button type="button" disabled={!ready} className={`btn btn-${tone}`} onClick={copy}>
        <Copy aria-hidden className="size-4" />
        {button}
      </button>
    </div>
  );
}
