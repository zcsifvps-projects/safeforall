// Small safety settings kept on the phone.
import { useEffect } from "react";
import * as ScreenCapture from "expo-screen-capture";
import AsyncStorage from "@react-native-async-storage/async-storage";

const K_BLOCK = "beka_block_screenshots", K_CANCEL = "beka_cancel_window", K_PRIMER = "beka_permissions_primer";
export const getBlockScreenshots = async () => (await AsyncStorage.getItem(K_BLOCK)) !== "0"; // on unless switched off
export const setBlockScreenshots = (on) => AsyncStorage.setItem(K_BLOCK, on ? "1" : "0");
// Seconds the person has to cancel after holding HELP. Protects against a child or an accidental press.
export const getCancelWindow = async () => { const v = await AsyncStorage.getItem(K_CANCEL); return v === null ? 5 : Number(v); };
export const setCancelWindow = (s) => AsyncStorage.setItem(K_CANCEL, String(s));
export const primerDone = async () => (await AsyncStorage.getItem(K_PRIMER)) === "1";
const primerListeners = new Set();
export const subscribePrimer = (fn) => { primerListeners.add(fn); return () => primerListeners.delete(fn); };
export const markPrimerDone = async () => { await AsyncStorage.setItem(K_PRIMER, "1"); primerListeners.forEach((f) => f()); };

// Use on private screens. Blocks screenshots and hides the screen in the app switcher unless switched off in Settings.
export function useScreenshotGuard() {
  useEffect(() => {
    let on = false;
    getBlockScreenshots().then((b) => { if (b) { on = true; ScreenCapture.preventScreenCaptureAsync("beka").catch(() => {}); } });
    return () => { if (on) ScreenCapture.allowScreenCaptureAsync("beka").catch(() => {}); };
  }, []);
}
