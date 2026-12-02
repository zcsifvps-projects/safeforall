import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { api } from "./api";

// Requests that failed for lack of signal are kept on the phone and re-sent automatically.
const KEY = "beka_queue";
const read = async () => JSON.parse((await AsyncStorage.getItem(KEY)) || "[]");

export async function enqueue(fn, payload) {
  const q = await read();
  q.push({ id: `${Date.now()}`, fn, payload, ts: Date.now() });
  await AsyncStorage.setItem(KEY, JSON.stringify(q.slice(-20)));
}

export async function flushQueue() {
  const q = await read();
  const left = [];
  for (const item of q) {
    try { await api("POST", `/functions/${item.fn}`, item.payload); }
    catch (e) { if (e.network || e.status >= 500) left.push(item); }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(left));
  return q.length - left.length;
}

export function watchConnectivity() {
  return NetInfo.addEventListener((s) => { if (s.isConnected) flushQueue().catch(() => {}); });
}
