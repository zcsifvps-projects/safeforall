import React, { useEffect, useState } from "react";
import { View, Alert } from "react-native";
import { Lock, Fingerprint, AlertTriangle } from "lucide-react-native";
import { checkPin, biometric } from "./lock";
import { sendPanic } from "./panic";
import { AuthShell, AuthH, AuthP, DInput, HeroBtn, Text, Err } from "./ui";
import { B } from "./theme";

export default function LockScreen({ onUnlock }) {
  const [pin, setPin] = useState(""); const [err, setErr] = useState(""); const [sending, setSending] = useState(false);
  useEffect(() => { biometric().then((ok) => ok && onUnlock()); }, []);
  const submit = async () => { if (await checkPin(pin)) onUnlock(); else { setErr("Wrong PIN"); setPin(""); } };
  // Being locked must never stop someone calling for help.
  const help = async () => {
    setSending(true);
    const r = await sendPanic({ silent: true });
    setSending(false);
    Alert.alert(r.ok ? "Alert sent" : "Saved", r.ok ? "Responders have been alerted." : "No signal. It will be sent as soon as you are online.");
  };
  return (
    <AuthShell title="BEKA is locked" subtitle="Enter your PIN to continue" compact>
      <View style={{ alignItems: "center", marginBottom: 14 }}><View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(232,75,29,0.15)", borderWidth: 2, borderColor: "rgba(232,75,29,0.35)", alignItems: "center", justifyContent: "center" }}><Lock size={28} color={B.accent} /></View></View>
      <Err dark>{err}</Err>
      <DInput value={pin} onChangeText={(v) => { setPin(v.replace(/\D/g, "")); setErr(""); }} keyboardType="number-pad" secure maxLength={8} placeholder="PIN" style={{ textAlign: "center", fontSize: 22, letterSpacing: 6 }} />
      <HeroBtn title="Unlock" onPress={submit} disabled={pin.length < 4} />
      <Text onPress={async () => (await biometric()) && onUnlock()} style={{ textAlign: "center", color: B.accent, fontWeight: "600", fontSize: 14, marginBottom: 28 }}>Use fingerprint / face</Text>
      <HeroBtn title="I need help now" onPress={help} busy={sending} icon={<AlertTriangle size={18} color="#fff" />} />
    </AuthShell>
  );
}
