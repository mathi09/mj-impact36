import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { DataError } from "@/data/client";
import type { Role } from "@/domain/options";
import { visible } from "@/domain/validation";
import { MESSAGES, type I18n, type MessageKey, type Values } from "@/i18n";
import { getI18n } from "./i18n";
import { getSession, type MemberSession, type Session } from "./session";

export type ActionResult<Data = unknown> =
  | { ok: true; message?: string; redirectTo?: string; data?: Data }
  | { ok: false; formError?: string; fieldErrors?: Record<string, string> };

/** A problem the person can fix. Shown next to the field, or at the top of the form. */
export class UserError extends Error {
  constructor(
    readonly key: MessageKey,
    readonly field?: string,
    readonly values?: Values,
  ) {
    super(key);
    this.name = "UserError";
  }
}

type FormValue = string | File | FormValue[] | { [key: string]: FormValue };

/** Turns names such as items.0.value into nested values. Repeated names become a list. */
export function readForm(form: FormData): Record<string, FormValue> {
  const root: Record<string, FormValue> = {};
  for (const name of new Set(form.keys())) {
    if (name.startsWith("$ACTION")) continue;
    const values = form.getAll(name).map((value): FormValue => (typeof value === "string" ? visible(value) : value));
    const path = name.replace(/\[\]$/, "").split(".");
    if (path.some((part) => part === "__proto__" || part === "constructor" || part === "prototype")) continue;
    let node: Record<string, FormValue> = root;
    path.slice(0, -1).forEach((part) => {
      node = (node[part] ??= {}) as Record<string, FormValue>;
    });
    node[path.at(-1)!] = name.endsWith("[]") ? values : values[0]!;
  }
  return root;
}

/** Database messages that are safe and useful to show, by the key the database raised. */
function translate(error: DataError, i18n: I18n): string {
  const key = `errors.db.${error.key}`;
  if (error.code === "P0001" && key in MESSAGES.en) return i18n.t(key as MessageKey);
  if (error.code === "42501") return i18n.t("errors.db.not_allowed");
  if (error.code === "23505") return i18n.t("errors.duplicate");
  if (error.code === "23514" || error.code === "22P02" || error.code === "22003") return i18n.t("errors.invalidValue");
  if (error.code === "23503") return i18n.t("errors.missingRecord");
  return i18n.t("errors.unexpected");
}

export function report(scope: string, error: unknown): void {
  // Codes only. A message could repeat what somebody typed.
  const given = error instanceof Error && "code" in error ? error.code : undefined;
  const code = typeof given === "string" ? given : error instanceof Error ? error.name : "unknown";
  console.error(JSON.stringify({ level: "error", scope, code }));
}

export function toFailure(scope: string, error: unknown, i18n: I18n): ActionResult<never> {
  if (error instanceof UserError) {
    const text = i18n.t(error.key, error.values);
    return error.field ? { ok: false, fieldErrors: { [error.field]: text } } : { ok: false, formError: text };
  }
  if (error instanceof DataError) {
    if (error.code !== "P0001") report(scope, error);
    return { ok: false, formError: translate(error, i18n) };
  }
  report(scope, error);
  return { ok: false, formError: i18n.t("errors.unexpected") };
}

export function invalid(error: z.ZodError, i18n: I18n): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path.join(".");
    // Schemas give a text key as their message. Anything else falls back to a general sentence.
    fieldErrors[field] ??= issue.message in MESSAGES.en ? i18n.t(issue.message as MessageKey) : i18n.t("errors.checkField");
  }
  return { ok: false, formError: i18n.t("errors.checkForm"), fieldErrors };
}

interface Done<Data> {
  message?: MessageKey;
  values?: Record<string, string | number>;
  redirectTo?: string;
  data?: Data;
}

type Handler<Schema extends z.ZodType, Context, Data> = (input: z.output<Schema>, session: Context, i18n: I18n) => Promise<Done<Data> | void>;

async function run<Schema extends z.ZodType, Context extends Session, Data>(
  scope: string,
  schema: Schema,
  raw: unknown,
  authorise: (session: Session) => Context | null,
  handler: Handler<Schema, Context, Data>,
): Promise<ActionResult<Data>> {
  const i18n = await getI18n();
  try {
    const session = await getSession();
    if (!session) return { ok: false, formError: i18n.t("errors.signedOut") };
    const context = authorise(session);
    if (!context) return { ok: false, formError: i18n.t("errors.db.not_allowed") };
    const parsed = schema.safeParse(raw instanceof FormData ? readForm(raw) : raw);
    if (!parsed.success) return invalid(parsed.error, i18n);
    const done = (await handler(parsed.data, context, i18n)) ?? {};
    // Figures appear on many screens. Drop every cached page after a change.
    revalidatePath("/", "layout");
    return { ok: true, message: done.message ? i18n.t(done.message, done.values) : undefined, redirectTo: done.redirectTo, data: done.data };
  } catch (error) {
    unstable_rethrow(error);
    return toFailure(scope, error, i18n);
  }
}

/** Server action for members of the active organisation. The database checks the same rules again. */
export function memberAction<Schema extends z.ZodType, Data = never>(
  scope: string,
  roles: readonly Role[],
  schema: Schema,
  handler: Handler<Schema, MemberSession, Data>,
) {
  return async (raw: unknown): Promise<ActionResult<Data>> =>
    run(
      scope,
      schema,
      raw,
      (session) =>
        session.active && roles.includes(session.active.role)
          ? { ...session, active: session.active, orgId: session.active.organisationId, role: session.active.role }
          : null,
      handler,
    );
}

export function platformAction<Schema extends z.ZodType, Data = never>(scope: string, schema: Schema, handler: Handler<Schema, Session, Data>) {
  return async (raw: unknown): Promise<ActionResult<Data>> => run(scope, schema, raw, (session) => (session.isPlatformAdmin ? session : null), handler);
}

export function personalAction<Schema extends z.ZodType, Data = never>(scope: string, schema: Schema, handler: Handler<Schema, Session, Data>) {
  return async (raw: unknown): Promise<ActionResult<Data>> => run(scope, schema, raw, (session) => session, handler);
}

export const MANAGERS = ["org_admin", "programme_manager"] as const satisfies readonly Role[];
export const STAFF = ["org_admin", "programme_manager", "coach"] as const satisfies readonly Role[];
export const ADMINS = ["org_admin"] as const satisfies readonly Role[];
