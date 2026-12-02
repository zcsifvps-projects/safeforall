// Light, dark, or follow the device. Kept in this browser only.
const KEY = "beka_theme";
export const getThemeMode = () => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; } };
export function applyTheme(mode = getThemeMode()) {
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}
export function setThemeMode(mode) { try { mode === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, mode); } catch { /* private mode */ } applyTheme(mode); }
