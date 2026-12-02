import React, { useState } from "react";
import { Switch, View, Alert } from "react-native";
import { useRouter } from "expo-router";
import { api } from "../src/api";
import { currentPosition } from "../src/location";
import { enqueue } from "../src/offlineQueue";
import { Screen, P, Input, Btn, Chips, Err, Group, Row } from "../src/ui";
import { C } from "../src/theme";

const TYPES = ["physical_violence", "sexual_violence", "emotional_abuse", "economic_abuse", "stalking", "trafficking", "forced_marriage", "other"];

export default function Report() {
  const router = useRouter();
  const [type, setType] = useState("physical_violence"); const [desc, setDesc] = useState(""); const [place, setPlace] = useState("");
  const [anon, setAnon] = useState(false); const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");

  const submit = async () => {
    setBusy(true); setErr("");
    const pos = share ? await currentPosition(3000) : null;
    const payload = { incident_type: type, description: desc.trim(), is_anonymous: anon, location_description: place.trim() || null,
      location_lat: pos?.latitude ?? null, location_lng: pos?.longitude ?? null, location_captured_at: pos ? new Date().toISOString() : null };
    try {
      const r = await api("POST", "/functions/submitReport", payload);
      Alert.alert("Report received", `Your case reference is ${r.case_ref}. The response team has been notified.`, [{ text: "OK", onPress: () => router.replace("/(tabs)/cases") }]);
    } catch (e) {
      if (e.network) { await enqueue("submitReport", payload); Alert.alert("Saved on your phone", "No signal. Your report will be sent automatically when you are back online.", [{ text: "OK", onPress: () => router.back() }]); }
      else setErr(e.message);
    }
    setBusy(false);
  };

  return (
    <Screen title="Report an incident" back>
      <P>Tell us what happened in your own words. You decide what to share.</P>
      <Err>{err}</Err>
      <Chips options={TYPES} value={type} onChange={setType} />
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
