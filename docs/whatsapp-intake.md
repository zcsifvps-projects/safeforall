# WhatsApp intake reference

The current API responds to WhatsApp intake with HTTP 501. This archived conversation flow preserves the prompts, restart and stop commands, quick report, anonymous or named report, case creation and staff notifications for future implementation.

The example uses a supplied record store and a reply callback. The original transport accepted Africa’s Talking form posts and Meta-shaped JSON. Replies used the Africa’s Talking WhatsApp message endpoint with the configured sender, recipient and message body. The sample is outside the application and has no network entry point.

Before reconnecting this flow, verify incoming provider signatures, handle duplicate deliveries, and adapt the record fields to the current Prisma schema. In particular the quick-report branch below uses the historical status `open` and field `reporter_phone`. Review the prompts and contact numbers before use.

```js
const INCIDENT_OPTIONS = [
  { key: "1", value: "physical_violence", label: "Physical violence" },
  { key: "2", value: "sexual_violence", label: "Sexual violence" },
  { key: "3", value: "sexual_harassment", label: "Sexual harassment" },
  { key: "4", value: "emotional_abuse", label: "Emotional abuse" },
  { key: "5", value: "online_abuse", label: "Online abuse" },
  { key: "6", value: "stalking", label: "Stalking" },
  { key: "7", value: "trafficking", label: "Trafficking" },
  { key: "8", value: "forced_marriage", label: "Forced marriage" },
  { key: "9", value: "other", label: "Other" },
];

function maskPhone(phone) {
  if (!phone) return "ANON";
  const digits = phone.replace(/\D/g, "");
  return `WA-${digits.slice(0, 3)}***${digits.slice(-2)}`;
}

// Parse inbound message — supports both AT (form) and Meta (JSON) shapes
async function parseInbound(req) {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const body = await req.json();
    // Meta WhatsApp Cloud API
    if (body.entry) {
      const msg = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
      if (msg) return { from: `+${msg.from}`, text: msg.text?.body || "" };
    }
    // Generic JSON
    if (body.from && (body.text || body.body)) {
      return { from: body.from, text: body.text || body.body };
    }
  }
  // Africa's Talking form-encoded
  const form = await req.formData();
  return {
    from: form.get("from") || "",
    text: (form.get("text") || form.get("message") || "").toString().trim(),
  };
}

const greeting = `🙏 Hello, you've reached BEKA.
You are not alone. This is a free, confidential service under the Anti-GBV Act.

Reply *HELP* anytime to restart, or *STOP* to end.

What kind of incident would you like to report?
${INCIDENT_OPTIONS.map((o) => `${o.key}. ${o.label}`).join("\n")}

