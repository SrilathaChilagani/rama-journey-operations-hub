import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, Filter, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell, Badge, head, inputCls, useSignedInStaff } from "@/components/rc/AppShell";
import { Button } from "@/components/ui/button";
import { ACTION_LABELS, AUDIT_ACTIONS, auditFilterSchema, type AuditFilters, type AuditRow } from "@/lib/audit";
import { listAudit } from "@/lib/api/audit";

export const Route = createFileRoute("/audit")({
  head: head("Audit log", "Admin review of Rama Cares staff sign-ins, failed login attempts and console activity."),
  component: () => <AppShell title="Audit log" loadConsoleData={false}><AdminAudit /></AppShell>,
});

function AdminAudit() {
  const me = useSignedInStaff();
  if (me?.role !== "admin") return <div role="alert" className="flex items-start gap-3 border-t border-border py-6"><ShieldCheck className="size-5 shrink-0 text-muted-foreground" /><p className="text-sm text-muted-foreground">Only admins can review staff activity.</p></div>;
  return <AuditReview />;
}

const EMPTY = { actorId: "", category: "", action: "", outcome: "", from: "", to: "" };
const REASONS: Record<string, string> = { invalid_credentials: "Invalid credentials", locked: "Account locked", wrong_code: "SMS code not accepted", expired_code: "Expired or exhausted challenge", sms_unavailable: "SMS service unavailable" };
const METHODS: Record<string, string> = { password: "Password", trusted_device: "Trusted device", sms: "Password + SMS" };

