"use client";

import { CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "./i18n-provider";

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

/** Lives in the layout, so a confirmation survives the move to the next page. */
export function Toaster({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => setToast({ id: Date.now(), message }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext value={show}>
      {children}
      <div role="status" aria-live="polite" data-testid="confirmation" className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
        {toast && (
          <div key={toast.id} className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg bg-navy px-4 py-3 text-white shadow-lg on-navy">
            <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
            <p>{toast.message}</p>
            <button type="button" onClick={() => setToast(null)} className="-m-1 rounded p-1" aria-label={t("common.dismiss")}>
              <X aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext>
  );
}
