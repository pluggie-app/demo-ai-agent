import { z } from "zod";
import { AdminOps, TICKET_STATUS } from "./admin.js";
import { handleTurn } from "./agent.js";
import type { Backend } from "./backend.js";
import { Gateway, GatewayError, type FetchFn } from "./gateway.js";
import { PluggieBackend } from "./pluggie.js";
import { PluggieStaff, StaffError, type Session, type StaffAuth } from "./staff.js";
import { chatPage } from "./ui/chat.js";
import { consolePage } from "./ui/console.js";

export const agentEnvSchema = z.object({
  PLUGGIE_API_URL: z.url(),
  /** An environment token (scope mcp). Server-side only. */
  PLUGGIE_TOKEN: z.string().min(1),
  /** Names the environment whose staff may sign in to the console; not a secret. */
  PLUGGIE_ENVIRONMENT_ID: z.uuid(),
});
export type AgentEnv = z.infer<typeof agentEnvSchema>;

const startSchema = z.object({ email: z.email() });
const messageSchema = z.object({ text: z.string().trim().min(1).max(2000) });
const replySchema = messageSchema;
const signInSchema = z.object({ email: z.email(), password: z.string().min(1).max(1024) });
const acceptSchema = z.object({
  token: z.string().min(1).max(4096),
  password: z.string().min(1).max(1024),
});
const inviteSchema = z.object({ email: z.email(), name: z.string().trim().min(1).max(200) });
const memberStatusSchema = z.object({ status: z.enum(["active", "disabled"]) });
const ticketStatusSchema = z.object({ status: z.enum(TICKET_STATUS) });
const articleSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(200_000),
  category: z.enum(["orders", "shipping", "returns", "account", "billing"]),
  filename: z.string().trim().max(200).default(""),
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
const html = (body: string): Response =>
  new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    },
  });

export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

export interface AppDeps {
  backend: Backend;
  admin: AdminOps;
  staff: StaffAuth;
  now?: () => Date;
}

export function depsFromEnv(rawEnv: Record<string, unknown>, fetchFn?: FetchFn): AppDeps {
  const parsed = agentEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`the agent is not configured:\n${lines.join("\n")}`);
  }
  const env = parsed.data;
  const baseUrl = env.PLUGGIE_API_URL.replace(/\/+$/, "");
  const gw = new Gateway(baseUrl, env.PLUGGIE_TOKEN, fetchFn);
  const backend = new PluggieBackend(gw);
  const staff = new PluggieStaff(gw, baseUrl, env.PLUGGIE_ENVIRONMENT_ID, fetchFn);
  return { backend, admin: new AdminOps(gw, backend), staff };
}

async function body<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "the body must be JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    throw new HttpError(
      422,
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  return parsed.data;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const ACCESS = "beacon_access";
const REFRESH = "beacon_refresh";
const cookie = (name: string, value: string, path: string, maxAge: number): string =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

