import { DataError, maybe, type Db } from "./client";

export const READING_PAGE = 50;

export interface ReadingFilter {
  reader?: string;
  participant?: string;
  from?: string;
  to?: string;
}

export interface Reading {
  day: string;
  readerId: string;
  participantId: string;
  code: string;
}

/** Who opened a page about one participant, one line for each day. Only administrators can read this. */
export async function loadReadings(db: Db, orgId: string, filter: ReadingFilter, page: number): Promise<{ readings: Reading[]; total: number; page: number }> {
  let query = db.from("reading_log").select("read_on, reader_id, participant_id, participants!inner(code)", { count: "exact" }).eq("organisation_id", orgId);
  if (filter.reader) query = query.eq("reader_id", filter.reader);
  if (filter.participant) query = query.eq("participant_id", filter.participant);
  if (filter.from) query = query.gte("read_on", filter.from);
  if (filter.to) query = query.lte("read_on", filter.to);
  const { data, count, error } = await query
    .order("read_on", { ascending: false })
    .order("reader_id")
    .order("participant_id")
    .range((page - 1) * READING_PAGE, page * READING_PAGE - 1);
  // A page after the last one, for example after a filter was added to the address by hand.
  if (error?.code === "PGRST103" && page > 1) return loadReadings(db, orgId, filter, 1);
  if (error) throw new DataError(error.code, error.message);
  return {
    readings: data.map((r) => ({ day: r.read_on, readerId: r.reader_id, participantId: r.participant_id, code: r.participants.code })),
    total: count ?? 0,
    page,
  };
}

export async function participantCode(db: Db, orgId: string, id: string): Promise<string | null> {
  return maybe(await db.from("participants").select("code").eq("organisation_id", orgId).eq("id", id).maybeSingle())?.code ?? null;
}
