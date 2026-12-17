import CasePhoto from "../../src/CasePhoto";
import RouteMap from "../../src/RouteMap";
import { currentPosition } from "../../src/location";
import React, { useCallback, useEffect, useState } from "react";
import { View, Linking, Alert } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, entity } from "../../src/api";
import { useAuth } from "../../src/auth";
import { Screen, Text, H1, P, Card, Input, Btn, Err, StatusBadge, RiskBadge } from "../../src/ui";
import { C } from "../../src/theme";

// The way to the survivor: from where the officer is now (if location is allowed), otherwise
// from their station. "Navigate" opens Google Maps with turn-by-turn directions.
function RouteCard({ caseId }) {
  const [r, setR] = useState(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const pos = await currentPosition(6000);
      try {
        const data = await api("POST", "/functions/caseRoute", { case_id: caseId, from_lat: pos?.latitude, from_lng: pos?.longitude });
        if (live) setR(data);
      } catch { /* the rest of the case still works */ }
    };
    load(); const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, [caseId]);
  if (!r?.destination) return r?.sent_to ? <Card><Text style={{ color: C.muted }}>Sent first to {r.sent_to.name}.</Text></Card> : null;
  const summary = r.driving_minutes != null ? `${r.driving_minutes} min drive · ${r.driving_km} km` : r.straight_km != null ? `${r.straight_km} km in a straight line` : "Route to the survivor";
  return (
    <Card>
      <Text style={{ fontSize: 18, fontWeight: "700" }}>{summary}</Text>
      {r.origin ? <Text style={{ color: C.muted, marginBottom: 10 }}>From {r.origin.label}</Text> : <View style={{ height: 10 }} />}
      <RouteMap embedKey={r.embed_key} to={r.destination} from={r.origin} />
      <Btn title="Navigate in Google Maps" onPress={() => Linking.openURL(r.navigate_url)} />
      {r.sent_to ? <Text style={{ color: C.muted, fontSize: 12 }}>Sent first to {r.sent_to.name} ({r.sent_to.distance_km} km away).</Text> : null}
    </Card>
  );
}

const NEXT = { received: ["acknowledged"], dispatched: ["acknowledged"], escalated: ["acknowledged"], assigned: ["in_progress"], acknowledged: ["in_progress"], in_progress: ["resolved"] };

export default function StaffCase() {
  const { id } = useLocalSearchParams(); const { user } = useAuth();
  const [c, setC] = useState(null); const [msgs, setMsgs] = useState([]); const [text, setText] = useState(""); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try { setC(await api("GET", `/entities/Case/${id}`)); setMsgs((await entity("Message").filter({ case_id: id }, "-created_date", 100)).reverse()); } catch (e) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  // Opening the case counts as having seen the alert (accountability for emergencies).
  useEffect(() => { api("POST", "/functions/markAlertSeen", { case_id: id }).catch(() => {}); }, [id]);

  const setStatus = async (status) => { try { await api("POST", "/functions/updateCaseStatus", { case_id: id, status }); load(); } catch (e) { Alert.alert("Could not update", e.message); } };
  const takeIt = async () => { try { await entity("Case").update(id, { assigned_responder: user.email, assigned_responder_name: user.full_name || user.email }); load(); } catch (e) { Alert.alert("Could not assign", e.message); } };
  const send = async () => { try { await entity("Message").create({ case_id: id, message: text.trim(), channel: "chat" }); setText(""); load(); } catch (e) { setErr(e.message); } };

  const [ai, setAi] = useState(null); const [aiBusy, setAiBusy] = useState("");
  const runAi = async (mode) => {
    setAiBusy(mode); setAi(null);
    try {
      const r = await api("POST", "/functions/aiCaseAssist", { case_id: id, mode, save: mode === "summary" }, { timeout: 40000 });
      if (mode === "reply") setText(r.draft || ""); else setAi(r);
    } catch (e) { Alert.alert("AI helper unavailable", e.message); }
    setAiBusy("");
  };
  const mine = c?.assigned_responder === user?.email;
  return (
    <Screen title={c?.case_id || "Case"} back>
      <Err>{err}</Err>
      {c && (<>
        <Card>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}><StatusBadge status={c.status} />{c.risk_level ? <RiskBadge level={c.risk_level} /> : null}</View>
          <Text style={{ color: C.muted, marginTop: 4 }}>{c.incident_type?.replace(/_/g, " ")}{c.is_anonymous ? " · anonymous" : ""}</Text>
          <P style={{ marginTop: 8 }}>{c.description}</P>
          {c.survivor_contact ? <Btn title={`Call ${c.survivor_contact}`} kind="ghost" onPress={() => Linking.openURL(`tel:${c.survivor_contact}`)} /> : null}
        </Card>
        <RouteCard caseId={id} />
        {!c.assigned_responder ? <Btn title="Take this case" onPress={takeIt} /> : <P>Assigned to {mine ? "you" : c.assigned_responder_name || c.assigned_responder}.</P>}
        {(NEXT[c.status] || []).map((s) => <Btn key={s} title={`Mark ${s.replace(/_/g, " ")}`} onPress={() => setStatus(s)} disabled={!mine && user?.role !== "admin"} />)}
        <Card>
          <Text style={{ color: C.text, fontWeight: "700", marginBottom: 8 }}>AI helper</Text>
          <Btn title={aiBusy === "summary" ? "Working…" : "Summarise case"} kind="ghost" onPress={() => runAi("summary")} disabled={!!aiBusy} />
          <Btn title={aiBusy === "triage" ? "Working…" : "Check risk"} kind="ghost" onPress={() => runAi("triage")} disabled={!!aiBusy} />
          <Btn title={aiBusy === "reply" ? "Working…" : "Draft a reply (fills the box below)"} kind="ghost" onPress={() => runAi("reply")} disabled={!!aiBusy} />
          {ai?.summary ? <P>{ai.summary}{(ai.next_steps || []).length ? `\n\nNext: ${ai.next_steps.join("; ")}` : ""}</P> : null}
          {ai?.risk_level ? <P>Suggested risk: {String(ai.risk_level).toUpperCase()}. {(ai.reasons || []).join("; ")}</P> : null}
          <Text style={{ color: C.muted, fontSize: 11 }}>Suggestions only. Names and contacts are never sent to the AI.</Text>
        </Card>
        <H1 style={{ fontSize: 18, marginTop: 8 }}>Messages</H1>
        {msgs.map((m) => (
          <Card key={m.id} style={{ backgroundColor: m.sender_role === "survivor" ? "rgba(225,85,25,0.1)" : C.card }}>
            <Text style={{ color: C.muted, fontSize: 11 }}>{m.sender_role === "survivor" ? "Survivor" : m.sender_name || "Staff"}</Text>
            <Text style={{ color: C.text }}>{m.message}</Text>
            {m.photo_url && <CasePhoto file={m.photo_url} />}
          </Card>
        ))}
        <Input placeholder="Write a message to the survivor" value={text} onChangeText={setText} multiline />
        <Btn title="Send" onPress={send} disabled={!text.trim()} />
      </>)}
    </Screen>
  );
}