Reply with the number (1-9).`;

function nextPrompt(step) {
  switch (step) {
    case "description":
      return "Thank you. Please describe what happened in your own words. Include as much or as little detail as you feel safe sharing.";
    case "location":
      return "Where did this happen? You can share the area, district, or address (e.g. 'Kabwata, Lusaka').";
    case "anonymous_choice":
      return "Would you like to report this *anonymously* or share your name?\n\nReply *1* for Anonymous\nReply *2* to share your name";
    case "name":
      return "Please share your first name (or how you'd like to be called):";
    default:
      return greeting;
  }
}

async function getOrCreateSession(records, phone) {
  const existing = await records.WhatsAppSession.filter(
    { phone, is_active: true },
    "-created_date",
    1
  );
  if (existing.length > 0) return existing[0];
  return records.WhatsAppSession.create({
    phone,
    phone_masked: maskPhone(phone),
    step: "greeting",
    draft: {},
    is_active: true,
  });
}

async function submitCase(records, session) {
  const masked = session.phone_masked;
  const d = session.draft || {};
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  const caseRef = `GBV-${year}-${rand}`;

  // Find a default response unit
  const units = await records.ResponseUnit.filter({ is_active: true }, "-created_date", 1);
  const unit = units[0];

  const newCase = await records.Case.create({
    case_id: caseRef,
    incident_type: d.incident_type || "other",
    description: d.description || "(no description)",
    status: "received",
    risk_level: "high",
    is_anonymous: !!d.is_anonymous,
    survivor_name: d.is_anonymous ? "" : (d.name || masked),
    survivor_contact: masked, // store masked WA ref, never raw
    location_description: d.location || "",
    channel: "whatsapp",
    report_source: "report",
    assigned_unit_id: unit?.id || null,
    assigned_unit_name: unit?.name || null,
  });

  await records.CaseUpdate.create({
    case_id: newCase.id,
    update_type: "status_change",
    note: `Report received via WhatsApp from ${masked}.`,
    new_value: "received",
    updated_by_name: "WhatsApp Bot",
  });

  // Notify responders + admins (in-app)
  const [responders, admins] = await Promise.all([
    records.User.filter({ role: "responder" }),
    records.User.filter({ role: "admin" }),
  ]);
  for (const u of [...responders, ...admins]) {
    await records.Notification.create({
      recipient_email: u.email,
      title: `📱 New WhatsApp report`,
      body: `Case ${caseRef} from ${masked}. ${(d.incident_type || "other").replace(/_/g, " ")}.`,
      type: "case_update",
      related_case_id: newCase.id,
    });
  }

  await records.WhatsAppSession.update(session.id, {
    step: "submitted",
    is_active: false,
    linked_case_id: newCase.id,
  });

  return caseRef;
}

async function handleInbound(req, records, sendWA) {
  try {
    if (req.method === "GET") {
      // Webhook verification (Meta-style)
      const url = new URL(req.url);
      const challenge = url.searchParams.get("hub.challenge");
      if (challenge) return new Response(challenge, { status: 200 });
      return Response.json({ ok: true });
    }

    const { from, text } = await parseInbound(req);
    if (!from || !text) {
      return Response.json({ ok: true, ignored: true });
    }

    const lower = text.toLowerCase().trim();

    // Quick "report ..." intent — single-message report via WhatsApp
    if (lower.startsWith("report")) {
      const year = new Date().getFullYear();
      const rand = Math.floor(1000 + Math.random() * 9000);
      const caseRef = `GBV-${year}-${rand}`;
      const newCase = await records.Case.create({
        case_id: caseRef,
        incident_type: "other",
        status: "open",
        channel: "whatsapp",
        reporter_phone: from,
        description: text,
        is_anonymous: false,
      });
      await sendWA(from, `Thank you. Your report has been received. A case worker will follow up shortly. Reference: ${newCase.case_id}`);
      return Response.json({ ok: true, reported: newCase.case_id });
    }

    const session = await getOrCreateSession(records, from);

    // Restart command
    if (lower === "help" || lower === "restart") {
      await records.WhatsAppSession.update(session.id, {
        step: "incident_type",
        draft: {},
      });
      await sendWA(from, greeting);
      return Response.json({ ok: true, action: "restart" });
    }
    if (lower === "stop") {
      await records.WhatsAppSession.update(session.id, { is_active: false });
      await sendWA(from, "You've ended the session. Reply anytime to start again. Stay safe. 🙏");
      return Response.json({ ok: true, action: "stop" });
    }

    let step = session.step;
    const draft = { ...(session.draft || {}) };

    // First contact → send greeting and move to incident_type
    if (step === "greeting") {
      await records.WhatsAppSession.update(session.id, { step: "incident_type" });
      await sendWA(from, greeting);
      return Response.json({ ok: true, step: "incident_type" });
    }

    if (step === "incident_type") {
      const opt = INCIDENT_OPTIONS.find((o) => o.key === lower);
      if (!opt) {
        await sendWA(from, `Please reply with a number from 1 to 8.\n\n${INCIDENT_OPTIONS.map((o) => `${o.key}. ${o.label}`).join("\n")}`);
        return Response.json({ ok: true, retry: true });
      }
      draft.incident_type = opt.value;
      step = "description";
      await records.WhatsAppSession.update(session.id, { step, draft });
      await sendWA(from, nextPrompt(step));
      return Response.json({ ok: true, step });
    }

    if (step === "description") {
      draft.description = text.slice(0, 2000);
      step = "location";
      await records.WhatsAppSession.update(session.id, { step, draft });
      await sendWA(from, nextPrompt(step));
      return Response.json({ ok: true, step });
    }

    if (step === "location") {
      draft.location = text.slice(0, 500);
      step = "anonymous_choice";
      await records.WhatsAppSession.update(session.id, { step, draft });
      await sendWA(from, nextPrompt(step));
      return Response.json({ ok: true, step });
    }

    if (step === "anonymous_choice") {
      if (lower === "1") {
        draft.is_anonymous = true;
        const updated = await records.WhatsAppSession.update(session.id, { step: "anonymous_choice", draft });
        const caseRef = await submitCase(records, { ...updated, draft });
        await sendWA(from, `✅ Your report has been received.\n\nCase reference: *${caseRef}*\n\nA responder will follow up. If you are in immediate danger, call *116* (VSU hotline) or *991*.`);
        return Response.json({ ok: true, submitted: caseRef });
      }
      if (lower === "2") {
        draft.is_anonymous = false;
        step = "name";
        await records.WhatsAppSession.update(session.id, { step, draft });
        await sendWA(from, nextPrompt(step));
        return Response.json({ ok: true, step });
      }
      await sendWA(from, "Please reply *1* for Anonymous or *2* to share your name.");
      return Response.json({ ok: true, retry: true });
    }

    if (step === "name") {
      draft.name = text.slice(0, 100);
      const updated = await records.WhatsAppSession.update(session.id, { step: "name", draft });
      const caseRef = await submitCase(records, { ...updated, draft });
      await sendWA(from, `✅ Thank you, ${draft.name}. Your report has been received.\n\nCase reference: *${caseRef}*\n\nA responder will follow up. If you are in immediate danger, call *116* (VSU hotline) or *991*.`);
      return Response.json({ ok: true, submitted: caseRef });
    }

    // submitted or unknown — restart
    await sendWA(from, "Reply *HELP* to start a new report.");
    return Response.json({ ok: true, idle: true });
  } catch (error) {
    console.error("whatsappWebhook error:", error.message, error.stack);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

```
