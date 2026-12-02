import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/use-toast";
import { ent, errText } from "./lib";
import { PageHeader, Panel, Dot, Empty, Loading } from "./ui";

const TYPES = { vsu: "Police VSU", osc: "One-Stop Centre", shelter: "Shelter", child_protection: "Child protection", counseling: "Counselling", legal_aid: "Legal aid", emergency_response: "Emergency", hotline: "Hotline", medical: "Medical", other: "Other" };
const BLANK = { name: "", type: "other", phone: "", address: "", district: "", operating_hours: "", description: "", is_active: true };

export default function Resources() {
  const qc = useQueryClient(); const { toast } = useToast();
  const { data = [], isLoading } = useQuery({ queryKey: ["console-resources"], queryFn: () => ent("Resource").list("name", 300) });
  const [q, setQ] = useState(""); const [r, setR] = useState(null); const [busy, setBusy] = useState(false);
  const rows = useMemo(() => data.filter((x) => !q.trim() || [x.name, x.district, x.phone].some((v) => String(v || "").toLowerCase().includes(q.trim().toLowerCase()))), [data, q]);
  const save = async () => {
    setBusy(true);
    try {
      const { id, created_date, updated_date, created_by, ...body } = r;
      id ? await ent("Resource").update(id, body) : await ent("Resource").create(body);
      toast({ title: "Saved. Survivors see this after their next refresh." }); setR(null); qc.invalidateQueries({ queryKey: ["console-resources"] });
    } catch (e) { toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${r.name}"? Survivors will no longer see it.`)) return;
    try { await ent("Resource").delete(r.id); toast({ title: "Deleted" }); setR(null); qc.invalidateQueries({ queryKey: ["console-resources"] }); }
    catch (e) { toast({ title: "Couldn't delete", description: errText(e), variant: "destructive" }); }
  };
  const F = (k, label, props = {}) => (<div><Label>{label}</Label><Input value={r?.[k] || ""} onChange={(e) => setR({ ...r, [k]: e.target.value })} {...props} /></div>);
  return (
    <>
      <PageHeader title="Resources" description="The help services survivors see in the app. Check phone numbers often: a wrong number can cost someone time." actions={<Button onClick={() => setR({ ...BLANK })}><Plus className="h-4 w-4 mr-1.5" />Add service</Button>} />
      <Input className="mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, district or number" />
      <Panel flush>
        {isLoading ? <Loading /> : rows.length === 0 ? <Empty title="Nothing found" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Service</TableHead><TableHead>Type</TableHead><TableHead className="hidden md:table-cell">Phone</TableHead><TableHead>Visible</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((x) => (
                <TableRow key={x.id} className="cursor-pointer" onClick={() => setR({ ...BLANK, ...x })}>
                  <TableCell><p className="font-medium">{x.name}</p><p className="text-xs text-muted-foreground">{x.district}</p></TableCell>
                  <TableCell>{TYPES[x.type] || x.type}</TableCell>
                  <TableCell className="hidden md:table-cell text-muted-foreground">{x.phone || "—"}</TableCell>
                  <TableCell>{x.is_active ? <Dot color="bg-emerald-500" label="Shown" /> : <Dot color="bg-zinc-400" label="Hidden" />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!r} onOpenChange={(o) => !o && setR(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{r?.id ? "Edit service" : "Add a service"}</DialogTitle><DialogDescription>Separate several phone numbers with a comma.</DialogDescription></DialogHeader>
          {r ? (<div className="space-y-4">
            {F("name", "Name")}
            <div><Label>Type</Label><Select value={r.type} onValueChange={(v) => setR({ ...r, type: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TYPES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
            {F("phone", "Phone", { placeholder: "933, +260 211 123 456" })}{F("district", "District or area")}{F("address", "Address")}{F("operating_hours", "Opening hours", { placeholder: "24 hours, every day" })}
            <div><Label>Description</Label><Textarea rows={3} value={r.description || ""} onChange={(e) => setR({ ...r, description: e.target.value })} /></div>
            <label className="flex items-center justify-between text-sm"><span>Show to survivors</span><Switch checked={!!r.is_active} onCheckedChange={(v) => setR({ ...r, is_active: v })} /></label>
          </div>) : null}
          <DialogFooter className="sm:justify-between">
            {r?.id ? <Button variant="ghost" className="text-red-600" onClick={remove}>Delete</Button> : <span />}
            <div className="flex gap-2"><Button variant="outline" onClick={() => setR(null)}>Cancel</Button><Button disabled={busy || !r?.name} onClick={save}>Save</Button></div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
