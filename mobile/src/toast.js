// A small message that slides in at the top, then leaves by itself. No buttons to press.
import React, { useEffect, useRef, useState } from "react";
import { View, Animated, Easing, Text as RNText } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle2, WifiOff, Info } from "lucide-react-native";
import { C, E } from "./theme";

let push = null;
export function toast(message, { tone = "ok", ms = 5000 } = {}) { push?.({ message, tone, ms, id: Date.now() }); }

export function ToastHost() {
  const ins = useSafeAreaInsets();
  const [t, setT] = useState(null);
  const y = useRef(new Animated.Value(-140)).current; const timer = useRef(null);
  useEffect(() => { push = setT; return () => { push = null; }; }, []);
  useEffect(() => {
    if (!t) return;
    clearTimeout(timer.current);
    Animated.timing(y, { toValue: 0, duration: 280, easing: E.drawer, useNativeDriver: true }).start();
    timer.current = setTimeout(() => Animated.timing(y, { toValue: -140, duration: 220, easing: E.out, useNativeDriver: true }).start(() => setT(null)), t.ms);
    return () => clearTimeout(timer.current);
  }, [t?.id]);
  if (!t) return null;
  const Icon = t.tone === "ok" ? CheckCircle2 : t.tone === "warn" ? WifiOff : Info;
  const color = t.tone === "ok" ? C.ok : t.tone === "warn" ? C.warn : C.primary;
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", top: ins.top + 8, left: 16, right: 16, transform: [{ translateY: y }], zIndex: 100 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.scheme === "dark" ? "#2B2420" : "#2B1608", borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12 }}>
        <Icon size={22} color={color} />
        <RNText style={{ flex: 1, color: "#fff", fontSize: 15, lineHeight: 21, fontWeight: "500" }}>{t.message}</RNText>
      </View>
    </Animated.View>
  );
}
