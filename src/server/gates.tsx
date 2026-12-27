import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PROGRAMME_HEADER } from "./cookies";
import { listProgrammes } from "./programme";
import { requireManager, requireRole, requireStaff } from "./session";

/**
 * Layouts for pages that have a loading screen. By the time such a page finds
 * out that somebody may not open it, the answer has already started with 200.
 * These check first, so a direct request gets a real 403 or 404. The pages and
 * the database check again.
 */
async function programmeInAddress(): Promise<void> {
  const asked = (await headers()).get(PROGRAMME_HEADER);
  if (asked && !(await listProgrammes()).some((p) => p.id === asked)) notFound();
}

export async function ManagerGate({ children }: { children: ReactNode }) {
  await requireManager();
  await programmeInAddress();
  return children;
}

export async function StaffGate({ children }: { children: ReactNode }) {
  await requireStaff();
  await programmeInAddress();
  return children;
}

export async function ViewerGate({ children }: { children: ReactNode }) {
  await requireRole("viewer");
  return children;
}
