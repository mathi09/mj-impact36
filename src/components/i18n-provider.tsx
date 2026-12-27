"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Language } from "@/domain/options";
import { createI18n, type I18n } from "@/i18n";

const LanguageContext = createContext<Language>("en");

export function I18nProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

export const useI18n = (): I18n => createI18n(useContext(LanguageContext));
