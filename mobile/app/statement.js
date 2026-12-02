import React, { useState } from "react";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import { entity } from "../src/api";
import { View } from "react-native";
import { Screen, Text, H1, P, Label, Input, Btn, Chips, Err } from "../src/ui";
import { C } from "../src/theme";

const PROVINCES = ["Lusaka", "Copperbelt", "Central", "Eastern", "Northern", "Luapula", "Western", "Southern", "North-Western", "Muchinga"];
const STEPS = ["Who", "What", "When", "Where"];
const esc = (t) => String(t || "—").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(/\n/g, "<br/>");

const html = (f) => `<html><body style="font-family:Arial;padding:28px;color:#111">
<h2>Statement of incident</h2><p style="color:#555">Prepared with BEKA to help complete a police statement (ZP Form 32). This is a preparation aid, not an official form.</p>
<h3>Who was involved</h3><p><b>Person(s) responsible:</b><br/>${esc(f.who_perpetrator)}</p><p><b>Witnesses:</b><br/>${esc(f.who_witnesses)}</p>
<h3>What happened</h3><p>${esc(f.what_happened)}</p><p><b>Injuries / effects:</b><br/>${esc(f.what_injuries)}</p>
<h3>When</h3><p><b>Date:</b> ${esc(f.when_date)} &nbsp; <b>Time:</b> ${esc(f.when_time)}</p><p><b>Previous incidents:</b><br/>${esc(f.prior_incidents)}</p>
<h3>Where</h3><p>${esc(f.where_location)}${f.where_province ? `, ${esc(f.where_province)} Province` : ""}</p><p><b>Police reference number:</b> ${esc(f.police_report_number)}</p>
<p style="margin-top:40px;color:#777;font-size:12px">Generated ${new Date().toLocaleString()}</p></body></html>`;

export default function Statement() {
  const router = useRouter();
  const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [f, setF] = useState({ who_perpetrator: "", who_witnesses: "", what_happened: "", what_injuries: "", when_date: "", when_time: "", prior_incidents: "", where_location: "", where_province: "", police_report_number: "" });
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const canNext = [true, f.what_happened.trim().length > 5, f.when_date.trim().length > 0, f.where_location.trim().length > 0][step];

  const finish = async () => {
    setBusy(true); setErr("");
    try {
      await entity("IncidentLog").create({ ...f, where_province: f.where_province || null, status: "finalized" });
      const { uri } = await Print.printToFileAsync({ html: html(f) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: "Save or share your statement" });
      router.back();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Screen title="Statement" back>
      <View style={{ flexDirection: "row", gap: 6, marginBottom: 10 }}>{STEPS.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? C.primary : C.border }} />)}</View>
      <P>Step {step + 1} of 4 — {STEPS[step]}. Saved privately; only you can see it.</P>
      <Err>{err}</Err>
      {step === 0 && (<><Input label="Who was responsible? (optional)" value={f.who_perpetrator} onChangeText={set("who_perpetrator")} multiline autoCapitalize="sentences" />
        <Input label="Any witnesses? (optional)" value={f.who_witnesses} onChangeText={set("who_witnesses")} multiline autoCapitalize="sentences" /></>)}
      {step === 1 && (<><Input label="What happened? *" value={f.what_happened} onChangeText={set("what_happened")} multiline autoCapitalize="sentences" />
        <Input label="Injuries or effects (optional)" value={f.what_injuries} onChangeText={set("what_injuries")} multiline autoCapitalize="sentences" /></>)}
      {step === 2 && (<><Input label="Date of incident * (e.g. 2026-11-20)" value={f.when_date} onChangeText={set("when_date")} />
        <Input label="Approximate time (e.g. 21:30)" value={f.when_time} onChangeText={set("when_time")} />
        <Input label="Has this happened before? (optional)" value={f.prior_incidents} onChangeText={set("prior_incidents")} multiline autoCapitalize="sentences" /></>)}
      {step === 3 && (<><Input label="Where did it happen? *" value={f.where_location} onChangeText={set("where_location")} autoCapitalize="sentences" />
        <Label>Province</Label><Chips options={PROVINCES} value={f.where_province} onChange={set("where_province")} />
        <Input label="Police reference number (optional)" value={f.police_report_number} onChangeText={set("police_report_number")} /></>)}
      {step < 3 ? <Btn title="Next" onPress={() => setStep(step + 1)} disabled={!canNext} /> : <Btn title="Create PDF" onPress={finish} busy={busy} disabled={!canNext} />}
      {step > 0 ? <Btn title="Back" kind="ghost" onPress={() => setStep(step - 1)} /> : null}
    </Screen>
  );
}
