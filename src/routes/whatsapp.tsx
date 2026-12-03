import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls } from "@/components/rc/AppShell";
import { getWhatsAppConversation, listWhatsAppConversations, markWhatsAppHandled, sendWhatsAppReply } from "@/lib/api/whatsapp";
import { MAX_REPLY_LENGTH, type Conversation, type InboxMessage } from "@/lib/whatsapp-inbox";

export const Route = createFileRoute("/whatsapp")({
  head: head("WhatsApp inbox", "Messages families send to the Rama Cares WhatsApp number, and staff replies."),
  component: () => (
    <AppShell title="WhatsApp inbox" subtitle="Messages sent to the Rama Cares WhatsApp number. Reply within 24 hours of the family's last message — after that WhatsApp only allows a phone call." loadConsoleData={false}>
      <Inbox />
    </AppShell>
  ),
});

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const label = (c: { phone: string; contacts: { name: string; patient: string }[] }) =>
  c.contacts.length ? `${c.contacts[0]!.name} · ${[...new Set(c.contacts.map((x) => x.patient))].join(", ")}` : `${c.phone} · not a registered family contact`;

function Inbox() {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const refresh = useCallback(() => listWhatsAppConversations().then(setList, () => setList((l) => l ?? [])), []);
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  if (!list) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (list.length === 0) return <Card><p className="text-sm text-muted-foreground">No WhatsApp messages yet. When a family messages the Rama Cares number, it appears here and staff get an email.</p></Card>;
  const current = list.find((c) => c.phone === selected);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <div className={`space-y-2 ${current ? "hidden lg:block" : ""}`}>
        {list.map((c) => (
          <button key={c.phone} onClick={() => setSelected(c.phone)} aria-current={c.phone === selected}
            className={`w-full rounded-lg border p-3 text-left ${c.phone === selected ? "border-primary bg-secondary" : "border-border bg-card hover:bg-muted"}`}>
            <span className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-medium">{label(c)}</span>
              {c.open > 0 && <Badge tone="amber">{c.open} new</Badge>}
            </span>
            <span className="mt-1 block truncate text-xs text-muted-foreground">{c.lastDirection === "out" ? "You: " : ""}{c.lastBody || "(attachment)"}</span>
            <span className="mt-1 block text-[11px] text-muted-foreground">{when(c.lastAt)}</span>
          </button>
        ))}
      </div>
      {current ? <Thread key={current.phone} conversation={current} onBack={() => setSelected(null)} onChange={refresh} /> :
        <Card className="hidden lg:block"><p className="text-sm text-muted-foreground">Choose a conversation.</p></Card>}
    </div>
  );
}

function Thread({ conversation, onBack, onChange }: { conversation: Conversation; onBack: () => void; onChange: () => void }) {
  const [data, setData] = useState<{ messages: InboxMessage[]; canReply: boolean } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => getWhatsAppConversation({ data: { phone: conversation.phone } }).then(setData, () => setError("Couldn't load this conversation.")), [conversation.phone]);
  useEffect(() => { void load(); }, [load, conversation.lastAt]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await sendWhatsAppReply({ data: { phone: conversation.phone, text } });
      setText(""); await load(); onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The reply couldn't be sent.");
    } finally { setBusy(false); }
  };
  const handled = async () => {
    setBusy(true); setError(null);
    try { await markWhatsAppHandled({ data: { phone: conversation.phone } }); await load(); onChange(); }
    catch { setError("Couldn't mark this as handled."); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
        <div className="min-w-0">
          <button onClick={onBack} className="mb-1 text-xs text-muted-foreground underline lg:hidden">← All conversations</button>
          <p className="text-sm font-medium">{label(conversation)}</p>
          <p className="text-xs text-muted-foreground">{conversation.phone}</p>
        </div>
        {conversation.open > 0 && <button onClick={handled} disabled={busy} className="rounded-md border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">Mark handled</button>}
      </div>
      {!data ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : (
        <>
          <ol className="mt-4 max-h-[55vh] space-y-3 overflow-y-auto pr-1">
            {data.messages.map((m) => (
              <li key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.direction === "out" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  {m.mediaCount > 0 && <p className="mt-1 text-xs italic opacity-80">Sent {m.mediaCount} attachment{m.mediaCount > 1 ? "s" : ""} — not shown here; ask them to describe it or call.</p>}
                  <p className="mt-1 text-[11px] opacity-75">
                    {when(m.at)}{m.direction === "out" && (m.sentBy ? ` · ${m.sentBy}` : " · automatic")}
                    {m.status === "failed" && " · not delivered"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          {data.canReply ? (
            <form onSubmit={send} className="mt-4 border-t border-border pt-3">
              <label className="block text-sm font-medium" htmlFor="wa-reply">Reply on WhatsApp</label>
              <textarea id="wa-reply" rows={3} maxLength={MAX_REPLY_LENGTH} className={`${inputCls} mt-2 resize-y`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your reply" />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">Sent from the Rama Cares number. Replying marks the conversation handled.</span>
                <button type="submit" disabled={busy || !text.trim()} className={btnCls}>{busy ? "Sending…" : "Send"}</button>
              </div>
            </form>
          ) : (
            <p className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">More than 24 hours since their last message, so WhatsApp won't deliver a typed reply. Please call {conversation.phone}.</p>
          )}
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        </>
      )}
    </Card>
  );
}
