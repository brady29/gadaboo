import { describe, expect, it, vi } from "vitest";
import { movePersonInLedger } from "../src/routes/expenses";

/** One expense on the ledger, with the guest in the split but owing nothing. */
const moveIn = async (split: unknown) => {
  const reassign = vi.fn(async (..._args: unknown[]) => true);
  const expense = { id: "e1", version: 0, paidBy: "ann", shares: [{ personId: "ann", cents: 1000 }], split };
  const expenses = { list: async () => [expense], reassign };
  const moved = await movePersonInLedger({ expenses } as unknown as Parameters<typeof movePersonInLedger>[0], "t1", "guest", "user");
  return { moved, reassign };
};

describe("moving a person's place in the ledger", () => {
  it.each([
    ["a weight of 0", { mode: "shares", weights: [{ personId: "ann", weight: 1 }, { personId: "guest", weight: 0 }] }, { mode: "shares", weights: [{ personId: "ann", weight: 1 }, { personId: "user", weight: 0 }] }],
    ["an amount of 0", { mode: "exact", amounts: [{ personId: "ann", amount: 10 }, { personId: "guest", amount: 0 }] }, { mode: "exact", amounts: [{ personId: "ann", amount: 10 }, { personId: "user", amount: 0 }] }],
  ])("takes them along when they are only in the split, with %s", async (_what, split, after) => {
    const { moved, reassign } = await moveIn(split);
    expect(moved).toBe(1);
    expect(reassign).toHaveBeenCalledWith("e1", 0, "ann", [{ personId: "ann", cents: 1000 }], after);
  });

  it("leaves alone an expense they have no part in", async () => {
    expect((await moveIn({ mode: "equal", people: ["ann"] })).reassign).not.toHaveBeenCalled();
  });
});
