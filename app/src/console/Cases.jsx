import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/AuthContext";
import { ent, ago, STATUS, RISK, OPEN, TYPE_LABEL, isSuperRole } from "./lib";
import { PageHeader, Panel, StatusDot, RiskDot, Empty, Loading } from "./ui";

const ALL = "all";
const Pick = ({ value, onChange, label, children }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className="w-[11.5rem]" aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
    <SelectContent><SelectItem value={ALL}>{label}: all</SelectItem>{children}</SelectContent>
  </Select>
);

export default function Cases() {
  const { user } = useAuth(); const navigate = useNavigate();
  const [q, setQ] = useState(""); const [status, setStatus] = useState("open"); const [risk, setRisk] = useState(ALL); const [owner, setOwner] = useState(ALL); const [dept, setDept] = useState(ALL);
  const { data: cases = [], isLoading } = useQuery({ queryKey: ["console-cases"], queryFn: () => ent("Case").list("-created_date", 300), refetchInterval: 20000 });
  const { data: depts = [] } = useQuery({ queryKey: ["departments"], queryFn: () => ent("Department").list("name", 100) });
  const dname = (id) => depts.find((d) => d.id === id)?.name || "—";

  const rows = useMemo(() => cases.filter((c) => {
    if (status === "open" ? !OPEN.includes(c.status) : status !== ALL && c.status !== status) return false;
    if (risk !== ALL && c.risk_level !== risk) return false;
    if (dept !== ALL && c.department_id !== dept) return false;
    if (owner === "mine" && c.assigned_responder !== user?.email) return false;
    if (owner === "none" && c.assigned_responder) return false;
    const s = q.trim().toLowerCase();
    return !s || [c.case_id, c.description, c.assigned_responder_name, c.location_description].some((v) => String(v || "").toLowerCase().includes(s));
  }), [cases, q, status, risk, owner, dept, user]);

  return (
    <>
      <PageHeader title="Cases" description="Search and filter every case you have access to." />
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search case number or details" className="pl-9" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[11.5rem]" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Status: open</SelectItem><SelectItem value={ALL}>Status: all</SelectItem>
            {Object.entries(STATUS).map(([k, [l]]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Pick value={risk} onChange={setRisk} label="Risk">{Object.entries(RISK).map(([k, [l]]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</Pick>
        <Select value={owner} onValueChange={setOwner}>
          <SelectTrigger className="w-[11.5rem]" aria-label="Owner"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>Owner: anyone</SelectItem><SelectItem value="mine">Assigned to me</SelectItem><SelectItem value="none">Not assigned</SelectItem></SelectContent>
        </Select>
        {isSuperRole(user) ? <Pick value={dept} onChange={setDept} label="Department">{depts.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</Pick> : null}
      </div>

      <Panel flush>
        {isLoading ? <Loading /> : rows.length === 0 ? <Empty title="No cases match" hint="Try clearing a filter." /> : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Case</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Risk</TableHead>
              <TableHead className="hidden lg:table-cell">Department</TableHead><TableHead className="hidden md:table-cell">Assigned to</TableHead><TableHead className="text-right">Opened</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.slice(0, 200).map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/console/cases/${c.id}`)}>
                  <TableCell className="font-mono text-sm"><Link to={`/console/cases/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{c.case_id}</Link></TableCell>
                  <TableCell>{TYPE_LABEL[c.incident_type] || c.incident_type}</TableCell>
                  <TableCell><StatusDot status={c.status} /></TableCell>
                  <TableCell><RiskDot level={c.risk_level} /></TableCell>
                  <TableCell className="hidden lg:table-cell text-muted-foreground">{dname(c.department_id)}</TableCell>
                  <TableCell className="hidden md:table-cell">{c.assigned_responder_name || <span className="text-muted-foreground">Nobody</span>}</TableCell>
                  <TableCell className="text-right text-muted-foreground whitespace-nowrap">{ago(c.created_date)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground mt-3">{rows.length} {rows.length === 1 ? "case" : "cases"}{rows.length > 200 ? " (showing the newest 200)" : ""}</p>
    </>
  );
}
