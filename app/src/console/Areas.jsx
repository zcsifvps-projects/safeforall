// Areas (super admin): compounds and townships such as Mtendere, each with a centre point and a
// radius. Analytics count a case in the area a staff member chose on the case page, or else in the
// area its location falls in. See backend/src/lib/areas.js.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/use-toast";
import { fn, errText } from "./lib";
import { PageHeader, Panel, Empty, Loading, Dot } from "./ui";

const PROVINCES = [["Lusaka", "Lusaka"], ["Copperbelt", "Copperbelt"], ["Central", "Central"], ["Eastern", "Eastern"], ["Northern", "Northern"], ["Luapula", "Luapula"], ["Western", "Western"], ["Southern", "Southern"], ["North_Western", "North-Western"], ["Muchinga", "Muchinga"]];
const BLANK = { name: "", district: "", province: "", centre: "", radius_km: "2", is_active: true };

// "-15.402, 28.355" (as Google Maps copies it) -> [lat, lng]
const parseCentre = (s) => {
  const m = String(s).trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

function AreaDialog({ area, onClose }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const [f, setF] = useState(area?.id ? { ...BLANK, ...area, district: area.district || "", province: area.province || "", centre: `${area.center_lat}, ${area.center_lng}`, radius_km: String(area.radius_km) } : BLANK);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const save = async (e) => {
    e.preventDefault();
    const point = parseCentre(f.centre);
    if (!point) { setProblem("Give the centre as latitude, longitude, for example -15.402, 28.355"); return; }
    setBusy(true); setProblem("");
    try {
      await fn("saveArea", { id: area?.id, name: f.name, district: f.district, province: f.province || null, center_lat: point[0], center_lng: point[1], radius_km: f.radius_km, is_active: f.is_active });
      qc.invalidateQueries({ queryKey: ["areas"] }); qc.invalidateQueries({ queryKey: ["analytics"] });
      toast({ title: area?.id ? "Area saved" : "Area added" }); onClose();
    } catch (err) { setProblem(errText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save}>
          <DialogHeader>
            <DialogTitle>{area?.id ? `Change ${area.name}` : "Add an area"}</DialogTitle>
            <DialogDescription>Cases whose location is inside the circle count in this area, unless an officer chose another area on the case.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-1.5"><Label htmlFor="area-name">Name</Label><Input id="area-name" value={f.name} onChange={set("name")} placeholder="Mtendere" required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="area-district">District</Label><Input id="area-district" value={f.district} onChange={set("district")} placeholder="Lusaka" /></div>
              <div className="grid gap-1.5"><Label>Province</Label>
                <Select value={f.province || "__none__"} onValueChange={(v) => setF({ ...f, province: v === "__none__" ? "" : v })}><SelectTrigger aria-label="Province"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__none__">Not set</SelectItem>{PROVINCES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="area-centre">Centre (latitude, longitude)</Label>
              <Input id="area-centre" value={f.centre} onChange={set("centre")} placeholder="-15.402, 28.355" inputMode="decimal" required />
              <p className="text-xs text-muted-foreground">In Google Maps, right-click the middle of the area and click the numbers at the top of the menu to copy them.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="area-radius">Radius (km)</Label>
              <Input id="area-radius" value={f.radius_km} onChange={set("radius_km")} inputMode="decimal" className="w-28" />
              <p className="text-xs text-muted-foreground">Roughly how far the area reaches from its centre. Where two areas overlap, a case counts in the one whose centre is nearer.</p>
            </div>
            {area?.id ? <label className="flex items-center gap-3 text-sm"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} />In use</label> : null}
            {problem ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{problem}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Areas() {
  const { data, isLoading } = useQuery({ queryKey: ["areas"], queryFn: () => fn("listAreas", {}) });
  const [editing, setEditing] = useState(null);
  const areas = data?.areas || [];
  return (
    <>
      <PageHeader title="Areas" description="Compounds and townships, such as Mtendere or Kalingalinga. Analytics count cases by the area they happened in." actions={<Button onClick={() => setEditing({})}>Add an area</Button>} />
      <Panel flush>
        {isLoading ? <Loading /> : areas.length === 0 ? <Empty title="No areas yet" hint="Add the first one, for example Mtendere in Lusaka." /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Area</TableHead><TableHead>District</TableHead><TableHead>Centre</TableHead><TableHead className="text-right">Radius</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{areas.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.name}</TableCell>
                <TableCell>{[a.district, PROVINCES.find(([v]) => v === a.province)?.[1]].filter(Boolean).join(", ") || "—"}</TableCell>
                <TableCell><a className="inline-flex items-center gap-1 text-sm text-primary hover:underline tabular-nums" href={`https://www.google.com/maps?q=${a.center_lat},${a.center_lng}`} target="_blank" rel="noreferrer"><MapPin className="h-3.5 w-3.5" />{a.center_lat.toFixed(4)}, {a.center_lng.toFixed(4)}</a></TableCell>
                <TableCell className="text-right tabular-nums">{a.radius_km} km</TableCell>
                <TableCell>{a.is_active ? <Dot color="bg-emerald-500" label="In use" /> : <Dot color="bg-zinc-400" label="Not in use" />}</TableCell>
                <TableCell className="text-right"><Button variant="ghost" size="sm" onClick={() => setEditing(a)}>Change</Button></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
      </Panel>
      {editing ? <AreaDialog area={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
