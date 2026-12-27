import type { Passage } from "../src/agent/answer.js";
import { terms } from "../src/agent/answer.js";
import type {
  Backend,
  Callback,
  Completion,
  Conversation,
  Order,
  StoredMessage,
  Ticket,
} from "../src/agent/backend.js";
import type { Article, CustomerFile, Desk, Notices, Stats, TICKET_STATUS } from "../src/agent/admin.js";
import { DEMO_CUSTOMERS, isDemo, type CustomerAuth, type DemoCustomer } from "../src/agent/customers.js";
import { SignInError, type Person, type Session } from "../src/agent/realm.js";
import type { Invitation, Member, StaffAuth } from "../src/agent/staff.js";

const SAM: Person = { id: "sam", email: "sam@example.com", name: "Sam" };

/** One signed-in person, Sam; the access token is "access" and the refresh token "refresh". */
export class MemoryStaff implements StaffAuth {
  private readonly session: Session = {
    person: SAM,
    accessToken: "access",
    accessSeconds: 900,
    refreshToken: "refresh",
    refreshExpiresAt: new Date("2027-12-30T12:00:00Z"),
  };
  async signIn(email: string, password: string): Promise<Session> {
    if (email !== SAM.email || password !== "correct horse battery")
      throw new SignInError(401, "Wrong email or password.");
    return this.session;
  }
  async accept(): Promise<Session> {
    return this.session;
  }
  async refresh(): Promise<Session> {
    return this.session;
  }
  async signOut(): Promise<void> {}
  async verify(accessToken: string): Promise<Person | null> {
    return accessToken === "access" ? SAM : null;
  }
  async members(): Promise<Member[]> {
    return [{ ...SAM, status: "active", joined: true, lastSignInAt: "" }];
  }
  async invite(input: { acceptUrl: string }): Promise<Invitation> {
    return { emailed: false, link: `${input.acceptUrl}?invite=t` };
  }
  async setStatus(): Promise<void> {}
}

/** Customers by email; a person's tokens are "customer:<email>" and "again:<email>". */
export class MemoryCustomers implements CustomerAuth {
  private readonly people = new Map<string, Person & { password: string }>(
    Object.values(DEMO_CUSTOMERS).map((email) => [
      email,
      { id: email, email, name: email.startsWith("ada") ? "Ada Lovelace" : "Grace Hopper", password: "" },
    ]),
  );
  private open(email: string): Session {
    const { password: _, ...person } = this.people.get(email)!;
    return {
      person,
      accessToken: `customer:${encodeURIComponent(email)}`,
      accessSeconds: 600,
      refreshToken: `again:${encodeURIComponent(email)}`,
      refreshExpiresAt: new Date("2027-12-30T12:00:00Z"),
    };
  }
  async signUp(input: { email: string; password: string; name: string }): Promise<Session> {
    if (this.people.has(input.email))
      throw new SignInError(409, "This email address already has an account.");
    this.people.set(input.email, { id: input.email, ...input });
    return this.open(input.email);
  }
  async signIn(email: string, password: string): Promise<Session> {
    if (isDemo(email) || this.people.get(email)?.password !== password)
      throw new SignInError(401, "Wrong email or password.");
    return this.open(email);
  }
  async openDemo(customer: DemoCustomer): Promise<Session> {
    return this.open(DEMO_CUSTOMERS[customer]);
  }
  async refresh(token: string): Promise<Session> {
    return this.open(decodeURIComponent(token.replace("again:", "")));
  }
  async signOut(): Promise<void> {}
  async verify(token: string): Promise<Person | null> {
    if (!token.startsWith("customer:")) return null;
    return this.people.get(decodeURIComponent(token.slice(9))) ?? null;
  }
}

