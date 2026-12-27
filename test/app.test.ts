import { describe, expect, it } from "vitest";
import { handle, type AppDeps } from "../src/agent/app.js";
import { LIMITS } from "../src/agent/customer-api.js";
import { slugify } from "../src/agent/staff-api.js";
import { ARTICLES, MemoryBackend, MemoryCustomers, MemoryDesk, MemoryStaff, ORDERS } from "./memory.js";

function deps(): { deps: AppDeps; backend: MemoryBackend } {
  const backend = new MemoryBackend();
  backend.articles = ARTICLES;
  backend.orders = ORDERS;
  return {
    backend,
    deps: {
      backend,
      desk: new MemoryDesk(backend),
      customers: new MemoryCustomers(),
      staff: new MemoryStaff(),
      now: () => new Date("2026-12-23T12:00:00Z"),
    },
  };
}
const SAM = { email: "sam@example.com", password: "correct horse battery" };
const STAFF = { cookie: "beacon_access=access" };
const ADA = { cookie: "beacon_customer=customer:ada%40example.com" };
const GRACE = { cookie: "beacon_customer=customer:grace%40example.com" };
const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://app${path}`, { headers });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://app${path}`, { method: "POST", body: JSON.stringify(body), headers });

describe("app", () => {
  it("serves every page a visitor can open", async () => {
    const { deps: d } = deps();
    for (const path of [
      "/", "/features", "/pricing", "/about", "/contact", "/privacy", "/terms", "/stack", "/help",
      "/help/returns-and-refunds", "/chat", "/sign-in", "/sign-up", "/forgot-password", "/account", "/admin",
    ]) {
      const page = await handle(get(path), d);
      expect(page.status, path).toBe(200);
      expect(await page.text(), path).toMatch(/<title>[^<]*Beacon[^<]*<\/title>/);
    }
  });
  it("searches the help centre and escapes what was typed", async () => {
    const { deps: d } = deps();
    const found = await (await handle(get("/help?q=express%20shipping"), d)).text();
    expect(found).toContain("/help/shipping-times-and-costs");
    const odd = await (await handle(get("/help?q=%3Cscript%3Ealert(1)"), d)).text();
    expect(odd).not.toContain("<script>alert");
    expect(odd).toContain("Nothing found");
  });
  it("runs a chat end to end for the signed-in customer", async () => {
    const { deps: d, backend } = deps();
    const started = await handle(post("/api/conversations", { email: "grace@example.com" }, ADA), d);
    expect(started.status).toBe(201);
    const { id } = (await started.json()) as { id: string };
    expect(backend.conversations.get(id)?.customerEmail).toBe("ada@example.com");
    const answered = await handle(
      post(`/api/conversations/${id}/messages`, { text: "How long does standard shipping take?" }, ADA),
      d,
    );
    expect(await answered.json()).toMatchObject({ sources: ["shipping-times-and-costs"] });
    const thread = await handle(get(`/api/conversations/${id}/messages`, ADA), d);
    expect(((await thread.json()) as { messages: unknown[] }).messages).toHaveLength(2);
  });
  it("keeps one customer out of another's chat, orders and calls", async () => {
    const { deps: d, backend } = deps();
    const c = await backend.createConversation("ada@example.com");
    const call = await backend.bookCallback({ email: "ada@example.com", start: new Date() });
    const chat = `/api/conversations/${c.id}/messages`;
    expect((await handle(get(chat, GRACE), d)).status).toBe(404);
    expect((await handle(post(chat, { text: "hi" }, GRACE), d)).status).toBe(404);
    expect((await handle(post(`/api/bookings/${call.id}/cancel`, {}, GRACE), d)).status).toBe(404);
    expect(backend.bookings).toHaveLength(1);
    const mine = (await (await handle(get("/api/account", GRACE), d)).json()) as {
      orders: Array<{ orderNo: string }>;
      chats: unknown[];
    };
    expect(mine.orders.map((o) => o.orderNo)).toEqual(["BX-2001"]);
    expect(mine.chats).toEqual([]);
    expect((await handle(post(`/api/bookings/${call.id}/cancel`, {}, ADA), d)).status).toBe(200);
  });
  it("keeps the two kinds of session apart", async () => {
    const { deps: d } = deps();
    expect((await handle(get("/api/admin/stats", { cookie: "beacon_access=customer:ada%40example.com" }), d)).status).toBe(401);
    expect((await handle(get("/api/admin/stats", ADA), d)).status).toBe(401);
    expect((await handle(get("/api/account", { cookie: "beacon_customer=access" }), d)).status).toBe(401);
    expect((await handle(get("/api/account", STAFF), d)).status).toBe(401);
    expect((await handle(post("/api/conversations", {}), d)).status).toBe(401);
  });
  it("signs a customer up, in and out without returning a token", async () => {
    const { deps: d } = deps();
    const kim = { name: "Kim", email: "Kim@Example.com", password: "correct horse battery" };
    const joined = await handle(post("/api/session/sign-up", kim), d);
    expect(await joined.json()).toEqual({ person: { email: "kim@example.com", name: "Kim", demo: false } });
    for (const c of joined.headers.getSetCookie()) expect(c).toMatch(/HttpOnly; Secure; SameSite=Lax$/);
    expect((await handle(post("/api/session/sign-up", kim), d)).status).toBe(409);
    expect((await handle(post("/api/session/sign-up", { ...kim, password: "short" }), d)).status).toBe(422);
    expect((await handle(post("/api/session/sign-in", kim), d)).status).toBe(200);
    const demo = await handle(post("/api/session/demo", { customer: "ada" }), d);
    expect(await demo.json()).toMatchObject({ person: { email: "ada@example.com", demo: true } });
    const out = await handle(post("/api/session/sign-out", {}, ADA), d);
    expect(out.headers.getSetCookie().every((c) => c.includes("Max-Age=0"))).toBe(true);
  });
  it("refuses writes from another site, bad JSON and a closed chat", async () => {
    const { deps: d, backend } = deps();
    const foreign = post("/api/conversations", {}, { ...ADA, origin: "https://evil.example" });
    expect((await handle(foreign, d)).status).toBe(403);
    const broken = new Request("http://app/api/session/sign-in", { method: "POST", body: "{" });
    expect((await handle(broken, d)).status).toBe(400);
    const c = await backend.createConversation("ada@example.com");
    expect((await handle(post(`/api/admin/conversations/${c.id}/status`, { status: "closed" }, STAFF), d)).status).toBe(200);
    expect((await handle(post(`/api/conversations/${c.id}/messages`, { text: "hi" }, ADA), d)).status).toBe(409);
  });
  it("limits how many chats an account starts in a day", async () => {
    const { deps: d } = deps();
    await handle(post("/api/session/sign-up", { name: "Kim", email: "kim@example.com", password: "correct horse battery" }), d);
    const kim = { cookie: "beacon_customer=customer:kim%40example.com" };
    const codes: number[] = [];
    for (let i = 0; i <= LIMITS.chatsPerDay; i++)
      codes.push((await handle(post("/api/conversations", {}, kim), d)).status);
    expect(codes.slice(0, -1).every((c) => c === 201)).toBe(true);
    expect(codes.at(-1)).toBe(429);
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
