import React, { useCallback, useState } from "react";
import { Image, View, Alert, Pressable } from "react-native";
import { Camera, ImagePlus, Trash2, Lock, FileAudio } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { useScreenshotGuard } from "../../src/prefs";
import { api, entity, signedFileUrl, getToken } from "../../src/api";
import Constants from "expo-constants";
import { Screen, Text, H1, P, Card, Btn, Err, EmptyState } from "../../src/ui";
import { C } from "../../src/theme";

const Vault = entity("EvidenceVault");
const BASE = (Constants.expoConfig?.extra?.apiUrl || "").replace(/\/$/, "");

function Thumb({ item }) {
  const [url, setUrl] = useState(null);
  React.useEffect(() => { signedFileUrl(item.file_url).then(setUrl).catch(() => {}); }, [item.file_url]);
  return (
    <Card style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      {url && item.file_type === "photo" ? <Image source={{ uri: url }} style={{ width: 64, height: 64, borderRadius: 10 }} /> : <View style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: C.mutedBg, alignItems: "center", justifyContent: "center" }}>{item.file_type === "audio" ? <FileAudio size={24} color={C.muted} /> : <Lock size={22} color={C.muted} />}</View>}
      <View style={{ flex: 1 }}><Text style={{ fontWeight: "600", fontSize: 14 }} numberOfLines={1}>{item.file_name}</Text><Text style={{ color: C.muted, fontSize: 12 }}>{new Date(item.created_date).toLocaleDateString()}</Text></View>
      <Pressable onPress={() => Alert.alert("Delete this file?", "", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: async () => { await Vault.remove(item.id); item.onChange?.(); } }])}><View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(239,67,67,0.1)", alignItems: "center", justifyContent: "center" }}><Trash2 size={16} color={C.dangerText} /></View></Pressable>
    </Card>
  );
}

export default function VaultScreen() {
  useScreenshotGuard();
  const [items, setItems] = useState([]); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setItems(await Vault.list("-created_date", 100)); } catch (e) { setErr(e.message); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const add = async (camera) => {
    setErr("");
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return setErr("Permission is needed to add a photo.");
    const res = await (camera ? ImagePicker.launchCameraAsync({ quality: 0.7 }) : ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 }));
    if (res.canceled) return;
    setBusy(true);
    try {
      const a = res.assets[0];
      const form = new FormData();
      form.append("file", { uri: a.uri, name: a.fileName || `photo-${Date.now()}.jpg`, type: a.mimeType || "image/jpeg" });
      const up = await api("POST", "/integrations/upload", form, { form: true, timeout: 60000 });
      await Vault.create({ file_url: up.file_url, file_name: a.fileName || "Photo", file_type: "photo", file_size_kb: Math.round((a.fileSize || 0) / 1024), is_sensitive: true });
      load();
    } catch (e) { setErr(e.network ? "No connection. Try again when you have signal." : e.message); }
    setBusy(false);
  };

  return (
    <Screen title="Evidence vault" back>
      <P>Photos are stored privately. Only you, and responders working your case, can open them. Screenshots are blocked on this screen.</P>
      <Err>{err}</Err>
      <Btn title="Take a photo" onPress={() => add(true)} busy={busy} icon={<Camera size={18} color="#fff" />} />
      <Btn title="Choose from gallery" kind="ghost" onPress={() => add(false)} disabled={busy} icon={<ImagePlus size={18} color={C.text} />} />
      {items.length === 0 ? <EmptyState icon={Lock} title="Nothing saved yet" description="Photos you add are private to you." /> : null}
      {items.map((i) => <Thumb key={i.id} item={{ ...i, onChange: load }} />)}
    </Screen>
  );
}
