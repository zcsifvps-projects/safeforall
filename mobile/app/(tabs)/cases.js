import React, { useCallback, useState } from "react";
import { View, Pressable } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Clock, MapPin, FolderOpen, Plus } from "lucide-react-native";
import { entity } from "../../src/api";
import { Screen, Text, Btn, Card, StatusBadge, RiskBadge, EmptyState, timeAgo } from "../../src/ui";
import { C } from "../../src/theme";

const LABEL = { physical_violence: "Physical Violence", sexual_violence: "Sexual Violence", sexual_harassment: "Sexual Harassment", online_abuse: "Online Abuse (TFGBV)", emotional_abuse: "Emotional Abuse", economic_abuse: "Economic Abuse", stalking: "Stalking", trafficking: "Trafficking", forced_marriage: "Forced Marriage", other: "Other" };

export default function Cases() {
  const router = useRouter(); const [rows, setRows] = useState([]); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setRows(await entity("Case").list("-created_date", 50)); } catch {} setBusy(false); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <Screen title="My cases" back onRefresh={load} refreshing={busy}>
      <Btn title="Report an incident" onPress={() => router.push("/report")} icon={<Plus size={18} color="#fff" />} />
      {rows.length === 0 && !busy ? <EmptyState icon={FolderOpen} title="No cases yet" description="When you report an incident or send an alert, it appears here." /> : null}
      {rows.map((c) => (
        <Pressable key={c.id} onPress={() => router.push(`/case/${c.id}`)} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <Card style={{ padding: 16 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Text style={{ fontSize: 12, color: C.muted, fontFamily: "monospace" }}>{c.case_id || "Case"}</Text>
              <StatusBadge status={c.status} />
              {c.risk_level ? <RiskBadge level={c.risk_level} /> : null}
            </View>
            <Text style={{ fontSize: 14, fontWeight: "600", marginTop: 10 }}>{LABEL[c.incident_type] || String(c.incident_type || "Alert").replace(/_/g, " ")}</Text>
            <Text numberOfLines={2} style={{ fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 17 }}>{c.description}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginTop: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Clock size={12} color={C.muted} /><Text style={{ fontSize: 12, color: C.muted }}>{timeAgo(c.created_date)}</Text></View>
              {c.location_description ? <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}><MapPin size={12} color={C.muted} /><Text numberOfLines={1} style={{ fontSize: 12, color: C.muted }}>{c.location_description}</Text></View> : null}
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
