"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useTransition } from "react";
import { useReady } from "./form";
import { useI18n } from "./i18n-provider";

export interface FilterField {
  name: string;
  label: string;
  value: string;
  /** A date box when there are no options. */
  options?: { value: string; label: string }[];
  /** Other filters that lose their meaning when this one changes. */
  resets?: string[];
}

/** One row of filters above everything it applies to. The choices live in the address, so a view can be shared or reloaded. */
export function FilterBar({ fields, label }: { fields: FilterField[]; label: string }) {
  const { t, date } = useI18n();
  const id = useId();
  const path = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const ready = useReady();
  const [pending, start] = useTransition();
  // What was asked for last. A second filter chosen while the page still loads is added to the first one.
  const wanted = useRef("");
  useEffect(() => {
    wanted.current = search.toString();
  }, [search]);

  const apply = (edit: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(wanted.current);
    edit(next);
    wanted.current = next.toString();
    start(() => router.push(`${path}?${next}`, { scroll: false }));
  };
  const change = (field: FilterField, value: string) =>
    apply((next) => {
      if (value) next.set(field.name, value);
      else next.delete(field.name);
      for (const name of ["page", ...(field.resets ?? [])]) next.delete(name);
    });
  const dated = fields.filter((f) => !f.options && f.value);

  return (
    <div role="group" aria-label={label} aria-busy={pending} className="no-print mb-6 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
      {fields.map((field) => (
        <div key={field.name} className={`min-w-0 ${field.name === "programme" ? "col-span-2 sm:max-w-sm sm:grow-2 sm:basis-56" : "sm:max-w-60 sm:grow sm:basis-36"}`}>
          <div className="mb-1 flex flex-wrap gap-x-1 text-sm text-muted">
            <label htmlFor={`${id}-${field.name}`} className="font-semibold">
              {field.label}
              {/* The browser decides how the box writes a date, so the chosen day is also spelled out. */}
              {!field.options && field.value && <span className="font-normal"> {date(field.value)}</span>}
            </label>
            {/* Some browsers show today's date in an empty box. */}
            {!field.options && !field.value && <span id={`${id}-${field.name}-empty`}>{t("filters.noLimit")}</span>}
          </div>
          {field.options ? (
            <select id={`${id}-${field.name}`} className="input" disabled={!ready} value={field.value} onChange={(e) => change(field, e.target.value)}>
              {field.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              key={field.value}
              id={`${id}-${field.name}`}
              type="date"
              className="input"
              disabled={!ready}
              aria-describedby={field.value ? undefined : `${id}-${field.name}-empty`}
              defaultValue={field.value}
              onBlur={(e) => e.target.value !== field.value && change(field, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && change(field, e.currentTarget.value)}
            />
          )}
        </div>
      ))}
      {dated.length > 0 && (
        <button
          type="button"
          className="btn btn-secondary col-span-2"
          onClick={() => apply((next) => dated.forEach((field) => next.delete(field.name)))}
        >
          {t("filters.clearPeriod")}
        </button>
      )}
      <span role="status" className="sr-only">
        {pending ? t("common.loading") : ""}
      </span>
    </div>
  );
}
