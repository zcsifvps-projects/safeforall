import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerForPush() {
  try {
    if (!Device.isDevice) return null;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "General", importance: Notifications.AndroidImportance.DEFAULT });
      await Notifications.setNotificationChannelAsync("alerts", {
        name: "Emergency alerts", importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, bypassDnd: true,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await AsyncStorage.setItem("beka_push_token", token);
    await api("POST", "/functions/registerDevice", { token, platform: Platform.OS });
    return token;
  } catch { return null; }
}

export async function unregisterPush() {
  const token = await AsyncStorage.getItem("beka_push_token");
  if (token) await api("POST", "/functions/unregisterDevice", { token });
  await AsyncStorage.removeItem("beka_push_token");
}
