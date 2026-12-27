import { z } from "zod";
import { TICKET_STATUS, type Desk } from "./admin.js";
import type { Backend } from "./backend.js";
import { messageSchema } from "./customer-api.js";
import type { Session } from "./realm.js";
import type { StaffAuth } from "./staff.js";
import { body, HttpError, json, readCookie, withSession, type SessionCookies } from "./web.js";

const STAFF_COOKIES: SessionCookies = {
  access: { name: "beacon_access", path: "/api" },
  refresh: { name: "beacon_refresh", path: "/api/staff" },
  sameSite: "Strict",
};
export const CATEGORIES = ["orders", "shipping", "returns", "account", "billing"] as const;

const email = z.email("Enter an email address like name@example.com.");
const password = z.string().min(1, "Enter your password.").max(1024, "This password is too long.");
const signInSchema = z.object({ email, password });
const acceptSchema = z.object({ token: z.string().min(1).max(4096), password });
const inviteSchema = z.object({
  email,
  name: z.string().trim().min(1, "Enter a name.").max(200, "This name is too long."),
});
const memberStatusSchema = z.object({ status: z.enum(["active", "disabled"]) });
const ticketStatusSchema = z.object({ status: z.enum(TICKET_STATUS) });
const chatStatusSchema = z.object({ status: z.enum(["open", "closed"]) });
const articleSchema = z.object({
  /** Set when an existing article is edited, so its address stays the same. */
  slug: z
    .string()
    .regex(/^[a-z0-9-]{1,80}$/)
    .optional(),
  title: z.string().trim().min(1, "Give the article a title.").max(200, "This title is too long."),
  body: z.string().trim().min(1, "Write the article first.").max(200_000, "This is too long."),
  category: z.enum(CATEGORIES),
  filename: z.string().trim().max(200).default(""),
});

export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

export interface StaffDeps {
  backend: Backend;
  desk: Desk;
  staff: StaffAuth;
}

/** `/api/staff/*`: the staff pool's own sign-in; its session never opens a customer route. */
export async function staffSessionRoute(
  request: Request,
  step: string,
  { staff }: StaffDeps,
  now: Date,
): Promise<Response> {
  const signedIn = (s: Session) => withSession(json({ person: s.person }), STAFF_COOKIES, s, now);
  const refreshToken = readCookie(request, STAFF_COOKIES.refresh.name);
  switch (step) {
    case "sign-in": {
      const input = await body(request, signInSchema);
      return signedIn(await staff.signIn(input.email, input.password));
    }
    case "accept": {
      const input = await body(request, acceptSchema);
      return signedIn(await staff.accept(input.token, input.password));
    }
    case "refresh":
      if (!refreshToken) throw new HttpError(401, "Sign in to continue.");
      return signedIn(await staff.refresh(refreshToken));
    case "sign-out":
      if (refreshToken) await staff.signOut(refreshToken);
      return withSession(json({ ok: true }), STAFF_COOKIES, null, now);
    default:
      throw new HttpError(404, "There is nothing at this address.");
  }
}

/** `/api/admin/*`: everything here needs a staff session. */
export async function deskRoute(
  request: Request,
  parts: readonly string[],
  { backend, desk, staff }: StaffDeps,
): Promise<Response> {
  const me = await staff.verify(readCookie(request, STAFF_COOKIES.access.name));
  if (!me) throw new HttpError(401, "Sign in to continue.");
  const [area, id, action] = parts;

  if (request.method === "GET")
    switch (area) {
      case "me":
        return json(me);
      case "stats":
        return json(await desk.stats());
      case "inbox":
        return json(await desk.inbox());
      case "customer": {
        const of = new URL(request.url).searchParams.get("email");
        if (!of) throw new HttpError(422, "Name the customer.");
        return json(await desk.customer(of));
      }
      case "conversations": {
        if (!id) return json({ items: await backend.listConversations() });
        const chat = await backend.getConversation(id);
        if (!chat) throw new HttpError(404, "This chat does not exist.");
        if (action === "messages")
          return json({ chat, messages: await backend.listMessages(id) });
        break;
      }
      case "tickets":
        return json({ items: await backend.listTickets() });
      case "callbacks":
        return json({ items: await backend.listCallbacks() });
      case "team":
        return json({ items: await staff.members() });
      case "kb":
        return json({ items: await backend.listArticles({ fresh: true }) });
    }

  if (request.method === "POST") {
    if (area === "conversations" && id && action === "reply") {
      const { text } = await body(request, messageSchema);
      const message = await desk.agentReply(id, me.name, text);
      if (!message) throw new HttpError(404, "This chat does not exist.");
      return json(message);
    }
    if (area === "conversations" && id && action === "status") {
      const { status } = await body(request, chatStatusSchema);
      if (!(await backend.getConversation(id)))
        throw new HttpError(404, "This chat does not exist.");
      await backend.updateConversation(id, { status, assignedTo: "" });
      return json({ ok: true });
    }
    if (area === "tickets" && id && action === "status") {
      await desk.setTicketStatus(id, (await body(request, ticketStatusSchema)).status);
      return json({ ok: true });
    }
    if (area === "callbacks" && id && action === "cancel") {
      await backend.cancelCallback(id);
      return json({ ok: true });
    }
    if (area === "team" && !id) {
      const input = await body(request, inviteSchema);
      const acceptUrl = `${new URL(request.url).origin}/admin`;
      return json(await staff.invite({ ...input, acceptUrl }), 201);
    }
    if (area === "team" && id && action === "status") {
      const { status } = await body(request, memberStatusSchema);
      if (id === me.id) throw new HttpError(422, "You cannot suspend yourself.");
      await staff.setStatus(id, status);
      return json({ ok: true });
    }
    if (area === "kb") {
      const a = await body(request, articleSchema);
      const slug = a.slug ?? slugify(a.title);
      if (!slug) throw new HttpError(422, "Use letters or numbers in the title.");
      const saved = await desk.addArticle({
        slug,
        title: a.title,
        body: a.body,
        category: a.category,
        source_file: a.filename,
      });
      return json({ ...saved, slug }, 201);
    }
    if (area === "inbox" && id === "read") {
      await desk.clearInbox();
      return json({ ok: true });
    }
    if (area === "reindex") return json(await desk.reindex());
  }
  throw new HttpError(404, "There is nothing at this address.");
}
