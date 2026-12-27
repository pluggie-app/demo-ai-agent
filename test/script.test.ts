import { expect, it } from "vitest";
import { handleTurn } from "../src/agent/agent.js";
import { ARTICLES, MemoryBackend, ORDERS } from "./memory.js";

const now = new Date("2026-12-28T09:00:00Z");
/** The live demo: these words and answers must not change. */
const SCRIPT: ReadonlyArray<[said: string, answer: RegExp]> = [
  ["How long do I have to return an item?", /30 days/],
  ["Where is order BX-1042?", /^Order BX-1042 is shipped \(.*total 84\.50\)\. Estimated arrival: 2026-12-29\.$/],
  ["Open a ticket: my parcel arrived damaged", /^I opened ticket .{1,8}\. Our team will reply by email\.$/],
  ["Call me back on Tuesday at 10:00", /^Booked\. We will call you on Tuesday,? 29 December at 10:00 UTC\.$/],
  ["I want to talk to a person", /^I have asked a person to join\. They will reply here\.$/],
  ["Where is order BX-2001?", /^I could not find order BX-2001 for ada@example\.com\. Check the number in your confirmation email\.$/],
];

it("plays the demo script in one conversation, twice", async () => {
  const backend = new MemoryBackend();
  backend.articles = ARTICLES;
  backend.orders = ORDERS;
  for (let round = 0; round < 2; round++) {
    const { id } = await backend.createConversation("ada@example.com");
    for (const [said, answer] of SCRIPT) {
      const chat = await backend.getConversation(id);
      const turn = await handleTurn(backend, chat!, said, now);
      expect(turn.message?.body, said).toMatch(answer);
      if (said.startsWith("How long")) expect(turn.sources[0]).toBe("returns-and-refunds");
    }
  }
  expect(backend.bookings).toHaveLength(1);
});

it("understands the earlier wording of the call", async () => {
  const backend = new MemoryBackend();
  const chat = await backend.createConversation("ada@example.com");
  const turn = await handleTurn(backend, chat, "Call me back Tuesday at 10:00", now);
  expect(turn.message?.body).toMatch(/^Booked\..*29 December/);
});
