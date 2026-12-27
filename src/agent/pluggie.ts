import { z } from "zod";
import { terms, type Passage } from "./answer.js";
import { CallbackUnavailable } from "./backend.js";
import type {
  Article,
  Backend,
  Callback,
  Completion,
  Conversation,
  ConversationStatus,
  Order,
  Role,
  StoredMessage,
  Ticket,
} from "./backend.js";
import { GatewayError, type Gateway } from "./gateway.js";

const entry = <T extends z.ZodType>(data: T) => z.object({ id: z.string(), data });
const page = <T extends z.ZodType>(data: T) => z.object({ entries: z.array(entry(data)) });
const created = <T extends z.ZodType>(data: T) => entry(data);

const orderData = z.object({
  order_no: z.string(),
  customer_email: z.string(),
  status: z.string(),
  items: z.string().default(""),
  total: z.number().default(0),
  eta: z.string().default(""),
});
const conversationData = z.object({
  customer_email: z.string(),
  status: z.enum(["open", "handoff", "closed"]).default("open"),
  assigned_to: z.string().default(""),
  last_message: z.string().default(""),
  at: z.string().default(""),
});
const messageData = z.object({
  conversation_id: z.string(),
  role: z.enum(["customer", "bot", "agent"]),
  body: z.string(),
  sources: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  tool: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
  at: z.string().default(""),
});
const ticketData = z.object({
  subject: z.string(),
  body: z.string().default(""),
  customer_email: z.string(),
  priority: z.string().default("normal"),
  status: z.string().default("open"),
  conversation_id: z.string().default(""),
  at: z.string().default(""),
});

const hitsSchema = z.object({
  hits: z.array(
    z.object({
      id: z.string(),
      score: z.number(),
      document: z.object({
        slug: z.string(),
        title: z.string(),
        category: z.string().default(""),
        body: z.string(),
      }),
    }),
  ),
});
const completeSchema = z.object({ text: z.string(), provider: z.string().default("unknown") });
const bookingSchema = z.object({ booking: z.object({ id: z.string(), start: z.string() }) });
const bookingsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      start: z.string(),
      status: z.string(),
      contact: z.object({ email: z.string().default("") }),
    }),
  ),
});
const articleData = z.object({
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  category: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
});
const countSchema = z.object({ count: z.number() });
const anySchema = z.unknown();

const callbackSubject = (email: string): string => `Callback for ${email}`;
const toOrder = (row: z.infer<typeof orderData>): Order => ({
  orderNo: row.order_no,
  customerEmail: row.customer_email,
  status: row.status,
  items: row.items,
  total: row.total,
  eta: row.eta,
});

const toConversation = (e: {
  id: string;
  data: z.infer<typeof conversationData>;
}): Conversation => ({
  id: e.id,
  customerEmail: e.data.customer_email,
  status: e.data.status,
  assignedTo: e.data.assigned_to,
  lastMessage: e.data.last_message,
  at: e.data.at,
});
const toMessage = (e: { id: string; data: z.infer<typeof messageData> }): StoredMessage => ({
  id: e.id,
  conversationId: e.data.conversation_id,
  role: e.data.role,
  body: e.data.body,
  sources: e.data.sources,
  tool: e.data.tool,
  createdAt: e.data.at,
});
const toTicket = (e: { id: string; data: z.infer<typeof ticketData> }): Ticket => ({
  id: e.id,
  subject: e.data.subject,
  body: e.data.body,
  customerEmail: e.data.customer_email,
  priority: e.data.priority,
  status: e.data.status,
  conversationId: e.data.conversation_id,
  at: e.data.at,
});

const ARTICLES_TTL_MS = 30_000;

