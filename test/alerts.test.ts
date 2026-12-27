import { expect, it } from "vitest";
import { AdminOps } from "../src/agent/admin.js";
import { handle } from "../src/agent/app.js";
import { Gateway } from "../src/agent/gateway.js";
import { MemoryBackend, MemoryCustomers, MemoryDesk, MemoryStaff } from "./memory.js";

it("shows only the alerts nobody has read", async () => {
  const alert = (id: string, readAt: string | null) => ({ id, title: id, body: "", readAt, createdAt: "" });
  const gw = new Gateway("https://pluggie.test", "token", async () =>
    Response.json({ items: [alert("new", null), alert("old", "2026-12-28T00:00:00Z")], unread: 1 }),
  );
  const { items } = await new AdminOps(gw, new MemoryBackend()).inbox();
  expect(items.map((i) => i.id)).toEqual(["new"]);
});

it("marks only the unread alerts as read", async () => {
  const sent: unknown[] = [];
  const gw = new Gateway("https://pluggie.test", "token", async (input, init) => {
    const req = new Request(input, init);
    if (req.method === "POST") sent.push(await req.json());
    return Response.json({
      items: [
        { id: "new", title: "", body: "", readAt: null, createdAt: "" },
        { id: "old", title: "", body: "", readAt: "2026-12-28T00:00:00Z", createdAt: "" },
      ],
      unread: 1,
    });
  });
  await new AdminOps(gw, new MemoryBackend()).clearInbox();
  expect(sent).toEqual([{ ids: ["new"] }]);
});

it("lets staff clear the alerts, and nobody else", async () => {
  const backend = new MemoryBackend();
  await backend.notifyAgents("ticket-opened", { ticketId: "1", subject: "Damaged" });
  const deps = {
    backend,
    desk: new MemoryDesk(backend),
    staff: new MemoryStaff(),
    customers: new MemoryCustomers(),
  };
  const clear = (cookie: string) =>
    handle(
      new Request("http://app/api/admin/inbox/read", { method: "POST", headers: { cookie, origin: "http://app" } }),
      deps,
    );
  expect((await clear("")).status).toBe(401);
  expect(backend.notifications).toHaveLength(1);
  expect((await clear("beacon_access=access")).status).toBe(200);
  expect(backend.notifications).toHaveLength(0);
});
