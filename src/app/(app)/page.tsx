import { redirect } from "next/navigation";
import { homePath, requireSession } from "@/server/session";

export default async function Home() {
  redirect(homePath(await requireSession()));
}
