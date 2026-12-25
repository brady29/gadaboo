import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DemoPick } from "@/lib/city-demo";
import { loadDraft } from "@/lib/signup-draft";
import { HomeContentProvider } from "./public/home-content";
import { settle, STARTING_EXPENSES, TryIt } from "./try-it";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("try it: splitting costs", () => {
  it("balances add up to nothing and the payments settle everyone", () => {
    const { net, transfers, total } = settle(STARTING_EXPENSES);
    expect(total).toBe(66000);
    expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
    // Each of the four owes 165.00; Maya paid 540, Jonah 96, Priya 24.
    expect(net).toEqual({ you: -16500, maya: 37500, jonah: -6900, priya: -14100 });
    const after = { ...net };
    for (const t of transfers) {
      after[t.from as keyof typeof after] += t.cents;
      after[t.to as keyof typeof after] -= t.cents;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });

  it("updates your balance when you add what you paid", () => {
    render(<TryIt startLabel="Draft our route" onStart={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /Split the costs/ }));
    expect(screen.getByTestId("your-balance").textContent).toBe("You owe €165.00");
    fireEvent.change(screen.getByLabelText("Amount (€)"), { target: { value: "120" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add an expense" }));
    // You paid 120 and owe a quarter of it more: 165 + 30 - 120.
    expect(screen.getByTestId("your-balance").textContent).toBe("You owe €75.00");
    expect(within(screen.getByRole("list", { name: "Expenses" })).getAllByRole("listitem")).toHaveLength(4);
  });

  it("ticks and unticks the whole group at once, and follows the single boxes", () => {
    render(<TryIt startLabel="Draft our route" onStart={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /Split the costs/ }));
    const whole = screen.getByRole("checkbox", { name: "Whole group" }) as HTMLInputElement;
    const maya = screen.getByRole("checkbox", { name: "Maya" }) as HTMLInputElement;
    expect(whole.checked).toBe(true);
    fireEvent.click(whole);
    expect(whole.checked).toBe(false);
    expect(maya.checked).toBe(false);
    fireEvent.click(whole);
    expect(maya.checked).toBe(true);
    fireEvent.click(maya);
    expect(whole.checked).toBe(false);
  });

  it("asks for an amount it can read", () => {
    render(<TryIt startLabel="Draft our route" onStart={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /Split the costs/ }));
    fireEvent.change(screen.getByLabelText("Amount (€)"), { target: { value: "lots" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add an expense" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Type an amount/);
  });
});

const pick = (id: string, title: string, extra: Partial<DemoPick> = {}): DemoPick => ({ id, title, summary: `${title}.`, category: id, durationMin: 60, bestTime: "any", priceLevel: "free", lat: 38.7, lon: -9.1, ...extra });
const lisbon = { code: "LIS", name: "Lisbon", country: "Portugal", iso: "PT", slug: "lisbon", lat: 38.72, lon: -9.14 };
const rome = { code: "ROM", name: "Rome", country: "Italy", iso: "IT", slug: "rome", lat: 41.9, lon: 12.5 };

describe("try it: a few days in any city", () => {
  const page = (onPlan = vi.fn()) => {
    render(
      <HomeContentProvider product={null} route={null} faq={null} demo={{ city: lisbon, picks: [pick("tower", "Belém Tower"), pick("fado", "Fado in Alfama", { bestTime: "evening" })] }}>
        <TryIt startLabel="Draft our route" onStart={() => {}} onPlan={onPlan} />
      </HomeContentProvider>,
    );
    return onPlan;
  };

  it("puts the ideas you like on the days, and takes them along", () => {
    const onPlan = page();
    const plan = within(screen.getByTestId("demo-plan"));
    fireEvent.click(screen.getByRole("button", { name: "Vote for Fado in Alfama" }));
    expect(plan.getByText("Fado in Alfama")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vote against Belém Tower" }));
    expect(plan.queryByText("Belém Tower")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "One day fewer" }));
    fireEvent.click(screen.getByTestId("demo-plan-trip"));
    expect(onPlan).toHaveBeenCalled();
    const draft = loadDraft()!;
    expect(draft.places).toMatchObject([{ kind: "city", city: { code: "LIS", countryIso: "PT" } }]);
    expect(draft.ideas).toEqual([{ cityCode: "LIS", title: "Fado in Alfama" }]);
    expect((Date.parse(draft.latestReturn) - Date.parse(draft.startDate)) / 864e5).toBe(1);
  });

  it("fetches another city's ideas only when it is picked", async () => {
    const fetched = vi.fn(async (url: string) => Response.json(url === "/places/data" ? [lisbon, rome] : [pick("colosseum", "Colosseum")]));
    vi.stubGlobal("fetch", fetched);
    page();
    expect(fetched).not.toHaveBeenCalled();
    const city = screen.getByRole("combobox", { name: "City" });
    fireEvent.focus(city);
    fireEvent.change(city, { target: { value: "ita" } });
    fireEvent.click(await screen.findByRole("option", { name: /Rome/ }));
    expect(await screen.findByRole("button", { name: "Vote for Colosseum" })).toBeTruthy();
    expect(fetched.mock.calls.map(([u]) => u)).toEqual(["/places/data", "/places/data/ROM"]);
    expect(screen.queryByText("Belém Tower")).toBeNull();
  });
});
