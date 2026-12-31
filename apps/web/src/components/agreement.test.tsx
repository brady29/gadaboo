import { TERMS_VERSION, type Me } from "@gadaboo/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRIVACY, TERMS } from "@/content/site-pages";

const auth = vi.hoisted(() => ({ value: { me: null as unknown, agree: vi.fn(), signOut: vi.fn() } }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth.value }));
vi.mock("./profile-settings", () => ({ DeleteAccount: () => <button>Delete your account</button> }));
const { AgreementGate, needsAgreement, readableBeforeAgreeing } = await import("./agreement");

afterEach(cleanup);
const me = (over: Partial<Me> = {}): Me => ({ id: "u", name: "Sam", agreedVersion: null, ...over });

describe("asking for agreement", () => {
  it("asks once, and again when the terms move on", () => {
    expect(needsAgreement(me(), false)).toBe(true);
    expect(needsAgreement(me({ agreedVersion: "2020-01-01" }), false)).toBe(true);
    expect(needsAgreement(me({ agreedVersion: TERMS_VERSION }), false)).toBe(false);
  });
  it("leaves the demo, someone offline and an older API alone", () => {
    expect(needsAgreement(me({ isDemo: true }), false)).toBe(false);
    expect(needsAgreement(me(), true)).toBe(false);
    expect(needsAgreement(me({ agreedVersion: undefined }), false)).toBe(false);
    expect(needsAgreement(null, false)).toBe(false);
  });
  it("lets the pages being agreed to be read first, and nothing of a trip", () => {
    expect(["/privacy", "/terms", "/guides/x"].every(readableBeforeAgreeing)).toBe(true);
    expect(["/", "/trips/t1", "/invite/abc", "/me", "/termsx"].some(readableBeforeAgreeing)).toBe(false);
  });
  it("starts unticked and can't go on until it is ticked", async () => {
    auth.value.me = me();
    auth.value.agree.mockResolvedValue(undefined);
    render(<AgreementGate />);
    const go = screen.getByTestId<HTMLButtonElement>("agreement-continue");
    expect(screen.getByTestId<HTMLInputElement>("agreement-check").checked).toBe(false);
    expect(go.disabled).toBe(true);
    // Saying no has a way out that doesn't need agreeing first.
    expect(screen.getByText("Delete your account")).toBeTruthy();
    fireEvent.click(screen.getByTestId("agreement-check"));
    fireEvent.click(go);
    await waitFor(() => expect(auth.value.agree).toHaveBeenCalledTimes(1));
  });
  it("dates both pages with the version people agree to", () => {
    expect([PRIVACY.updated, TERMS.updated]).toEqual([TERMS_VERSION, TERMS_VERSION]);
  });
});
