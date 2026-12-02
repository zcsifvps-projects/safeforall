import React, { useContext, useEffect, useRef, useState } from "react";
import { View, Pressable, Animated, Easing, Switch, Alert, ActivityIndicator, AccessibilityInfo, ScrollView } from "react-native";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useAudioRecorder, RecordingPresets, AudioModule, setAudioModeAsync } from "expo-audio";
import Svg, { Defs, RadialGradient, Stop, Circle } from "react-native-svg";
import { X, FileText, FolderOpen } from "lucide-react-native";
import { api, entity } from "../../src/api";
import { stopTracking, getActiveCase } from "../../src/location";
import { sendPanic } from "../../src/panic";
import { Screen, Text, Btn, TabInset } from "../../src/ui";
import { C, E } from "../../src/theme";
import { toast } from "../../src/toast";
import { useScreenshotGuard, getCancelWindow } from "../../src/prefs";

const HOLD_MS = 2500;
const CLIP_MS = 20000;
const SIZE = 208;
const TAGLINES = [
  { text: "Tapali ukwikalafye.", lang: "Bemba" }, { text: "Simuli nokha.", lang: "Nyanja" }, { text: "Tamuli yeka yeka.", lang: "Tonga" },
  { text: "Ha mu inzi mwanaa.", lang: "Lozi" }, { text: "Tamwena bene.", lang: "Kaonde" },
];

// Soft orange glow around HELP. Android ignores coloured shadows, so the glow is drawn as rings.
// One ring slowly breathes; it stays still when the phone's Reduce Motion setting is on.
function Breathe() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.ease), useNativeDriver: true })]));
      loop.start();
    });
    return () => loop?.stop();
  }, []);
  const ring = (size, alpha) => ({ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: C.primary, opacity: alpha });
  const dark = C.scheme === "dark";
  return (<>
    <View pointerEvents="none" style={ring(SIZE + 70, dark ? 0.1 : 0.12)} />
    <View pointerEvents="none" style={ring(SIZE + 40, dark ? 0.18 : 0.2)} />
    <Animated.View pointerEvents="none" style={[ring(SIZE + 70, 1), { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.12, dark ? 0.42 : 0.38] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.16] }) }] }]} />
  </>);
}

function Tagline() {
  const [i, setI] = useState(0); const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(a, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => { setI((n) => (n + 1) % TAGLINES.length); Animated.timing(a, { toValue: 1, duration: 500, useNativeDriver: true }).start(); });
    }, 4000);
    return () => clearInterval(t);
  }, []);
  return (
    <Animated.View style={{ alignItems: "center", opacity: a, minHeight: 48 }}>
      <Text style={{ color: C.primary, fontSize: 18, fontWeight: "600", letterSpacing: 0.3 }}>{TAGLINES[i].text}</Text>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600", letterSpacing: 1.6, textTransform: "uppercase", marginTop: 4 }}>{TAGLINES[i].lang}</Text>
    </Animated.View>
  );
}

