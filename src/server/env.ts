import "server-only";
import { z } from "zod";

const schema = z.object({
  APP_URL: z.url().default("http://127.0.0.1:3000"),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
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
