import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { ent, fn, ago, mapsLink, OPEN, STATUS, errText, TYPE_LABEL } from "./lib";
import { PageHeader, Panel, Stat, StatusDot, RiskDot, Empty, Loading } from "./ui";

export default function Overview() {
  const { user } = useAuth(); const qc = useQueryClient(); const { toast } = useToast();
  const { data: cases = [], isLoading } = useQuery({ queryKey: ["console-cases"], queryFn: () => ent("Case").list("-created_date", 300), refetchInterval: 15000 });
  const { data: alerts = [] } = useQuery({ queryKey: ["console-open-alerts"], queryFn: () => ent("PanicAlert").filter({ status: "triggered" }, "-created_date", 50), refetchInterval: 10000 });

  const open = cases.filter((c) => OPEN.includes(c.status));
  const unassigned = open.filter((c) => !c.assigned_responder);
  const critical = open.filter((c) => c.risk_level === "critical");
  const mine = open.filter((c) => c.assigned_responder === user?.email);
  const week = Date.now() - 7 * 864e5;
  const times = cases.filter((c) => c.acknowledged_at && new Date(c.created_date) > week).map((c) => (new Date(c.acknowledged_at) - new Date(c.created_date)) / 60000).filter((m) => m >= 0);
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  const byStatus = Object.keys(STATUS).map((k) => [k, cases.filter((c) => c.status === k).length]).filter(([, n]) => n);
  const max = Math.max(1, ...byStatus.map(([, n]) => n));
  const attention = [...open].filter((c) => c.risk_level === "critical" || !c.assigned_responder).slice(0, 8);

  const take = async (a) => {
    try { await fn("acknowledgeAlert", { alert_id: a.id }); toast({ title: "Alert taken" }); qc.invalidateQueries(); }
    catch (e) { toast({ title: "Couldn't take that alert", description: errText(e), variant: "destructive" }); qc.invalidateQueries(); }
  };

  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}${user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}`} description="What needs attention right now. This page refreshes by itself." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-6">
        <Stat label="Live alerts" value={alerts.length} hint="Panic alerts nobody has taken yet" tone="alert" />
        <Stat label="Critical open cases" value={critical.length} tone="alert" hint={`${open.length} open in total`} />
        <Stat label="Waiting for someone" value={unassigned.length} hint={`${mine.length} assigned to you`} />
        <Stat label="Average first response" value={avg == null ? "—" : `${avg} min`} hint="Last 7 days" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title="Live alerts" className="lg:col-span-3" flush action={<Link to="/console/alerts" className="text-sm text-primary hover:underline">See all</Link>}>
          {alerts.length === 0 ? <Empty title="No live alerts" hint="New panic alerts show up here the moment they arrive." /> : (
            <ul className="divide-y">
              {alerts.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center gap-4 px-5 py-4">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">Panic alert · {ago(a.created_date)}</p>
                    <p className="text-sm text-muted-foreground truncate">{mapsLink(a.case_location || a) ? "Location shared" : "No location"}</p>
                  </div>
                  {mapsLink(a.case_location || a) ? <a href={mapsLink(a.case_location || a)} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" aria-label="Open map"><MapPin className="h-4 w-4" /></a> : null}
                  {a.linked_case_id ? <Button variant="outline" size="sm" asChild><Link to={`/console/cases/${a.linked_case_id}`}>Open</Link></Button> : null}
                  <Button size="sm" onClick={() => take(a)}>Take</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Cases by status" className="lg:col-span-2">
          {isLoading ? <Loading /> : byStatus.length === 0 ? <Empty title="No cases yet" /> : (
            <ul className="space-y-3">
              {byStatus.map(([k, n]) => (
                <li key={k} className="text-sm">
                  <div className="flex justify-between mb-1"><span>{STATUS[k][0]}</span><span className="tabular-nums text-muted-foreground">{n}</span></div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden"><div className={`h-full rounded-full ${STATUS[k][1]}`} style={{ width: `${(n / max) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Needs attention" className="mt-6" flush action={<Link to="/console/cases" className="text-sm text-primary hover:underline">All cases</Link>}>
        {attention.length === 0 ? <Empty title="Nothing is waiting" hint="Critical or unassigned cases appear here." /> : (
          <ul className="divide-y">
            {attention.map((c) => (
              <li key={c.id}><Link to={`/console/cases/${c.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-muted/50">
                <span className="font-mono text-sm w-32">{c.case_id}</span>
                <span className="text-sm flex-1 min-w-[10rem] truncate">{TYPE_LABEL[c.incident_type] || c.incident_type}</span>
                <RiskDot level={c.risk_level} /><StatusDot status={c.status} />
                <span className="text-sm text-muted-foreground w-24 text-right">{ago(c.created_date)}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
