import "server-only";
import type { Role } from "@/domain/options";
import { sha256 } from "@/lib/tokens";
import { privilegedClient } from "./supabase";

export interface OpenInvitation {
  organisation: string;
  email: string;
  role: Role;
  expiresAt: string;
}

/** The token itself is the proof of permission here, because the person has no account yet. */
export async function findInvitation(token: string): Promise<OpenInvitation | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const { data } = await privilegedClient()
    .from("invitations")
    .select("email, role, expires_at, accepted_at, revoked_at, organisations!inner(name, archived_at)")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (!data || data.accepted_at || data.revoked_at || data.organisations.archived_at || Date.parse(data.expires_at) < Date.now()) return null;
  return { organisation: data.organisations.name, email: data.email, role: data.role, expiresAt: data.expires_at };
}
