"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setRole } from "@/lib/session/role";
import { setTenantUser } from "@/lib/session/tenantUser";

export default function IndependentLogin() {
  const router = useRouter();
  const [action, setAction] = useState<"login" | "register">("register");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/tenant/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, username, password }) });
      const data = (await res.json()) as { username?: string; error?: string };
      if (!res.ok || !data.username) throw new Error(data.error ?? "Something went wrong.");
      setTenantUser(data.username);
      setRole("tenant");
      router.push("/tenant/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <main className="page-shell wizard-shell">
      <section className="wizard-panel">
        <p className="section-kicker">INDEPENDENT TENANT</p>
        <h1>{action === "register" ? "Create your account" : "Welcome back"}</h1>
        <p className="subtle">Just a username and password. No email needed.</p>
        <div className="segmented" role="group" aria-label="Account" style={{ marginTop: 18 }}>
          <button type="button" aria-pressed={action === "register"} onClick={() => setAction("register")}>Sign up</button>
          <button type="button" aria-pressed={action === "login"} onClick={() => setAction("login")}>Log in</button>
        </div>
        <form className="form-stack" style={{ marginTop: 18 }} onSubmit={(e) => void submit(e)}>
          <label>Username<input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} /></label>
          <label>Password<input type="password" autoComplete={action === "register" ? "new-password" : "current-password"} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="primary-button full-width" type="submit" disabled={busy || username.length < 3 || password.length < 6}>{busy ? "Please wait…" : action === "register" ? "Create account" : "Log in"}</button>
        </form>
        {error && <p className="notice notice-warning" role="alert">{error}</p>}
        <details className="details-toggle">
          <summary>Details</summary>
          <p className="subtle">Demo accounts: passwords are stored as bcrypt hashes. Reports are linked to your username.</p>
        </details>
      </section>
    </main>
  );
}
