import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PointUpDB } from "@/lib/pointup-db";
import { admin, currentUser, sessionCookie } from "@/lib/appwrite-server";
import { configured, site } from "@/lib/config";
import { hasGroqKey } from "@/lib/groq-manager";
import Tracker from "@/components/Tracker";
import { Setup } from "@/components/UI";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!configured || !process.env.APPWRITE_API_KEY) {
    const missing = [
      !site && "NEXT_PUBLIC_SITE_URL",
      !process.env.APPWRITE_API_KEY &&
        "APPWRITE_API_KEY",
      !hasGroqKey() && "GROQ_API_KEY (optional, enables Groq AI)",
    ].filter(Boolean) as string[];
    return <Setup missing={missing} />;
  }

  const hadCookie = !!(await cookies()).get(sessionCookie)?.value;
  const user=await currentUser();
  if(!user?.emailVerification)redirect(hadCookie?"/login?reason=timeout":"/login");
  const db=new PointUpDB(admin().tables,user.$id);
  const [role,state]=await Promise.all([db.role(),db.load()]);
  if(role==="faculty"||role==="applicant"||role==="faculty_admin")redirect("/faculty");
  return (
    <Tracker
      name={user.name || ""}
      email={user.email ?? ""}
      initialData={{
        state,
        uid: user.$id,
        role,
        ai: hasGroqKey(),
        ready: !!process.env.APPWRITE_API_KEY,
        hasPassword: !!user.passwordUpdate,
      }}
    />
  );
}
