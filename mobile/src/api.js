import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const BASE = (Constants.expoConfig?.extra?.apiUrl || "").replace(/\/$/, "");
const KEY = "beka_token";
let token = null;
let sessionOwner = null;
const PROFILE_KEY = "beka_offline_profile";
export const getSessionOwner = () => sessionOwner;

// Only a profile previously confirmed by /auth/me for this exact token can unlock offline reporting.
export async function rememberProfile(expected, me) {
  if (!expected || token !== expected || !me?.id) return;
  sessionOwner = me.id;
  const profile = { id: me.id, role: me.role, consent_at: me.consent_at, email: me.email };
  await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify({ token: expected, profile }));
}

export async function offlineProfile(expected) {
  const cached = JSON.parse((await SecureStore.getItemAsync(PROFILE_KEY)) || "null");
  if (!expected || token !== expected || cached?.token !== expected || !cached.profile?.id) return null;
  sessionOwner = cached.profile.id;
  return cached.profile;
}
let onUnauthorized = () => {};

export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export const loadToken = async () => (token = await SecureStore.getItemAsync(KEY));
export const getToken = () => token;
export async function setToken(t) {
  sessionOwner = null;
  token = t;
  if (t) await SecureStore.setItemAsync(KEY, t); else { await SecureStore.deleteItemAsync(KEY); await SecureStore.deleteItemAsync(PROFILE_KEY); }
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(method, path, body, { form, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const requestToken = token;
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body && !form) headers["Content-Type"] = "application/json";
    const res = await fetch(`${BASE}${path}`, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined, signal: ctrl.signal });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    if (!res.ok) {
      if (res.status === 401 && requestToken && token === requestToken) onUnauthorized();
      throw new ApiError(data?.message || data?.error || `Request failed (${res.status})`, res.status);
    }
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const err = new ApiError("No connection", 0); err.network = true; throw err;
  } finally { clearTimeout(timer); }
}

// Evidence files are private: ask the server for a short-lived signed link first.
export async function signedFileUrl(fileUrl) {
  const r = await api("POST", "/integrations/file-link", { file_url: fileUrl });
  return `${BASE}${r.url}`; // works for https://host/api and for a bare tunnel URL
}

export const entity = (name) => ({
  list: (sort = "-created_date", limit = 100) => api("GET", `/entities/${name}?sort=${encodeURIComponent(sort)}&limit=${limit}`),
  filter: (where, sort = "-created_date", limit = 100) => api("GET", `/entities/${name}/filter?where=${encodeURIComponent(JSON.stringify(where))}&sort=${encodeURIComponent(sort)}&limit=${limit}`),
  create: (d) => api("POST", `/entities/${name}`, d),
  update: (id, d) => api("PUT", `/entities/${name}/${id}`, d),
  remove: (id) => api("DELETE", `/entities/${name}/${id}`),
});
