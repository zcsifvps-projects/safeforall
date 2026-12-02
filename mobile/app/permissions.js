import React, { useState } from "react";
import { View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { MapPin, MessageSquareText, ShieldCheck } from "lucide-react-native";
import { markPrimerDone } from "../src/prefs";
import { Screen, Text, Btn } from "../src/ui";
import { C } from "../src/theme";

// Asked once, right after sign-in, so the first real alert already knows where you are.
export default function Permissions() {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  const done = async () => { await markPrimerDone(); router.replace("/(tabs)"); };
  const allow = async () => { setBusy(true); try { await Location.requestForegroundPermissionsAsync(); } catch {} setBusy(false); done(); };
  const Point = ({ Icon, title, body }) => (
    <View style={{ flexDirection: "row", gap: 14, marginBottom: 20 }}>
      <Icon size={24} color={C.primary} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}><Text style={{ fontSize: 17, fontWeight: "600" }}>{title}</Text><Text style={{ color: C.muted, fontSize: 15, lineHeight: 22, marginTop: 2 }}>{body}</Text></View>
    </View>
  );
  return (
    <Screen title="Let help find you" subtitle="One quick permission, so an alert can include where you are.">
      <View style={{ marginTop: 12, marginBottom: 12 }}>
        <Point Icon={MapPin} title="Your location goes with every alert" body="When you hold HELP, responders and your emergency contacts get a map link, so they can reach you quickly." />
        <Point Icon={MessageSquareText} title="During an alert, sharing continues" body="After you send HELP, BEKA keeps sharing your live location with responders, even when your screen is off, until you tap I'm safe. At any other time it does not track you." />
        <Point Icon={ShieldCheck} title="You stay in control" body="You can turn location off in your phone's settings at any time. If it's off, alerts still send, just without a location." />
      </View>
      <Btn title="Allow location" onPress={allow} busy={busy} />
      <Pressable onPress={done} style={{ alignItems: "center", paddingVertical: 14 }}><Text style={{ color: C.muted, fontSize: 16, fontWeight: "600" }}>Not now</Text></Pressable>
    </Screen>
  );
}
