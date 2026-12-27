"use client";

import { Building2, Check, ChevronDown, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import type { Language } from "@/domain/options";
import { setLanguage, signOut, switchOrganisation } from "@/server/actions/access";
import { useReady } from "./form";
import { useI18n } from "./i18n-provider";
import { useToast } from "./toaster";

export function LanguageSwitch({ tone = "light" }: { tone?: "light" | "navy" }) {
  const { language, t } = useI18n();
  const ready = useReady();
  const [pending, start] = useTransition();
  const style = tone === "navy" ? { on: "bg-white text-navy", off: "text-navy-text" } : { on: "bg-navy text-white", off: "text-navy" };
  return (
    <div role="group" aria-label={t("nav.language")} className={`inline-flex rounded-md border p-0.5 ${tone === "navy" ? "border-navy-soft" : "border-field"}`}>
      {(["en", "ms"] satisfies Language[]).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          disabled={!ready || pending}
          aria-pressed={language === code}
          className={`min-h-9 rounded px-2.5 text-sm font-semibold ${language === code ? style.on : style.off}`}
          onClick={() =>
            start(async () => {
              const data = new FormData();
              data.set("language", code);
              await setLanguage(data);
            })
          }
        >
          {code === "en" ? "English" : "Bahasa Melayu"}
        </button>
      ))}
    </div>
  );
}

export interface OrganisationChoice {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

/** The active organisation is always on screen. The list opens only for people who belong to several. */
export function OrganisationSwitch({ choices }: { choices: OrganisationChoice[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const ready = useReady();
  const [pending, start] = useTransition();
  const menu = useRef<HTMLDetailsElement>(null);
  const active = choices.find((c) => c.active);

  useEffect(() => {
    const close = (event: Event) => {
      if (!menu.current?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  if (!active) return null;
  const label = (
    <span className="min-w-0 text-left">
      <span className="block truncate font-semibold text-navy" data-testid="active-organisation">
        {active.name}
      </span>
      <span className="block truncate text-sm text-muted">{active.role}</span>
    </span>
  );
  if (choices.length === 1) {
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <Building2 aria-hidden className="size-5 shrink-0 text-muted" />
        {label}
      </div>
    );
  }
  return (
    <details ref={menu} className="relative min-w-0">
      <summary className="flex min-h-11 min-w-0 list-none items-center gap-2.5 rounded-md px-2 hover:bg-wash [&::-webkit-details-marker]:hidden">
        <Building2 aria-hidden className="size-5 shrink-0 text-muted" />
        {label}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
      </summary>
      <ul className="absolute left-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-white p-1 shadow-lg">
        {choices.map((choice) => (
          <li key={choice.id}>
            <button
              type="button"
              disabled={!ready || pending || choice.active}
              aria-label={choice.active ? undefined : t("nav.switchTo", { name: choice.name })}
              className="flex w-full items-center gap-2 rounded px-3 py-2 text-left hover:bg-wash"
              onClick={() =>
                start(async () => {
                  const data = new FormData();
                  data.set("organisation", choice.id);
                  const result = await switchOrganisation(data);
                  if (menu.current) menu.current.open = false;
                  if (!result.ok) return toast(result.formError ?? t("errors.unexpected"));
                  if (result.message) toast(result.message);
                  router.push(result.redirectTo ?? "/");
                })
              }
            >
              <Check aria-hidden className={`size-4 shrink-0 ${choice.active ? "text-brand" : "invisible"}`} />
              <span className="min-w-0">
                <span className="block font-semibold wrap-anywhere">{choice.name}</span>
                <span className="block text-sm text-muted">{choice.role}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SignOutButton({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <form action={signOut}>
      <button type="submit" className={className ?? "btn btn-secondary btn-small"}>
        <LogOut aria-hidden className="size-4" />
        {t("nav.signOut")}
      </button>
    </form>
  );
}
