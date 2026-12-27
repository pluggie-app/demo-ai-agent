import { describe, expect, it } from "vitest";
import { z } from "zod";
import { Gateway } from "../src/agent/gateway.js";
import { findDemoData, removeDemoData } from "../src/demo.js";

const call = z.object({
  params: z.object({ name: z.string(), arguments: z.record(z.string(), z.unknown()) }),
});

function fake() {
  const writes: string[] = [];
  const entry = (id: string, at: string) => ({ id, data: { at } });
  const stored: Record<string, unknown[]> = {
    conversations: [entry("old", "2026-12-01T00:00:00.000Z"), entry("new", "2026-12-28T00:00:00.000Z")],
    messages: [entry("m1", "2026-12-28T00:00:00.000Z")],
    tickets: [entry("t-old", "2026-12-01T00:00:00.000Z"), entry("t-new", "2026-12-28T00:00:00.000Z")],
  };
  const gw = new Gateway("https://pluggie.test", "token", async (url, init) => {
    if (url.includes("/scheduling/")) {
      if (init.method === "POST") writes.push(`cancel ${url.split("/").at(-2)}`);
      const booking = (id: string, email: string) => ({
        id,
        start: "2026-12-29T10:00:00.000Z",
        status: "confirmed",
        contact: { email },
      });
      return Response.json({ items: [booking("b1", "ada@example.com"), booking("b2", "sam@shop.test")] });
    }
    const { params } = call.parse(JSON.parse(z.string().parse(init.body)));
    const collection = z.string().parse(params.arguments["collection"]);
    if (params.name === "delete_entry") writes.push(`delete ${collection} ${String(params.arguments["id"])}`);
    const text = JSON.stringify(params.name === "query_entries" ? { entries: stored[collection] } : {});
    return Response.json({ result: { content: [{ text }] } });
  });
  return { gw, writes };
}

describe("demo reset", () => {
  it("finds only what the sample customers made since the given time, and changes nothing", async () => {
    const { gw, writes } = fake();
    expect(await findDemoData(gw, new Date("2026-12-27T00:00:00Z"))).toEqual({
      conversations: ["new"],
      messages: ["m1"],
      tickets: ["t-new"],
      callbacks: ["b1"],
    });
    expect(writes).toEqual([]);
  });

  it("removes exactly what it found", async () => {
    const { gw, writes } = fake();
    await removeDemoData(gw, await findDemoData(gw, new Date("2026-12-27T00:00:00Z")));
    expect(writes).toEqual([
      "cancel b1",
      "delete messages m1",
      "delete conversations new",
      "delete tickets t-new",
    ]);
  });
});
