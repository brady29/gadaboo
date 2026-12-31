import { TERMS_VERSION, type AuthToken, type Me, type TasteView } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { client, signIn, startHarness, type Harness } from "./harness";

/** What people said yes to: the terms, and keeping their food notes. */
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

const guest = async (body: object) => (await client(h.app).post<AuthToken>("/auth/guest", body)).body;

describe("agreeing to the terms", () => {
  it("records the version and the time, and says so on /me", async () => {
    const g = await guest({});
    const api = client(h.app, g.token);
    expect((await api.get<Me>("/me")).body.agreedVersion).toBeNull();
    expect((await api.post("/me/agreement", { version: TERMS_VERSION, oldEnough: false })).status).toBe(400);
    expect((await api.post("/me/agreement", { version: "latest", oldEnough: true })).status).toBe(400);
    expect((await api.get<Me>("/me")).body.agreedVersion).toBeNull();
    expect((await api.post<Me>("/me/agreement", { version: TERMS_VERSION, oldEnough: true })).body).toMatchObject({ agreedVersion: TERMS_VERSION, guest: true });
    expect((await api.get<Me>("/me")).body.agreedVersion).toBe(TERMS_VERSION);
    expect((await api.patch<Me>("/me", { name: "Sam" })).body.agreedVersion).toBe(TERMS_VERSION);
    const [row] = await h.db.query<{ at: string }>("MATCH (u:User {id: $id}) RETURN u.agreedAt AS at", { id: g.user.id });
    expect(Date.parse(row!.at)).toBeGreaterThan(Date.now() - 60_000);
  });
  it("takes a guest's agreement with the button that starts them", async () => {
    expect((await guest({ agreed: TERMS_VERSION })).user.agreedVersion).toBe(TERMS_VERSION);
  });
  it("needs someone signed in", async () => {
    expect((await client(h.app).post("/me/agreement", { version: TERMS_VERSION, oldEnough: true })).status).toBe(401);
  });
});

describe("food notes", () => {
  it("are kept only with consent, and go when it is taken back", async () => {
    const sam = await signIn(h.app, "Consent Sam");
    expect((await sam.api.put("/me/taste", { diet: ["vegetarian"] })).status).toBe(400);
    expect((await sam.api.put("/me/taste", { allergies: "peanuts" })).status).toBe(400);
    expect((await sam.api.get<TasteView>("/me/taste")).body.taste).toBeNull();
    const kept = await sam.api.put<TasteView>("/me/taste", { allergies: "peanuts", foodConsent: true });
    expect(kept.body.taste).toMatchObject({ allergies: "peanuts", foodConsent: true });
    const gone = await sam.api.put<TasteView>("/me/taste", { pace: "relaxed", foodConsent: true });
    expect(gone.body.taste).toMatchObject({ allergies: "", diet: [], foodConsent: false });
  });
});
