import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SMS from "expo-sms";
import { api } from "./api";
import { currentPosition, startTracking } from "./location";
import { enqueue } from "./offlineQueue";

// Sends a panic alert. Used by the home button and by the lock screen's emergency button.
export async function sendPanic({ silent = false } = {}) {
  const pos = await currentPosition(4000);
  const payload = {
    is_silent: silent, location_lat: pos?.latitude ?? null, location_lng: pos?.longitude ?? null,
    client_idempotency_key: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  };
  try {
    const r = await api("POST", "/functions/triggerEmergency", payload, { timeout: 12000 });
    startTracking(r.case_id).catch(() => {});
    return { ok: true, result: r, pos };
  } catch (e) {
    // No signal: keep it on the phone to send later, and prepare a text to the contacts (works without data).
    await enqueue("triggerEmergency", payload);
    try {
      const contacts = JSON.parse((await AsyncStorage.getItem("beka_contacts")) || "[]");
      const maps = pos ? ` https://maps.google.com/?q=${pos.latitude},${pos.longitude}` : "";
      if (contacts.length && (await SMS.isAvailableAsync())) await SMS.sendSMSAsync(contacts.map((c) => c.phone), `EMERGENCY: I need help.${maps}`);
    } catch { /* ignore */ }
    return { ok: false, offline: !!e.network, error: e.message, pos };
  }
}
