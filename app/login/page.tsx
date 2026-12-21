import { redirect } from "next/navigation";
import { configured } from "@/lib/config";
import { currentUser } from "@/lib/appwrite-server";
import Login from "./Login";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string;faculty?:string }>;
}) {
  if (configured && !(await searchParams).reset) {
    if ((await currentUser())?.emailVerification) redirect("/");
  }
  return <Login faculty={(await searchParams).faculty==="1"} />;
}
