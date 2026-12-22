import { redirect } from "next/navigation";
import { configured } from "@/lib/config";
import { currentUser } from "@/lib/appwrite-server";
import Login from "./Login";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; faculty?: string; reason?: string }>;
}) {
  const params = await searchParams;
  if (configured && !params.reset) {
    if ((await currentUser())?.emailVerification) redirect("/");
  }
  return (
    <Login
      faculty={params.faculty === "1"}
      timeout={params.reason === "timeout"}
    />
  );
}
