import { createRemoteJWKSet, customFetch, errors, jwtVerify } from "jose";
import { z } from "zod";
import type { FetchFn } from "./gateway.js";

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

/** A refusal the person can act on: wrong password, expired invitation, too many tries. */
export class SignInError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");
export const userSchema = z.object({ id: z.string(), email: text, name: text });
const sessionSchema = z.object({
  status: z.literal("signed_in"),
  accessToken: z.string(),
  expiresIn: z.number(),
  refreshToken: z.string(),
  refreshExpiresAt: z.coerce.date(),
  user: userSchema,
});
const errorSchema = z.object({ error: z.string() });
const claimsSchema = z.object({ sub: z.string(), email: text, name: text });

type KeySet = ReturnType<typeof createRemoteJWKSet>;
const keySets = new Map<string, KeySet>();
function keySet(url: string, fetchFn: FetchFn): KeySet {
  const known = keySets.get(url);
  if (known) return known;
  const created = createRemoteJWKSet(new URL(url), { [customFetch]: fetchFn });
  keySets.set(url, created);
  return created;
}

export const toPerson = (u: z.infer<typeof userSchema>): Person => ({
  id: u.id,
  email: u.email,
  name: u.name || u.email,
});

/** One Pluggie Auth user pool: its public sign-in routes and the keys its tokens are signed with. */
export class Realm {
  constructor(
    private readonly issuer: string,
    private readonly tokenType: string,
    private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
  ) {}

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
    if (res.status >= 500 || !parsed.success)
      throw new SignInError(503, "Sign-in is not answering. Try again in a moment.");
    throw new SignInError(res.status, parsed.data.error);
  }

  async session(path: string, body: unknown): Promise<Session> {
    const s = sessionSchema.parse(await this.post(path, body));
    return {
      person: toPerson(s.user),
      accessToken: s.accessToken,
      accessSeconds: s.expiresIn,
      refreshToken: s.refreshToken,
      refreshExpiresAt: s.refreshExpiresAt,
    };
  }

  async signOut(refreshToken: string): Promise<void> {
    await this.post("/sign-out", { refreshToken });
  }

  /** The person behind an access token, or null when it is missing, expired or forged. */
  async verify(accessToken: string): Promise<Person | null> {
    if (!accessToken) return null;
    try {
      const { payload } = await jwtVerify(
        accessToken,
        keySet(`${this.issuer}/.well-known/jwks.json`, this.fetchFn),
        { issuer: this.issuer, typ: this.tokenType, algorithms: ["EdDSA"] },
      );
      const claims = claimsSchema.parse(payload);
      return toPerson({ id: claims.sub, email: claims.email, name: claims.name });
    } catch (err) {
      // An unreachable key set is an outage, not a bad token.
      if (err instanceof errors.JWKSTimeout) throw err;
      if (err instanceof errors.JOSEError) return null;
      throw err;
    }
  }
}

export const realmUrl = (baseUrl: string, environmentId: string): string =>
  `${baseUrl}/api/v1/_svc/auth/id/${environmentId}`;
