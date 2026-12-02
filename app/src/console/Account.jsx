import { useAuth } from "@/lib/AuthContext";
import { Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { ent, roleLabel } from "./lib";
import { PageHeader, Panel, Loading } from "./ui";

const Security = lazy(() => import("@/pages/SecurityPage"));

export default function Account() {
  const { user } = useAuth();
  const { data: depts = [] } = useQuery({ queryKey: ["departments"], queryFn: () => ent("Department").list("name", 100) });
  const dept = depts.find((d) => d.id === user?.department_id)?.name;
  return (
    <>
      <PageHeader title="Account and security" description="Your sign-in details and two-step verification." />
      <Panel className="mb-6">
        <dl className="grid sm:grid-cols-3 gap-4 text-sm">
          <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Name</dt><dd className="mt-0.5">{user?.full_name || "—"}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Email</dt><dd className="mt-0.5">{user?.email}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Role</dt><dd className="mt-0.5">{roleLabel(user?.role)}{user?.role === "super_admin" ? " · all departments" : dept ? ` · ${dept}` : ""}</dd></div>
        </dl>
      </Panel>
      <Suspense fallback={<Loading />}><Security /></Suspense>
    </>
  );
}
