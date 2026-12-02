import { useEffect, useRef, useState } from "react";
import { getCancelWindow } from "./prefs";

// Only the active countdown can submit. Cancelling or unmounting invalidates its callbacks.
export function usePanicCountdown(submit, onTick) {
  const active = useRef(null);
  const [seconds, setSeconds] = useState(null);

  function clear() {
    if (active.current) clearInterval(active.current.timer);
    active.current = null;
  }
  useEffect(() => clear, []);

  function cancel() {
    if (!active.current || active.current.sending) return false;
    clear();
    setSeconds(null);
    return true;
  }

  async function start() {
    if (active.current) return;
    const attempt = {};
    active.current = attempt;
    const duration = await getCancelWindow().catch(() => 3);
    if (active.current !== attempt) return;
    setSeconds(duration);
    const deadline = Date.now() + duration * 1000;
    attempt.timer = setInterval(async () => {
      if (active.current !== attempt || attempt.sending) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (remaining > 0) {
        setSeconds(remaining);
        onTick?.();
        return;
      }
      clearInterval(attempt.timer);
      attempt.sending = true;
      setSeconds(null);
      try { await submit(); } finally { if (active.current === attempt) clear(); }
    }, 1000);
  }

  return { seconds, start, cancel };
}
