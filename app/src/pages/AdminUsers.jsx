import { useCallback, useEffect, useState } from "react";
import { Users, UserPlus, KeyRound, Ban, CheckCircle2, Copy } from "lucide-react";
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";

const call = (name, body) => apiClient.functions.invoke(name, body).then((r) => r.data);

export default function AdminUsers() {
  const { user: me } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState([]);
  const [codes, setCodes] = useState([]);
  const [form, setForm] = useState({ email: "", full_name: "", phone: "", role: "responder" });
  const [codeForm, setCodeForm] = useState({ label: "", max_uses: 1, days: 7 });
  const [newCode, setNewCode] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setUsers(await apiClient.entities.User.list("-created_date", 200));
      setCodes(await apiClient.entities.AccessCode.list("-created_date", 50));
    } catch (e) { toast({ title: "Could not load", description: e.message, variant: "destructive" }); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const staff = users.filter((u) => u.role === "admin" || u.role === "responder");
  const survivors = users.filter((u) => u.role !== "admin" && u.role !== "responder").length;

  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); await load(); }
    catch (e) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
    setBusy(false);
  };

  const createStaff = () => run(async () => {
    const r = await call("adminCreateStaff", form);
    if (!r.invite_sent) toast({ title: "Account created, but the invitation email could not be sent", description: "Ask them to use Forgot password.", variant: "destructive" });
    setForm({ email: "", full_name: "", phone: "", role: "responder" });
  }, "Staff account created — an email with a setup code was sent");

  const createCode = () => run(async () => { setNewCode((await call("adminCreateAccessCode", codeForm)).code); }, "Access code created");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6" /> Team & Access</h1>
        <p className="text-sm text-muted-foreground mt-1">{staff.length} staff · {survivors} survivor accounts (survivor details are not listed, to protect their privacy).</p>
      </div>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><UserPlus className="w-4 h-4" /> Add a staff member</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input placeholder="Full name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <Input placeholder="Phone (optional, for SMS alerts)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <select className="h-10 rounded-md border border-border bg-background px-3 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="responder">Responder</option><option value="admin">Administrator</option>
          </select>
        </div>
        <Button onClick={createStaff} disabled={busy || !form.email}>Create and email invitation</Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Staff</h2>
        {staff.map((u) => (
          <div key={u.id} className="bg-card border border-border rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium truncate">{u.full_name || u.email}</div>
              <div className="text-xs text-muted-foreground truncate">{u.email}{u.phone ? ` · ${u.phone}` : ""}</div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Badge variant="outline">{u.role}</Badge>
              {u.suspended && <Badge variant="destructive">Suspended</Badge>}
              {u.id !== me?.id && (
                <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => run(() => call("adminSetSuspended", { user_id: u.id, suspended: !u.suspended }), u.suspended ? "Account restored" : "Account suspended")}>
                  {u.suspended ? <><CheckCircle2 className="w-4 h-4 mr-1" /> Restore</> : <><Ban className="w-4 h-4 mr-1" /> Suspend</>}
                </Button>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4" /> Responder access codes</h2>
        <p className="text-xs text-muted-foreground">A code lets someone who already has an account become a responder. It works a limited number of times, then expires. Administrators can only be created above.</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <Input placeholder="Label (e.g. Lusaka VSU)" value={codeForm.label} onChange={(e) => setCodeForm({ ...codeForm, label: e.target.value })} />
          <Input type="number" min={1} max={25} placeholder="Uses" value={codeForm.max_uses} onChange={(e) => setCodeForm({ ...codeForm, max_uses: e.target.value })} />
          <Input type="number" min={1} max={60} placeholder="Valid days" value={codeForm.days} onChange={(e) => setCodeForm({ ...codeForm, days: e.target.value })} />
        </div>
        <Button onClick={createCode} disabled={busy}>Generate code</Button>
        {newCode && (
          <div className="flex items-center gap-2 p-3 rounded-lg border border-primary/40 bg-primary/5">
            <code className="text-lg font-mono tracking-wider">{newCode}</code>
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(newCode)}><Copy className="w-4 h-4" /></Button>
            <span className="text-xs text-muted-foreground">Shown once. Copy it now.</span>
          </div>
        )}
        <div className="space-y-1 pt-2">
          {codes.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-sm py-1 border-b border-border/50">
              <span>{c.label || "Code"} · {c.uses}/{c.max_uses} used{c.expires_at ? ` · expires ${new Date(c.expires_at).toLocaleDateString()}` : ""}</span>
              <div className="flex items-center gap-2">
                <Badge variant="outline">{c.is_active ? "Active" : "Used / off"}</Badge>
                {c.is_active && <Button size="sm" variant="ghost" onClick={() => run(() => apiClient.entities.AccessCode.update(c.id, { is_active: false }), "Code revoked")}>Revoke</Button>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
