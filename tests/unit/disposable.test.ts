import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertDisposable } from "../../scripts/lib/local";

/** The demonstration command deletes everything, so these are the only places where it may run. */
describe("where the demonstration may be added", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PGHOST", "");
    vi.stubEnv("ALLOW_DEMO_SEED", "true");
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("DATABASE_URL", "postgres://postgres:postgres@127.0.0.1:54322/postgres");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("allows a database on this computer", () => {
    expect(assertDisposable).not.toThrow();
  });

  it.each(["", "false", "yes", "TRUE"])("refuses when the setting says %j", (value) => {
    vi.stubEnv("ALLOW_DEMO_SEED", value);
    expect(assertDisposable).toThrow("switched off");
  });

  it("refuses in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(assertDisposable).toThrow("disabled in production");
  });

  it.each([
    ["DATABASE_URL", "postgres://postgres:x@db.example.org:5432/postgres"],
    ["SUPABASE_URL", "https://project.example.org"],
    ["SUPABASE_URL", "https://localhost.example.org"],
  ])("refuses a database elsewhere (%s)", (name, value) => {
    vi.stubEnv(name, value);
    expect(assertDisposable).toThrow("only be written to a database on this computer");
  });

  it("is off on a server until its owner allows it", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PGHOST", "db");
    vi.stubEnv("DATABASE_URL", "postgres://postgres:x@db:5432/postgres");
    expect(assertDisposable).not.toThrow();
    for (const value of ["", "false", "yes"]) {
      vi.stubEnv("ALLOW_DEMO_SEED", value);
      expect(assertDisposable).toThrow("switched off on this server");
    }
  });
});
