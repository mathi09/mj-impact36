"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

/** A thin bar at the top of the window while the next page is on its way. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden className="no-print fixed inset-x-0 top-0 z-50 block h-1 overflow-hidden bg-brand-wash">
      <span className="block h-full bg-brand" style={{ animation: "progress 1.1s ease-in-out infinite" }} />
    </span>
  ) : null;
}

export function AppLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link prefetch={false} {...props}>
      {children}
      <Pending />
    </Link>
  );
}
