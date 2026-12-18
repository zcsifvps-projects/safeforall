// Asks an officer why they didn't take an emergency alert they missed: they were on duty, were
// alerted, and nobody had taken it when the claim deadline (10 minutes unless set otherwise) passed. Shown when the console
// opens, one alert at a time. "Answer later" hides it until the next visit; the question stays
// until it is answered. See backend/src/routes/accountability.js.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { fn, errText } from "./lib";

const time = (d) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function MissedAlerts() {
  const qc = useQueryClient(); const { toast } = useToast();
  const [later, setLater] = useState(false);
  const [code, setCode] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ["my-missed-alerts"], queryFn: () => fn("myMissedAlerts", {}), refetchInterval: 5 * 60 * 1000 });
  const missed = data?.missed || [];
  const m = missed[0];
  if (!m || later) return null;

  const send = async () => {
    setBusy(true);
    try {
      await fn("explainMissedAlert", { id: m.id, reason_code: code, note: note.trim() || undefined });
      setCode(""); setNote("");
      if (missed.length === 1) toast({ title: "Thank you. Your answer was recorded." });
      await qc.invalidateQueries({ queryKey: ["my-missed-alerts"] });
    } catch (e) { toast({ title: "That didn't work", description: errText(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const needsNote = code === "other";

  return (
    <Dialog open onOpenChange={(o) => !o && setLater(true)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Why didn't you take this emergency?</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-1 text-sm">
              <p>
                You were on duty when emergency <Link to={`/console/cases/${m.case_id}`} className="font-mono font-medium text-foreground underline" onClick={() => setLater(true)}>{m.case_ref}</Link> came
                in at {time(m.alerted_at)}{m.seen_at ? `, and you opened it at ${time(m.seen_at)}` : ""}. Nobody had taken it {data.claim_minutes || 10} minutes later.
              </p>
              <p>{m.claimed_by ? `${m.claimed_by} took it at ${time(m.claimed_at)}.` : "Nobody has taken it yet."}{missed.length > 1 ? ` ${missed.length - 1} more after this one.` : ""}</p>
            </div>
          </DialogDescription>
        </DialogHeader>
        <RadioGroup value={code} onValueChange={setCode} className="gap-2.5 py-1">
          {Object.entries(data.reasons).map(([k, label]) => (
            <div key={k} className="flex items-center gap-3"><RadioGroupItem id={`reason-${k}`} value={k} /><Label htmlFor={`reason-${k}`} className="font-normal">{label}</Label></div>
          ))}
        </RadioGroup>
        <Textarea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={needsNote ? "Say briefly what happened" : "Anything to add (optional)"} />
        <p className="text-xs text-muted-foreground">Your administrators see your answer. Being off duty is never counted as missing an alert.</p>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={() => setLater(true)}>Answer later</Button>
          <Button disabled={!code || (needsNote && note.trim().length < 5) || busy} onClick={send}>Send answer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
