// Police stations. Emergencies go first to the nearest station with an officer on duty, so each
// officer's station is set on the People page. The super admin finds stations on Google Maps
// ("Find on Google Maps"), adds the right ones, and can add stations Google doesn't know by hand.
// Administrators see the list. See backend/src/routes/stations.js.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Search, Plus, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { fn, errText, isSuperRole } from "./lib";
import { PageHeader, Panel, Empty, Loading, Dot } from "./ui";

const PROVINCES = [["Lusaka", "Lusaka"], ["Copperbelt", "Copperbelt"], ["Central", "Central"], ["Eastern", "Eastern"], ["Northern", "Northern"], ["Luapula", "Luapula"], ["Western", "Western"], ["Southern", "Southern"], ["North_Western", "North-Western"], ["Muchinga", "Muchinga"]];
const mapLink = (s) => `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`;
// "-15.402, 28.355" (as Google Maps copies it) -> [lat, lng]
const parsePoint = (s) => {
  const m = String(s).trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

// Search Google Maps by name: suggestions appear as the super admin types, each with its address
// and exact location from Google, and is added with one click. Stations already in BEKA with a
// similar name are shown first, so nothing is added twice.
function ByName() {
  const qc = useQueryClient(); const { toast } = useToast();
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null);
  const [problem, setProblem] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) { setRes(null); setProblem(""); return undefined; }
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await fn("searchGoogleStations", { query: text }); if (mine === seq.current) { setRes(r); setProblem(""); } }
      catch (err) { if (mine === seq.current) setProblem(errText(err)); }
      finally { if (mine === seq.current) setBusy(false); }
    }, 450);
    return () => clearTimeout(t);
  }, [q]);
  const add = async (c) => {
    setAdding(c.google_place_id);
    try {
      const r = await fn("addGoogleStations", { place_ids: [c.google_place_id] });
      if (!r.added.length) throw new Error("Google didn't return that place. Try again in a moment.");
      qc.invalidateQueries({ queryKey: ["stations"] });
      setRes((cur) => cur && { ...cur, results: cur.results.map((x) => (x.google_place_id === c.google_place_id ? { ...x, added: true } : x)) });
      toast({ title: `${r.added[0].name} added`, description: "Its location and address came from Google Maps." });
    } catch (err) { toast({ title: "Couldn't add it", description: errText(err), variant: "destructive" }); }
    finally { setAdding(null); }
  };
  return (
    <div className="grid gap-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Station name, for example Kabwata or Chelstone" className="pl-9" aria-label="Station name" />
        {busy ? <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" /> : null}
      </div>
      {problem ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{problem}</p> : null}
      {res?.in_beka?.length ? (
        <div className="rounded-lg bg-muted/60 px-4 py-3 text-sm">
          <p className="font-medium mb-1">Already in BEKA with a similar name</p>
          <ul className="text-muted-foreground space-y-0.5">{res.in_beka.map((s) => <li key={s.id}>{s.name}{s.is_active ? "" : " (not in use)"}</li>)}</ul>
        </div>
      ) : null}
      {res && !res.google ? <p className="text-sm text-amber-700 dark:text-amber-400">Google Maps isn't set up on this server, so only stations already in BEKA can be shown.</p> : null}
      {res?.google && res.results.length === 0 && !busy ? <Empty title="Google Maps has no police station by that name" hint="Try another spelling or a nearby place name, search an area instead, or add it by hand." /> : null}
      {res?.results?.length ? (
        <div className="max-h-80 overflow-y-auto rounded-lg border divide-y">
          {res.results.map((c) => (
            <div key={c.google_place_id} className="flex items-start gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{c.name}</span>
                <span className="block text-xs text-muted-foreground truncate">{c.address || "No address on Google"} · {c.lat.toFixed(4)}, {c.lng.toFixed(4)}</span>
                {!c.police ? <span className="block text-xs text-amber-700 dark:text-amber-400">Google doesn't list this as a police station. Check before adding.</span> : null}
              </span>
              <a href={mapLink(c)} target="_blank" rel="noreferrer" className="mt-1 text-muted-foreground hover:text-foreground" aria-label={`${c.name} on Google Maps`}><MapPin className="h-4 w-4" /></a>
              {c.added ? <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400 whitespace-nowrap"><Check className="h-4 w-4" />Added</span>
                : <Button size="sm" onClick={() => add(c)} disabled={!!adding}>{adding === c.google_place_id ? "Adding…" : "Add"}</Button>}
            </div>
          ))}
        </div>
      ) : null}
      {!res && !problem ? <p className="text-sm text-muted-foreground">Suggestions come from Google Maps as you type. Adding one fills in its exact location and address for you.</p> : null}
    </div>
  );
}

function FindOnGoogle({ onClose }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const { data: areaData } = useQuery({ queryKey: ["areas"], queryFn: () => fn("listAreas", {}) });
  const areas = (areaData?.areas || []).filter((a) => a.is_active);
  const [where, setWhere] = useState({ area_id: "", point: "", radius_km: "10" });
  const [result, setResult] = useState(null);
  const [chosen, setChosen] = useState({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [mode, setMode] = useState("name");

  const search = async (e) => {
    e.preventDefault(); setProblem("");
    const body = { radius_km: Number(where.radius_km) };
    if (where.area_id) body.area_id = where.area_id;
    else {
      const p = parsePoint(where.point);
      if (!p) { setProblem("Choose an area, or give the centre as latitude, longitude (for example -15.416, 28.283)."); return; }
      [body.center_lat, body.center_lng] = p;
    }
    setBusy(true);
    try {
      const r = await fn("scanGoogleStations", body);
      setResult(r);
      setChosen(Object.fromEntries(r.candidates.filter((c) => !c.added).map((c) => [c.google_place_id, true])));
    } catch (err) { setProblem(errText(err)); }
    finally { setBusy(false); }
  };
  const add = async () => {
    const ids = Object.keys(chosen).filter((k) => chosen[k]);
    setBusy(true);
    try {
      const r = await fn("addGoogleStations", { place_ids: ids });
      qc.invalidateQueries({ queryKey: ["stations"] });
      toast({ title: `${r.added.length} station${r.added.length === 1 ? "" : "s"} added`, description: r.skipped.length ? `${r.skipped.length} couldn't be read from Google. Try those again later.` : undefined });
      onClose();
    } catch (err) { setProblem(errText(err)); }
    finally { setBusy(false); }
  };
  const picked = Object.values(chosen).filter(Boolean).length;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Find police stations on Google Maps</DialogTitle>
          <DialogDescription>Search by name, or list every station in an area. Check each one is a real, working station before adding it.</DialogDescription>
        </DialogHeader>
        <div className="inline-flex rounded-lg border p-0.5 text-sm w-fit" role="tablist" aria-label="How to search">
          {[["name", "By name"], ["area", "In an area"]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={`rounded-md px-3 py-1.5 ${mode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
          ))}
        </div>
        {mode === "name" ? <ByName /> : (<>
        <form onSubmit={search} className="grid gap-3 sm:grid-cols-[1fr_1fr_7rem_auto] sm:items-end">
          <div className="grid gap-1.5"><Label>Area</Label>
            <Select value={where.area_id || "__point__"} onValueChange={(v) => setWhere({ ...where, area_id: v === "__point__" ? "" : v })}>
              <SelectTrigger aria-label="Area"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__point__">Around a point</SelectItem>{areas.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.district ? `, ${a.district}` : ""}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="grid gap-1.5"><Label htmlFor="scan-point">Centre (latitude, longitude)</Label>
            <Input id="scan-point" value={where.point} onChange={(e) => setWhere({ ...where, point: e.target.value })} placeholder="-15.416, 28.283" disabled={!!where.area_id} inputMode="decimal" /></div>
          <div className="grid gap-1.5"><Label htmlFor="scan-radius">Within (km)</Label>
            <Input id="scan-radius" value={where.radius_km} onChange={(e) => setWhere({ ...where, radius_km: e.target.value })} inputMode="decimal" /></div>
          <Button type="submit" disabled={busy}><Search className="h-4 w-4 mr-1.5" />{busy && !result ? "Searching…" : "Search"}</Button>
        </form>
        {problem ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{problem}</p> : null}
        {result ? (
          result.candidates.length === 0 ? <Empty title="No police stations found there" hint="Try a bigger distance, or add the station by hand." /> : (
            <div className="max-h-80 overflow-y-auto rounded-lg border divide-y">
              {result.candidates.map((c) => (
                <label key={c.google_place_id} className={`flex items-start gap-3 px-4 py-3 ${c.added ? "opacity-60" : "cursor-pointer hover:bg-muted/50"}`}>
                  <Checkbox className="mt-0.5" checked={c.added || !!chosen[c.google_place_id]} disabled={c.added} onCheckedChange={(v) => setChosen({ ...chosen, [c.google_place_id]: !!v })} aria-label={c.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{c.name}{c.added ? <span className="font-normal text-muted-foreground"> · already added</span> : null}</span>
                    <span className="block text-xs text-muted-foreground truncate">{c.address || "No address on Google"} · {c.distance_km} km from the centre</span>
                  </span>
                  <a href={mapLink(c)} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" aria-label={`${c.name} on Google Maps`} onClick={(e) => e.stopPropagation()}><MapPin className="h-4 w-4" /></a>
                </label>
              ))}
            </div>
          )
        ) : null}
        </>)}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          {mode === "area" && result?.candidates.length ? <Button disabled={busy || picked === 0} onClick={add}>{busy ? "Adding…" : `Add ${picked} station${picked === 1 ? "" : "s"}`}</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StationDialog({ station, onClose }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const fromGoogle = station?.source === "google";
  const [f, setF] = useState({
    name: station?.name || "", point: station?.id ? `${station.lat}, ${station.lng}` : "", address: station?.address || "",
    phone: station?.phone || "", district: station?.district || "", province: station?.province || "", is_active: station?.is_active !== false,
  });
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setProblem("");
    const p = parsePoint(f.point);
    if (!fromGoogle && !p) { setProblem("Give the location as latitude, longitude, for example -15.416, 28.283"); return; }
    setBusy(true);
    try {
      await fn("saveStation", { id: station?.id, name: f.name, lat: p?.[0], lng: p?.[1], address: f.address, phone: f.phone, district: f.district, province: f.province || null, is_active: f.is_active });
      qc.invalidateQueries({ queryKey: ["stations"] });
      toast({ title: station?.id ? "Station saved" : "Station added" }); onClose();
    } catch (err) { setProblem(errText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save}>
          <DialogHeader>
            <DialogTitle>{station?.id ? station.name : "Add a station by hand"}</DialogTitle>
            <DialogDescription>{fromGoogle ? "The name, address and location come from Google Maps and are kept up to date automatically." : "For a station that isn't on Google Maps. If it is, use Find on Google Maps instead: its location fills in by itself."}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {!fromGoogle ? (<>
              <div className="grid gap-1.5"><Label htmlFor="st-name">Name</Label><Input id="st-name" value={f.name} onChange={set("name")} placeholder="Chelstone Police Station" required /></div>
              <div className="grid gap-1.5"><Label htmlFor="st-point">Location (latitude, longitude)</Label><Input id="st-point" value={f.point} onChange={set("point")} placeholder="-15.370, 28.372" inputMode="decimal" required />
                <p className="text-xs text-muted-foreground">In Google Maps, right-click the station and click the numbers at the top of the menu to copy them.</p></div>
              <div className="grid gap-1.5"><Label htmlFor="st-address">Address</Label><Input id="st-address" value={f.address} onChange={set("address")} /></div>
            </>) : null}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="st-phone">Phone</Label><Input id="st-phone" value={f.phone} onChange={set("phone")} inputMode="tel" /></div>
              <div className="grid gap-1.5"><Label htmlFor="st-district">District</Label><Input id="st-district" value={f.district} onChange={set("district")} /></div>
            </div>
            <div className="grid gap-1.5"><Label>Province</Label>
              <Select value={f.province || "__none__"} onValueChange={(v) => setF({ ...f, province: v === "__none__" ? "" : v })}><SelectTrigger aria-label="Province"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">Not set</SelectItem>{PROVINCES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
            {station?.id ? <label className="flex items-center gap-3 text-sm"><Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} />In use (receives emergencies)</label> : null}
            {problem ? <p className="text-sm text-red-600 dark:text-red-400" role="alert">{problem}</p> : null}
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Stations() {
  const { user } = useAuth(); const sup = isSuperRole(user);
  const { data, isLoading } = useQuery({ queryKey: ["stations"], queryFn: () => fn("listStations", {}) });
  const [finding, setFinding] = useState(false);
  const [editing, setEditing] = useState(null);
  const stations = data?.stations || [];
  return (
    <>
      <PageHeader
        title="Police stations"
        description="Emergencies go first to the nearest station with an officer on duty. Set each officer's station on the People page."
        actions={sup ? (<>
          <Button variant="outline" onClick={() => setEditing({})}><Plus className="h-4 w-4 mr-1.5" />Add by hand</Button>
          <Button onClick={() => setFinding(true)} disabled={data && !data.google} title={data && !data.google ? "Google Maps isn't set up on the server" : undefined}><Search className="h-4 w-4 mr-1.5" />Find on Google Maps</Button>
        </>) : null}
      />
      {sup && data && !data.google ? <p className="mb-4 text-sm text-amber-700 dark:text-amber-400">Google Maps isn't set up on this server yet, so stations can only be added by hand and routes show straight-line distances. Ask whoever runs the server to set GOOGLE_MAPS_API_KEY.</p> : null}
      <Panel flush>
        {isLoading ? <Loading /> : stations.length === 0 ? <Empty title="No stations yet" hint={sup ? "Find them on Google Maps, starting with Lusaka." : "The super admin adds stations."} /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Station</TableHead><TableHead className="hidden md:table-cell">Phone</TableHead><TableHead className="text-right">Officers</TableHead><TableHead className="hidden sm:table-cell">From</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{stations.map((s) => (
              <TableRow key={s.id}>
                <TableCell><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{[s.address, s.district].filter(Boolean).join(" · ") || "—"}</p></TableCell>
                <TableCell className="hidden md:table-cell tabular-nums">{s.phone || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{s.officers ? <>{s.on_duty} on duty <span className="text-muted-foreground">of {s.officers}</span></> : <span className="text-muted-foreground">None yet</span>}</TableCell>
                <TableCell className="hidden sm:table-cell text-muted-foreground">{s.source === "google" ? "Google Maps" : "Added by hand"}</TableCell>
                <TableCell>{s.is_active ? <Dot color="bg-emerald-500" label="In use" /> : <Dot color="bg-zinc-400" label="Not in use" />}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <a href={mapLink(s)} target="_blank" rel="noreferrer" className="inline-flex align-middle text-muted-foreground hover:text-foreground mr-2" aria-label={`${s.name} on Google Maps`}><MapPin className="h-4 w-4" /></a>
                  {sup ? <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>Change</Button> : null}
                </TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
      </Panel>
      {finding ? <FindOnGoogle onClose={() => setFinding(false)} /> : null}
      {editing ? <StationDialog station={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