function readCookie(request: Request, name: string): string {
  const pairs = (request.headers.get("cookie") ?? "").split("; ");
  return pairs.find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

function withCookies(response: Response, session: Session | null, now: Date): Response {
  const refreshSeconds = session
    ? Math.max(0, Math.floor((session.refreshExpiresAt.getTime() - now.getTime()) / 1000))
    : 0;
  response.headers.append(
    "set-cookie",
    cookie(ACCESS, session?.accessToken ?? "", "/api", session?.accessSeconds ?? 0),
  );
  response.headers.append(
    "set-cookie",
    cookie(REFRESH, session?.refreshToken ?? "", "/api/staff", refreshSeconds),
  );
  return response;
}

async function staffRoute(request: Request, step: string, deps: AppDeps, now: Date) {
  const { staff } = deps;
  const signedIn = (s: Session) => withCookies(json({ person: s.person }), s, now);
  if (step === "sign-in") {
    const { email, password } = await body(request, signInSchema);
    return signedIn(await staff.signIn(email, password));
  }
  if (step === "accept") {
    const { token, password } = await body(request, acceptSchema);
    return signedIn(await staff.accept(token, password));
  }
  const refreshToken = readCookie(request, REFRESH);
  if (step === "refresh") {
    if (!refreshToken) throw new HttpError(401, "Sign in to continue.");
    return signedIn(await staff.refresh(refreshToken));
  }
  if (step === "sign-out") {
    if (refreshToken) await staff.signOut(refreshToken);
    return withCookies(json({ ok: true }), null, now);
  }
  throw new HttpError(404, "no such route");
}

async function route(request: Request, deps: AppDeps): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const { method } = request;
  const now = deps.now?.() ?? new Date();

  if (method === "GET" && parts.length === 0) return html(chatPage());
  if (method === "GET" && parts[0] === "admin" && parts.length === 1) return html(consolePage());
  if (method === "GET" && parts[0] === "healthz") return json({ ok: true });

  // The nightly job calls this; rebuilding an index from the stored articles is idempotent, so it needs no secret.
  if (method === "POST" && parts[0] === "hooks" && parts[1] === "reindex")
    return json(await deps.admin.reindex());

  if (parts[0] === "api" && parts[1] === "conversations") {
    if (method === "POST" && parts.length === 2) {
      const { email } = await body(request, startSchema);
      const c = await deps.backend.createConversation(email);
      return json({ id: c.id, status: c.status }, 201);
    }
    const id = parts[2];
    if (id && parts[3] === "messages") {
      const conversation = await deps.backend.getConversation(id);
      if (!conversation) throw new HttpError(404, "conversation not found");
      if (method === "GET")
        return json({ status: conversation.status, messages: await deps.backend.listMessages(id) });
      if (method === "POST") {
        const { text } = await body(request, messageSchema);
        const reply = await handleTurn(deps.backend, conversation, text, now);
        return json({
          sent: reply.sent,
          reply: reply.message,
          tool: reply.tool,
          sources: reply.sources,
        });
      }
    }
  }

  if (method === "POST" && parts[0] === "api" && parts[1] === "staff" && parts.length === 3)
    return staffRoute(request, parts[2]!, deps, now);

  if (parts[0] === "api" && parts[1] === "admin") {
    const me = await deps.staff.verify(readCookie(request, ACCESS));
    if (!me) throw new HttpError(401, "Sign in to continue.");
    if (method === "GET" && parts[2] === "me") return json(me);
    if (method === "GET" && parts[2] === "stats") return json(await deps.admin.stats());
    if (method === "GET" && parts[2] === "conversations" && parts.length === 3)
      return json({ items: await deps.admin.conversations() });
    if (method === "GET" && parts[2] === "conversations" && parts[4] === "messages")
      return json({ messages: await deps.backend.listMessages(parts[3]!) });
    if (method === "POST" && parts[2] === "conversations" && parts[4] === "reply") {
      const { text } = await body(request, replySchema);
      return json(await deps.admin.agentReply(parts[3]!, me.name, text));
    }
    if (method === "GET" && parts[2] === "tickets")
      return json({ items: await deps.admin.tickets() });
    if (method === "POST" && parts[2] === "tickets" && parts[4] === "status") {
      const { status } = await body(request, ticketStatusSchema);
      await deps.admin.setTicketStatus(parts[3]!, status);
      return json({ ok: true });
    }
    if (method === "GET" && parts[2] === "callbacks")
      return json({ items: await deps.admin.callbacks() });
    if (method === "GET" && parts[2] === "team") return json({ items: await deps.staff.members() });
    if (method === "POST" && parts[2] === "team" && parts.length === 3) {
      const input = await body(request, inviteSchema);
      return json(await deps.staff.invite({ ...input, acceptUrl: `${url.origin}/admin` }), 201);
    }
    if (method === "POST" && parts[2] === "team" && parts[4] === "status") {
      const { status } = await body(request, memberStatusSchema);
      if (parts[3] === me.id) throw new HttpError(422, "You cannot suspend yourself.");
      await deps.staff.setStatus(parts[3]!, status);
      return json({ ok: true });
    }
    if (method === "GET" && parts[2] === "inbox") return json(await deps.admin.inbox());
    if (method === "GET" && parts[2] === "kb") return json({ items: await deps.admin.articles() });
    if (method === "POST" && parts[2] === "kb") {
      const a = await body(request, articleSchema);
      const saved = await deps.admin.addArticle({
        slug: slugify(a.title),
        title: a.title,
        body: a.body,
        category: a.category,
        source_file: a.filename,
      });
      return json(saved, 201);
    }
    if (method === "POST" && parts[2] === "reindex") return json(await deps.admin.reindex());
  }
  throw new HttpError(404, "no such route");
}

/** The agent as one fetch handler: Workers, Node, Bun and Deno all run it unchanged. */
export async function handle(request: Request, deps: AppDeps): Promise<Response> {
  try {
    return await route(request, deps);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    if (err instanceof StaffError) return json({ error: err.message }, err.status);
    if (err instanceof GatewayError)
      return json({ error: `Pluggie refused ${err.step}`, status: err.status }, 502);
    throw err;
  }
}
