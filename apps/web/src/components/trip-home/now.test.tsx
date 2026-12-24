import type { NextUpItem } from "@/lib/trip-now";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<object>()), api: () => Promise.resolve({ changeSets: [] }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "signedIn", me: { id: "ana", name: "Ana" } }) }));
vi.mock("@/components/toast", () => ({ useToast: () => () => undefined }));
const { NextUp } = await import("./now");

const show = (now: { items: NextUpItem[]; loading: boolean; partial: boolean }) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextUp tripId="t1" now={now} />
    </QueryClientProvider>,
  );
const item: NextUpItem = { kind: "book", title: "Flight to Taipei", detail: "Starts the trip", href: "/trips/t1/to-book", more: 4, urgent: false };
afterEach(cleanup);

describe("Next up", () => {
  it("says you're caught up only when every answer arrived", () => {
    show({ items: [], loading: false, partial: false });
    expect(screen.getByText(/all caught up/)).toBeTruthy();
    cleanup();
    show({ items: [], loading: false, partial: true });
    expect(screen.queryByText(/all caught up/)).toBeNull();
    expect(screen.getByText(/couldn't check everything/)).toBeTruthy();
  });
  it("waits for every answer before it lists anything", () => {
    show({ items: [item], loading: true, partial: false });
    expect(screen.queryByTestId("next-up-item")).toBeNull();
    expect(screen.getByRole("status", { name: "Loading what's next" })).toBeTruthy();
  });
  it("links each thing to where it is done", () => {
    show({ items: [item], loading: false, partial: false });
    const link = screen.getByRole("link", { name: /Book: Flight to Taipei/ });
    expect(link.getAttribute("href")).toBe("/trips/t1/to-book");
    expect(link.textContent).toContain("+4 more");
  });
});
