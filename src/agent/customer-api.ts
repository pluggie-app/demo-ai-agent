import { z } from "zod";
import { handleTurn } from "./agent.js";
import type { Backend, Conversation } from "./backend.js";
import { DEMO_CUSTOMERS, isDemo, type CustomerAuth } from "./customers.js";
import type { Person, Session } from "./realm.js";
import { body, HttpError, json, readCookie, withSession, type SessionCookies } from "./web.js";

export const CUSTOMER_COOKIES: SessionCookies = {
  access: { name: "beacon_customer", path: "/" },
  refresh: { name: "beacon_customer_refresh", path: "/" },
  sameSite: "Lax",
};

/** Each chat may cost model calls, so one account cannot run up the bill. */
export const LIMITS = {
  chatsPerDay: 20,
  demoChatsPerDay: 300,
  messagesPerChat: 80,
  openTickets: 20,
} as const;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter an email address like name@example.com."));
const newPassword = z
  .string()
  .min(12, "Use at least 12 characters for the password.")
  .max(1024, "This password is too long.");
const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(200, "This name is too long."),
  email,
  password: newPassword,
});
const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(1024, "This password is too long."),
});
const demoSchema = z.object({
  customer: z
    .enum(Object.keys(DEMO_CUSTOMERS) as [keyof typeof DEMO_CUSTOMERS])
    .default("ada"),
});
export const messageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write a message first.")
    .max(2000, "Keep a message under 2,000 characters."),
});
const ticketSchema = z.object({
  subject: z.string().trim().min(3, "Say in a few words what it is about.").max(120),
  body: z
    .string()
    .trim()
    .min(10, "Add a little more detail, at least 10 characters.")
    .max(4000, "Keep the message under 4,000 characters."),
});

export interface CustomerDeps {
  backend: Backend;
  customers: CustomerAuth;
}

const profile = (p: Person) => ({ email: p.email, name: p.name, demo: isDemo(p.email) });

/** `/api/session/*`: sign up, in and out. Tokens only ever leave in HttpOnly cookies. */
export async function sessionRoute(
  request: Request,
  step: string,
  { customers }: CustomerDeps,
  now: Date,
): Promise<Response> {
  const signedIn = (s: Session) =>
    withSession(json({ person: profile(s.person) }), CUSTOMER_COOKIES, s, now);
  const refreshToken = readCookie(request, CUSTOMER_COOKIES.refresh.name);
  switch (step) {
    case "sign-up":
      return signedIn(await customers.signUp(await body(request, signUpSchema)));
    case "sign-in": {
      const input = await body(request, signInSchema);
      return signedIn(await customers.signIn(input.email, input.password));
    }
    case "demo":
      return signedIn(await customers.openDemo((await body(request, demoSchema)).customer));
    case "refresh":
      if (!refreshToken) throw new HttpError(401, "Sign in to continue.");
      return signedIn(await customers.refresh(refreshToken));
    case "sign-out":
      if (refreshToken) await customers.signOut(refreshToken);
      return withSession(json({ ok: true }), CUSTOMER_COOKIES, null, now);
    default:
      throw new HttpError(404, "There is nothing at this address.");
  }
}

/** The customer routes. Who is asking comes from the session only, never from the request. */
export async function customerRoute(
  request: Request,
  parts: readonly string[],
  { backend, customers }: CustomerDeps,
  now: Date,
): Promise<Response> {
  const me = await customers.verify(readCookie(request, CUSTOMER_COOKIES.access.name));
  if (!me) throw new HttpError(401, "Sign in to continue.");
  const [area, id, action] = parts;
  const { method } = request;

  /** Another customer's chat looks exactly like one that does not exist. */
  const ownChat = async (chatId: string): Promise<Conversation> => {
    const chat = await backend.getConversation(chatId);
    if (!chat || chat.customerEmail !== me.email)
      throw new HttpError(404, "This chat does not exist.");
    return chat;
  };

  if (method === "GET" && area === "me") return json(profile(me));

  if (method === "GET" && area === "account") {
    const [orders, chats, tickets, bookings] = await Promise.all([
      backend.listOrders(me.email),
      backend.listConversations(me.email),
      backend.listTickets(me.email),
      backend.listCallbacks(me.email),
    ]);
    return json({ person: profile(me), orders, chats, tickets, bookings });
  }

  if (method === "POST" && area === "tickets" && parts.length === 1) {
    const input = await body(request, ticketSchema);
    const open = (await backend.listTickets(me.email)).filter((t) => t.status !== "resolved");
    if (open.length >= LIMITS.openTickets)
      throw new HttpError(429, "You have many open tickets already. We will answer those first.");
    const ticket = await backend.createTicket({
      ...input,
      customerEmail: me.email,
      conversationId: "",
    });
    await backend.notifyAgents("ticket-opened", {
      ticketId: ticket.id.slice(0, 8),
      subject: ticket.subject,
    });
    return json(ticket, 201);
  }

  if (method === "POST" && area === "bookings" && id && action === "cancel") {
    const own = await backend.listCallbacks(me.email);
    if (!own.some((b) => b.id === id)) throw new HttpError(404, "This call is not booked any more.");
    await backend.cancelCallback(id);
    return json({ ok: true });
  }

  if (area === "conversations" && method === "POST" && parts.length === 1) {
    const dayAgo = new Date(now.getTime() - 86_400_000);
    const limit = isDemo(me.email) ? LIMITS.demoChatsPerDay : LIMITS.chatsPerDay;
    if ((await backend.countConversations(me.email, dayAgo)) >= limit)
      throw new HttpError(429, "You started many chats today. Please continue in an earlier one.");
    const c = await backend.createConversation(me.email);
    return json({ id: c.id, status: c.status }, 201);
  }

  if (area === "conversations" && id && action === "messages") {
    const chat = await ownChat(id);
    if (method === "GET")
      return json({
        status: chat.status,
        assignedTo: chat.assignedTo,
        messages: await backend.listMessages(id),
      });
    if (method === "POST") {
      const { text } = await body(request, messageSchema);
      if ((await backend.countMessages(id)) >= LIMITS.messagesPerChat)
        throw new HttpError(429, "This chat is full. Start a new one to go on.");
      const reply = await handleTurn(backend, chat, text, now);
      return json({
        sent: reply.sent,
        reply: reply.message,
        tool: reply.tool,
        sources: reply.sources,
      });
    }
  }
  throw new HttpError(404, "There is nothing at this address.");
}
