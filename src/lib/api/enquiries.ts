// Server functions for enquiries. Handlers run only on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Refusal } from "@/lib/errors";
import { LEAD_STATUSES, leadStatusBlockReason, type LeadStatus } from "@/lib/leads";
import { requestIpHash } from "@/server/request";
import { enquiryDecision, enquirySchema, phoneKey } from "@/lib/enquiry";
import { requireStaff } from "@/server/auth";
import { query } from "@/server/db";
import { enquiryAlert } from "@/lib/notify-messages";
import { baseUrl, notifyStaff } from "@/server/notify";
import { auditedQuery } from "@/server/audit";

export type SubmitResult = { ok: true; repeat?: boolean } | { ok: false; reason: "too-many" };

export const submitEnquiry = createServerFn({ method: "POST" })
  .validator(enquirySchema)
  .handler(async ({ data }): Promise<SubmitResult> => {
    if (data.website) return { ok: true }; // bot — pretend success, store nothing
    const ipHash = requestIpHash();
    const key = phoneKey(data.guardianPhone);
    const [counts] = await query<{ same_phone: number; same_ip: number; alerts: number }>(
      `select (select count(*) from enquiries where phone_key = $1 and created_at > now() - interval '24 hours')::int as same_phone,
              (select count(*) from enquiries where $2::text is not null and ip_hash = $2 and created_at > now() - interval '1 hour')::int as same_ip,
              (select count(*) from enquiries where alerted and created_at > now() - interval '1 hour')::int as alerts`,
      [key, ipHash],
    );
    const decision = enquiryDecision({
      samePhoneToday: counts!.same_phone, sameIpLastHour: counts!.same_ip, alertsLastHour: counts!.alerts,
    });
    if (decision.action === "too-many") return { ok: false, reason: "too-many" };
    if (decision.action === "duplicate") return { ok: true, repeat: true };
    await query(
      `insert into enquiries (patient_name, patient_age, condition, guardian_name, guardian_phone, service_line, ip_hash, phone_key, alerted)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [data.name, data.age, data.condition, data.guardian, data.guardianPhone, data.serviceLine, ipHash, key, decision.alert],
    );
    if (decision.alert) await notifyStaff("enquiry_new", enquiryAlert(data, baseUrl()));
    return { ok: true, repeat: counts!.same_phone > 0 };
  });

export type EnquiryNote = { id: string; body: string; by: string | null; at: string };
export type EnquiryRow = {
  id: string;
  patient_name: string;
  patient_age: string;
  condition: string;
  guardian_name: string;
  guardian_phone: string;
  service_line: string;
  status: LeadStatus;
  follow_up_on: string | null;
  lost_reason: string;
  created_at: string;
  notes: EnquiryNote[];
};

export const listEnquiries = createServerFn({ method: "GET" }).handler(async () => {
  await requireStaff();
  return query<EnquiryRow>(
    `select e.id, e.patient_name, e.patient_age, e.condition, e.guardian_name, e.guardian_phone,
            e.service_line, e.status, e.follow_up_on::text as follow_up_on, e.lost_reason, e.created_at::text as created_at,
            coalesce((select json_agg(json_build_object('id', n.id, 'body', n.body, 'by', u.name, 'at', n.created_at) order by n.created_at)
                        from enquiry_notes n left join staff_users u on u.id = n.created_by where n.enquiry_id = e.id), '[]'::json) as notes
       from enquiries e order by e.created_at desc limit 500`,
  );
});

const enquiryId = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Move a lead along: contacted, follow-up (needs a date), lost (needs a reason), or back to new. */
export const setEnquiryStatus = createServerFn({ method: "POST" })
  .validator(z.object({ id: enquiryId, status: z.enum(LEAD_STATUSES), lostReason: z.string().trim().max(200).default(""), followUpOn: date.nullable().default(null) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const blocked = leadStatusBlockReason(data.status, data.lostReason, data.followUpOn);
    if (blocked) throw new Refusal(blocked);
    const fields: ("status" | "lost_reason" | "follow_up")[] = ["status"];
    if (data.status === "lost") fields.push("lost_reason");
    if (data.status === "follow_up") fields.push("follow_up");
    await auditedQuery(
      `update enquiries set status = $2, lost_reason = case when $2 = 'lost' then $3 else '' end,
              follow_up_on = case when $2 = 'follow_up' then $4::date when $2 in ('lost', 'converted') then null else follow_up_on end,
              updated_at = now()
        where id = $1 returning id`, [data.id, data.status, data.lostReason, data.followUpOn],
      { actor: staff, action: "enquiry.status_changed", targetType: "enquiry", details: { fields } });
    return { ok: true as const };
  });

export const setEnquiryFollowUp = createServerFn({ method: "POST" })
  .validator(z.object({ id: enquiryId, followUpOn: date.nullable() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await auditedQuery(
      `update enquiries set follow_up_on = $2::date,
              status = case when $2::date is not null and status in ('new', 'contacted') then 'follow_up' else status end,
              updated_at = now()
        where id = $1 and status not in ('converted', 'lost') returning id`, [data.id, data.followUpOn],
      { actor: staff, action: "enquiry.follow_up_set", targetType: "enquiry", details: { fields: ["follow_up"] } });
    return { ok: true as const };
  });

/** Call notes and anything said by the family, so the next person picks up where you left off. */
export const addEnquiryNote = createServerFn({ method: "POST" })
  .validator(z.object({ id: enquiryId, body: z.string().trim().min(1).max(2000) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const [e] = await query<{ status: LeadStatus }>(`select status from enquiries where id = $1`, [data.id]);
    if (!e) throw new Refusal("That enquiry no longer exists. Refresh the page.");
    await auditedQuery(
      `insert into enquiry_notes (enquiry_id, body, created_by) values ($1, $2, $3) returning id`, [data.id, data.body, staff.id],
      { actor: staff, action: "enquiry.note_added", targetType: "enquiry", targetId: data.id, details: { fields: ["note"] } });
    // Talking to a new lead means they've been contacted.
    if (e.status === "new") await query(`update enquiries set status = 'contacted', updated_at = now() where id = $1`, [data.id]);
    return { ok: true as const };
  });
