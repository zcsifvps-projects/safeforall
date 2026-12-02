import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ent, when } from "./lib";
import { PageHeader, Panel, Empty, Loading } from "./ui";

const label = (a) => String(a || "").replace(/_/g, " ");
const brief = (v) => { if (!v) return ""; try { return Object.entries(typeof v === "string" ? JSON.parse(v) : v).map(([k, x]) => `${k}: ${x ?? "none"}`).join(", "); } catch { return String(v); } };

export default function Audit() {
  const { data = [], isLoading } = useQuery({ queryKey: ["console-audit"], queryFn: () => ent("AuditLog").list("-timestamp", 300), refetchInterval: 30000 });
  const [q, setQ] = useState("");
  const rows = useMemo(() => data.filter((r) => !q.trim() || [r.actor_email, r.action_type, r.entity_type, r.entity_id].some((v) => String(v || "").toLowerCase().includes(q.trim().toLowerCase()))), [data, q]);
  return (
    <>
      <PageHeader title="Audit log" description="A record of every sensitive action. It is written by the server, and nobody can edit or delete it." />
      <Input className="mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by person, action or case" />
      <Panel flush>
        {isLoading ? <Loading /> : rows.length === 0 ? <Empty title="Nothing logged yet" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead className="hidden md:table-cell">Details</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{when(r.timestamp || r.created_date)}</TableCell>
                  <TableCell><p className="text-sm">{r.actor_email || "system"}</p><p className="text-xs text-muted-foreground">{r.actor_role}</p></TableCell>
                  <TableCell><p className="text-sm capitalize">{label(r.action_type)}</p><p className="text-xs text-muted-foreground">{r.entity_type}</p></TableCell>
                  <TableCell className="hidden md:table-cell text-xs text-muted-foreground max-w-md truncate">{brief(r.new_value) || brief(r.previous_value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
