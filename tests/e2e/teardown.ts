import { removeTestWorkspaces } from "../helpers/workspace";

/** Leaves the demonstration as it was. Set KEEP_TEST_DATA=1 to look at what a failed run left behind. */
export default async function teardown(): Promise<void> {
  if (!process.env.KEEP_TEST_DATA) await removeTestWorkspaces();
}
