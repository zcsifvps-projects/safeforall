import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { MapPin, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { ent, fn, ago, when, mapsLink, errText } from "./lib";
import { PageHeader, Panel, Empty, Loading, Dot } from "./ui";

export default function Alerts() {
  const qc = useQueryClient(); const { toast } = useToast();
  const { data = [], isLoading } = useQuery({ queryKey: ["console-alerts"], queryFn: () => ent("PanicAlert").list("-created_date", 100), refetchInterval: 8000 });
  const live = data.filter((a) => a.status === "triggered");
  const done = data.filter((a) => a.status !== "triggered");
  const take = async (a) => {
    try { await fn("acknowledgeAlert", { alert_id: a.id }); toast({ title: "Alert taken", description: "It is now assigned to you." }); }
    catch (e) { toast({ title: "Couldn't take that alert", description: errText(e), variant: "destructive" }); }
    qc.invalidateQueries();
  };
  const Row = ({ a, active }) => (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-4 sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:px-5">
      {active ? <span className="mt-2 sm:mt-0 h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" /> : <span className="mt-2 sm:mt-0 h-2.5 w-2.5 rounded-full bg-emerald-500" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{active ? "Waiting for a responder" : `Taken by ${a.responder_name || a.responder_email || "someone"}`}</p>
        <p className="text-sm text-muted-foreground">{when(a.created_date)} · {ago(a.created_date)}{a.is_silent ? " · silent alert" : ""}</p>
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 sm:gap-4">
      {mapsLink(a.case_location || a) ? <a href={mapsLink(a.case_location || a)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><MapPin className="h-4 w-4" />Map<ExternalLink className="h-3 w-3" /></a> : <Dot color="bg-zinc-400" label="No location" />}
      {a.linked_case_id ? <Button variant="outline" size="sm" asChild><Link to={`/console/cases/${a.linked_case_id}`}>Open case</Link></Button> : null}
      {active ? <Button size="sm" onClick={() => take(a)}>Take this alert</Button> : null}
      </div>
    </li>
  );
  return (
    <>
      <PageHeader title="Live alerts" description="Panic alerts from survivors. The first responder to take an alert owns it." />
      <Panel title={`Waiting (${live.length})`} flush className="mb-6">
        {isLoading ? <Loading /> : live.length === 0 ? <Empty title="No alerts waiting" hint="This page checks for new alerts every few seconds." /> : <ul className="divide-y">{live.map((a) => <Row key={a.id} a={a} active />)}</ul>}
      </Panel>
      <Panel title="Recently handled" flush>
        {done.length === 0 ? <Empty title="Nothing yet" /> : <ul className="divide-y">{done.slice(0, 20).map((a) => <Row key={a.id} a={a} />)}</ul>}
      </Panel>
    </>
  );
}
