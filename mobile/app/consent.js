import React, { useState } from "react";
import { View, ScrollView, Pressable } from "react-native";
import { ShieldCheck, X, Check, ShieldOff } from "lucide-react-native";
import { useAuth } from "../src/auth";
import { Text, Err } from "../src/ui";
import { C } from "../src/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Same Terms & Privacy gate as the PWA: read, then Accept or Decline.
const SECTIONS = [
  ["What BEKA does", "BEKA lets you send an emergency alert, report a gender-based violence incident, save evidence privately, and find support services in Zambia."],
  ["Not a replacement for emergency services", "BEKA helps you reach responders and your trusted contacts, but delivery depends on your phone signal and on the SMS provider. In immediate danger, also call 991."],
  ["Your data", "We collect your email, phone number, your location when you send an alert or report, and any reports or photos you choose to save. This is sensitive information. It is shared only with authorised responders for your cases and with the contacts you choose."],
  ["Your consent", "By tapping Accept, you agree to the Terms and Privacy Policy and consent to us processing the data needed to provide emergency response services, including your location when you ask for help. You can delete your account and data at any time in Settings."],
];

export default function Consent() {
  const { acceptTerms, logout } = useAuth(); const ins = useSafeAreaInsets();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [declined, setDeclined] = useState(false);
  const accept = async () => { setBusy(true); try { await acceptTerms(); } catch (e) { setErr(e.message); } setBusy(false); };

  if (declined) return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", padding: 28 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(239,67,67,0.12)", alignItems: "center", justifyContent: "center", marginBottom: 18 }}><ShieldOff size={34} color={C.dangerText} /></View>
      <Text style={{ fontSize: 22, fontWeight: "700", marginBottom: 8 }}>Access Restricted</Text>
      <Text style={{ color: C.muted, textAlign: "center", fontSize: 14, lineHeight: 21, maxWidth: 320, marginBottom: 24 }}>You need to accept the Terms and Privacy Policy to use BEKA. You can review them again or sign out.</Text>
      <Pressable onPress={() => setDeclined(false)} style={{ height: 48, borderRadius: 12, backgroundColor: C.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, marginBottom: 12 }}><Text style={{ color: "#fff", fontWeight: "600" }}>Review Terms</Text></Pressable>
      <Text onPress={logout} style={{ color: C.muted, fontSize: 14 }}>Sign out</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: "rgba(225,85,25,0.12)", alignItems: "center", justifyContent: "center" }}><ShieldCheck size={22} color={C.primary} /></View>
        <View><Text style={{ fontSize: 18, fontWeight: "700" }}>Terms & Privacy</Text><Text style={{ color: C.muted, fontSize: 12 }}>Please read before continuing</Text></View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {SECTIONS.map(([h, p]) => (<View key={h} style={{ marginBottom: 18 }}><Text style={{ fontWeight: "600", fontSize: 15, marginBottom: 4 }}>{h}</Text><Text style={{ color: C.muted, fontSize: 14, lineHeight: 21 }}>{p}</Text></View>))}
        <Err>{err}</Err>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 12, padding: 16, paddingBottom: 16 + ins.bottom, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.card }}>
        <Pressable onPress={() => setDeclined(true)} style={{ flex: 1, height: 50, borderRadius: 12, borderWidth: 1, borderColor: C.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}><X size={18} color={C.text} /><Text style={{ fontWeight: "600" }}>Decline</Text></Pressable>
        <Pressable onPress={accept} disabled={busy} style={{ flex: 1, height: 50, borderRadius: 12, backgroundColor: C.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: busy ? 0.6 : 1 }}><Check size={18} color="#fff" /><Text style={{ color: "#fff", fontWeight: "600" }}>Accept</Text></Pressable>
      </View>
    </View>
  );
}
