import { z } from "zod";
import type { Backend, Conversation, Order, StoredMessage, Ticket } from "./backend.js";
import type { Gateway } from "./gateway.js";

export const TICKET_STATUS = ["open", "pending", "resolved"] as const;

const articleData = z.object({
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  category: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
  source_file: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
});
export type Article = z.infer<typeof articleData>;

const rows = <T extends z.ZodType>(data: T) =>
  z.object({
    entries: z.array(z.object({ id: z.string(), data })),
    hasMore: z.boolean().default(false),
  });
const groups = z.object({
  groups: z.array(
    z.object({
      key: z.union([z.string(), z.null()]),
      results: z.array(z.object({ value: z.number() })),
    }),
  ),
});
const countSchema = z.object({ count: z.number() });
const inboxSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      body: z.string().default(""),
      readAt: z.string().nullable(),
      createdAt: z.string().default(""),
    }),
  ),
  unread: z.number().default(0),
});
export interface Stats {
  conversations: Record<string, number>;
  tickets: Record<string, number>;
  tools: Record<string, number>;
  messages: Record<string, number>;
  articles: number;
  /** Share of conversations that did not need a person. */
  selfServeRate: number;
}

export interface Notices {
  items: Array<{ id: string; title: string; body: string; readAt: string | null; createdAt: string }>;
  unread: number;
}
export interface CustomerFile {
  email: string;
  orders: Order[];
  tickets: Ticket[];
  conversations: Conversation[];
}

/** What the staff workspace can do beyond the backend's own reads. */
export interface Desk {
  stats(): Promise<Stats>;
  /** Alerts for the team that nobody has marked as read. */
  inbox(): Promise<Notices>;
  clearInbox(): Promise<void>;
  customer(email: string): Promise<CustomerFile>;
  setTicketStatus(id: string, status: (typeof TICKET_STATUS)[number]): Promise<void>;
  agentReply(conversationId: string, agent: string, text: string): Promise<StoredMessage | null>;
  addArticle(article: Article): Promise<{ id: string }>;
  reindex(): Promise<{ indexed: number; at: string }>;
}

const asRecord = (g: z.infer<typeof groups>): Record<string, number> =>
  Object.fromEntries(g.groups.map((x) => [x.key ?? "none", x.results[0]?.value ?? 0]));

export class AdminOps implements Desk {
  constructor(
    private readonly gw: Gateway,
    private readonly backend: Backend,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private group(collection: string, groupBy: string): Promise<Record<string, number>> {
    return this.gw
      .tool(
        `${collection}.by-${groupBy}`,
        "aggregate_entries",
        { collection, aggregates: [{ fn: "count" }], groupBy },
        groups,
      )
      .then(asRecord);
  }

  async stats(): Promise<Stats> {
    const [conversations, tickets, tools, messages, articles] = await Promise.all([
      this.group("conversations", "status"),
      this.group("tickets", "status"),
      this.group("messages", "tool"),
      this.group("messages", "role"),
      this.gw.tool("articles.count", "count_entries", { collection: "articles" }, countSchema),
    ]);
    const total = Object.values(conversations).reduce((a, b) => a + b, 0);
    const handoff = conversations.handoff ?? 0;
    return {
      conversations,
      tickets,
      tools,
      messages,
      articles: articles.count,
      selfServeRate: total === 0 ? 0 : (total - handoff) / total,
    };
  }

  async customer(email: string): Promise<CustomerFile> {
    const [orders, tickets, conversations] = await Promise.all([
      this.backend.listOrders(email),
      this.backend.listTickets(email),
      this.backend.listConversations(email),
    ]);
    return { email, orders, tickets, conversations };
  }

  async setTicketStatus(id: string, status: (typeof TICKET_STATUS)[number]): Promise<void> {
    await this.gw.tool(
      "tickets.update",
      "update_entry",
      { collection: "tickets", id, data: { status } },
      z.unknown(),
    );
  }

  async inbox(): Promise<Notices> {
    const all = await this.gw.svc(
      "notify.inbox",
      "GET",
      "/notify/inbox/support-agents",
      undefined,
      inboxSchema,
    );
    return { ...all, items: all.items.filter((i) => i.readAt === null) };
  }

  async clearInbox(): Promise<void> {
    const { items } = await this.inbox();
    if (items.length === 0) return;
    await this.gw.svc(
      "notify.inbox.read",
      "POST",
      "/notify/inbox/support-agents/read",
      { ids: items.map((i) => i.id) },
      z.unknown(),
    );
  }

  /** A person answers: the conversation is theirs from now on. Null when there is no such one. */
  async agentReply(conversationId: string, agent: string, text: string): Promise<StoredMessage | null> {
    if (!(await this.backend.getConversation(conversationId))) return null;
    const message = await this.backend.addMessage({
      conversationId,
      role: "agent",
      body: text,
      sources: [],
      tool: "",
    });
    await this.backend.updateConversation(conversationId, {
      status: "handoff",
      assignedTo: agent,
      lastMessage: text.slice(0, 200),
    });
    return message;
  }

  /** Stores the article, then puts it in the search index so the next question can find it. */
  async addArticle(article: Article): Promise<{ id: string }> {
    const { source_file, ...content } = article;
    // An edit without a file keeps the name of the file the article came from.
    const body = { collection: "articles", data: source_file ? article : content };
    const existing = await this.gw.tool(
      "articles.find",
      "query_entries",
      {
        collection: "articles",
        limit: 1,
        where: [{ field: "slug", op: "eq", value: article.slug }],
      },
      rows(articleData),
    );
    const id = existing.entries[0]?.id;
    const saved = id
      ? await this.gw.tool(
          "articles.update",
          "update_entry",
          { ...body, id },
          z.object({ id: z.string() }),
        )
      : await this.gw.tool("articles.create", "create_entry", body, z.object({ id: z.string() }));
    await this.putDocuments([article]);
    return { id: saved.id };
  }

  private async putDocuments(articles: readonly Article[]): Promise<void> {
    for (let i = 0; i < articles.length; i += 100) {
      const documents = articles.slice(i, i + 100).map((a) => ({
        id: a.slug,
        data: { slug: a.slug, title: a.title, body: a.body, category: a.category },
      }));
      await this.gw.svc(
        "search.documents.put",
        "POST",
        "/search/indexes/kb/documents",
        { documents },
        z.object({ written: z.number() }),
      );
    }
  }

  /** Rebuilds the whole KB index from the articles collection; safe to run any time. */
  async reindex(): Promise<{ indexed: number; at: string }> {
    const all: Article[] = [];
    for (let offset = 0; ; offset += 100) {
      const res = await this.gw.tool(
        "articles.page",
        "query_entries",
        { collection: "articles", limit: 100, offset },
        rows(articleData),
      );
      all.push(...res.entries.map((e) => e.data));
      if (!res.hasMore) break;
    }
    await this.putDocuments(all);
    return { indexed: all.length, at: this.clock().toISOString() };
  }
}
