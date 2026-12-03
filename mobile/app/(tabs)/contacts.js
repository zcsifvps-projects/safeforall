import React, { useCallback, useEffect, useState } from "react";
import { View, Alert, Pressable, Linking, TextInput, Animated, PanResponder, Easing, Platform, PermissionsAndroid } from "react-native";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Contacts from "expo-contacts";
import { Plus, Pencil, XCircle, ContactRound, Phone, Search, UserRound, HandHeart, GripVertical } from "lucide-react-native";
import { entity } from "../../src/api";
import { Screen, Text, Sheet, Input, Btn, Err, Segmented } from "../../src/ui";
import { C } from "../../src/theme";
import PhoneInput from "../../src/PhoneInput";
import { toE164, parsePhone, isValidPhone, prettyPhone, cleanNational } from "../../src/phone";

const Contact = entity("EmergencyContact");
const MAX = 5, MAX_SERVICES = 3;
const SERVICES_KEY = "beka_saved_services", RES_CACHE = "beka_resources_cache_v2";
const norm = (p) => { const { country, national } = parsePhone(p); return toE164(country, national); };
const phoneOk = (p) => { const { country, national } = parsePhone(p); return isValidPhone(country, national); };
const ROW_H = 88, STEP = ROW_H + 10;
const firstNumber = (p) => String(p || "").split(/[,;/]|\bor\b/i).map((x) => x.trim()).find((x) => x.replace(/\D/g, "").length >= 3) || "";

// A slot: small label on top, the name below, and icons on the right. Empty slots show a plus.
function Slot({ label, title, sub, onAdd, actions }) {
  return (
    <Pressable onPress={onAdd} disabled={!onAdd} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", backgroundColor: C.card, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 10, opacity: pressed ? 0.8 : 1, minHeight: 68 })}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: C.muted }}>{label}</Text>
        {title ? <Text style={{ fontSize: 18, fontWeight: "600", marginTop: 3 }} numberOfLines={1}>{title}</Text> : null}
        {sub ? <Text style={{ fontSize: 14, color: C.muted, marginTop: 1 }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {onAdd ? <Plus size={24} color={C.primary} /> : actions}
    </Pressable>
  );
}
const Head = ({ Icon, title }) => <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12, marginTop: 4 }}><Icon size={22} color={C.primary} /><Text style={{ fontSize: 20, fontWeight: "700", letterSpacing: -0.3 }}>{title}</Text></View>;
const IconBtn = ({ Icon, onPress, label, color }) => <Pressable onPress={onPress} hitSlop={8} accessibilityLabel={label} style={{ padding: 8 }}><Icon size={22} color={color || C.muted} /></Pressable>;

