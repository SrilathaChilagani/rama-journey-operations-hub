// Submits the WhatsApp templates in src/lib/wa-templates.ts to Meta for approval (skips ones that
// already exist) and prints each template's status. Re-run any time to check approval.
// Run: bun --env-file=.env.local scripts/wa-templates.ts
// Needs WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID (the WhatsApp Business Account ID).
import { WA_TEMPLATES } from "../src/lib/wa-templates";

const token = process.env.WHATSAPP_ACCESS_TOKEN;
const waba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
if (!token || !waba) {
  console.error("Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID in .env.local");
  process.exit(1);
}
const lang = process.env.WHATSAPP_TEMPLATE_LANG || "en";
const base = `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v23.0"}/${waba}/message_templates`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

type Existing = { name: string; language: string; status: string; category: string; rejected_reason?: string };
const listRes = await fetch(`${base}?fields=name,language,status,category,rejected_reason&limit=200`, { headers });
const listed = (await listRes.json()) as { data?: Existing[]; error?: { message: string } };
if (!listRes.ok) {
  console.error("Meta refused the request:", listed.error?.message);
  process.exit(1);
}
const existing = new Map((listed.data ?? []).filter((t) => t.language === lang).map((t) => [t.name, t]));

for (const [name, t] of Object.entries(WA_TEMPLATES)) {
  const have = existing.get(name);
  if (have) {
    const why = have.rejected_reason && have.rejected_reason !== "NONE" ? ` (${have.rejected_reason})` : "";
    console.log(`${name}: ${have.status} [${have.category}]${why}`);
    continue;
  }
  const res = await fetch(base, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name,
      language: lang,
      category: "UTILITY",
      components: [{ type: "BODY", text: t.text, example: { body_text: [t.example] } }],
    }),
  });
  const data = (await res.json()) as { status?: string; category?: string; error?: { message: string; error_user_msg?: string } };
  console.log(res.ok ? `${name}: submitted → ${data.status} [${data.category}]` : `${name}: FAILED — ${data.error?.error_user_msg ?? data.error?.message}`);
}
