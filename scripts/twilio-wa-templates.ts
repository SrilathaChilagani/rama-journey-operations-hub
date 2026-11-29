// Creates the WhatsApp templates from src/lib/wa-templates.ts in Twilio's Content API (Rama Cares
// subaccount), submits each to WhatsApp for approval, and prints status + the env lines to set.
// Safe to re-run: existing templates (matched by name) are reused; re-run to check approval.
// Run: bun run wa:twilio-templates   (needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
// Approval needs a registered WhatsApp sender on the subaccount (not the sandbox).
import { WA_TEMPLATES } from "../src/lib/wa-templates";

const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
if (!sid || !token) {
  console.error("Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in .env.local");
  process.exit(1);
}
const api = "https://content.twilio.com/v1";
const headers = { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/json" };
const call = async <T>(path: string, init?: RequestInit) => {
  const res = await fetch(`${api}${path}`, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; code?: number };
  return { ok: res.ok, status: res.status, data };
};

type Content = { sid: string; friendly_name: string };
const listed = await call<{ contents?: Content[] }>("/Content?PageSize=200");
if (!listed.ok) {
  console.error(`Twilio refused the request (${listed.status}): ${listed.data.message}`);
  process.exit(1);
}
const existing = new Map((listed.data.contents ?? []).map((c) => [c.friendly_name, c.sid]));
const envLines: string[] = [];

for (const [name, t] of Object.entries(WA_TEMPLATES)) {
  let contentSid = existing.get(name);
  if (!contentSid) {
    const created = await call<Content>("/Content", {
      method: "POST",
      body: JSON.stringify({
        friendly_name: name,
        language: process.env.WHATSAPP_TEMPLATE_LANG || "en",
        variables: Object.fromEntries(t.example.map((v, i) => [String(i + 1), v])),
        types: { "twilio/text": { body: t.text } },
      }),
    });
    if (!created.ok) {
      console.log(`${name}: FAILED to create — ${created.data.message}`);
      continue;
    }
    contentSid = created.data.sid;
    console.log(`${name}: created ${contentSid}`);
  }
  envLines.push(`TWILIO_WA_CONTENT_${name.toUpperCase()}=${contentSid}`);

  type Approval = { whatsapp?: { status?: string; rejection_reason?: string; category?: string } };
  let approval = await call<Approval>(`/Content/${contentSid}/ApprovalRequests`);
  const status = approval.data.whatsapp?.status;
  if (!status || status === "unsubmitted") {
    const sub = await call<{ status?: string }>(`/Content/${contentSid}/ApprovalRequests/whatsapp`, {
      method: "POST",
      body: JSON.stringify({ name, category: "UTILITY" }),
    });
    if (!sub.ok) {
      console.log(`${name}: not submitted — ${sub.data.message}`);
      continue;
    }
    approval = await call<Approval>(`/Content/${contentSid}/ApprovalRequests`);
  }
  const w = approval.data.whatsapp ?? {};
  console.log(`${name}: WhatsApp approval ${w.status ?? "?"} [${w.category ?? "?"}]${w.rejection_reason ? ` — ${w.rejection_reason}` : ""}`);
}

console.log("\nEnv (set in .env.local and Vercel):\n" + envLines.join("\n"));
