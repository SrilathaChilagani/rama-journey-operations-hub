import { RamaLogo } from "@/components/rc/RamaLogo";
import { ContactLine } from "@/components/rc/ContactLine";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SITE_CONFIG } from "@/lib/site-config";

// DRAFT terms of service, written from how Rama Cares actually works (SOP, care plans & quotes,
// family portal, equipment). Every [Tn] marker is an open point for the lawyer / owner — the full
// list with questions is in docs/terms-legal-review.md. While SITE_CONFIG.termsStatus is "draft"
// the page shows a "not yet in force" banner, is noindex, and isn't linked from the footer.
const c = SITE_CONFIG;
const draft = c.termsStatus !== "approved";
const company = c.legalName || "Rama Cares";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of service — Rama Cares" },
      { name: "description", content: "The terms on which Rama Cares provides nurse-led home care, rehabilitation and equipment in Hyderabad." },
      ...(draft ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
  }),
  component: Terms,
});

/** An open point for the lawyer/owner. Visible (highlighted) only while the terms are a draft. */
function T({ n, children }: { n: number; children: ReactNode }) {
  if (!draft) return <>{children}</>;
  return <mark className="rounded bg-amber-100 px-1 text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" title={`Open point T${n} — see docs/terms-legal-review.md`}>[T{n}: {children}]</mark>;
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">{n}. {title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

function Terms() {
  return (
    <div className="patient-home min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-background">
        <div className="home-container flex h-20 items-center">
          <Link to="/" aria-label="Rama Cares home" className="flex items-center gap-2.5"><RamaLogo /></Link>
        </div>
      </header>
      <main className="home-container max-w-3xl py-14 md:py-20">
        {draft && (
          <div role="note" className="mb-8 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            <strong>Draft — not yet in force.</strong> These terms are being reviewed by our lawyer. Highlighted items marked [T1], [T2]… are still to be confirmed. Until this notice is removed, your written care plan and quote set out what we have agreed with you.
          </div>
        )}
        <p className="home-eyebrow">Terms of service</p>
        <h1 className="home-heading mt-3">The terms of our care</h1>
        <p className="mt-4 text-sm text-muted-foreground">{draft ? "Draft prepared" : "Last updated"} {c.termsUpdated}</p>

        <Section n={1} title="About these terms">
          <p>Rama Cares is a service of <strong className="text-foreground">{company}</strong> <T n={1}>registered office address and CIN</T> (“Rama Cares”, “we”, “us”). These terms apply when we provide care, nursing, rehabilitation or equipment to a patient at home in Hyderabad.</p>
          <p>“You” means the family member or other person who arranges care with us, and the patient who receives it. Where the patient cannot decide for themselves, the person who arranges care confirms they are entitled to do so on the patient's behalf <T n={2}>who may accept on a patient's behalf (guardian, power of attorney, next of kin)</T>.</p>
          <p>These terms, together with your <strong className="text-foreground">written care plan and quote</strong> and our <Link to="/privacy" className="underline hover:text-primary">privacy policy</Link>, make up our agreement. If the care plan and these terms differ, the care plan applies for that point. You accept them when you accept your care plan and quote — in person, in writing, on WhatsApp, by email or in the family portal <T n={3}>confirm each of these ways of accepting is binding</T>.</p>
        </Section>

        <Section n={2} title="Not an emergency service">
          <p><strong className="text-foreground">Rama Cares is not an emergency service. In a medical emergency, call 108</strong> (or your nearest hospital) first. Our staff follow written escalation rules — in a serious situation they call 108, then the family, then our Care Manager — but we cannot guarantee how quickly emergency services respond <T n={4}>emergency wording and limit of responsibility</T>.</p>
        </Section>

        <Section n={3} title="Our services">
          <p>We provide nurse-led home care in Hyderabad <T n={5}>service area — which localities / PIN codes</T>: care after a hospital stay, elderly care, rehabilitation through visiting therapists, and medical equipment and supplies to rent or buy. What we provide for your family is set out in your care plan.</p>
          <p>Every placement is supervised by a registered nurse, who visits on a schedule that depends on the level of care. Doctors decide treatment: our nurses and caregivers follow the patient's prescriptions and doctor's instructions and do not diagnose illness or change medicines <T n={6}>regulatory registrations to mention, e.g. establishment registration and nurse registration</T>.</p>
        </Section>

        <Section n={4} title="Assessment, care plan and quote">
          <p>Care always starts with a nurse assessment at home or in hospital. The nurse sets the level of care the patient needs. We then give you a written care plan and quote. Care starts only after you accept them, and the quote is valid until the date shown on it.</p>
          <p>If the patient's needs change, the nurse may reassess and change the level of care. If that changes the price, we will give you a revised care plan and quote to accept before the new price applies.</p>
          <p>Prices on our website are standard prices. The price that applies to you is the one in your accepted quote.</p>
        </Section>

        <Section n={5} title="Caregivers">
          <p>Our caregivers are trained and assessed before their first shift, and are supervised by our nurses <T n={7}>whether caregivers are our employees or contractors, and how to describe this</T>. We introduce a named backup caregiver in the first week so care can continue if your caregiver is unavailable.</p>
          <p>You can ask for a different caregiver at any time, and we will arrange a suitable replacement as soon as we reasonably can. We may also change a caregiver — for example if they are unwell, leave, or are no longer the right fit — and we will let you know.</p>
          <p>Please do not employ or pay our caregivers directly, during care or for <T n={8}>period, and any fee if a family hires a caregiver directly</T> after it ends.</p>
        </Section>

        <Section n={6} title="What caregivers do and don't do">
          <p>Caregivers carry out the care in the care plan: personal care, help with meals and mobility, medicine reminders, monitoring and reporting, and companionship. They will not <T n={9}>confirm the list</T>: carry out medical procedures beyond their training; change medicines or doses; handle your money, cards or valuables; do general household work unrelated to the patient; drive the patient; or stay beyond their agreed shift without arrangement.</p>
        </Section>

        <Section n={7} title="Your responsibilities">
          <ul className="list-disc space-y-1 pl-5">
            <li>Give us accurate, complete information about the patient's health, medicines, allergies and needs, and tell us promptly when anything changes.</li>
            <li>Provide prescriptions, medicines and medical supplies the patient needs, unless your care plan says we provide them.</li>
            <li>Keep the home safe for the patient and our staff, and let staff take breaks. For live-in care, provide <T n={10}>what the family provides a live-in caregiver — rest space, meals</T>.</li>
            <li>Treat our staff with respect. We do not tolerate abuse, harassment or discrimination, and may withdraw staff or end care if it happens.</li>
          </ul>
        </Section>

        <Section n={8} title="Prices, payment and taxes">
          <p>You pay the amounts in your accepted quote. <T n={11}>payment terms — advance or deposit, billing cycle, due date, payment methods, late payment</T></p>
          <p>Taxes such as GST are charged where they apply, as shown on your quote and invoice <T n={12}>which of our services carry GST — for the CA</T>.</p>
        </Section>

        <Section n={9} title="Changes, pauses, cancellation and refunds">
          <p><T n={13}>cancelling before care starts; notice to end care; pausing when the patient is admitted to hospital; refund of any advance or unused days</T></p>
          <p>We may pause or end care, with notice where possible, if fees are unpaid, if the home is unsafe for the patient or our staff, or if the patient needs a level of care we cannot safely provide at home — in which case we will help you arrange suitable care <T n={14}>notice periods and wording for ending care</T>.</p>
        </Section>

        <Section n={10} title="Equipment rental and sale">
          <p>Equipment we rent stays our property. <T n={15}>deposit, delivery and pick-up, minimum rental period, care of the equipment, damage or loss, returns, and refunds for equipment you buy</T></p>
        </Section>

        <Section n={11} title="Family portal and WhatsApp">
          <p>Family members we add for a patient can sign in to the family portal with their own mobile number. Keep your sign-in to yourself. The portal and our WhatsApp messages keep you informed; they are not a way to request emergency help. You can stop WhatsApp updates in the portal or by replying STOP.</p>
        </Section>

        <Section n={12} title="Complaints">
          <p>If something isn't right, tell us — through the family portal (raise a concern), on WhatsApp, or by calling or emailing us. We acknowledge complaints within 2 hours and resolve them, or agree a plan with you, within 48 hours. If you are not satisfied, contact our grievance officer (details below).</p>
        </Section>

        <Section n={13} title="Our responsibility to you">
          <p>We provide our services with reasonable care and skill, through trained staff supervised by registered nurses. <T n={16}>limits of liability, exclusions, insurance and indemnity — what the law allows for home healthcare</T></p>
          <p>Nothing in these terms limits any rights you have under Indian consumer law that cannot be limited.</p>
        </Section>

        <Section n={14} title="Events outside our control">
          <p>We are not responsible for delays or failure to provide care caused by events outside our reasonable control <T n={17}>force majeure wording</T>. We will tell you as soon as we can and work with you to keep the patient safe.</p>
        </Section>

        <Section n={15} title="Changes to these terms">
          <p>We may update these terms. We will tell families receiving care about important changes <T n={18}>how much notice, and how</T>. The terms that apply to your care are the ones in force when you accepted your care plan, until you accept a new care plan.</p>
        </Section>

        <Section n={16} title="Law and disputes">
          <p>These terms are governed by the laws of India. <T n={19}>courts or arbitration, and the seat — e.g. Hyderabad</T></p>
        </Section>

        <Section n={17} title="Contact us">
          <p>{company}, operating Rama Cares <T n={1}>registered office address</T></p>
          <ContactLine className="text-[15px]" />
          {c.grievanceOfficerName && <p>Grievance officer: {c.grievanceOfficerName}{c.privacyEmail && `, ${c.privacyEmail}`}{c.privacyPhone && `, ${c.privacyPhone}`}</p>}
        </Section>

        <p className="mt-14 text-sm"><Link to="/" className="inline-block py-2 text-primary underline">← Back to Rama Cares</Link></p>
      </main>
    </div>
  );
}
