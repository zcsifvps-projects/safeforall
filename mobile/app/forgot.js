import React, { useState } from "react";
import { Pressable } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { api } from "../src/api";
import { AuthShell, AuthH, AuthP, DInput, HeroBtn, Text, Err } from "../src/ui";

export default function Forgot() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(""); const [code, setCode] = useState(""); const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  return (
    <AuthShell title="Reset password" subtitle="We'll help you back in" compact>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 24 }}><ArrowLeft size={16} color="rgba(255,255,255,0.45)" /><Text style={{ color: "rgba(255,255,255,0.45)", fontSize: 14, fontWeight: "500" }}>Back</Text></Pressable>
      {step === 1 ? (<>
        <AuthH>Forgot your password?</AuthH><AuthP>Enter your email and we will send a code.</AuthP>
        <DInput placeholder="you@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" />
        <Err dark>{err}</Err>
        <HeroBtn title="Send code" busy={busy} disabled={!email} onPress={() => run(async () => { await api("POST", "/auth/reset-password/request", { email: email.trim().toLowerCase() }); setStep(2); })} />
      </>) : (<>
        <AuthH>Choose a new password</AuthH><AuthP>Enter the code from your email and choose a new password.</AuthP>
        <DInput label="Code" placeholder="000000" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
        <DInput label="New password (8+ characters)" secure value={pw} onChangeText={setPw} />
        <Err dark>{err}</Err>
        <HeroBtn title="Set new password" busy={busy} disabled={code.length !== 6 || pw.length < 8}
          onPress={() => run(async () => { await api("POST", "/auth/reset-password", { email: email.trim().toLowerCase(), reset_token: code, new_password: pw }); router.replace("/login"); })} />
      </>)}
    </AuthShell>
  );
}
