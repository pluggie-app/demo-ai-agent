import { pathToFileURL } from "node:url";
import { z } from "zod";
import { DEMO_CUSTOMERS } from "./agent/customers.js";
import { Gateway } from "./agent/gateway.js";
import { PluggieBackend } from "./agent/pluggie.js";
import { Realm, realmUrl, SignInError } from "./agent/realm.js";

const EMAILS: string[] = Object.values(DEMO_CUSTOMERS);
const NAMES = { ada: "Ada Lovelace", grace: "Grace Hopper" } as const;
const PAGE = 200;
const rows = z.object({
  entries: z.array(z.object({ id: z.string(), data: z.object({ at: z.string().default("") }) })),
});

export interface DemoData {
  messages: string[];
  conversations: string[];
  tickets: string[];
  callbacks: string[];
}

/** Everything the sample customers made since a moment: chats with their messages, tickets, and calls still ahead. */
export async function findDemoData(gw: Gateway, since: Date): Promise<DemoData> {
  const list = async (collection: string, field: string, values: string[]) => {
    const found: { id: string; at: string }[] = [];
    if (values.length === 0) return found;
    for (let offset = 0; ; offset += PAGE) {
      const where = [{ field, op: "in", value: values }];
      const args = { collection, where, limit: PAGE, offset };
      const { entries } = await gw.tool(`${collection}.list`, "query_entries", args, rows);
      found.push(...entries.map((e) => ({ id: e.id, at: e.data.at })));
      if (entries.length < PAGE) return found;
    }
  };
  const recent = (all: { id: string; at: string }[]) =>
    all.filter((e) => e.at >= since.toISOString()).map((e) => e.id);
  const [chats, tickets, calls] = await Promise.all([
    list("conversations", "customer_email", EMAILS),
    list("tickets", "customer_email", EMAILS),
    new PluggieBackend(gw).listCallbacks(),
  ]);
  const conversations = recent(chats);
  return {
    conversations,
    messages: (await list("messages", "conversation_id", conversations)).map((e) => e.id),
    tickets: recent(tickets),
    callbacks: calls.filter((c) => EMAILS.includes(c.customerEmail)).map((c) => c.id),
  };
}

/** Entries go to Pluggie's trash, so a mistake can be undone there; a cancelled call frees its slot. */
export async function removeDemoData(gw: Gateway, data: DemoData): Promise<void> {
  const backend = new PluggieBackend(gw);
  for (const id of data.callbacks) await backend.cancelCallback(id);
  for (const collection of ["messages", "conversations", "tickets"] as const)
    for (const id of data[collection])
      await gw.tool(`${collection}.delete`, "delete_entry", { collection, id }, z.unknown());
}

/** Creates the sample customers; one that exists already must open with the same password. */
export async function registerDemo(realm: Realm, password: string): Promise<void> {
  for (const key of ["ada", "grace"] as const) {
    const account = { email: DEMO_CUSTOMERS[key], password };
    try {
      await realm.session("/sign-up", { ...account, name: NAMES[key] });
    } catch (err) {
      if (!(err instanceof SignInError) || err.status !== 409) throw err;
      await realm.session("/sign-in", account);
    }
  }
}

const USAGE = "usage: npm run demo -- register | npm run demo -- reset <since, ISO time> [--confirm]";

async function main([command, since, confirm]: string[]): Promise<string> {
  const env = z
    .object({
      PLUGGIE_URL: z.url().transform((u) => u.replace(/\/+$/, "")),
      AGENT_ENV_TOKEN: z.string().min(1),
      PLUGGIE_ENVIRONMENT_ID: z.uuid(),
      DEMO_PASSWORD: z.string().min(12),
    })
    .parse(process.env);
  if (command === "register") {
    const realm = new Realm(realmUrl(env.PLUGGIE_URL, env.PLUGGIE_ENVIRONMENT_ID), "JWT");
    await registerDemo(realm, env.DEMO_PASSWORD);
    return "The sample customers are ready.";
  }
  if (command !== "reset") throw new Error(USAGE);
  const from = z.iso.datetime({ error: USAGE }).parse(since);
  const gw = new Gateway(env.PLUGGIE_URL, env.AGENT_ENV_TOKEN);
  const data = await findDemoData(gw, new Date(from));
  if (confirm === "--confirm") await removeDemoData(gw, data);
  const lines = Object.entries(data).map(([kind, ids]) => `${kind}: ${ids.length} ${ids.join(" ")}`);
  return [...lines, confirm === "--confirm" ? "Removed." : "Nothing removed; add --confirm."].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).then(
    (line) => process.stdout.write(`${line}\n`),
    (err: unknown) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    },
  );
