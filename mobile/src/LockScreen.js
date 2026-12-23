import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Lock, Fingerprint, AlertTriangle } from "lucide-react-native";
import { checkPin, biometric } from "./lock";
import { usePanicCountdown } from "./usePanicCountdown";
import { useAuth } from "./auth";
import { toast } from "./toast";
import { sendPanic, panicNotice } from "./panic";
import { askLocationQuietly } from "./location";
import { AuthShell, AuthH, AuthP, DInput, HeroBtn, Text, Err } from "./ui";
import { B } from "./theme";

export default function LockScreen({ onUnlock }) {
  const { user } = useAuth();
  const [notice, setNotice] = useState("");
  const [pin, setPin] = useState(""); const [err, setErr] = useState(""); const [sending, setSending] = useState(false);
  useEffect(() => { biometric().then((ok) => ok && onUnlock()); }, []);
  const submit = async () => { if (await checkPin(pin)) onUnlock(); else { setErr("Wrong PIN"); setPin(""); } };
  // Being locked must never stop someone calling for help.
  const help = async () => {
    setSending(true);
    const outcome = await sendPanic({ owner: user.id, silent: true });
    setSending(false);
    const feedback = panicNotice(outcome);
    setNotice(feedback.text);
    if (outcome.error) toast(feedback.text, { tone: feedback.tone });
  };
  const countdown = usePanicCountdown(help);
  // The countdown starts at once. Location is asked for during it, and the alert is sent either way.
  const start = () => {
    setNotice("");
    countdown.start();
    askLocationQuietly().then((on) => { if (!on) setNotice("Location is off. The alert will still be sent, without where you are."); });
  };
  return (
    <AuthShell title="BEKA is locked" subtitle="Enter your PIN to continue" compact>
      <View style={{ alignItems: "center", marginBottom: 14 }}><View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(232,75,29,0.15)", borderWidth: 2, borderColor: "rgba(232,75,29,0.35)", alignItems: "center", justifyContent: "center" }}><Lock size={28} color={B.accent} /></View></View>
      <Err dark>{err}</Err>
      <DInput value={pin} onChangeText={(v) => { setPin(v.replace(/\D/g, "")); setErr(""); }} keyboardType="number-pad" secure maxLength={8} placeholder="PIN" style={{ textAlign: "center", fontSize: 22, letterSpacing: 6 }} />
      <HeroBtn title="Unlock" onPress={submit} disabled={pin.length < 4} />
      <Text onPress={async () => (await biometric()) && onUnlock()} style={{ textAlign: "center", color: B.accent, fontWeight: "600", fontSize: 14, marginBottom: 28 }}>Use fingerprint / face</Text>
      {notice ? <Text style={{ color: "#fff" }}>{notice}</Text> : null}
      {countdown.seconds !== null ? <>
        <Text style={{ color: "#fff", textAlign: "center", fontSize: 21 }}>Sending your emergency alert in {countdown.seconds}</Text>
        <HeroBtn title="CANCEL" onPress={() => { if (countdown.cancel()) setNotice("Cancelled. No alert was sent."); }} />
      </> : <HeroBtn disabled={sending} title={sending ? "Sending alert..." : "I need help now"} onPress={start} busy={sending} icon={<AlertTriangle size={18} color="#fff" />} />}
    </AuthShell>
  );
}