function AuditReview() {
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState<AuditFilters>({});
  const [validation, setValidation] = useState<string | null>(null);
  const fetchAudit = useServerFn(listAudit);
  const query = useInfiniteQuery({
    queryKey: ["staff-audit", filters],
    initialPageParam: undefined as AuditFilters["cursor"],
    queryFn: ({ pageParam }) => fetchAudit({ data: { ...filters, ...(pageParam ? { cursor: pageParam } : {}) } }),
    getNextPageParam: (last) => last.next,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  const actors = query.data?.pages[0]?.actors ?? [];
  const disabled = query.data?.pages[0]?.enabled === false;
  const change = (key: keyof typeof EMPTY, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const apply = (event: FormEvent) => {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(draft).filter(([, value]) => value));
    const parsed = auditFilterSchema.safeParse(values);
    if (!parsed.success) { setValidation(parsed.error.issues[0]?.message ?? "Check the filters"); return; }
    setValidation(null);
    setFilters(parsed.data);
  };
  return <>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-5">
      <div className="min-w-0"><p className="text-sm font-medium">Staff activity</p><p className="mt-1 text-xs text-muted-foreground">All times in India Standard Time</p></div>
      <Button variant="outline" size="icon" className="size-11 shrink-0" title="Refresh activity" aria-label="Refresh activity" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className={query.isFetching ? "animate-spin motion-reduce:animate-none" : ""} /></Button>
    </div>
    <form onSubmit={apply} className="grid min-w-0 gap-4 border-b border-border py-5 sm:grid-cols-2 xl:grid-cols-3">
      <label className="min-w-0 text-xs font-medium">Staff / account<select className={`mt-2 min-h-11 text-base sm:text-sm ${inputCls}`} value={draft.actorId} onChange={(e) => change("actorId", e.target.value)}><option value="">All accounts</option>{actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.name}</option>)}</select></label>
      <label className="min-w-0 text-xs font-medium">Category<select className={`mt-2 min-h-11 text-base sm:text-sm ${inputCls}`} value={draft.category} onChange={(e) => change("category", e.target.value)}><option value="">All activity</option><option value="sign-in">Sign-ins & sign-outs</option><option value="staff">Staff logins</option><option value="care">Console changes</option></select></label>
      <label className="min-w-0 text-xs font-medium">Action<select className={`mt-2 min-h-11 text-base sm:text-sm ${inputCls}`} value={draft.action} onChange={(e) => change("action", e.target.value)}><option value="">All actions</option>{AUDIT_ACTIONS.map((action) => <option key={action} value={action}>{ACTION_LABELS[action]}</option>)}</select></label>
      <label className="min-w-0 text-xs font-medium">Outcome<select className={`mt-2 min-h-11 text-base sm:text-sm ${inputCls}`} value={draft.outcome} onChange={(e) => change("outcome", e.target.value)}><option value="">All outcomes</option><option value="success">Success</option><option value="failure">Failure</option></select></label>
      <label className="min-w-0 text-xs font-medium">From date<input type="date" className={`mt-2 min-h-11 min-w-0 ${inputCls}`} value={draft.from} onChange={(e) => change("from", e.target.value)} /></label>
      <label className="min-w-0 text-xs font-medium">To date<input type="date" className={`mt-2 min-h-11 min-w-0 ${inputCls}`} value={draft.to} onChange={(e) => change("to", e.target.value)} /></label>
      <div className="flex items-center gap-3 sm:col-span-2 xl:col-span-3"><Button type="submit" className="min-h-11"><Filter /> Apply filters</Button><Button type="button" variant="ghost" className="min-h-11" onClick={() => { setDraft(EMPTY); setFilters({}); setValidation(null); }}>Clear</Button></div>
      {validation && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-3">{validation}</p>}
    </form>
    {query.isPending && <p role="status" className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Loading activity…</p>}
    {query.isError && <div role="alert" className="py-8"><p className="text-sm text-destructive">Couldn't load activity. Check your access and try again.</p><Button variant="outline" className="mt-4 min-h-11" onClick={() => void query.refetch()}><RefreshCw /> Retry</Button></div>}
    {disabled && <p role="status" className="py-8 text-sm text-muted-foreground">Activity recording is not enabled yet. The audit update needs to be activated on your live site.</p>}
    {!disabled && !query.isPending && !query.isError && rows.length === 0 && <p role="status" className="py-12 text-sm text-muted-foreground">No activity matches these filters.</p>}
    {rows.length > 0 && <>
      <p role="status" className="py-4 text-xs text-muted-foreground">{rows.length} events loaded</p>
      <div className="hidden grid-cols-[160px_minmax(0,1fr)_minmax(0,1.2fr)_100px_44px] gap-4 border-b border-border pb-3 text-xs font-medium text-muted-foreground lg:grid"><span>Time (IST)</span><span>Staff / account</span><span>Activity</span><span>Outcome</span><span className="sr-only">Details</span></div>
      <div>{rows.map((row) => <EventRow key={row.id} row={row} />)}</div>
      {query.hasNextPage && <Button variant="outline" className="mt-6 min-h-11 w-full sm:w-auto" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ChevronDown />} Load older activity</Button>}
    </>}
  </>;
}

function EventRow({ row }: { row: AuditRow }) {
  const [open, setOpen] = useState(false);
  const actor = row.actorName ?? (row.actorId ? "Former staff account" : "Unrecognized account");
  return <article className="min-w-0 border-b border-border py-4">
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,1.2fr)_100px_44px] lg:items-center lg:gap-4">
      <time dateTime={row.at} className="col-span-2 text-xs leading-5 text-muted-foreground lg:col-span-1">{new Date(row.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" })}</time>
      <div className="min-w-0"><p className="break-words text-sm font-medium">{actor}</p>{row.actorEmail && <p className="mt-1 break-all text-xs text-muted-foreground">{row.actorEmail}</p>}</div>
      <div className="col-start-1 min-w-0 lg:col-start-auto"><p className="text-sm">{ACTION_LABELS[row.action]}</p><p className="mt-1 break-words text-xs text-muted-foreground">{row.targetType.replaceAll("_", " ")}{row.targetId ? ` · ${row.targetId.slice(0, 8)}` : ""}</p></div>
      <div className="col-start-2 row-start-2 shrink-0 lg:col-start-auto lg:row-start-auto"><Badge tone={row.outcome === "success" ? "green" : "red"}>{row.outcome === "success" ? "Success" : "Failure"}</Badge></div>
      <Button variant="ghost" size="icon" className="col-start-2 row-start-3 size-11 shrink-0 lg:col-start-auto lg:row-start-auto" aria-label={`Details for ${ACTION_LABELS[row.action]}`} title="Event details" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown className={open ? "rotate-180" : ""} /></Button>
    </div>
    {open && <dl className="mt-4 grid min-w-0 gap-3 border-t border-border pt-4 text-xs sm:grid-cols-2">
      <div><dt className="text-muted-foreground">Event ID</dt><dd className="mt-1 break-all font-mono">{row.id}</dd></div>
      {row.actorId && <div><dt className="text-muted-foreground">Staff / account ID</dt><dd className="mt-1 break-all font-mono">{row.actorId}</dd></div>}
      {row.targetId && <div><dt className="text-muted-foreground">Record ID</dt><dd className="mt-1 break-all font-mono">{row.targetId}</dd></div>}
      {row.details.fields?.length ? <div><dt className="text-muted-foreground">Fields changed</dt><dd className="mt-1">{row.details.fields.map((field) => field.replaceAll("_", " ")).join(", ")}</dd></div> : null}
      {row.details.reason && <div><dt className="text-muted-foreground">Reason</dt><dd className="mt-1">{REASONS[row.details.reason]}</dd></div>}
      {row.details.method && <div><dt className="text-muted-foreground">Sign-in method</dt><dd className="mt-1">{METHODS[row.details.method]}</dd></div>}
      {row.loginKey && <div><dt className="text-muted-foreground">Attempted-account fingerprint</dt><dd className="mt-1 break-all font-mono">{row.loginKey}</dd></div>}
    </dl>}
  </article>;
}