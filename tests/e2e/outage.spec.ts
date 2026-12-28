import { expect, test } from "@playwright/test";
import { createWorkspace } from "../helpers/workspace";
import { button, go, openAs, saved } from "./helpers";

/** The connection between the application and its services breaks for one person. See tests/helpers/relay.ts. */
const connection = async (change: "away" | "back", person: string) => expect((await fetch(`${process.env.E2E_RELAY_URL}/${change}/${person}`)).ok).toBe(true);

test("a short outage signs nobody out and keeps what was typed", async ({ browser }) => {
  const ws = await createWorkspace("Gangguan");
  const coach = await openAs(browser, ws.coachA.email, { phone: true });
  await go(coach, "/sessions/new?kind=coaching");
  await coach.getByLabel("Cohort", { exact: true }).selectOption({ label: "UJ-A Kumpulan Satu" });
  await coach.getByLabel("Session title").fill("Lawatan ke gerai");
  const other = await coach.context().newPage();

  await connection("away", ws.coachA.id);
  await button(coach, "Save").click();
  await expect(coach.getByText("Something went wrong and nothing was saved. Try again.")).toBeVisible();
  await expect(coach.getByLabel("Session title")).toHaveValue("Lawatan ke gerai");
  await other.goto("/today");
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("This page could not be loaded");
  await expect(other, "not the page for signing in").toHaveURL(/\/today$/);

  await connection("back", ws.coachA.id);
  await button(other, "Try again").click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("Today");
  await button(coach, "Save").click();
  await saved(coach, "Session created.");
});