/** An in-memory Backend: the same contract as Pluggie, so the agent logic runs without a server. */
export class MemoryBackend implements Backend {
  articles: Passage[] = [];
  orders: Order[] = [];
  conversations = new Map<string, Conversation>();
  messages: StoredMessage[] = [];
  tickets: Ticket[] = [];
  bookings: Array<{ id: string; start: string; email: string }> = [];
  notifications: Array<{ template: string; variables: Record<string, string> }> = [];
  provider = "fake";
  now = (): Date => new Date("2026-12-23T00:00:00Z");
  private n = 0;
  private next = (prefix: string): string => `${prefix}-${++this.n}`;

  async search(query: string): Promise<Passage[]> {
    const want = new Set(terms(query));
    return this.articles
      .map((p) => ({
        ...p,
        score: terms(`${p.title} ${p.body}`).filter((w) => want.has(w)).length,
      }))
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score);
  }
  async complete(question: string, context: string): Promise<Completion> {
    return {
      text: this.provider === "fake" ? `[fake-chat] ${question} ${context}` : `MODEL: ${question}`,
      provider: this.provider,
    };
  }
  async findOrder(orderNo: string, customerEmail: string): Promise<Order | null> {
    return (
      this.orders.find((o) => o.orderNo === orderNo && o.customerEmail === customerEmail) ?? null
    );
  }
  async listOrders(customerEmail: string): Promise<Order[]> {
    return this.orders.filter((o) => o.customerEmail === customerEmail);
  }
  async listCallbacks(customerEmail?: string): Promise<Callback[]> {
    return this.bookings
      .filter((b) => !customerEmail || b.email === customerEmail)
      .map((b) => ({ id: b.id, start: b.start, status: "confirmed", customerEmail: b.email }));
  }
  async cancelCallback(id: string): Promise<void> {
    this.bookings = this.bookings.filter((b) => b.id !== id);
  }
  async listTickets(customerEmail?: string): Promise<Ticket[]> {
    return this.tickets
      .filter((t) => !customerEmail || t.customerEmail === customerEmail)
      .toReversed();
  }
  async listConversations(customerEmail?: string): Promise<Conversation[]> {
    return [...this.conversations.values()]
      .filter((c) => !customerEmail || c.customerEmail === customerEmail)
      .toReversed();
  }
  async countConversations(customerEmail: string, day: string): Promise<number> {
    return (await this.listConversations(customerEmail)).filter((c) => c.at.startsWith(day))
      .length;
  }
  async countMessages(id: string): Promise<number> {
    return (await this.listMessages(id)).length;
  }
  async listArticles(): Promise<Passage[]> {
    return this.articles;
  }
  async bookCallback(input: {
    email: string;
    start: Date;
  }): Promise<{ id: string; start: string }> {
    const b = { id: this.next("booking"), start: input.start.toISOString(), email: input.email };
    this.bookings.push(b);
    return b;
  }
  async createTicket(input: {
    subject: string;
    body: string;
    customerEmail: string;
    conversationId: string;
  }): Promise<Ticket> {
    const t: Ticket = {
      id: this.next("ticket"),
      subject: input.subject,
      body: input.body,
      at: this.now().toISOString(),
      customerEmail: input.customerEmail,
      priority: "normal",
      status: "open",
      conversationId: input.conversationId,
    };
    this.tickets.push(t);
    return t;
  }
  async notifyAgents(
    template: "agent-handoff" | "ticket-opened",
    variables: Record<string, string>,
  ): Promise<void> {
    this.notifications.push({ template, variables });
  }
  async createConversation(customerEmail: string): Promise<Conversation> {
    const c: Conversation = {
      id: this.next("conv"),
      customerEmail,
      status: "open",
      assignedTo: "",
      lastMessage: "",
      at: this.now().toISOString(),
    };
    this.conversations.set(c.id, c);
    return c;
  }
  async getConversation(id: string): Promise<Conversation | null> {
    return this.conversations.get(id) ?? null;
  }
  async updateConversation(id: string, patch: Partial<Conversation>): Promise<void> {
    const c = this.conversations.get(id);
    if (!c) throw new Error(`no conversation ${id}`);
    Object.assign(c, patch);
  }
  async addMessage(input: Omit<StoredMessage, "id" | "createdAt">): Promise<StoredMessage> {
    const m: StoredMessage = {
      ...input,
      id: this.next("msg"),
      createdAt: this.now().toISOString(),
    };
    this.messages.push(m);
    return m;
  }
  async listMessages(conversationId: string): Promise<StoredMessage[]> {
    return this.messages.filter((m) => m.conversationId === conversationId);
  }
}

