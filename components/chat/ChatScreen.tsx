"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useAuthor } from "@/components/shell/useAuthor";
import { getApartment } from "@/lib/db/apartments";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { roleHeaders } from "@/lib/session/role";
import type { Apartment, HandoverMessage } from "@/types/mietproof";

const POLL_MS = 5000;
const TOPICS: { key: NonNullable<HandoverMessage["topic"]>; label: string }[] = [
  { key: "maintenance", label: "Maintenance" },
  { key: "heating_water", label: "Heating & water" },
  { key: "appliance", label: "Appliance" },
  { key: "general", label: "General" },
];
const topicLabel = (t: HandoverMessage["topic"]) => TOPICS.find((x) => x.key === t)?.label ?? null;

export function ChatScreen() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [messages, setMessages] = useState<HandoverMessage[]>([]);
  const [text, setText] = useState("");
  const [topic, setTopic] = useState<HandoverMessage["topic"]>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const { role } = useAuthor(apartment);
  const end = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  useEffect(() => {
    setActiveApartmentId(id);
    void getApartment(id).then(setApartment).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load."));
  }, [id]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/messages/${id}`, { headers: roleHeaders(), cache: "no-store" });
    const data = (await res.json()) as { messages?: HandoverMessage[]; error?: string };
    if (!res.ok) throw new Error(data.error ?? "Could not load messages.");
    setMessages(data.messages ?? []);
    setError("");
  }, [id]);

  useEffect(() => {
    if (apartment?.mode !== "shared") return;
    let active = true;
    const tick = () => { void load().catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load messages."); }); };
    tick();
    const timer = window.setInterval(tick, POLL_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [apartment?.mode, load]);

  useEffect(() => {
    if (messages.length !== count.current) end.current?.scrollIntoView({ behavior: count.current === 0 ? "auto" : "smooth", block: "end" });
    count.current = messages.length;
  }, [messages.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/messages/${id}`, { method: "POST", headers: roleHeaders(), body: JSON.stringify({ message, topic }) });
      const data = (await res.json()) as { message?: HandoverMessage; error?: string };
      if (!res.ok || !data.message) throw new Error(data.error ?? "Could not send.");
      setMessages((all) => [...all, data.message as HandoverMessage]);
      setText("");
      setTopic(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setSending(false);
    }
  }

  if (!apartment) return <main className="page-shell"><p className="subtle">{error || "Loading…"}</p></main>;
  if (apartment.mode !== "shared") return <main className="page-shell"><p className="notice">Chat is only available for shared handovers.</p></main>;
  const other = role === "landlord" ? "Tenant" : "Landlord";

  return (
    <main className="page-shell chat-shell">
      <p className="section-kicker">{apartment.label}{apartment.unitNumber ? ` · TOP ${apartment.unitNumber}` : ""}</p>
      <h1 className="page-title">Chat with {other}</h1>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      <section className="chat-thread" aria-live="polite" aria-label="Messages">
        {messages.length === 0 ? (
          <p className="chat-empty">No messages yet. Ask about maintenance, heating and water, appliances or anything else about the handover.</p>
        ) : messages.map((m) => {
          const mine = m.senderRole === role;
          return (
            <div key={m.id} className={`chat-bubble${mine ? " mine" : ""}`}>
              {topicLabel(m.topic) && <span className="chat-topic">{topicLabel(m.topic)}</span>}
              <p>{m.message}</p>
              <time dateTime={m.createdAt}>{mine ? "You" : m.senderRole === "landlord" ? "Landlord" : "Tenant"} · {new Date(m.createdAt).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" })}</time>
            </div>
          );
        })}
        <div ref={end} />
      </section>
      <form className="chat-compose" onSubmit={(e) => void send(e)}>
        <div className="chat-topics" role="group" aria-label="Topic">
          {TOPICS.map((t) => (
            <button key={t.key} type="button" className={`chip${topic === t.key ? " selected" : ""}`} aria-pressed={topic === t.key} onClick={() => setTopic(topic === t.key ? null : t.key)}>{t.label}</button>
          ))}
        </div>
        <div className="chat-input-row">
          <label className="visually-hidden" htmlFor="chat-input">Message</label>
          <textarea id="chat-input" rows={2} maxLength={2000} value={text} placeholder={`Message to the ${other.toLowerCase()}…`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <button className="primary-button" type="submit" disabled={sending || !text.trim()}>{sending ? "Sending…" : "Send"}</button>
        </div>
      </form>
    </main>
  );
}
