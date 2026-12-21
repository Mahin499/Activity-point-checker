import { redirect } from "next/navigation";
import { admin, currentUser } from "@/lib/appwrite-server";
import { PointUpDB } from "@/lib/pointup-db";
import type { Application } from "@/lib/faculty-registration";
import FacultyPortal from "@/components/Faculty";
import Registration from "@/components/FacultyRegistration";
export default async function FacultyPage() {
  const user = await currentUser();
  if (!user?.emailVerification) redirect("/login?faculty=1");
  const db = new PointUpDB(admin().tables, user.$id);
  const role = await db.role();
  if (role === "student" || role === "admin") redirect("/");
  const identity = await db.read<{ email: string }>(
    role === "faculty" ? "faculty" : "roles",
    db.uid,
  );
  if (identity?.email !== user.email) return <Registration mode="blocked" />;
  if (role === "faculty_admin") return <Registration mode="admin" />;
  if (role === "applicant") {
    const app = await db.read<Application>("faculty_applications", db.uid);
    return (
      <Registration
        mode="applicant"
        email={user.email}
        hasPassword={!!user.passwordUpdate}
        application={
          app
            ? { profile: app.profile, status: app.status, reason: app.reason }
            : undefined
        }
      />
    );
  }
  return <FacultyPortal />;
}
