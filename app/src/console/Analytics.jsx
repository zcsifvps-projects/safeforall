// Analytics: how many cases came in, how many were taken and resolved, how fast, and by whom,
// by area, department, officer and incident type. A super admin sees everything and can narrow to
// one department; a department admin sees their department. See backend/src/lib/analytics.js.
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/lib/AuthContext";
import { fn, isSuperRole, roleLabel, TYPE_LABEL, errText } from "./lib";
import { PageHeader, Panel, Empty, Loading, Stat } from "./ui";

const PERIODS = [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"]];
const num = (v, unit) => (v == null ? "—" : `${Number(v).toLocaleString()}${unit ? ` ${unit}` : ""}`);
const minutes = (v) => (v == null ? "—" : v < 90 ? `${v} min` : `${Math.round((v / 60) * 10) / 10} h`);
const hours = (v) => (v == null ? "—" : v < 48 ? `${v} h` : `${Math.round((v / 24) * 10) / 10} days`);
const pctText = (n, of) => (of ? ` (${Math.round((n / of) * 100)}%)` : "");
const dayLabel = (iso, unit) => {
  const d = new Date(iso);
  const opts = { day: "numeric", month: "short", timeZone: "Africa/Lusaka" };
  return unit === "week" ? `Week of ${d.toLocaleDateString([], opts)}` : d.toLocaleDateString([], { ...opts, weekday: "short" });
};

// Received and taken per day or week. Thin bars, two validated series colours, a legend, and a
// tooltip on hover or focus. The tables below the chart carry the same numbers.
const SERIES = [
  ["received", "Received", "bg-[#257de0] dark:bg-[#338ced]"],
  ["taken", "Taken", "bg-[#f47230] dark:bg-[#e76624]"],
];
function Trend({ trend, unit }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...trend.map((b) => b.received));
  const step = Math.ceil(trend.length / 8); // label at most 8 bars
  return (
    <div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground mb-3">
        {SERIES.map(([k, l, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${c}`} />{l}</span>)}
        <span className="ml-auto tabular-nums">Highest: {max}</span>
      </div>
      <div className="relative">
        <div className="flex items-end gap-px h-44 border-b border-border">
          {trend.map((b, i) => (
            <button
              key={b.start} type="button"
              className="relative flex-1 h-full flex items-end justify-center gap-[2px] rounded-sm hover:bg-muted/60 focus-visible:bg-muted/60 outline-none"
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              aria-label={`${dayLabel(b.start, unit)}: ${b.received} received, ${b.taken} taken, ${b.resolved} resolved`}
            >
              {SERIES.map(([k, , c]) => (
                <span key={k} className={`w-full max-w-[10px] rounded-t-[4px] ${c}`} style={{ height: b[k] ? `${Math.max(2, (b[k] / max) * 100)}%` : 0 }} />
              ))}
            </button>
          ))}
        </div>
        {hover != null ? (
          <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-3 py-2 text-xs shadow-md whitespace-nowrap"
            style={{ left: `${((hover + 0.5) / trend.length) * 100}%` }}>
            <p className="font-medium mb-1">{dayLabel(trend[hover].start, unit)}</p>
            <p className="tabular-nums">{trend[hover].received} received</p>
            <p className="tabular-nums">{trend[hover].taken} taken · {trend[hover].resolved} resolved</p>
          </div>
        ) : null}
        <div className="flex gap-px mt-1.5">
          {trend.map((b, i) => (
            <span key={b.start} className="relative flex-1 h-4">
              {i % step === 0 ? <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] text-muted-foreground">{new Date(b.start).toLocaleDateString([], { day: "numeric", month: "short", timeZone: "Africa/Lusaka" })}</span> : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// Ask about these numbers. The server picks the period, department and area from the question,
// builds the same report as this page (only what this person may see) and the AI answers from it
// alone. Follow-up questions send the last few turns along. See backend/src/lib/analyticsAssistant.js.
const EXAMPLES = [
  "How many cases in Mtendere last month were never taken?",
  "Which officer missed the most alerts this month, and why?",
  "Compare this month with last month.",
];
function Ask() {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState([]);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const send = async (q) => {
    const text = (q ?? question).trim();
    if (text.length < 3 || busy) return;
    const history = turns.filter((x) => !x.error).flatMap((x) => [{ role: "user", content: x.question }, { role: "assistant", content: x.answer }]).slice(-6);
    setBusy(true); setQuestion("");
    try {
      const r = await fn("askAnalytics", { question: text, history });
      setTurns((all) => [...all, { question: text, ...r }]);
    } catch (e) {
      setTurns((all) => [...all, { question: text, error: errText(e) }]);
    } finally { setBusy(false); setTimeout(() => box.current?.focus(), 0); }
  };
  const basedOn = (t) => [t.based_on?.map((b) => b.label).join(" and "), t.department, t.area].filter(Boolean).join(" · ");
  return (
    <Panel title="Ask about these numbers" className="mb-6" action={turns.length ? <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setTurns([])}>Clear</button> : null}>
      {turns.length === 0 ? (
        <div className="mb-4">
          <p className="text-sm text-muted-foreground mb-3">Ask a question in your own words. Answers come only from the numbers you're allowed to see here, and say which period they cover.</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => send(e)} disabled={busy} className="rounded-full border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">{e}</button>)}
          </div>
        </div>
      ) : (
        <ol className="space-y-5 mb-4" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className="space-y-2">
              <p className="text-sm font-medium">{t.question}</p>
              {t.error ? <p className="text-sm text-red-600 dark:text-red-400">{t.error}</p> : (
                <div className="rounded-lg bg-muted/60 px-4 py-3">
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{t.answer}</p>
                  {basedOn(t) ? <p className="text-xs text-muted-foreground mt-2">Based on: {basedOn(t)}</p> : null}
                </div>
              )}
            </li>
          ))}
          {busy ? <li className="text-sm text-muted-foreground">Looking at the numbers…</li> : null}
        </ol>
      )}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Textarea ref={box} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} rows={1} placeholder="For example: how many emergencies were not taken in time this week?"
          className="min-h-10 resize-none" aria-label="Your question"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button type="submit" disabled={busy || question.trim().length < 3}>{busy ? "Asking…" : "Ask"}</Button>
      </form>
      <p className="text-xs text-muted-foreground mt-2">Counts and officer names are sent to the AI service to answer. Survivor details never are. Questions are recorded in the audit log.</p>
    </Panel>
  );
}

// Received, taken, resolved, waiting and speed for one group (area, department, incident type).
function GroupTable({ rows, nameHead, nameOf }) {
  if (!rows.length) return <Empty title="Nothing in this period" />;
  return (
    <Table>
      <TableHeader><TableRow>
        <TableHead>{nameHead}</TableHead><TableHead className="text-right">Received</TableHead><TableHead className="text-right">Taken</TableHead>
        <TableHead className="text-right">Resolved</TableHead><TableHead className="text-right">Waiting</TableHead><TableHead className="text-right">Time to take</TableHead>
      </TableRow></TableHeader>
      <TableBody>{rows.map((r) => (
        <TableRow key={r.id ?? "none"}>
          <TableCell className={r.id ? "font-medium" : "text-muted-foreground"}>{nameOf(r)}</TableCell>
          <TableCell className="text-right tabular-nums">{r.received}</TableCell>
          <TableCell className="text-right tabular-nums whitespace-nowrap">{r.taken}<span className="text-muted-foreground">{pctText(r.taken, r.received)}</span></TableCell>
          <TableCell className="text-right tabular-nums">{r.resolved}</TableCell>
          <TableCell className={`text-right tabular-nums ${r.waiting ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{r.waiting}</TableCell>
          <TableCell className="text-right tabular-nums">{minutes(r.median_minutes_to_take)}</TableCell>
        </TableRow>
      ))}</TableBody>
    </Table>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const superAdmin = isSuperRole(user);
  const [days, setDays] = useState("30");
  const [dept, setDept] = useState("all");
  const [area, setArea] = useState("all");
  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics", days, dept, area],
    queryFn: () => fn("analyticsReport", { days: Number(days), department_id: dept === "all" ? null : dept, area_id: area === "all" ? null : area }),
    keepPreviousData: true,
  });

  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={days} onValueChange={setDays}><SelectTrigger className="w-40" aria-label="Period"><SelectValue /></SelectTrigger>
        <SelectContent>{PERIODS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
      {superAdmin ? (
        <Select value={dept} onValueChange={setDept}><SelectTrigger className="w-52" aria-label="Department"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All departments</SelectItem><SelectItem value="none">Not routed yet</SelectItem>
            {(data?.departments || []).map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
      ) : null}
      <Select value={area} onValueChange={setArea}><SelectTrigger className="w-48" aria-label="Area"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">All areas</SelectItem><SelectItem value="none">Area not known</SelectItem>
          {(data?.areas || []).filter((a) => a.is_active).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select>
    </div>
  );

  if (error) return (<><PageHeader title="Analytics" actions={filters} /><Panel><Empty title="Couldn't load the numbers" hint={errText(error)} /></Panel></>);
  if (isLoading || !data) return (<><PageHeader title="Analytics" actions={filters} /><Loading /></>);

  const t = data.totals;
  const m = data.missed_alerts;
  const officers = data.by_officer.filter((p) => p.holding || p.alerted || p.alerted_off_duty || p.role);
  return (
    <>
      <PageHeader
        title="Analytics"
        description={superAdmin ? "Cases received and worked across all departments. Choose a department or area to narrow it down." : "Cases received and worked in your department, and cases not routed to a department yet."}
        actions={filters}
      />
      {data.truncated ? <p className="mb-4 text-sm text-amber-700 dark:text-amber-400">This period has more cases than can be counted at once, so only the earliest 50,000 are included. Choose a shorter period.</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 mb-6">
        <Stat label="Received" value={num(t.received)} hint={`${num(t.emergencies)} were emergency alerts`} />
        <Stat label="Taken" value={num(t.taken)} hint={t.received ? `${t.taken_pct}% of cases received` : "Taken by someone"} />
        <Stat label="Resolved" value={num(t.resolved)} hint={t.received ? `${t.resolved_pct}% of cases received` : "Resolved or closed"} />
        <Stat label="Waiting" value={t.waiting} tone="alert" hint="Open, and nobody has them" />
        <Stat label="Time to take" value={minutes(t.median_minutes_to_take)} hint={`Median. Resolving takes ${hours(t.median_hours_to_resolve)}`} />
        <Stat label="Missed alerts" value={m.total} tone="alert" hint={m.reasons_waiting ? `${m.reasons_waiting} still need a reason` : `On-duty officers, ${data.claim_minutes || 10}-minute deadline`} />
      </div>

      {data.assistant_available ? <Ask /> : null}

      <Panel title={data.period.unit === "week" ? "Received and taken each week" : "Received and taken each day"} className="mb-6">
        {t.received ? <Trend trend={data.trend} unit={data.period.unit} /> : <Empty title="No cases in this period" />}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2 mb-6">
        <Panel title="By area" flush action={superAdmin ? <Link to="/console/areas" className="text-sm text-primary hover:underline">Manage areas</Link> : null}>
          {data.areas_known === 0 ? (
            <Empty title="No areas have been added yet" hint={superAdmin ? "Add areas such as Mtendere or Kalingalinga under Manage areas. Cases are then counted by where they happened." : "A super admin adds areas such as Mtendere. Cases are then counted by where they happened."} />
          ) : (
            <GroupTable rows={data.by_area} nameHead="Area" nameOf={(r) => (r.id ? `${r.name}${r.district ? `, ${r.district}` : ""}` : "Area not known")} />
          )}
        </Panel>
        <Panel title="By department" flush>
          <GroupTable rows={data.by_department} nameHead="Department" nameOf={(r) => r.name} />
        </Panel>
      </div>

      <Panel title="Officers" flush className="mb-6">
        {officers.length === 0 ? <Empty title="No officers to show" /> : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Officer</TableHead>
              <TableHead className="text-right">Cases held</TableHead><TableHead className="text-right">Resolved</TableHead>
              <TableHead className="text-right">Alerts on duty</TableHead><TableHead className="text-right">Took</TableHead>
              <TableHead className="text-right">Missed</TableHead><TableHead className="text-right">Reason owed</TableHead>
              <TableHead className="text-right">Time to claim</TableHead><TableHead className="text-right">Off-duty backup</TableHead>
            </TableRow></TableHeader>
            <TableBody>{officers.map((p, i) => (
              <TableRow key={p.id || `outside-${i}`}>
                <TableCell><p className={p.id ? "font-medium" : "text-muted-foreground"}>{p.name}</p>{p.role ? <p className="text-xs text-muted-foreground">{roleLabel(p.role)}{p.department && superAdmin ? ` · ${p.department}` : ""}</p> : null}</TableCell>
                <TableCell className="text-right tabular-nums">{p.holding}</TableCell>
                <TableCell className="text-right tabular-nums">{p.resolved}</TableCell>
                <TableCell className="text-right tabular-nums">{p.alerted}</TableCell>
                <TableCell className="text-right tabular-nums">{p.claimed}</TableCell>
                <TableCell className={`text-right tabular-nums ${p.missed ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{p.missed}</TableCell>
                <TableCell className="text-right tabular-nums">{p.reasons_waiting || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{minutes(p.median_minutes_to_claim)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{p.alerted_off_duty || "—"}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
      </Panel>

      <Panel title="By incident type" flush>
        <GroupTable rows={data.by_incident_type} nameHead="Type" nameOf={(r) => TYPE_LABEL[r.id] || r.id} />
      </Panel>
      <p className="mt-6 text-xs text-muted-foreground max-w-3xl">
        Taken means someone acknowledged the case, was assigned it, or claimed the alert. Time to take and time to claim are medians.
        Cases count in the area a staff member chose on the case page; otherwise in the area their location falls in.
      </p>
    </>
  );
}
