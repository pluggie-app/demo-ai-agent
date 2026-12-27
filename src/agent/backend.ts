import type { Passage } from "./answer.js";

export interface Order {
  orderNo: string;
  customerEmail: string;
  status: string;
  items: string;
  total: number;
  eta: string;
}

export type Role = "customer" | "bot" | "agent";
export type ConversationStatus = "open" | "handoff" | "closed";

export interface Conversation {
  id: string;
  customerEmail: string;
  status: ConversationStatus;
  assignedTo: string;
  lastMessage: string;
  at: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  role: Role;
  body: string;
  sources: string[];
  tool: string;
  createdAt: string;
}

export interface Ticket {
  id: string;
  subject: string;
  body: string;
  customerEmail: string;
  priority: string;
  status: string;
  conversationId: string;
  at: string;
}

export interface Article {
  slug: string;
  title: string;
  body: string;
  category: string;
}

export interface Callback {
  id: string;
  start: string;
  status: string;
  customerEmail: string;
}

export interface Completion {
  text: string;
  provider: string;
}

/** The slot cannot be booked: someone has it, or it is outside opening hours. */
export class CallbackUnavailable extends Error {
  constructor(readonly reason: "taken" | "closed") {
    super(`callback slot ${reason}`);
  }
}

/** A closed conversation takes no more messages. */
export class ConversationClosed extends Error {
  constructor() {
    super("this conversation is closed");
  }
}

/** Everything the agent needs from Pluggie; one implementation talks HTTP, the tests use memory. */
export interface Backend {
  search(query: string): Promise<Passage[]>;
  complete(question: string, context: string): Promise<Completion>;
  findOrder(orderNo: string, customerEmail: string): Promise<Order | null>;
  listOrders(customerEmail: string): Promise<Order[]>;
  bookCallback(input: {
    email: string;
    start: Date;
    subject: string;
    key: string;
  }): Promise<{ id: string; start: string }>;
  /** Booked callbacks, soonest first; of one customer when an email is given. */
  listCallbacks(customerEmail?: string): Promise<Callback[]>;
  cancelCallback(id: string): Promise<void>;
  createTicket(input: {
    subject: string;
    body: string;
    customerEmail: string;
    conversationId: string;
  }): Promise<Ticket>;
  /** Newest first. */
  listTickets(customerEmail?: string): Promise<Ticket[]>;
  notifyAgents(
    template: "agent-handoff" | "ticket-opened",
    variables: Record<string, string>,
  ): Promise<void>;
  createConversation(customerEmail: string): Promise<Conversation>;
  getConversation(id: string): Promise<Conversation | null>;
  /** Newest first. */
  listConversations(customerEmail?: string): Promise<Conversation[]>;
  countConversations(customerEmail: string, day: string): Promise<number>;
  countMessages(conversationId: string): Promise<number>;
  updateConversation(
    id: string,
    patch: Partial<Pick<Conversation, "status" | "assignedTo" | "lastMessage">>,
  ): Promise<void>;
  addMessage(input: Omit<StoredMessage, "id" | "createdAt">): Promise<StoredMessage>;
  listMessages(conversationId: string): Promise<StoredMessage[]>;
  /** The published help articles, by title; `fresh` skips the short cache. */
  listArticles(options?: { fresh: boolean }): Promise<Article[]>;
}
