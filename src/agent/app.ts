import { z } from "zod";
import { AdminOps, type Desk } from "./admin.js";
import { ConversationClosed, type Backend } from "./backend.js";
import { CUSTOMER_COOKIES, customerRoute, sessionRoute } from "./customer-api.js";
import { PluggieCustomers, type CustomerAuth } from "./customers.js";
import { Gateway, GatewayError, type FetchFn } from "./gateway.js";
import { PluggieBackend } from "./pluggie.js";
import { SignInError } from "./realm.js";
import { errorPage, siteRoute } from "./site/routes.js";
import { deskRoute, staffSessionRoute } from "./staff-api.js";
import { PluggieStaff, type StaffAuth } from "./staff.js";
import { htmlPage, HttpError, json, readCookie, refuseForeignOrigin } from "./web.js";

export const agentEnvSchema = z.object({
  PLUGGIE_API_URL: z.url(),
  /** An environment token (scope mcp). Server-side only. */
  PLUGGIE_TOKEN: z.string().min(1),
  /** Names the environment whose customers and staff may sign in; not a secret. */
  PLUGGIE_ENVIRONMENT_ID: z.uuid(),
  /** Opens the sample customer accounts behind "Try the demo". Server-side only. */
  DEMO_PASSWORD: z.string().min(12),
});
export type AgentEnv = z.infer<typeof agentEnvSchema>;

export interface AppDeps {
  backend: Backend;
  desk: Desk;
  staff: StaffAuth;
  customers: CustomerAuth;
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
  return {
    backend,
    desk: new AdminOps(gw, backend),
    staff: new PluggieStaff(gw, baseUrl, env.PLUGGIE_ENVIRONMENT_ID, fetchFn),
    customers: new PluggieCustomers(
      baseUrl,
      env.PLUGGIE_ENVIRONMENT_ID,
      env.DEMO_PASSWORD,
      fetchFn,
    ),
  };
}

function pathParts(url: URL): string[] {
  try {
    return url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new HttpError(404, "There is nothing at this address.");
  }
}

async function apiRoute(
  request: Request,
  url: URL,
  parts: readonly string[],
  deps: AppDeps,
): Promise<Response> {
  const now = deps.now?.() ?? new Date();
  refuseForeignOrigin(request, url);
  const step = request.method === "POST" && parts.length === 2 ? parts[1]! : "";
  if (parts[0] === "session") return sessionRoute(request, step, deps, now);
  if (parts[0] === "staff") return staffSessionRoute(request, step, deps, now);
  if (parts[0] === "admin") return deskRoute(request, parts.slice(1), deps);
  return customerRoute(request, parts, deps, now);
}

async function route(request: Request, url: URL, deps: AppDeps): Promise<Response> {
  const parts = pathParts(url);
  if (parts[0] === "healthz") return json({ ok: true });
  // The nightly job calls this; rebuilding an index from the stored articles is idempotent, so it needs no secret.
  if (request.method === "POST" && parts[0] === "hooks" && parts[1] === "reindex")
    return json(await deps.desk.reindex());
  if (parts[0] === "api") return apiRoute(request, url, parts.slice(1), deps);
  if (request.method !== "GET" && request.method !== "HEAD")
    throw new HttpError(405, "This address only shows a page.");
  return siteRoute(url, parts, {
    backend: deps.backend,
    signedIn: readCookie(request, CUSTOMER_COOKIES.refresh.name) !== "",
  });
}

/** What the person is told about a failure; null means it is a bug and must surface. */
function refusal(err: unknown): { status: number; message: string } | null {
  if (err instanceof HttpError || err instanceof SignInError)
    return { status: err.status, message: err.message };
  if (err instanceof ConversationClosed)
    return { status: 409, message: "This chat is closed. Start a new one to go on." };
  if (err instanceof GatewayError) {
    console.error("Pluggie refused a call", err.step, err.status);
    return { status: 502, message: "Something on our side did not answer. Try again in a moment." };
  }
  return null;
}

/** Beacon as one fetch handler: Workers, Node, Bun and Deno all run it unchanged. */
export async function handle(request: Request, deps: AppDeps): Promise<Response> {
  const url = new URL(request.url);
  try {
    return await route(request, url, deps);
  } catch (err) {
    const known = refusal(err);
    if (!known) console.error("unexpected failure", err);
    const { status, message } = known ?? {
      status: 500,
      message: "Something went wrong on our side. Try again in a moment.",
    };
    const wantsPage = !url.pathname.startsWith("/api") && !url.pathname.startsWith("/hooks");
    return wantsPage
      ? htmlPage(errorPage(url, status, message), status)
      : json({ error: message }, status);
  }
}
