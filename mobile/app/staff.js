import React, { useCallback, useEffect, useState } from "react";
import { Linking, Alert, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { api, entity } from "../src/api";
import { useAuth } from "../src/auth";
import { Screen, Text, H1, P, Card, Btn, Chips, StatusBadge, RiskBadge } from "../src/ui";
import { C } from "../src/theme";

// Responder / admin view: live panic alerts and the case queue.
export default function Staff() {
  const { user, logout } = useAuth(); const router = useRouter();
  const [tab, setTab] = useState("alerts");
  const [alerts, setAlerts] = useState([]); const [cases, setCases] = useState([]); const [byId, setById] = useState({});

  const load = useCallback(async () => {
    try {
      const a = await entity("PanicAlert").filter({ status: { $in: ["triggered", "acknowledged"] } }, "-created_date", 30);
      setAlerts(a);
      const open = await entity("Case").filter({ status: { $in: ["received", "dispatched", "acknowledged", "assigned", "in_progress", "escalated"] } }, "-created_date", 60);
      setCases(open); setById(Object.fromEntries(open.map((c) => [c.id, c])));
    } catch {}
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const ack = async (a) => { try { await api("POST", "/functions/acknowledgeAlert", { alert_id: a.id }); load(); } catch (e) { Alert.alert("Could not acknowledge", e.message); } };
  const mine = (c) => c.assigned_responder === user?.email;

  return (
    <Screen title={user?.role === "super_admin" ? "Super admin" : user?.role === "admin" ? "Admin" : "Responder"} subtitle="Live dashboard">
      <P>{user?.email}. Full administration (users, analytics, audit) is in the web console.</P>
      <Chips options={["alerts", "cases"]} value={tab} onChange={setTab} labels={{ alerts: `Alerts (${alerts.filter((a) => a.status === "triggered").length})`, cases: `Open cases (${cases.length})` }} />

      {tab === "alerts" && (<>
        {alerts.length === 0 ? <P>No active alerts.</P> : null}
        {alerts.map((a) => {
          const c = byId[a.linked_case_id]; const lat = c?.location_lat ?? a.location_lat; const lng = c?.location_lng ?? a.location_lng;
          return (
            <Card key={a.id} style={{ borderColor: a.status === "triggered" ? C.primary : C.border }}>
              <Text style={{ color: C.text, fontWeight: "800" }}>{a.status === "triggered" ? "NEW ALERT" : "Acknowledged"} · {c?.case_id || ""}</Text>
              <Text style={{ color: C.muted, marginVertical: 4 }}>{new Date(a.created_date).toLocaleTimeString()}{a.responder_name ? ` · ${a.responder_name}` : ""}</Text>
              {lat != null ? <Btn title="Open location in Maps" kind="ghost" onPress={() => Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`)} /> : <P>No location available.</P>}
              {a.status === "triggered" ? <Btn title="Acknowledge" onPress={() => ack(a)} /> : null}
              {a.linked_case_id ? <Btn title="Open case" kind="ghost" onPress={() => router.push(`/staff-case/${a.linked_case_id}`)} /> : null}
            </Card>
          );
        })}
      </>)}

      {tab === "cases" && (<>
        {cases.length === 0 ? <P>No open cases.</P> : null}
        {cases.map((c) => (
          <Pressable key={c.id} onPress={() => router.push(`/staff-case/${c.id}`)}>
            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: C.text, fontWeight: "700" }}>{c.case_id}</Text>
                {c.risk_level ? <RiskBadge level={c.risk_level} /> : null}
              </View>
              <Text style={{ color: C.muted, marginTop: 2 }}>{String(c.status).replace(/_/g, " ")}{mine(c) ? " · assigned to you" : c.assigned_responder ? "" : " · unassigned"}</Text>
              <Text style={{ color: C.muted, marginTop: 4 }} numberOfLines={2}>{c.description}</Text>
            </Card>
          </Pressable>
        ))}
      </>)}
      <Btn title="Sign out" kind="ghost" onPress={logout} />
    </Screen>
  );
}
