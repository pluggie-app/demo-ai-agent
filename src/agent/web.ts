import { z } from "zod";
import type { Session } from "./realm.js";

/** A refusal with a sentence the person can read. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const htmlPage = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    },
  });

/** Reads a JSON body through its schema; the first problem becomes the sentence shown. */
export async function body<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "The request was not valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Check the form.");
  return parsed.data;
}

export function readCookie(request: Request, name: string): string {
  const pairs = (request.headers.get("cookie") ?? "").split("; ");
  return pairs.find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

export interface SessionCookies {
  access: { name: string; path: string };
  refresh: { name: string; path: string };
  sameSite: "Strict" | "Lax";
}

/** Stores a session in HttpOnly cookies, or clears it when the session is null. */
export function withSession(
  response: Response,
  cookies: SessionCookies,
  session: Session | null,
  now: Date,
): Response {
  const refreshSeconds = session
    ? Math.max(0, Math.floor((session.refreshExpiresAt.getTime() - now.getTime()) / 1000))
    : 0;
  const set = (c: { name: string; path: string }, value: string, maxAge: number): void =>
    response.headers.append(
      "set-cookie",
      `${c.name}=${value}; Path=${c.path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${cookies.sameSite}`,
    );
  set(cookies.access, session?.accessToken ?? "", session?.accessSeconds ?? 0);
  set(cookies.refresh, session?.refreshToken ?? "", refreshSeconds);
  return response;
}

/** A browser names the page that sent a write; one from another site is refused. */
export function refuseForeignOrigin(request: Request, url: URL): void {
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== url.origin)
    throw new HttpError(403, "This request came from another site.");
}
