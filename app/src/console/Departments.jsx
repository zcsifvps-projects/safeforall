import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { ent, errText, TYPE_LABEL } from "./lib";
import { PageHeader, Panel, Dot, Empty, Loading } from "./ui";

const BLANK = { code: "", name: "", description: "", handles: [], is_active: true };

export default function Departments() {
  const qc = useQueryClient(); const { toast } = useToast();
  const { data: depts = [], isLoading } = useQuery({ queryKey: ["departments"], queryFn: () => ent("Department").list("name", 100) });
  const [d, setD] = useState(null); const [busy, setBusy] = useState(false);
  const toggle = (t) => setD((x) => ({ ...x, handles: x.handles.includes(t) ? x.handles.filter((h) => h !== t) : [...x.handles, t] }));
  const save = async () => {
    setBusy(true);
    try {
      const body = { code: d.code.trim().toUpperCase(), name: d.name.trim(), description: d.description || null, handles: d.handles, is_active: d.is_active };
      d.id ? await ent("Department").update(d.id, body) : await ent("Department").create(body);
      toast({ title: "Saved" }); setD(null); qc.invalidateQueries({ queryKey: ["departments"] });
    } catch (e) { toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }); }
    setBusy(false);
  };
  return (
    <>
      <PageHeader title="Departments" description="Each department handles certain kinds of cases. New cases go to the department that handles their type, and staff only see their own department's cases."
        actions={<Button onClick={() => setD({ ...BLANK })}><Plus className="h-4 w-4 mr-1.5" />New department</Button>} />
      {isLoading ? <Loading /> : depts.length === 0 ? <Panel><Empty title="No departments yet" /></Panel> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {depts.map((x) => (
            <button key={x.id} onClick={() => setD({ ...x, description: x.description || "" })} className="text-left rounded-xl border bg-card p-5 hover:border-primary/50 transition-colors">
              <div className="flex items-center justify-between mb-2"><span className="font-mono text-xs text-muted-foreground">{x.code}</span>{x.is_active ? <Dot color="bg-emerald-500" label="Active" /> : <Dot color="bg-zinc-400" label="Off" />}</div>
              <p className="font-semibold">{x.name}</p>
              <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{x.description}</p>
              <p className="text-xs text-muted-foreground mt-3">Handles: {x.handles?.length ? x.handles.map((h) => TYPE_LABEL[h] || h).join(", ") : "nothing yet"}</p>
            </button>
          ))}
        </div>
      )}
      <Dialog open={!!d} onOpenChange={(o) => !o && setD(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{d?.id ? "Edit department" : "New department"}</DialogTitle><DialogDescription>Choose which case types are routed here.</DialogDescription></DialogHeader>
          {d ? (<div className="space-y-4">
            <div className="grid grid-cols-3 gap-3"><div><Label>Code</Label><Input value={d.code} disabled={!!d.id} onChange={(e) => setD({ ...d, code: e.target.value })} placeholder="VSU" /></div>
              <div className="col-span-2"><Label>Name</Label><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></div></div>
            <div><Label>Description</Label><Input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
            <div><Label>Handles these case types</Label>
              <div className="grid grid-cols-2 gap-2 mt-2">{Object.entries(TYPE_LABEL).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={d.handles.includes(k)} onCheckedChange={() => toggle(k)} />{l}</label>))}</div></div>
            <label className="flex items-center justify-between text-sm"><span>Active</span><Switch checked={d.is_active} onCheckedChange={(v) => setD({ ...d, is_active: v })} /></label>
          </div>) : null}
          <DialogFooter><Button variant="outline" onClick={() => setD(null)}>Cancel</Button><Button disabled={busy || !d?.code || !d?.name} onClick={save}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
