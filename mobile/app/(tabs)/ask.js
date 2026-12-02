import React, { useContext, useRef, useState } from "react";
import { View, TextInput, Pressable, ScrollView, Linking } from "react-native";
import { useRouter } from "expo-router";
import { ArrowUp, AlertTriangle, Phone, ChevronRight } from "lucide-react-native";
import { api } from "../../src/api";
import { Screen, Text, Btn, TabInset } from "../../src/ui";
import { C } from "../../src/theme";

// Phrased the way a person would say them. Tapping one just starts the conversation.
const STARTERS = [
  "I'm not sure if what's happening is abuse",
  "I want to understand my options",
  "Help me make a plan to stay safe",
  "I'm worried about someone else",
  "What happens if I report?",
];
const LINES = { "933": "Lifeline (GBV)", "116": "Childline", "991": "Police" };
const linesIn = (t) => Object.keys(LINES).filter((n) => new RegExp(`\\b${n}\\b`).test(t));

// The conversation lives only in memory on this screen. Nothing is saved on the phone or the server.
export default function Talk() {
  const router = useRouter(); const tab = useContext(TabInset);
  const [messages, setMessages] = useState([]); const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const [emergency, setEmergency] = useState(false); const [down, setDown] = useState(false);
  const scroll = useRef(null);

  const send = async (content) => {
    const msg = (content ?? text).trim(); if (!msg || busy) return;
    const next = [...messages, { role: "user", content: msg }];
    setMessages(next); setText(""); setBusy(true); setDown(false);
    try {
      const r = await api("POST", "/functions/aiChat", { messages: next }, { timeout: 30000 });
      setMessages([...next, { role: "assistant", content: r.reply }]);
      if (r.emergency) setEmergency(true);
    } catch { setDown(true); if (/kill|danger|here now|suicid|die|hurt me/i.test(msg)) setEmergency(true); }
    setBusy(false);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
  };
  const call = (n) => Linking.openURL(`tel:${n}`);

  return (
    <Screen title="Talk to BEKA" scroll={false} pad={false}>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {emergency && (
          <View style={{ padding: 18, borderRadius: 20, backgroundColor: "rgba(239,68,68,0.12)", marginBottom: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}><AlertTriangle size={20} color={C.dangerText} /><Text style={{ color: C.dangerText, fontWeight: "700", fontSize: 17 }}>If you are in danger now</Text></View>
            <Text style={{ fontSize: 16, lineHeight: 23, marginBottom: 14 }}>Go to Home and press and hold the orange HELP button. It sends your location to responders and your emergency contacts. You can also call 991.</Text>
            <Btn title="Go to HELP" onPress={() => router.navigate("/(tabs)")} style={{ marginBottom: 8 }} />
            <Btn title="Call 991" kind="soft" icon={<Phone size={20} color={C.text} />} onPress={() => call("991")} style={{ marginBottom: 0 }} />
          </View>
        )}

        {messages.length === 0 && (<>
          <Text style={{ fontSize: 22, fontWeight: "600", lineHeight: 30, letterSpacing: -0.3, marginTop: 4 }}>You can say as much or as little as you like.</Text>
          <Text style={{ color: C.muted, fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 22 }}>I'm BEKA's automated guide, not a person. What you write here isn't saved, and you're always the one who decides what happens next.</Text>
          <View style={{ backgroundColor: C.card, borderRadius: 20, overflow: "hidden" }}>
            {STARTERS.map((s, i) => (
              <Pressable key={s} onPress={() => send(s)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingVertical: 16, paddingHorizontal: 18, borderTopWidth: i ? 0.5 : 0, borderTopColor: C.border, backgroundColor: pressed ? C.mutedBg : "transparent" })}>
                <Text style={{ flex: 1, fontSize: 17, lineHeight: 23 }}>{s}</Text><ChevronRight size={20} color={C.muted} />
              </Pressable>
            ))}
          </View>
        </>)}

        {messages.map((m, i) => (
          <View key={i} style={{ alignSelf: m.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%", marginTop: 12 }}>
            <View style={{ backgroundColor: m.role === "user" ? C.primary : C.card, borderRadius: 22, borderBottomRightRadius: m.role === "user" ? 6 : 22, borderBottomLeftRadius: m.role === "user" ? 22 : 6, paddingVertical: 13, paddingHorizontal: 17 }}>
              <Text style={{ color: m.role === "user" ? "#fff" : C.text, lineHeight: 24, fontSize: 17 }}>{m.content}</Text>
            </View>
            {m.role === "assistant" && linesIn(m.content).length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {linesIn(m.content).map((n) => (
                  <Pressable key={n} onPress={() => call(n)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: C.mutedBg, opacity: pressed ? 0.6 : 1 })}>
                    <Phone size={16} color={C.primary} /><Text style={{ fontSize: 15, fontWeight: "600" }}>Call {n} · {LINES[n]}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {busy && <Text style={{ color: C.muted, fontSize: 15, marginTop: 14 }}>Taking a moment…</Text>}
        {down && (
          <View style={{ backgroundColor: C.card, borderRadius: 20, padding: 18, marginTop: 14 }}>
            <Text style={{ fontWeight: "700", fontSize: 17, marginBottom: 4 }}>I can't reach my guide right now</Text>
            <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22, marginBottom: 14 }}>You don't have to wait. A counsellor is free to call, any time.</Text>
            <Btn title="Call Lifeline 933 (free)" icon={<Phone size={20} color="#fff" />} onPress={() => call("933")} />
            <Btn title="See services near you" kind="soft" onPress={() => router.navigate("/(tabs)/resources")} style={{ marginBottom: 0 }} />
          </View>
        )}
      </ScrollView>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: tab + 2 }}>
        <TextInput value={text} onChangeText={setText} onSubmitEditing={() => send()} returnKeyType="send" maxLength={1500} placeholder="Write here" placeholderTextColor={C.muted} selectionColor={C.primary}
          style={{ flex: 1, height: 52, borderRadius: 26, backgroundColor: C.card, color: C.text, paddingHorizontal: 22, fontSize: 17 }} />
        <Pressable onPress={() => send()} disabled={!text.trim() || busy} accessibilityLabel="Send" style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, backgroundColor: C.primary, alignItems: "center", justifyContent: "center", opacity: text.trim() && !busy ? 1 : 0.4, transform: [{ scale: pressed ? 0.94 : 1 }] })}><ArrowUp size={24} color="#fff" strokeWidth={2.4} /></Pressable>
      </View>
    </Screen>
  );
}
