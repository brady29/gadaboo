import type { InjectOptions } from "fastify";
import { DEMO_USER_ID } from "../src/demo";
import { client, signIn, type Harness } from "./harness";
import { form, type FormPart } from "./upload-kit";

export const TRIP = "asia-2027";
export type Signed = Awaited<ReturnType<typeof signIn>>;

/** The sample trip with an owner, an editor and two viewers on it, someone who isn't, and the demo visitor as a viewer. */
export async function crew(h: Harness, prefix: string) {
  const owner = await signIn(h.app, `${prefix} Owner`);
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const join = async (name: string, role: "editor" | "viewer") => {
    const who = await signIn(h.app, `${prefix} ${name}`);
    const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role });
    const res = await who.api.post(`/invites/${invite.body.token}/accept`);
    if (res.status >= 300) throw new Error(`accept failed: ${res.text}`);
    return who;
  };
  const editor = await join("Editor", "editor");
  const viewer = await join("Viewer", "viewer");
  const friend = await join("Friend", "viewer");
  const outsider = await signIn(h.app, `${prefix} Outsider`);
  const demo = client(h.app, (await client(h.app).post("/auth/demo")).body.token);
  await h.db.query("MATCH (u:User {id: $id}), (t:Trip {id: $trip}) MERGE (u)-[m:MEMBER_OF]->(t) SET m.role = 'viewer'", { id: DEMO_USER_ID, trip: TRIP });
  return { owner, editor, viewer, friend, outsider, demo };
}

/** Sends files as a browser form does. */
export async function send(h: Harness, who: { token: string }, url: string, parts: FormPart[], method: InjectOptions["method"] = "POST") {
  const { payload, headers } = form(parts);
  const res = await h.app.inject({ method, url, payload, headers: { ...headers, authorization: `Bearer ${who.token}` } });
  return { status: res.statusCode, body: res.body ? res.json() : undefined, text: res.body };
}