export class PluggieBackend implements Backend {
  constructor(
    private readonly gw: Gateway,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Keyword search matches every word, so ask with the content words and drop the last one until something matches. */
  async search(query: string): Promise<Passage[]> {
    const words = terms(query).slice(0, 6);
    for (let n = words.length; n >= 1; n--) {
      const res = await this.gw.svc(
        "search.query",
        "POST",
        "/search/query",
        { index: "kb", q: words.slice(0, n).join(" "), mode: "keyword", limit: 5 },
        hitsSchema,
      );
      if (res.hits.length > 0) return res.hits.map((h) => ({ ...h.document, score: h.score }));
    }
    return [];
  }

  async complete(question: string, context: string): Promise<Completion> {
    return this.gw.svc(
      "ai.complete",
      "POST",
      "/ai/complete",
      { prompt: "support-answer", variables: { question, context } },
      completeSchema,
    );
  }

  async findOrder(orderNo: string, customerEmail: string): Promise<Order | null> {
    const res = await this.gw.tool(
      "orders.find",
      "query_entries",
      {
        collection: "orders",
        limit: 1,
        where: [
          { field: "order_no", op: "eq", value: orderNo },
          { field: "customer_email", op: "eq", value: customerEmail },
        ],
      },
      page(orderData),
    );
    const row = res.entries[0]?.data;
    return row ? toOrder(row) : null;
  }

  async listOrders(customerEmail: string): Promise<Order[]> {
    const res = await this.gw.tool(
      "orders.list",
      "query_entries",
      {
        collection: "orders",
        limit: 50,
        where: [{ field: "customer_email", op: "eq", value: customerEmail }],
        orderBy: { field: "order_no", dir: "asc" },
      },
      page(orderData),
    );
    return res.entries.map((e) => toOrder(e.data));
  }

  async bookCallback(input: {
    email: string;
    start: Date;
    subject: string;
    key: string;
  }): Promise<{ id: string; start: string }> {
    const end = new Date(input.start.getTime() + 30 * 60_000);
    const booking = {
      resource: "callbacks",
      start: input.start.toISOString(),
      end: end.toISOString(),
      subject: input.subject,
      contact: { email: input.email },
      idempotencyKey: input.key,
    };
    try {
      const res = await this.gw.svc(
        "scheduling.book",
        "POST",
        "/scheduling/bookings",
        booking,
        bookingSchema,
      );
      return res.booking;
    } catch (err) {
      if (err instanceof GatewayError && err.status === 409) throw new CallbackUnavailable("taken");
      if (err instanceof GatewayError && err.status === 400)
        throw new CallbackUnavailable("closed");
      throw err;
    }
  }

  async listCallbacks(customerEmail?: string): Promise<Callback[]> {
    const query = new URLSearchParams({
      resource: "callbacks",
      limit: "100",
      from: this.clock().toISOString(),
      to: new Date(this.clock().getTime() + 90 * 86_400_000).toISOString(),
      ...(customerEmail ? { subject: callbackSubject(customerEmail) } : {}),
    });
    const res = await this.gw.svc(
      "scheduling.list",
      "GET",
      `/scheduling/bookings?${query}`,
      undefined,
      bookingsSchema,
    );
    return res.items
      .filter((b) => b.status !== "cancelled" && (!customerEmail || b.contact.email === customerEmail))
      .map((b) => ({ id: b.id, start: b.start, status: b.status, customerEmail: b.contact.email }))
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  async cancelCallback(id: string): Promise<void> {
    await this.gw.svc(
      "scheduling.cancel",
      "POST",
      `/scheduling/bookings/${encodeURIComponent(id)}/cancel`,
      { reason: "Cancelled in Beacon" },
      anySchema,
    );
  }

  async listTickets(customerEmail?: string): Promise<Ticket[]> {
    const res = await this.gw.tool(
      "tickets.list",
      "query_entries",
      { collection: "tickets", ...newestOf(customerEmail) },
      page(ticketData),
    );
    return res.entries.map(toTicket);
  }

  async createTicket(input: {
    subject: string;
    body: string;
    customerEmail: string;
    conversationId: string;
  }): Promise<Ticket> {
    const res = await this.gw.tool(
      "tickets.create",
      "create_entry",
      {
        collection: "tickets",
        data: {
          subject: input.subject,
          body: input.body,
          customer_email: input.customerEmail,
          priority: "normal",
          status: "open",
          conversation_id: input.conversationId,
          at: this.clock().toISOString(),
        },
      },
      created(ticketData),
    );
    return toTicket(res);
  }

  async notifyAgents(
    template: "agent-handoff" | "ticket-opened",
    variables: Record<string, string>,
  ): Promise<void> {
    await this.gw.svc(
      "notify.send",
      "POST",
      "/notify/send",
      { template, to: { userId: "support-agents" }, variables, channels: ["in_app"] },
      anySchema,
    );
  }

  async createConversation(customerEmail: string): Promise<Conversation> {
    const res = await this.gw.tool(
      "conversations.create",
      "create_entry",
      {
        collection: "conversations",
        data: {
          customer_email: customerEmail,
          status: "open",
          assigned_to: "",
          last_message: "",
          at: this.clock().toISOString(),
        },
      },
      created(conversationData),
    );
    return toConversation(res);
  }

  async getConversation(id: string): Promise<Conversation | null> {
    try {
      return toConversation(
        await this.gw.tool(
          "conversations.get",
          "get_entry",
          { collection: "conversations", id },
          created(conversationData),
        ),
      );
    } catch (err) {
      if (err instanceof Error && /not.?found|E_NOT_FOUND/i.test(err.message)) return null;
      throw err;
    }
  }

  async listConversations(customerEmail?: string): Promise<Conversation[]> {
    const res = await this.gw.tool(
      "conversations.list",
      "query_entries",
      { collection: "conversations", ...newestOf(customerEmail) },
      page(conversationData),
    );
    return res.entries.map(toConversation);
  }

  async countConversations(customerEmail: string, since: Date): Promise<number> {
    const where = [
      { field: "customer_email", op: "eq", value: customerEmail },
      { field: "at", op: "gte", value: since.toISOString() },
    ];
    return (
      await this.gw.tool(
        "conversations.count",
        "count_entries",
        { collection: "conversations", where },
        countSchema,
      )
    ).count;
  }

  async countMessages(conversationId: string): Promise<number> {
    const where = [{ field: "conversation_id", op: "eq", value: conversationId }];
    return (
      await this.gw.tool(
        "messages.count",
        "count_entries",
        { collection: "messages", where },
        countSchema,
      )
    ).count;
  }

  async updateConversation(
    id: string,
    patch: Partial<Pick<Conversation, "status" | "assignedTo" | "lastMessage">>,
  ): Promise<void> {
    const data: Record<string, string> = {};
    if (patch.status !== undefined) data.status = patch.status satisfies ConversationStatus;
    if (patch.assignedTo !== undefined) data.assigned_to = patch.assignedTo;
    if (patch.lastMessage !== undefined) data.last_message = patch.lastMessage;
    await this.gw.tool(
      "conversations.update",
      "update_entry",
      { collection: "conversations", id, data },
      anySchema,
    );
  }

  async addMessage(input: Omit<StoredMessage, "id" | "createdAt">): Promise<StoredMessage> {
    const at = this.clock().toISOString();
    const role: Role = input.role;
    const res = await this.gw.tool(
      "messages.create",
      "create_entry",
      {
        collection: "messages",
        data: {
          conversation_id: input.conversationId,
          role,
          body: input.body,
          sources: input.sources,
          tool: input.tool,
          at,
        },
      },
      created(messageData),
    );
    return toMessage(res);
  }

  async listMessages(conversationId: string): Promise<StoredMessage[]> {
    const res = await this.gw.tool(
      "messages.list",
      "query_entries",
      {
        collection: "messages",
        limit: 200,
        where: [{ field: "conversation_id", op: "eq", value: conversationId }],
        orderBy: { field: "at", dir: "asc" },
      },
      page(messageData),
    );
    return res.entries.map(toMessage);
  }

  private articles: { at: number; items: Article[] } | null = null;

  /** Kept for half a minute, so public pages do not read the collection on every view. */
  async listArticles(options = { fresh: false }): Promise<Article[]> {
    const now = this.clock().getTime();
    if (!options.fresh && this.articles && now - this.articles.at < ARTICLES_TTL_MS) return this.articles.items;
    const res = await this.gw.tool(
      "articles.published",
      "query_entries",
      { collection: "articles", limit: 200, orderBy: { field: "title", dir: "asc" } },
      page(articleData),
    );
    const items = res.entries.map((e) => e.data);
    this.articles = { at: now, items };
    return items;
  }
}

const newestOf = (customerEmail?: string) => ({
  limit: 100,
  orderBy: { field: "at", dir: "desc" },
  ...(customerEmail
    ? { where: [{ field: "customer_email", op: "eq", value: customerEmail }] }
    : {}),
});
