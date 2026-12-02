import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, entity } from "../../src/api";
import { Screen, Text, H1, P, Card, Input, Btn, Err, StatusBadge, RiskBadge, timeAgo } from "../../src/ui";
import { C } from "../../src/theme";

export default function CaseScreen() {
  const { id } = useLocalSearchParams();
  const [c, setC] = useState(null); const [msgs, setMsgs] = useState([]); const [text, setText] = useState(""); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try { setC(await api("GET", `/entities/Case/${id}`)); setMsgs(await entity("Message").filter({ case_id: id }, "created_date", 100)); } catch (e) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const send = async () => { try { await entity("Message").create({ case_id: id, message: text.trim(), channel: "chat" }); setText(""); load(); } catch (e) { setErr(e.message); } };
  return (
    <Screen title={c?.case_id || "Case"} back>
      <Err>{err}</Err>
      {c && <Card><View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}><StatusBadge status={c.status} />{c.risk_level ? <RiskBadge level={c.risk_level} /> : null}</View>
        <P style={{ marginTop: 10, marginBottom: 0 }}>{c.description}</P></Card>}
      <H1 style={{ fontSize: 18, marginTop: 8 }}>Messages with your response team</H1>
      <P>Only you and the people handling this case can see these. They reply here, so check back after you write.</P>
      {msgs.length === 0 ? <P style={{ fontStyle: "italic" }}>Nothing yet. You can write to them below.</P> : null}
      {msgs.map((m) => (
        <View key={m.id} style={{ alignSelf: m.sender_role === "survivor" ? "flex-end" : "flex-start", maxWidth: "85%", marginBottom: 8 }}>
          <Card style={{ marginBottom: 0, backgroundColor: m.sender_role === "survivor" ? C.primary : C.card, borderColor: m.sender_role === "survivor" ? C.primary : C.border }}>
            <Text style={{ color: m.sender_role === "survivor" ? "rgba(255,255,255,0.75)" : C.muted, fontSize: 11 }}>{m.sender_role === "survivor" ? "You" : m.sender_name || "Response team"} · {timeAgo(m.created_date)}</Text>
            <Text style={{ color: m.sender_role === "survivor" ? "#fff" : C.text, marginTop: 2 }}>{m.message}</Text>
          </Card>
        </View>
      ))}
      <Input placeholder="Write to the response team" value={text} onChangeText={setText} multiline />
      <Btn title="Send" onPress={send} disabled={!text.trim()} />
    </Screen>
  );
}
