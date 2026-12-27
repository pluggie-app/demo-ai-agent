import { createRemoteJWKSet, customFetch, errors, jwtVerify } from "jose";
import { z } from "zod";
import type { FetchFn, Gateway } from "./gateway.js";

export interface Person {
  id: string;
  email: string;
  name: string;
}
export interface Session {
  person: Person;
  accessToken: string;
  accessSeconds: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}
export interface Member {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  /** False until the person has accepted their invitation. */
  joined: boolean;
  lastSignInAt: string;
}
export interface Invitation {
  emailed: boolean;
  /** The link to hand over when no mail could be sent. */
  link: string;
}

/** A refusal the person can act on: wrong password, expired invitation, too many tries. */
export class StaffError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Who may open the console. People join by invitation only; there is no sign-up. */
export interface StaffAuth {
  signIn(email: string, password: string): Promise<Session>;
  accept(token: string, password: string): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
  signOut(refreshToken: string): Promise<void>;
  /** The person behind an access token, or null when it is missing, expired or forged. */
  verify(accessToken: string): Promise<Person | null>;
  members(): Promise<Member[]>;
  invite(input: { email: string; name: string; acceptUrl: string }): Promise<Invitation>;
  setStatus(id: string, status: Member["status"]): Promise<void>;
}

const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");
const userSchema = z.object({ id: z.string(), email: text, name: text });
const sessionSchema = z.object({
  status: z.literal("signed_in"),
  accessToken: z.string(),
  expiresIn: z.number(),
  refreshToken: z.string(),
  refreshExpiresAt: z.coerce.date(),
  user: userSchema,
});
const membersSchema = z.object({
  users: z.array(
    userSchema.extend({
      status: z.enum(["active", "disabled"]),
      emailVerified: z.boolean(),
      lastSignInAt: text,
    }),
  ),
});
const inviteSchema = z.object({ emailed: z.boolean(), token: z.string().nullable() });
const errorSchema = z.object({ error: z.string() });
const claimsSchema = z.object({ sub: z.string(), email: text, name: text });

const STAFF_TOKEN_TYPE = "plg-staff+jwt";
type KeySet = ReturnType<typeof createRemoteJWKSet>;
const keySets = new Map<string, KeySet>();
function keySet(url: string, fetchFn: FetchFn): KeySet {
  const known = keySets.get(url);
  if (known) return known;
  const created = createRemoteJWKSet(new URL(url), { [customFetch]: fetchFn });
  keySets.set(url, created);
  return created;
}

const person = (u: z.infer<typeof userSchema>): Person => ({
  id: u.id,
  email: u.email,
  name: u.name || u.email,
});

/** Pluggie Auth's staff realm: public sign-in routes, plus owner operations through the gateway. */
export class PluggieStaff implements StaffAuth {
  private readonly issuer: string;

  constructor(
    private readonly gw: Gateway,
    baseUrl: string,
    environmentId: string,
    private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
  ) {
    this.issuer = `${baseUrl}/api/v1/_svc/auth/id/${environmentId}/staff`;
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const res = await this.fetchFn(`${this.issuer}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 204) return null;
    const answer: unknown = await res.json();
    if (res.ok) return answer;
    const parsed = errorSchema.safeParse(answer);
    throw new StaffError(res.status, parsed.success ? parsed.data.error : "Sign-in failed.");
  }

  private async session(path: string, body: unknown): Promise<Session> {
    const s = sessionSchema.parse(await this.post(path, body));
    return {
      person: person(s.user),
      accessToken: s.accessToken,
      accessSeconds: s.expiresIn,
      refreshToken: s.refreshToken,
      refreshExpiresAt: s.refreshExpiresAt,
    };
  }

  signIn(email: string, password: string): Promise<Session> {
    return this.session("/sign-in", { email, password });
  }
  accept(token: string, password: string): Promise<Session> {
    return this.session("/accept", { token, password });
  }
  refresh(refreshToken: string): Promise<Session> {
    return this.session("/refresh", { refreshToken });
  }
  async signOut(refreshToken: string): Promise<void> {
    await this.post("/sign-out", { refreshToken });
  }

  async verify(accessToken: string): Promise<Person | null> {
    try {
      const { payload } = await jwtVerify(
        accessToken,
        keySet(`${this.issuer}/.well-known/jwks.json`, this.fetchFn),
        { issuer: this.issuer, typ: STAFF_TOKEN_TYPE, algorithms: ["EdDSA"] },
      );
      const claims = claimsSchema.parse(payload);
      return person({ id: claims.sub, email: claims.email, name: claims.name });
    } catch (err) {
      // An unreachable key set is an outage, not a bad token.
      if (err instanceof errors.JWKSTimeout) throw err;
      if (err instanceof errors.JOSEError) return null;
      throw err;
    }
  }

  async members(): Promise<Member[]> {
    const res = await this.gw.svc(
      "auth.staff.members",
      "GET",
      "/auth/v1/staff/members?limit=100",
      undefined,
      membersSchema,
    );
    return res.users.map((u) => ({
      ...person(u),
      status: u.status,
      joined: u.emailVerified,
      lastSignInAt: u.lastSignInAt,
    }));
  }

  async invite(input: { email: string; name: string; acceptUrl: string }): Promise<Invitation> {
    const res = await this.gw.svc(
      "auth.staff.invite",
      "POST",
      "/auth/v1/staff/invite",
      input,
      inviteSchema,
    );
    const link = new URL(input.acceptUrl);
    if (res.token) link.searchParams.set("invite", res.token);
    return { emailed: res.emailed, link: res.token ? link.toString() : "" };
  }

  async setStatus(id: string, status: Member["status"]): Promise<void> {
    await this.gw.svc(
      "auth.staff.set-status",
      "POST",
      `/auth/v1/staff/members/${encodeURIComponent(id)}/status`,
      { status },
      z.unknown(),
    );
  }

  /** Creates the staff pool and its signing key; safe to repeat. */
  async enable(): Promise<void> {
    await this.gw.svc("auth.staff.enable", "POST", "/auth/v1/staff/enable", {}, z.unknown());
  }
}
