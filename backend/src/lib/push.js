import { prisma } from "../db.js";

// Push delivery via Expo's push service (which relays to Google FCM and Apple APNs).
const ENDPOINT = "https://exp.host/--/api/v2/push/send";

export async function pushToEmails(emails, { title, body, data = {}, urgent = false }) {
  if (!emails?.length) return { sent: 0 };
  const rows = await prisma.deviceToken.findMany({ where: { user_email: { in: emails } } });
  if (!rows.length) return { sent: 0 };
  const messages = rows.map((r) => ({
    to: r.token,
    title,
    body,
    data,
    sound: "default",
    priority: urgent ? "high" : "default",
    channelId: urgent ? "alerts" : "default",
  }));
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages.slice(i, i + 100)),
      });
      const json = await res.json().catch(() => ({}));
      const tickets = json.data || [];
      tickets.forEach((t, idx) => {
        if (t.status === "ok") sent += 1;
        else if (t.details?.error === "DeviceNotRegistered") {
          prisma.deviceToken.deleteMany({ where: { token: messages[i + idx].to } }).catch(() => {});
        }
      });
    } catch (e) {
      console.error("[push] failed:", e.message);
    }
  }
  return { sent };
}
