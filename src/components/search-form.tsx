"use client";

import { Search } from "lucide-react";
import { useFormStatus } from "react-dom";
import { useI18n } from "./i18n-provider";

function SearchButton() {
  const { t } = useI18n();
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondary" disabled={pending}>
      <Search aria-hidden className="size-4" />
      {t("common.search")}
    </button>
  );
}

export function SearchForm({ action, label, value }: { action: (form: FormData) => Promise<void>; label: string; value: string }) {
  return (
    <form action={action} role="search" className="no-print mb-4">
      <label htmlFor="search" className="mb-1 block text-sm font-semibold text-muted">
        {label}
      </label>
      <div className="flex max-w-xl gap-2">
        <input key={value} id="search" type="search" name="q" className="input" defaultValue={value} maxLength={80} autoComplete="off" />
        <SearchButton />
      </div>
    </form>
  );
}
