import { z } from "zod";
import type { FetchFn, Gateway } from "./gateway.js";
import { GatewayError } from "./gateway.js";
import {
  Realm,
  realmUrl,
  SignInError,
  toPerson,
  userSchema,
  type Person,
  type Session,
} from "./realm.js";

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

const membersSchema = z.object({
  users: z.array(
    userSchema.extend({
      status: z.enum(["active", "disabled"]),
      emailVerified: z.boolean(),
      lastSignInAt: z
        .string()
        .nullish()
        .transform((v) => v ?? ""),
    }),
  ),
});
const inviteSchema = z.object({ emailed: z.boolean(), token: z.string().nullable() });

/** Pluggie Auth's staff realm: public sign-in routes, plus owner operations through the gateway. */
export class PluggieStaff implements StaffAuth {
  private readonly realm: Realm;

  constructor(
    private readonly gw: Gateway,
    baseUrl: string,
    environmentId: string,
    fetchFn?: FetchFn,
  ) {
    this.realm = new Realm(`${realmUrl(baseUrl, environmentId)}/staff`, "plg-staff+jwt", fetchFn);
  }

  signIn(email: string, password: string): Promise<Session> {
    return this.realm.session("/sign-in", { email, password });
  }
  accept(token: string, password: string): Promise<Session> {
    return this.realm.session("/accept", { token, password });
  }
  refresh(refreshToken: string): Promise<Session> {
    return this.realm.session("/refresh", { refreshToken });
  }
  signOut(refreshToken: string): Promise<void> {
    return this.realm.signOut(refreshToken);
  }
  verify(accessToken: string): Promise<Person | null> {
    return this.realm.verify(accessToken);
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
      ...toPerson(u),
      status: u.status,
      joined: u.emailVerified,
      lastSignInAt: u.lastSignInAt,
    }));
  }

  async invite(input: { email: string; name: string; acceptUrl: string }): Promise<Invitation> {
    const res = await this.gw
      .svc("auth.staff.invite", "POST", "/auth/v1/staff/invite", input, inviteSchema)
      .catch((err: unknown) => {
        // Pluggie answers 500 or 412 while the environment has no working mail service.
        if (err instanceof GatewayError && (err.status === 500 || err.status === 412))
          throw new SignInError(
            503,
            "The invitation was not sent: email is not set up for this workspace yet.",
          );
        throw err;
      });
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
