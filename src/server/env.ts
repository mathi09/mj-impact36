import "server-only";
import { z } from "zod";

/** A setting that is present but empty counts as left out. */
const optional = <T extends z.ZodType>(value: T) => z.preprocess((v) => (v === "" ? undefined : v), value.optional());

const schema = z.object({
  APP_URL: z.url().default("http://127.0.0.1:3000"),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  /** For counting wrong passwords by network address. Left out, they are counted by account only. */
  CLIENT_ADDRESS_HEADER: optional(z.string().regex(/^[a-z0-9-]{1,60}$/i)),
});

let cached: z.output<typeof schema> | undefined;

/** Read on first use, so a build does not need any secrets. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid settings: ${names}. Run "npm run env:local" or see .env.example.`);
  }
  return (cached = result.data);
}
