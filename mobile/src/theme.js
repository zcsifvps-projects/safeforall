// BEKA design tokens. Warm neutrals with the PWA's orange. C is mutable: applyScheme() swaps
// light and dark, and the root layout re-mounts the tree when the scheme changes.
import { Appearance, Easing } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext } from "react";

export const LIGHT = {
  scheme: "light",
  // Warm light orange: a peach page, soft orange surfaces, deep brown text.
  bg: "#FFF4EA", card: "#FFE9D8", mutedBg: "#FFDDC4", input: "#FFF9F4", border: "#F6D3B8",
  text: "#2B1608", muted: "#86594A", primary: "#E15519", onPrimary: "#FFFFFF",
  ok: "#1F8F63", warn: "#B96B08", danger: "#D92D20", dangerBg: "#D92D20", dangerText: "#C0261B",
  nav: "rgba(255,246,238,0.88)", navBorder: "rgba(120,60,20,0.10)", navIcon: "#9A6E58", scrim: "rgba(43,22,8,0.4)",
  // kept so older screens keep working
  side: "#FFE9D8", sideFg: "#2B1608", sideBorder: "#F6D3B8", sideActive: "#E15519",
};
export const DARK = {
  scheme: "dark",
  bg: "#0F0C0A", card: "#1A1512", mutedBg: "#261F1A", input: "#261F1A", border: "#2E2621",
  text: "#F5EFE9", muted: "#A0948A", primary: "#F97A1F", onPrimary: "#FFFFFF",
  ok: "#34C98E", warn: "#F5A83D", danger: "#EF4444", dangerBg: "#B42318", dangerText: "#F87171",
  nav: "rgba(30,24,20,0.86)", navBorder: "rgba(255,255,255,0.08)", navIcon: "#9A8E84", scrim: "rgba(0,0,0,0.6)",
  side: "#1A1512", sideFg: "#F5EFE9", sideBorder: "#2E2621", sideActive: "#F97A1F",
};

export const C = { ...LIGHT };
export function applyScheme(s) { Object.assign(C, s === "dark" ? DARK : LIGHT); }
export const systemScheme = () => (Appearance.getColorScheme() === "dark" ? "dark" : "light");
applyScheme(systemScheme());

// Appearance choice: "system" (default), "light" or "dark". Kept on the phone.
const MODE_KEY = "beka_theme_mode";
export async function loadMode() { try { const v = await AsyncStorage.getItem(MODE_KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; } }
export function applyMode(m) { try { Appearance.setColorScheme(m === "light" || m === "dark" ? m : null); } catch {} }
export const saveMode = (m) => AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
export const ModeCtx = createContext({ mode: "system", setMode: () => {} });
export const useMode = () => useContext(ModeCtx);

// Fixed brand colours for the login and register screens (always dark).
export const B = {
  accent: "#E84B1D", accent2: "#c43a10", authBg: "#1a0500", authBg2: "#0d0200",
  tagline: "rgba(253,186,116,0.95)", taglineSub: "rgba(251,146,60,0.75)",
};
export const S = { r: 14, pad: 20 };
export const E = { out: Easing.bezier(0.23, 1, 0.32, 1), drawer: Easing.bezier(0.32, 0.72, 0, 1) };
export const fontFor = () => undefined; // system font: San Francisco on iPhone, Roboto on Android
