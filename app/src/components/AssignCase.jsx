import { useEffect, useState } from "react";
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";

/** Admin-only control: assign a case to a responder. */
export default function AssignCase({ caseData, onDone }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [staff, setStaff] = useState([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.role !== "admin") return;
    apiClient.entities.User.filter({ role: { $in: ["responder", "admin"] } }, "full_name", 100).then((u) => setStaff(u.filter((x) => !x.suspended))).catch(() => {});
  }, [user?.role]);

  if (user?.role !== "admin") return null;
  const assign = async () => {
    setBusy(true);
    try { await apiClient.functions.invoke("adminAssignCase", { case_id: caseData.id, responder_email: pick }); toast({ title: "Case assigned" }); onDone?.(); }
    catch (e) { toast({ title: "Could not assign", description: e.message, variant: "destructive" }); }
    setBusy(false);
  };
  return (
    <div className="bg-card border border-border rounded-xl p-3 flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Assigned to: <b className="text-foreground">{caseData.assigned_responder_name || caseData.assigned_responder || "Unassigned"}</b></span>
      <select className="h-9 rounded-md border border-border bg-background px-2 text-sm ml-auto" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose responder…</option>
        {staff.map((s) => <option key={s.id} value={s.email}>{s.full_name || s.email}</option>)}
      </select>
      <Button size="sm" disabled={!pick || busy} onClick={assign}>Assign</Button>
    </div>
  );
}
