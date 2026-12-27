import "server-only";
import { maybe } from "@/data/client";
import type { MemberSession } from "./session";

/**
 * Leaves a line in the record of who opened which participant, where the
 * organisation asks for one. Every page about one person waits for this, so
 * nobody reads a page that could not be recorded.
 */
export async function noteReading({ db, active }: MemberSession, participantId: string): Promise<void> {
  if (active.recordReading) maybe(await db.rpc("log_reading", { p_participant: participantId }));
}
