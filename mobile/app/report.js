import React, { useState } from "react";
import { Switch, View, Alert } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../src/auth";
import { api, getToken, getSessionOwner } from "../src/api";
import { currentPosition } from "../src/location";
import { enqueue } from "../src/offlineQueue";
import { Screen, P, Input, Btn, Chips, Err, Group, Row } from "../src/ui";
import { C } from "../src/theme";

const TYPES = ["physical_violence", "sexual_violence", "sexual_harassment", "emotional_abuse", "economic_abuse", "online_abuse", "stalking", "trafficking", "forced_marriage", "other"];
const TYPE_LABELS = { online_abuse: "online abuse (TFGBV)" };

export default function Report() {
  const router = useRouter();
  const { user } = useAuth();
  const [type, setType] = useState("physical_violence"); const [desc, setDesc] = useState(""); const [place, setPlace] = useState("");
  const [anon, setAnon] = useState(false); const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");

  const submit = async () => {
    const owner = user?.id;
    const session = getToken();
    if (!session || !owner || owner !== getSessionOwner()) { setErr("Sign in again to submit a report."); return; }
    setBusy(true); setErr("");
    const pos = share ? await currentPosition(3000) : null;
    const payload = { client_idempotency_key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, incident_type: type, description: desc.trim(), is_anonymous: anon, location_description: place.trim() || null,
      location_lat: pos?.latitude ?? null, location_lng: pos?.longitude ?? null, location_captured_at: pos ? new Date().toISOString() : null };
    try {
      if (getToken() !== session || getSessionOwner() !== owner) throw new Error("Account changed. Open the report again.");
      const r = await api("POST", "/functions/submitReport", payload);
      if (getToken() !== session) return;
      if (!r?.success || !r.case_id) throw new Error("The server did not confirm the report.");
      Alert.alert("Report received", `Your case reference is ${r.case_ref}. The response team has been notified.`, [{ text: "OK", onPress: () => router.replace("/(tabs)/cases") }]);
    } catch (e) {
      if (e.network || e.status >= 500) {
        try {
          await enqueue("submitReport", payload, owner);
          if (getToken() === session) Alert.alert("Saved on your phone", "Your report is waiting to sync. Open BEKA with this account when connected.", [{ text: "OK", onPress: () => router.back() }]);
        } catch { setErr("Could not save this report on the phone. Please try again."); }
      } else setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Report an incident" back>
      <P>Tell us what happened in your own words. You decide what to share.</P>
      <Err>{err}</Err>
      <Chips options={TYPES} labels={TYPE_LABELS} value={type} onChange={setType} />
      <Input label="What happened?" value={desc} onChangeText={setDesc} multiline placeholder="Describe what happened" autoCapitalize="sentences" />
      <Input label="Where? (optional)" value={place} onChangeText={setPlace} autoCapitalize="sentences" />
      <Group>
        <Row title="Hide my identity" sub="Responders see the report but not your name or email." right={<Switch value={anon} onValueChange={setAnon} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />} />
        <Row title="Include my location" sub="Helps responders find you." right={<Switch value={share} onValueChange={setShare} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />} />
      </Group>
      <Btn title="Submit report" onPress={submit} busy={busy} disabled={desc.trim().length < 10} />
    </Screen>
  );
}
