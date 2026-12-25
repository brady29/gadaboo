"use client";

import { AgentPage } from "@/components/agent/agent-page";
import { RequireAuth } from "@/components/shell";

/** The Gadaboo agent's full page: /trips/:id/agent opens the latest chat, /trips/:id/agent/:chatId one of them. */
export default function AgentRoute() {
  return (
    <RequireAuth>
      <AgentPage />
    </RequireAuth>
  );
}
