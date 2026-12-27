import type { Language } from "@/domain/options";
import { DataError, must, type Db } from "./client";

/**
 * Creates the account for an accepted invitation. If the invitation turns out
 * not to be valid, the new account is removed again.
 */
export async function acceptWithNewAccount(
  privileged: Db,
  input: { tokenHash: string; email: string; password: string; fullName: string; language: Language },
): Promise<{ userId: string; organisationId: string }> {
  const created = await privileged.auth.admin.createUser({ email: input.email, password: input.password, email_confirm: true });
  if (created.error) throw new DataError(created.error.code ?? "auth", created.error.code ?? "auth");
  const userId = created.data.user.id;
  try {
    const organisationId = must(
      await privileged.rpc("accept_invitation", {
        p_token_hash: input.tokenHash,
        p_user: userId,
        p_full_name: input.fullName,
        p_language: input.language,
      }),
    );
    return { userId, organisationId };
  } catch (error) {
    await privileged.auth.admin.deleteUser(userId);
    throw error;
  }
}