export default function ContactsScreen() {
  const [list, setList] = useState([]); const [form, setForm] = useState(null);
  const [services, setServices] = useState([]); const [picker, setPicker] = useState(false);
  const [resources, setResources] = useState([]); const [q, setQ] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(null); // { from, over } while a row is being dragged
  const dragY = React.useRef(new Animated.Value(0)).current;
  const listRef = React.useRef([]); listRef.current = list;
  const dragRef = React.useRef(null);
  const pans = React.useRef({});

  const load = useCallback(async () => {
    try {
      const rows = (await Contact.list("priority", 20)).sort((a, b) => a.priority - b.priority);
      setList(rows); await AsyncStorage.setItem("beka_contacts", JSON.stringify(rows.map((r) => ({ name: r.name, phone: r.phone }))));
    } catch { const c = await AsyncStorage.getItem("beka_contacts"); if (c) setList(JSON.parse(c)); }
    try { setServices(JSON.parse((await AsyncStorage.getItem(SERVICES_KEY)) || "[]")); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { AsyncStorage.getItem(RES_CACHE).then((c) => c && setResources(JSON.parse(c))).catch(() => {}); entity("Resource").filter({ is_active: true }, "name", 200).then(setResources).catch(() => {}); }, []);
  const close = () => { setForm(null); setErr(""); };

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const data = { name: form.name.trim(), phone: norm(form.phone), relationship: form.relationship?.trim() || "Emergency contact", notify_location: !!form.notify_location };
      if (form.id) await Contact.update(form.id, data); else await Contact.create({ ...data, priority: list.length + 1 });
      close(); await load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const resequence = async (next) => { setList(next.map((x, k) => ({ ...x, priority: k + 1 }))); try { await Promise.all(next.map((x, k) => (x.priority !== k + 1 ? Contact.update(x.id, { priority: k + 1 }) : null))); } catch { load(); } };
  const makePrimary = async () => { const me = list.find((c) => c.id === form.id); close(); await resequence([me, ...list.filter((c) => c.id !== form.id)]); };
  const remove = (c) => Alert.alert("Remove contact?", c.name, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: async () => { await Contact.remove(c.id); await resequence(list.filter((x) => x.id !== c.id)); } }]);

  const pick = async () => {
    try {
      if (Platform.OS === "android") {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          const blocked = permission === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
          Alert.alert("Contacts access", "You can enter the number manually or allow contacts access in Settings.",
            blocked ? [{ text: "Enter manually" }, { text: "Settings", onPress: () => Linking.openSettings() }] : undefined);
          return;
        }
      }
      const c = await Contacts.presentContactPickerAsync(); if (!c) return;
      const num = c.phoneNumbers?.[0]?.number;
      if (!num) return Alert.alert("No number", "That contact has no phone number saved.");
      setForm((f) => ({ ...f, name: c.name || [c.firstName, c.lastName].filter(Boolean).join(" ") || f.name, phone: norm(num) }));
    } catch { Alert.alert("Couldn't open contacts", "Type the details in instead."); }
  };

  const saveServices = async (next) => { setServices(next); await AsyncStorage.setItem(SERVICES_KEY, JSON.stringify(next)); };
  const addService = async (r) => { if (!services.some((s) => s.id === r.id)) await saveServices([...services, { id: r.id, name: r.name, phone: firstNumber(r.phone) }]); setPicker(false); setQ(""); };
  const shown = resources.filter((r) => !q.trim() || r.name?.toLowerCase().includes(q.trim().toLowerCase()) || r.district?.toLowerCase().includes(q.trim().toLowerCase()));
  const call = (n) => n && Linking.openURL(`tel:${n.replace(/[^\d+]/g, "")}`);
  const nextSlot = list.length < MAX;

  // Press and hold the grip, then drag a contact up or down. Letting go saves the new order.
  const setDragBoth = (d) => { dragRef.current = d; setDrag(d); };
  const overFor = (from, dy) => Math.max(0, Math.min(listRef.current.length - 1, Math.round(from + dy / STEP)));
  const panFor = (id) => (pans.current[id] ||= PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { const from = listRef.current.findIndex((c) => c.id === id); dragY.setValue(0); setDragBoth({ from, over: from }); },
    onPanResponderMove: (_, g) => {
      dragY.setValue(g.dy);
      const d = dragRef.current; if (!d) return;
      const over = overFor(d.from, g.dy);
      if (over !== d.over) setDragBoth({ from: d.from, over });
    },
    onPanResponderRelease: (_, g) => finishDrag(g.dy),
    onPanResponderTerminate: (_, g) => finishDrag(g.dy),
  }));
  const finishDrag = (dy) => {
    const d = dragRef.current; if (!d) return;
    const over = overFor(d.from, dy);
    Animated.timing(dragY, { toValue: (over - d.from) * STEP, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
      if (over !== d.from) { const next = [...listRef.current]; const [m] = next.splice(d.from, 1); next.splice(over, 0, m); resequence(next); }
      dragY.setValue(0); setDragBoth(null);
    });
  };

  return (
    <Screen title="Contacts" onRefresh={load} scrollEnabled={!drag}>
      <Head Icon={UserRound} title="Emergency contacts" />
      {list.map((c, i) => {
        const shift = drag && drag.from !== i ? (drag.from < drag.over && i > drag.from && i <= drag.over ? -STEP : drag.from > drag.over && i < drag.from && i >= drag.over ? STEP : 0) : 0;
        const dragging = drag && drag.from === i;
        return (
          <Animated.View key={c.id || c.phone} style={{ height: ROW_H, marginBottom: 10, zIndex: dragging ? 10 : 0, elevation: dragging ? 8 : 0, transform: [{ translateY: dragging ? dragY : shift }], opacity: dragging ? 0.96 : 1 }}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.card, borderRadius: 16, paddingLeft: 6, paddingRight: 10 }}>
              {c.id && list.length > 1 ? <View {...panFor(c.id).panHandlers} accessibilityLabel={`Reorder ${c.name}`} style={{ width: 38, height: ROW_H, alignItems: "center", justifyContent: "center" }}><GripVertical size={22} color={C.muted} /></View> : <View style={{ width: 10 }} />}
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: C.muted }}>{i === 0 ? "Emergency contact 1 · Primary" : `Emergency contact ${i + 1}`}</Text>
                <Text style={{ fontSize: 18, fontWeight: "600", marginTop: 3 }} numberOfLines={1}>{c.name}</Text>
                <Text style={{ fontSize: 14, color: C.muted, marginTop: 1 }} numberOfLines={1}>{prettyPhone(c.phone)}{c.relationship ? " · " + c.relationship : ""}</Text>
              </View>
              {c.id ? (<View style={{ flexDirection: "row" }}>
                <IconBtn Icon={XCircle} label={`Remove ${c.name}`} onPress={() => remove(c)} color={C.primary} />
                <IconBtn Icon={Pencil} label={`Edit ${c.name}`} onPress={() => setForm({ id: c.id, name: c.name, phone: norm(c.phone), relationship: c.relationship || "", notify_location: c.notify_location !== false })} color={C.primary} />
              </View>) : null}
            </View>
          </Animated.View>
        );
      })}
      {nextSlot ? <Slot label={`Emergency contact ${list.length + 1}`} onAdd={() => setForm({ name: "", phone: "", relationship: "", notify_location: true })} /> : null}
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 6, marginHorizontal: 4 }}>They get a text with your name and location when you press HELP. Responders never see this list.</Text>

      <View style={{ height: StyleSheetHair, backgroundColor: C.border, marginVertical: 22 }} />

      <Head Icon={HandHeart} title="My support services" />
      {services.map((s, i) => (
        <Slot key={s.id} label={`Service ${i + 1}`} title={s.name} sub={s.phone}
          actions={<View style={{ flexDirection: "row" }}>
            {s.phone ? <IconBtn Icon={Phone} label={`Call ${s.name}`} onPress={() => call(s.phone)} color={C.primary} /> : null}
            <IconBtn Icon={XCircle} label={`Remove ${s.name}`} onPress={() => saveServices(services.filter((x) => x.id !== s.id))} color={C.primary} />
          </View>} />
      ))}
      {services.length < MAX_SERVICES ? <Slot label={`Service ${services.length + 1}`} onAdd={() => setPicker(true)} /> : null}
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19, marginHorizontal: 4 }}>Keep the places you trust one tap away. Choose them from the Resources list.</Text>

      <Sheet visible={!!form} onClose={close} title={form?.id ? "Edit contact" : "Add contact"}>
        {form ? (<>
          {!form.id && (Platform.OS === "ios" || Platform.OS === "android") ? <Btn title="Choose from my contacts" kind="soft" icon={<ContactRound size={20} color={C.text} />} onPress={pick} /> : null}
          <Input label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} autoCapitalize="words" />
          <PhoneInput value={form.phone} onChange={(v) => setForm((f) => ({ ...f, phone: v }))} />
          <Input label="Relationship (optional)" value={form.relationship} onChangeText={(v) => setForm({ ...form, relationship: v })} autoCapitalize="words" placeholder="Sister, friend…" />
          <Text style={{ fontSize: 13, fontWeight: "600", color: C.muted, marginBottom: 6, marginLeft: 2 }}>When I press HELP, send this contact</Text>
          <View style={{ marginBottom: 18 }}><Segmented options={[["true", "My location"], ["false", "Alert only"]]} value={String(!!form.notify_location)} onChange={(v) => setForm({ ...form, notify_location: v === "true" })} /></View>
          <Err>{err}</Err>
          <Btn title={form.id ? "Save" : "Add contact"} onPress={save} busy={busy} disabled={!form.name.trim() || !phoneOk(form.phone)} />
          {form.id && list[0]?.id !== form.id ? <Btn title="Make primary" kind="soft" onPress={makePrimary} /> : null}
        </>) : null}
      </Sheet>

      <Sheet visible={picker} onClose={() => { setPicker(false); setQ(""); }} title="Add a service">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.input, borderRadius: 14, height: 50, paddingHorizontal: 14, marginBottom: 12 }}>
          <Search size={20} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search services" placeholderTextColor={C.muted} selectionColor={C.primary} style={{ flex: 1, color: C.text, fontSize: 17, height: 50 }} />
        </View>
        {shown.length === 0 ? <Text style={{ color: C.muted, fontSize: 15, textAlign: "center", paddingVertical: 20 }}>Nothing found.</Text> : shown.slice(0, 40).map((r) => (
          <Pressable key={r.id} onPress={() => addService(r)} style={({ pressed }) => ({ paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ fontSize: 17, fontWeight: "500" }}>{r.name}</Text>
            <Text style={{ fontSize: 14, color: C.muted, marginTop: 2 }}>{[r.district, firstNumber(r.phone)].filter(Boolean).join(" · ")}</Text>
          </Pressable>
        ))}
      </Sheet>
    </Screen>
  );
}
const StyleSheetHair = 0.5;
