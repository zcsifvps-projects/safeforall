import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { api, getToken } from "./api";

const KEY = "beka_queue";
const read = async () => JSON.parse((await AsyncStorage.getItem(KEY)) || "[]");
// Serialize storage edits so a reconnect cannot overwrite a newly queued report.
// Keep network retries on a separate chain so a slow request does not block saving.
let writes = Promise.resolve();
let drain = Promise.resolve();

function update(change) {
  const next = writes.then(async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(change(await read())));
  });
  writes = next.catch(() => {});
  return next;
}

export async function pendingPanic(owner) {
  await writes;
  return (await read()).find((item) => item.fn === "triggerEmergency" && (!item.owner || item.owner === owner));
}

export function enqueue(fn, payload, owner) {
  return update((items) => [...items, { id: `${Date.now()}-${Math.random()}`, fn, payload, owner, ts: Date.now() }]);
}

export function flushQueue(owner, deliverPanic, onPanic) {
  const token = getToken();
  const run = drain.then(async () => {
    await writes;
    for (const item of await read()) {
      if (!token || getToken() !== token) return;
      if (item.owner && item.owner !== owner) continue;
      const panic = item.fn === "triggerEmergency";
      let outcome;
      try {
        if (panic) outcome = { result: await deliverPanic(item.payload) };
        else await api("POST", `/functions/${item.fn}`, item.payload);
      } catch (error) {
        if (error.network || error.status >= 500 || error.status === 401 || error.status === 429) continue;
        outcome = { error: error.message };
      }
      await update((items) => items.filter((x) => !(x.id === item.id && x.ts === item.ts && x.fn === item.fn &&
        x.payload.client_idempotency_key === item.payload.client_idempotency_key)));
      if (panic && getToken() === token) onPanic(outcome, item.payload.is_silent);
    }
  });
  drain = run.catch(() => {});
  return run;
}

export function watchConnectivity(retry) {
  return NetInfo.addEventListener((s) => {
    if (s.isConnected && s.isInternetReachable !== false) retry();
  });
}
