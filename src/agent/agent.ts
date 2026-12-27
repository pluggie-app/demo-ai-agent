import { extractAnswer, isRelevant } from "./answer.js";
import {
  CallbackUnavailable,
  ConversationClosed,
  type Backend,
  type Conversation,
  type StoredMessage,
} from "./backend.js";
import { isDemo } from "./customers.js";
import { GatewayError } from "./gateway.js";
import { classify } from "./intent.js";

export interface AgentReply {
  /** The customer's own message, as stored. */
  sent: StoredMessage;
  /** Null when a person has the conversation: the bot stays quiet. */
  message: StoredMessage | null;
  /** The tool the agent ran for this turn, or an empty string for a plain KB answer. */
  tool: "" | "lookup_order" | "book_callback" | "open_ticket" | "handoff";
  sources: string[];
}

/** One customer cannot fill the calendar; the demo accounts are shared by many people. */
const MAX_CALLS = 3;

const FALLBACK =
  "I could not find that in our help articles. I can open a ticket, book a callback, or hand you to a person: just say which.";

/** One customer turn: store it, pick a tool or a KB answer, store and return the reply. */
export async function handleTurn(
  backend: Backend,
  conversation: Conversation,
  text: string,
  now: Date = new Date(),
): Promise<AgentReply> {
  if (conversation.status === "closed") throw new ConversationClosed();
  const [sent, reply] = await Promise.all([
    backend.addMessage({
      conversationId: conversation.id,
      role: "customer",
      body: text,
      sources: [],
      tool: "",
    }),
    decide(backend, conversation, text, now),
  ]);
  const [message] = await Promise.all([
    reply &&
      backend.addMessage({
        conversationId: conversation.id,
        role: "bot",
        body: reply.body,
        sources: reply.sources,
        tool: reply.tool,
      }),
    backend.updateConversation(conversation.id, { lastMessage: text.slice(0, 200) }),
  ]);
  return { sent, message, tool: reply?.tool ?? "", sources: reply?.sources ?? [] };
}

const slotFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const slotText = (at: Date): string => `${slotFormat.format(at)} UTC`;

const UNAVAILABLE = {
  taken: "is already taken. Which other time works for you?",
  closed: "is not available. We call Monday to Friday, 09:00 to 17:00 UTC. Which time works?",
};

interface Decision {
  body: string;
  tool: AgentReply["tool"];
  sources: string[];
}

async function decide(
  backend: Backend,
  c: Conversation,
  text: string,
  now: Date,
): Promise<Decision | null> {
  const intent = classify(text, now);
  if (c.status === "handoff" && c.assignedTo) return null;
  // While the customer waits for a person, Beacon still looks up orders: that only reads.
  if (c.status === "handoff" && intent.kind !== "order") {
    return {
      body: "A person has this conversation and will reply here soon.",
      tool: "",
      sources: [],
    };
  }
  switch (intent.kind) {
    case "order": {
      const order = await backend.findOrder(intent.orderNo, c.customerEmail);
      if (!order) {
        return {
          body: `I could not find order ${intent.orderNo} for ${c.customerEmail}. Check the number in your confirmation email.`,
          tool: "lookup_order",
          sources: [],
        };
      }
      return {
        body: `Order ${order.orderNo} is ${order.status} (${order.items}, total ${order.total.toFixed(2)}). ${order.eta ? `Estimated arrival: ${order.eta}.` : ""}`.trim(),
        tool: "lookup_order",
        sources: [],
      };
    }
    case "order_missing":
      return {
        body: "Which order? Send the number from your confirmation email, like BX-1042.",
        tool: "",
        sources: [],
      };
    case "callback": {
      if (!intent.start)
        return {
          body: "When should we call? Say a time, like “tomorrow at 10:00”.",
          tool: "",
          sources: [],
        };
      const upcoming = await backend.listCallbacks(c.customerEmail);
      if (upcoming.some((b) => new Date(b.start).getTime() === intent.start?.getTime()))
        return {
          body: `Booked. We will call you on ${slotText(intent.start)}.`,
          tool: "book_callback",
          sources: [],
        };
      if (upcoming.length >= MAX_CALLS && !isDemo(c.customerEmail))
        return {
          body: `You already have ${MAX_CALLS} calls booked. Cancel one in your account first.`,
          tool: "book_callback",
          sources: [],
        };
      try {
        const booked = await backend.bookCallback({
          email: c.customerEmail,
          start: intent.start,
          subject: `Callback for ${c.customerEmail}`,
          key: `${c.id}:${intent.start.toISOString()}`,
        });
        return {
          body: `Booked. We will call you on ${slotText(new Date(booked.start))}.`,
          tool: "book_callback",
          sources: [],
        };
      } catch (err) {
        if (!(err instanceof CallbackUnavailable)) throw err;
        return {
          body: `${slotText(intent.start)} ${UNAVAILABLE[err.reason]}`,
          tool: "book_callback",
          sources: [],
        };
      }
    }
    case "ticket": {
      const ticket = await backend.createTicket({
        subject: intent.subject,
        body: text,
        customerEmail: c.customerEmail,
        conversationId: c.id,
      });
      await backend.notifyAgents("ticket-opened", {
        ticketId: ticket.id.slice(0, 8),
        subject: ticket.subject,
      });
      return {
        body: `I opened ticket ${ticket.id.slice(0, 8)}. Our team will reply by email.`,
        tool: "open_ticket",
        sources: [],
      };
    }
    case "handoff": {
      await Promise.all([
        backend.updateConversation(c.id, { status: "handoff" }),
        backend.notifyAgents("agent-handoff", {
          customer: c.customerEmail,
          reason: text.slice(0, 200),
        }),
      ]);
      return {
        body: "I have asked a person to join. They will reply here.",
        tool: "handoff",
        sources: [],
      };
    }
    case "question": {
      const found = await backend.search(intent.query);
      const passages = found.filter((p) => isRelevant(intent.query, p));
      const top = passages[0];
      if (!top) return { body: FALLBACK, tool: "", sources: [] };
      const extract = extractAnswer(intent.query, passages);
      const context = passages
        .slice(0, 3)
        .map((p) => `## ${p.title}\n${p.body}`)
        .join("\n\n");
      const completion = await backend.complete(intent.query, context).catch((err: unknown) => {
        if (!(err instanceof GatewayError)) throw err;
        console.error("the model did not answer; quoting the article instead", err.message);
        return null;
      });
      // The built-in fake model only echoes its prompt, so its text is never shown to a customer.
      const body = !completion || completion.provider === "fake" ? extract : completion.text;
      return { body, tool: "", sources: passages.slice(0, 3).map((p) => p.slug) };
    }
  }
}
