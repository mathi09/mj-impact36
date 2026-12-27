"use client";

import type { ReactNode } from "react";
import { switchOrganisation } from "@/server/actions/access";
import { ActionButton } from "./form";

export function SwitchTo({ organisation, label, children }: { organisation: string; label: string; children: ReactNode }) {
  return (
    <ActionButton action={switchOrganisation} fields={{ organisation }} label={label}>
      {children}
    </ActionButton>
  );
}
