import React, { useEffect, useMemo, useState } from "react";
import { View, Pressable, Linking, TextInput } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { ShieldAlert, HeartHandshake, Home, MessageCircle, LifeBuoy, Baby, Scale, MapPin, Phone, Search, X, Clock, Globe, SlidersHorizontal, Check } from "lucide-react-native";
import { entity } from "../../src/api";
import { Screen, Text, Group, Row, Sheet, Btn, EmptyState } from "../../src/ui";
import { C } from "../../src/theme";

const CATS = [
  { key: "vsu", label: "Police VSU", Icon: ShieldAlert, color: "#3b82f6", type: "Victim Support Unit" },
  { key: "osc", label: "One-Stop", Icon: HeartHandshake, color: "#a855f7", type: "One-Stop Center" },
  { key: "shelter", label: "Shelters", Icon: Home, color: "#22c55e", type: "Shelter" },
  { key: "child_protection", label: "Child safety", Icon: Baby, color: "#ec4899", type: "Child Protection" },
  { key: "counseling", label: "Counseling", Icon: MessageCircle, color: "#14b8a6", type: "Counseling" },
  { key: "legal_aid", label: "Legal aid", Icon: Scale, color: "#f97316", type: "Legal Aid" },
  { key: "emergency_response", label: "Emergency", Icon: LifeBuoy, color: "#ef4444", type: "Emergency Response" },
];
const byKey = Object.fromEntries(CATS.map((c) => [c.key, c]));
const CACHE = "beka_resources_cache_v2";
const numbers = (p) => String(p || "").split(/[,;/]|\bor\b/i).map((x) => x.trim()).filter((x) => x.replace(/\D/g, "").length >= 3);
const tint = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

export default function Resources() {
  const router = useRouter();
  const [rows, setRows] = useState([]); const [loading, setLoading] = useState(true);
  const [active, setActive] = useState("all"); const [q, setQ] = useState(""); const [open, setOpen] = useState(null); const [filter, setFilter] = useState(false);
  const load = async () => {
    try { const c = JSON.parse((await AsyncStorage.getItem(CACHE)) || "[]"); if (c.length) { setRows(c); setLoading(false); } } catch {}
    try { const items = await entity("Resource").filter({ is_active: true }, "name", 200); setRows(items); AsyncStorage.setItem(CACHE, JSON.stringify(items)).catch(() => {}); } catch {}
    setLoading(false);
  };
  useEffect(() => { load(); }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => active === "all" || r.type === active).filter((r) => !s || [r.name, r.description, r.district, r.address].some((v) => v?.toLowerCase().includes(s)));
  }, [rows, active, q]);
  const cat = open ? byKey[open.type] : null;
  const nums = open ? numbers(open.phone) : [];
  const map = open ? open.map_url || (open.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${open.address} Zambia`)}` : null) : null;

  return (
    <Screen title="Resources" subtitle="Free, trusted help across Zambia" onRefresh={load}>
      <Group style={{ marginBottom: 14 }}>
        <Row leading={<View style={{ padding: 9, borderRadius: 999, backgroundColor: tint("#3b82f6", 0.1) }}><ShieldAlert size={20} color="#3b82f6" /></View>}
          title="Nearest police stations" sub="With the way there and how long it takes" onPress={() => router.push("/police")} />
      </Group>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.card, borderRadius: 14, height: 50, paddingHorizontal: 14, marginBottom: 14 }}>
        <Search size={20} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search name or district" placeholderTextColor={C.muted} selectionColor={C.primary} style={{ flex: 1, color: C.text, fontSize: 17, height: 50 }} />
        {q ? <Pressable onPress={() => setQ("")} hitSlop={10} accessibilityLabel="Clear search"><X size={18} color={C.muted} /></Pressable> : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14, paddingHorizontal: 4 }}>
        <Text style={{ color: C.muted, fontSize: 15 }}>{list.length} {list.length === 1 ? "place" : "places"}{active !== "all" ? ` · ${byKey[active]?.label}` : ""}</Text>
        <Pressable onPress={() => setFilter(true)} accessibilityLabel="Filter by type" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: active === "all" ? C.card : C.primary, opacity: pressed ? 0.7 : 1 })}>
          <SlidersHorizontal size={18} color={active === "all" ? C.primary : "#fff"} />
          <Text style={{ fontSize: 15, fontWeight: "600", color: active === "all" ? C.text : "#fff" }}>{active === "all" ? "Filter" : "Filtered"}</Text>
        </Pressable>
      </View>

      {loading ? <Text style={{ color: C.muted, textAlign: "center", paddingVertical: 24 }}>Loading…</Text>
        : list.length === 0 ? <EmptyState icon={LifeBuoy} title="Nothing found" description={q ? "Try a different search." : "Nothing is listed here yet."} />
        : (
          <Group>
            {list.map((r) => {
              const c = byKey[r.type] || CATS[1]; const Icon = c.Icon;
              return <Row key={r.id} onPress={() => setOpen(r)} title={r.name} sub={[c.type, r.district].filter(Boolean).join(" · ")}
                leading={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: tint(c.color, 0.14), alignItems: "center", justifyContent: "center" }}><Icon size={20} color={c.color} /></View>} />;
            })}
          </Group>
        )}

      <Sheet visible={filter} onClose={() => setFilter(false)} title="Show">
        {[{ key: "all", label: "Everything", Icon: LifeBuoy, color: C.primary }, ...CATS].map((c) => {
          const n = c.key === "all" ? rows.length : rows.filter((r) => r.type === c.key).length; const on = active === c.key; const Icon = c.Icon;
          return (
            <Pressable key={c.key} onPress={() => { setActive(c.key); setFilter(false); }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: tint(c.color, 0.14), alignItems: "center", justifyContent: "center" }}><Icon size={20} color={c.color} /></View>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: on ? "700" : "400" }}>{c.type || c.label}</Text>
              <Text style={{ color: C.muted, fontSize: 15 }}>{n}</Text>
              {on ? <Check size={20} color={C.primary} /> : null}
            </Pressable>
          );
        })}
      </Sheet>

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.name || ""}>
        {open ? (<>
          <Text style={{ color: C.muted, fontSize: 15, marginBottom: 12 }}>{[cat?.type, open.district].filter(Boolean).join(" · ")}</Text>
          {open.operating_hours ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}><Clock size={18} color={C.ok} /><Text style={{ color: C.ok, fontSize: 16, fontWeight: "500", flex: 1 }}>{open.operating_hours}</Text></View> : null}
          {open.description ? <Text style={{ fontSize: 16, lineHeight: 24, marginBottom: 12 }}>{open.description}</Text> : null}
          {open.address ? <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22, marginBottom: 16 }}>{open.address}</Text> : null}
          {nums.map((n, i) => <Btn key={n} title={`Call ${n}`} kind={i === 0 ? "primary" : "soft"} icon={<Phone size={20} color={i === 0 ? "#fff" : C.text} />} onPress={() => Linking.openURL(`tel:${n.replace(/[^\d+]/g, "")}`)} />)}
          {map ? <Btn title="Navigate" kind="soft" icon={<MapPin size={20} color={C.text} />} onPress={() => Linking.openURL(map)} /> : null}
          {open.website ? <Btn title="Website" kind="soft" icon={<Globe size={20} color={C.text} />} onPress={() => Linking.openURL(open.website)} /> : null}
        </>) : null}
      </Sheet>
    </Screen>
  );
}
