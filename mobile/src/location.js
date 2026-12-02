import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

// Keeps sharing the survivor's position with responders while a panic is active,
// even with the screen off (Android foreground service / iOS background location).
export const TASK = "beka-live-location";
const ACTIVE_KEY = "beka_active_case";
const BASE = (Constants.expoConfig?.extra?.apiUrl || "").replace(/\/$/, "");

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const loc = data.locations[data.locations.length - 1];
  try {
    const token = await SecureStore.getItemAsync("beka_token");
    const caseId = await AsyncStorage.getItem(ACTIVE_KEY);
    if (!token || !caseId) return;
    await fetch(`${BASE}/functions/updateLiveLocation`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ case_id: caseId, location_lat: loc.coords.latitude, location_lng: loc.coords.longitude }),
    });
  } catch { /* next update retries */ }
});

export const getActiveCase = () => AsyncStorage.getItem(ACTIVE_KEY);

export async function currentPosition(timeoutMs = 5000) {
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== "granted") return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 60000 });
    if (last) return last.coords;
    const p = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise((r) => setTimeout(() => r(null), timeoutMs)),
    ]);
    return p?.coords || null;
  } catch { return null; }
}

export async function startTracking(caseId) {
  await AsyncStorage.setItem(ACTIVE_KEY, caseId);
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false; // still updates while the app is open
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) return true;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High, timeInterval: 10000, distanceInterval: 10,
    showsBackgroundLocationIndicator: true, pausesUpdatesAutomatically: false,
    foregroundService: { notificationTitle: "BEKA", notificationBody: "Safety tracking is on", notificationColor: "#e11d48" },
  });
  return true;
}

export async function stopTracking() {
  await AsyncStorage.removeItem(ACTIVE_KEY);
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK);
}
