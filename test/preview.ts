import { handle } from "../src/agent/app.js";
import { handleTurn } from "../src/agent/agent.js";
import { serve } from "../src/static.js";
import { ARTICLES, MemoryBackend, MemoryCustomers, MemoryDesk, MemoryStaff, ORDERS } from "./memory.js";

/** The whole app without Pluggie, for working on the pages. Staff: sam@example.com, "correct horse battery". */
const backend = new MemoryBackend();
backend.now = () => new Date();
backend.articles = [
  ...ARTICLES,
  { slug: "track-your-order", title: "Track your order", category: "orders", score: 0, body: "Your confirmation email has the order number. Ask in the chat with that number to see where the parcel is." },
  { slug: "invoices", title: "Invoices and receipts", category: "billing", score: 0, body: "Every order comes with an invoice. You find it in the confirmation email.\n\nAsk the team if you need it made out to a company." },
  { slug: "change-your-email", title: "Change your email address", category: "account", score: 0, body: "Write to the team from your account. We change the address for you." },
];
backend.orders = ORDERS;

async function past(email: string, said: readonly string[]): Promise<string> {
  const { id } = await backend.createConversation(email);
  for (const text of said) await handleTurn(backend, (await backend.getConversation(id))!, text);
  return id;
}
await past("grace@example.com", ["Where is order BX-2001?", "How long do I have to return an item?"]);
await past("kim@example.com", ["How much does express shipping cost?"]);
await past("ada@example.com", ["Open a ticket: my invoice has the wrong name"]);
await past("grace@example.com", ["Open a ticket: the zip on my rain jacket is stuck", "I want to talk to a person"]);

const deps = {
  backend,
  desk: new MemoryDesk(backend),
  staff: new MemoryStaff(),
  customers: new MemoryCustomers(),
};
serve((request) => handle(request, deps), Number(process.env.PORT ?? 8788));
