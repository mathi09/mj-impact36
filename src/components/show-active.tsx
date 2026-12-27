"use client";

import { useEffect, useRef } from "react";

/** Brings the chosen tab into view when a row of tabs is wider than the phone. */
export function ShowActive({ active }: { active: string | undefined }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = marker.current?.parentElement;
    const tab = row?.querySelector<HTMLElement>("[aria-current=page]");
    // Moves the row only. scrollIntoView could also move the page.
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [active]);
  return <span ref={marker} hidden />;
}
