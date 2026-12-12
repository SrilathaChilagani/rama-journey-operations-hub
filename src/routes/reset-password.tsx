import { RamaLogo } from "@/components/rc/RamaLogo";
import { btnCls, inputCls } from "@/components/rc/AppShell";
import { staffCheckResetLink, staffResetPassword } from "@/lib/api/staff";
import { MIN_PASSWORD, passwordProblem } from "@/lib/staff-rules";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";

// Opened from the "Reset your Rama Cares staff password" email (ADR-032). The token is read once, then
// removed from the address bar so it doesn't linger in history or screenshots.
export const Route = createFileRoute("/reset-password")({
  validateSearch: z.object({ token: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Reset password — Rama Cares" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ResetPassword,
});

type State = { kind: "checking" } | { kind: "invalid" } | { kind: "form"; emailHint: string } | { kind: "done" };

function ResetPassword() {
  const { token: fromUrl } = Route.useSearch();
  const [token] = useState(fromUrl ?? "");
  const [state, setState] = useState<State>({ kind: "checking" });
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (fromUrl) window.history.replaceState(null, "", "/reset-password");
    if (token.length < 20) return setState({ kind: "invalid" });
    staffCheckResetLink({ data: { token } }).then(
      (r) => setState(r.valid ? { kind: "form", emailHint: r.emailHint } : { kind: "invalid" }),
      () => setState({ kind: "invalid" }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== repeat) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const r = await staffResetPassword({ data: { token, password } });
      if (r.ok) setState({ kind: "done" });
      else setError(r.error);
    } catch {
      setError("Couldn't change the password just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      {state.kind === "checking" && <p className="mt-4 text-sm text-muted-foreground">Checking your link…</p>}
      {state.kind === "invalid" && (
        <div>
          <h1 className="mt-2 text-lg font-semibold">This link doesn't work any more</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Reset links work once, for 30 minutes. Ask for a new one: open the staff sign-in page and choose "Forgot password?".
          </p>
          <Link to="/console" className={`mt-5 block w-full text-center ${btnCls}`}>Go to staff sign-in</Link>
        </div>
      )}
      {state.kind === "form" && (
        <form onSubmit={submit}>
          <h1 className="mt-2 text-lg font-semibold">Choose a new password</h1>
          <p className="mt-2 text-sm text-muted-foreground">For the staff login {state.emailHint}. At least {MIN_PASSWORD} characters.</p>
          <label className="mt-5 block text-sm">
            New password
            <input type="password" required autoFocus autoComplete="new-password" minLength={MIN_PASSWORD} className={`mt-2 ${inputCls}`}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="mt-3 block text-sm">
            Type it again
            <input type="password" required autoComplete="new-password" minLength={MIN_PASSWORD} className={`mt-2 ${inputCls}`}
              value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </label>
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
          <button type="submit" disabled={busy} className={`mt-4 w-full ${btnCls}`}>{busy ? "Saving…" : "Save new password"}</button>
          <p className="mt-3 text-xs text-muted-foreground">You'll be signed out on all devices and need your SMS code at the next sign-in.</p>
        </form>
      )}
      {state.kind === "done" && (
        <div>
          <h1 className="mt-2 text-lg font-semibold">Password changed</h1>
          <p className="mt-3 text-sm text-muted-foreground">Sign in with your new password. If your login has a phone on file, we'll text you a code as usual.</p>
          <Link to="/console" className={`mt-5 block w-full text-center ${btnCls}`}>Sign in</Link>
        </div>
      )}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-xs">
        <RamaLogo showTagline={false} />
        {children}
      </div>
    </div>
  );
}
