import { describe, expect, it } from "vitest";
import { AdminOps } from "../src/agent/admin.js";
import { handle, slugify, type AppDeps } from "../src/agent/app.js";
import { Gateway } from "../src/agent/gateway.js";
import { ARTICLES, MemoryBackend, MemoryStaff } from "./memory.js";

function deps(): { deps: AppDeps; backend: MemoryBackend } {
  const backend = new MemoryBackend();
  backend.articles = ARTICLES;
  const gw = new Gateway("http://x", "t", async () => new Response("{}"));
  return {
    backend,
    deps: {
      backend,
      admin: new AdminOps(gw, backend),
      staff: new MemoryStaff(),
      now: () => new Date("2026-12-23T12:00:00Z"),
    },
  };
}
const SAM = { email: "sam@example.com", password: "correct horse battery" };
const STAFF = { cookie: "beacon_access=access" };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://app${path}`, { method: "POST", body: JSON.stringify(body), headers });

describe("app", () => {
  it("serves the pages", async () => {
    const { deps: d } = deps();
    expect(await (await handle(new Request("http://app/"), d)).text()).toContain(
      "How can we help?",
    );
    expect(await (await handle(new Request("http://app/admin"), d)).text()).toContain("Sign in");
  });
  it("runs a chat end to end", async () => {
    const { deps: d } = deps();
    const started = await handle(post("/api/conversations", { email: "ada@example.com" }), d);
    expect(started.status).toBe(201);
    const { id } = (await started.json()) as { id: string };
    const answered = await handle(
      post(`/api/conversations/${id}/messages`, { text: "How long does standard shipping take?" }),
      d,
    );
    const j = (await answered.json()) as { sources: string[] };
    expect(j.sources).toContain("shipping-times-and-costs");
    const thread = (await (
      await handle(new Request(`http://app/api/conversations/${id}/messages`), d)
    ).json()) as { messages: unknown[] };
    expect(thread.messages).toHaveLength(2);
  });
  it("validates input", async () => {
    const { deps: d } = deps();
    expect((await handle(post("/api/conversations", { email: "nope" }), d)).status).toBe(422);
    expect(
      (await handle(new Request("http://app/api/conversations/missing/messages"), d)).status,
    ).toBe(404);
    expect(
      (await handle(new Request("http://app/api/conversations", { method: "POST", body: "{" }), d))
        .status,
    ).toBe(400);
  });
  it("guards the admin API", async () => {
    const { deps: d } = deps();
    for (const cookie of ["", "beacon_access=forged"])
      expect(
        (await handle(new Request("http://app/api/admin/stats", { headers: { cookie } }), d))
          .status,
      ).toBe(401);
  });
  it("signs staff in with HttpOnly cookies and never returns the tokens", async () => {
    const { deps: d } = deps();
    const r = await handle(post("/api/staff/sign-in", SAM), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ person: { id: "sam", email: SAM.email, name: "Sam" } });
    const cookies = r.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    for (const c of cookies) expect(c).toMatch(/HttpOnly; Secure; SameSite=Strict$/);
    expect(cookies[1]).toContain("Path=/api/staff;");
  });
  it("refuses a wrong password and an unknown session", async () => {
    const { deps: d } = deps();
    const wrong = await handle(post("/api/staff/sign-in", { ...SAM, password: "no" }), d);
    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie()).toEqual([]);
    expect((await handle(post("/api/staff/refresh", {}), d)).status).toBe(401);
    expect((await handle(post("/api/staff/nope", {}), d)).status).toBe(404);
  });
  it("accepts an invitation, renews and ends a session", async () => {
    const { deps: d } = deps();
    const joined = await handle(
      post("/api/staff/accept", { token: "invite", password: SAM.password }),
      d,
    );
    expect(joined.status).toBe(200);
    const session = { cookie: "beacon_refresh=refresh" };
    expect((await handle(post("/api/staff/refresh", {}, session), d)).status).toBe(200);
    const out = await handle(post("/api/staff/sign-out", {}, session), d);
    expect(out.headers.getSetCookie().every((c) => c.includes("Max-Age=0"))).toBe(true);
  });
  it("lists and invites teammates, and refuses to suspend yourself", async () => {
    const { deps: d } = deps();
    const team = await handle(new Request("http://app/api/admin/team", { headers: STAFF }), d);
    expect(await team.json()).toMatchObject({ items: [{ id: "sam" }] });
    const invited = await handle(
      post("/api/admin/team", { email: "kim@example.com", name: "Kim" }, STAFF),
      d,
    );
    expect(await invited.json()).toEqual({ emailed: false, link: "http://app/admin?invite=t" });
    const status = (id: string) =>
      handle(post(`/api/admin/team/${id}/status`, { status: "disabled" }, STAFF), d);
    expect((await status("sam")).status).toBe(422);
    expect((await status("kim")).status).toBe(200);
  });
  it("lets a person reply under their own name, which hands them the conversation", async () => {
    const { deps: d, backend } = deps();
    const c = await backend.createConversation("ada@example.com");
    const r = await handle(
      post(`/api/admin/conversations/${c.id}/reply`, { text: "On it" }, STAFF),
      d,
    );
    expect(r.status).toBe(200);
    expect(backend.conversations.get(c.id)).toMatchObject({ status: "handoff", assignedTo: "Sam" });
    expect(backend.messages[0]).toMatchObject({ role: "agent", body: "On it" });
  });
  it("answers 404 for unknown routes", async () => {
    expect((await handle(new Request("http://app/nope"), deps().deps)).status).toBe(404);
  });
});

describe("slugify", () => {
  it("makes a stable slug", () => expect(slugify("Returns & refunds!")).toBe("returns-refunds"));
});