const tally = (values: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const v of values) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
};

/** The staff workspace over the same memory. */
export class MemoryDesk implements Desk {
  constructor(private readonly backend: MemoryBackend) {}
  async stats(): Promise<Stats> {
    const b = this.backend;
    const conversations = tally([...b.conversations.values()].map((c) => c.status));
    const total = b.conversations.size;
    return {
      conversations,
      tickets: tally(b.tickets.map((t) => t.status)),
      tools: tally(b.messages.map((m) => m.tool)),
      messages: tally(b.messages.map((m) => m.role)),
      articles: b.articles.length,
      selfServeRate: total === 0 ? 0 : (total - (conversations.handoff ?? 0)) / total,
    };
  }
  async inbox(): Promise<Notices> {
    const items = this.backend.notifications.map((n, i) => ({
      id: String(i),
      title: n.template === "agent-handoff" ? "A customer asks for a person" : "New ticket",
      body: n.variables.subject ?? n.variables.customer ?? "",
      readAt: null,
      createdAt: this.backend.now().toISOString(),
    }));
    return { items: items.toReversed(), unread: items.length };
  }
  async clearInbox(): Promise<void> {
    this.backend.notifications = [];
  }
  async customer(email: string): Promise<CustomerFile> {
    return {
      email,
      orders: await this.backend.listOrders(email),
      tickets: await this.backend.listTickets(email),
      conversations: await this.backend.listConversations(email),
    };
  }
  async setTicketStatus(id: string, status: (typeof TICKET_STATUS)[number]): Promise<void> {
    const ticket = this.backend.tickets.find((t) => t.id === id);
    if (!ticket) throw new Error(`no ticket ${id}`);
    ticket.status = status;
  }
  async agentReply(id: string, agent: string, text: string): Promise<StoredMessage | null> {
    if (!(await this.backend.getConversation(id))) return null;
    const saved = await this.backend.addMessage({
      conversationId: id,
      role: "agent",
      body: text,
      sources: [],
      tool: "",
    });
    await this.backend.updateConversation(id, {
      status: "handoff",
      assignedTo: agent,
      lastMessage: text,
    });
    return saved;
  }
  async addArticle(article: Article): Promise<{ id: string }> {
    const rest = this.backend.articles.filter((a) => a.slug !== article.slug);
    this.backend.articles = [...rest, { ...article, score: 0 }];
    return { id: article.slug };
  }
  async reindex(): Promise<{ indexed: number; at: string }> {
    return { indexed: this.backend.articles.length, at: this.backend.now().toISOString() };
  }
}

export const ORDERS: Order[] = [
  { orderNo: "BX-1042", customerEmail: "ada@example.com", status: "shipped", items: "Backpack", total: 84.5, eta: "2026-12-29" },
  { orderNo: "BX-1043", customerEmail: "ada@example.com", status: "processing", items: "Water bottle, travel mug", total: 41, eta: "2027-01-04" },
  { orderNo: "BX-2001", customerEmail: "grace@example.com", status: "delivered", items: "Rain jacket", total: 129, eta: "" },
];

export const ARTICLES: Passage[] = [
  {
    slug: "returns-and-refunds",
    title: "Returns and refunds",
    category: "returns",
    score: 0,
    body: "You can return any unused item within 30 days of delivery. Refunds arrive five business days after we receive the parcel. Sale items can be exchanged but not refunded.",
  },
  {
    slug: "shipping-times-and-costs",
    title: "Shipping times and costs",
    category: "shipping",
    score: 0,
    body: "Standard shipping takes three to five business days and costs 4.90. Express shipping takes one to two business days and costs 9.90.",
  },
];
