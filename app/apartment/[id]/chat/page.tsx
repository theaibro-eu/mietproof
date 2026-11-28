import { Suspense } from "react";
import { ChatScreen } from "@/components/chat/ChatScreen";

export default function ChatPage() {
  return <Suspense fallback={<main className="page-shell"><p className="subtle">Loading…</p></main>}><ChatScreen /></Suspense>;
}
