import { useState } from "react";
import { Sparkles, Copy } from "lucide-react";
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";

const List = ({ title, items }) => items?.length ? (
  <div className="mt-2"><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{title}</div>
    <ul className="list-disc pl-5 text-sm space-y-0.5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
) : null;

/** Staff-only helper: summarise a case, draft a reply, or suggest a risk level. Suggestions only; staff decide. */
export default function CaseAiAssist({ caseData, onSaved }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState("");
  const [out, setOut] = useState(null);

  const run = async (mode) => {
    setBusy(mode); setOut(null);
    try { const { data } = await apiClient.functions.invoke("aiCaseAssist", { case_id: caseData.id, mode, save: mode === "summary" }); setOut(data); if (mode === "summary") onSaved?.(); }
    catch (e) { toast({ title: "AI helper unavailable", description: e.message, variant: "destructive" }); }
    setBusy("");
  };

  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold flex items-center gap-1"><Sparkles className="w-4 h-4 text-primary" /> AI helper</span>
        <div className="ml-auto flex gap-2">
          {[["summary", "Summarise"], ["reply", "Draft reply"], ["triage", "Check risk"]].map(([m, l]) => (
            <Button key={m} size="sm" variant="outline" disabled={!!busy} onClick={() => run(m)}>{busy === m ? "Working…" : l}</Button>
          ))}
        </div>
      </div>
      {out?.mode === "summary" && (<div className="mt-3"><p className="text-sm">{out.summary}</p><List title="Key risks" items={out.key_risks} /><List title="Still to find out" items={out.missing_info} /><List title="Suggested next steps" items={out.next_steps} /></div>)}
      {out?.mode === "reply" && (<div className="mt-3"><p className="text-sm whitespace-pre-wrap border border-border rounded-lg p-3">{out.draft}</p>
        <Button size="sm" variant="outline" className="mt-2" onClick={() => { navigator.clipboard?.writeText(out.draft); toast({ title: "Copied — edit before sending" }); }}><Copy className="w-4 h-4 mr-1" /> Copy</Button></div>)}
      {out?.mode === "triage" && (<div className="mt-3"><p className="text-sm">Suggested risk: <b className="uppercase">{out.risk_level}</b> (current: {caseData.risk_level})</p><List title="Why" items={out.reasons} /><List title="Next steps" items={out.next_steps} /></div>)}
      <p className="text-[11px] text-muted-foreground mt-2">Suggestions only — check before acting. Names and contact details are never sent to the AI.</p>
    </div>
  );
}