export default function Home() {
  useScreenshotGuard();
  const router = useRouter(); const tab = useContext(TabInset);
  const [silent, setSilent] = useState(false);
  const [state, setState] = useState("idle"); // idle | counting | sending
  const [count, setCount] = useState(0);
  const [tracking, setTracking] = useState(null); // case id while live location is being shared
  const [recording, setRecording] = useState(false);
  const [pressing, setPressing] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef(null);
  const tick = useRef(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  useEffect(() => { getActiveCase().then((id) => id && setTracking(id)); }, []);
  useEffect(() => () => clearInterval(tick.current), []);

  const begin = () => {
    if (state === "sending") return;
    setPressing(true);
    if (!silent) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(progress, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false }).start();
    timer.current = setTimeout(afterHold, HOLD_MS);
  };
  const cancel = () => { setPressing(false); clearTimeout(timer.current); progress.stopAnimation(); progress.setValue(0); };

  // Optional: only if the person switched this on in Settings.
  async function recordClip(caseId) {
    if ((await AsyncStorage.getItem("beka_audio_optin")) !== "1") return;
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record(); setRecording(true);
      await new Promise((r) => setTimeout(r, CLIP_MS));
      await recorder.stop(); setRecording(false);
      const uri = recorder.uri; if (!uri) return;
      const form = new FormData();
      form.append("file", { uri, name: `panic-${Date.now()}.m4a`, type: "audio/mp4" });
      const up = await api("POST", "/integrations/upload", form, { form: true, timeout: 60000 });
      await entity("EvidenceVault").create({ file_url: up.file_url, file_name: "Panic audio", file_type: "audio", case_id: caseId, is_sensitive: true });
    } catch { setRecording(false); }
  }

  // After the hold, a short countdown gives time to cancel, so a child or an accident can't send an alert.
  async function afterHold() {
    setPressing(false); progress.setValue(0);
    const secs = await getCancelWindow();
    if (!secs) return send();
    setCount(secs); setState("counting");
    let n = secs;
    clearInterval(tick.current);
    tick.current = setInterval(() => {
      n -= 1; setCount(n);
      if (!silent) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (n <= 0) { clearInterval(tick.current); send(); }
    }, 1000);
  }
  const abort = () => { clearInterval(tick.current); setState("idle"); toast("Cancelled. No alert was sent.", { tone: "info", ms: 3000 }); };

  async function send() {
    if (!silent) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setState("sending");
    const r = await sendPanic({ silent });
    setState("idle");
    if (r.ok) {
      const x = r.result;
      setTracking(x.case_id);
      toast(x.contacts_total ? `Alert sent. Responders and ${x.contacts_notified} of ${x.contacts_total} contacts have your location.` : "Alert sent to responders with your location. Add emergency contacts in Contacts.", { ms: 6000 });
      recordClip(x.case_id);
    } else toast("No signal. Your alert is saved and sends as soon as you're online.", { tone: "warn", ms: 7000 });
  }

  const imSafe = () => Alert.alert("Stop sharing your location?", "Responders keep your alert. They just stop getting your live location.", [
    { text: "Keep sharing", style: "cancel" },
    { text: "I'm safe", onPress: async () => { await stopTracking(); setTracking(null); toast("Location sharing stopped.", { tone: "info", ms: 3000 }); } },
    { text: "It was a mistake", onPress: async () => {
      try { await entity("Message").create({ case_id: tracking, message: "Automatic note: the person says this alert was a mistake and they are safe." }); } catch {}
      await stopTracking(); setTracking(null); toast("Thank you. Responders were told it was a mistake.", { tone: "info", ms: 4000 });
    } },
  ]);

  const fill = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const quickExit = (
    <Pressable onPress={() => router.replace("/decoy")} accessibilityLabel="Quick exit" hitSlop={8} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.mutedBg, opacity: pressed ? 0.6 : 1 })}>
      <X size={14} color={C.muted} /><Text style={{ color: C.muted, fontSize: 14, fontWeight: "600" }}>Quick exit</Text>
    </Pressable>
  );

  return (
    <Screen right={quickExit} scroll={false} pad={false}>
      <View style={{ alignItems: "center", paddingTop: 12 }}><Tagline /></View>

      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }}>
        <View style={{ width: SIZE + 110, height: SIZE + 110, alignItems: "center", justifyContent: "center" }}>
          <Breathe />
          <Pressable onPressIn={begin} onPressOut={cancel} disabled={state !== "idle"} accessibilityRole="button" accessibilityLabel="Help. Press and hold for 3 seconds to send an alert."
            style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: C.primary, shadowOpacity: C.scheme === "dark" ? 0.5 : 0.35, shadowRadius: pressing ? 26 : 20, shadowOffset: { width: 0, height: 8 }, elevation: 12, transform: [{ scale: pressing ? 0.96 : 1 }] }}>
            <Svg width={SIZE} height={SIZE} style={{ position: "absolute" }}>
              <Defs><RadialGradient id="btn" cx="38%" cy="32%" r="80%"><Stop offset="0" stopColor="#fb923c" /><Stop offset="1" stopColor={pressing ? "#c2410c" : "#ea580c"} /></RadialGradient></Defs>
              <Circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2} fill="url(#btn)" />
            </Svg>
            <Animated.View style={{ position: "absolute", left: 0, bottom: 0, width: "100%", height: fill, backgroundColor: "rgba(0,0,0,0.2)" }} />
            {state === "sending" ? <ActivityIndicator size="large" color="#1A0F08" /> : (<>
              <Text style={{ color: "rgba(26,15,8,0.7)", fontSize: 12, letterSpacing: 2, fontWeight: "700", marginBottom: 4 }}>HOLD TO GET</Text>
              <Text style={{ color: "#1A0F08", fontSize: 46, fontWeight: "800", letterSpacing: -0.5 }}>HELP</Text>
            </>)}
          </Pressable>
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: tab + 4 }}>
        {tracking ? (
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: C.card, borderRadius: 16, paddingVertical: 10, paddingLeft: 16, paddingRight: 8, marginBottom: 14 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.ok, marginRight: 10 }} />
            <Text style={{ flex: 1, fontSize: 15, fontWeight: "500" }}>Sharing your live location</Text>
            <Pressable onPress={imSafe} hitSlop={8} style={({ pressed }) => ({ paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.mutedBg, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}><Text style={{ fontSize: 15, fontWeight: "600", color: C.primary }}>I'm safe</Text></Pressable>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}><Text style={{ fontSize: 16, fontWeight: "600" }}>Silent mode</Text><Text style={{ color: C.muted, fontSize: 13, marginTop: 1 }}>No vibration or sound when you trigger</Text></View>
          <Switch value={silent} onValueChange={setSilent} trackColor={{ true: C.primary, false: C.border }} thumbColor="#fff" />
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {[["Report", FileText, "/report"], ["My cases", FolderOpen, "/(tabs)/cases"]].map(([label, Icon, href]) => (
            <Pressable key={label} onPress={() => router.push(href)} style={({ pressed }) => ({ flex: 1, height: 56, borderRadius: 18, backgroundColor: C.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <Icon size={20} color={C.primary} /><Text style={{ fontSize: 16, fontWeight: "600" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {state === "counting" ? (
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}>
          <Text style={{ color: C.muted, fontSize: 17, marginBottom: 8 }}>Sending your alert in</Text>
          <Text style={{ fontSize: 120, fontWeight: "800", color: C.primary, lineHeight: 130 }}>{count}</Text>
          <Text style={{ color: C.muted, fontSize: 16, textAlign: "center", lineHeight: 23, marginTop: 8, marginBottom: 36 }}>Responders and your emergency contacts will get your location. Tap Cancel if this was a mistake.</Text>
          <Pressable onPress={abort} accessibilityRole="button" style={({ pressed }) => ({ width: "100%", height: 60, borderRadius: 18, backgroundColor: C.card, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.97 : 1 }] })}><Text style={{ fontSize: 19, fontWeight: "700" }}>Cancel</Text></Pressable>
        </View>
      ) : null}
    </Screen>
  );
}
