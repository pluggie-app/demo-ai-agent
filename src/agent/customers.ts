import type { FetchFn } from "./gateway.js";
import { Realm, realmUrl, SignInError, type Person, type Session } from "./realm.js";

/** The sample customers anyone may open with one click. */
export const DEMO_CUSTOMERS = { ada: "ada@example.com", grace: "grace@example.com" } as const;
export type DemoCustomer = keyof typeof DEMO_CUSTOMERS;
export const isDemo = (email: string): boolean =>
  Object.values<string>(DEMO_CUSTOMERS).includes(email.toLowerCase());

/** The shop's customers: anyone may sign up. */
export interface CustomerAuth {
  signUp(input: { email: string; password: string; name: string }): Promise<Session>;
  signIn(email: string, password: string): Promise<Session>;
  openDemo(customer: DemoCustomer): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
  signOut(refreshToken: string): Promise<void>;
  verify(accessToken: string): Promise<Person | null>;
}

/** Pluggie Auth's end-user pool of this environment. */
export class PluggieCustomers implements CustomerAuth {
  private readonly realm: Realm;

  constructor(
    baseUrl: string,
    environmentId: string,
    private readonly demoPassword: string,
    fetchFn?: FetchFn,
  ) {
    this.realm = new Realm(realmUrl(baseUrl, environmentId), "JWT", fetchFn);
  }

  signUp(input: { email: string; password: string; name: string }): Promise<Session> {
    return this.realm.session("/sign-up", input);
  }
  /** Demo accounts open with their button only, so guesses here can never lock them. */
  async signIn(email: string, password: string): Promise<Session> {
    if (isDemo(email))
      throw new SignInError(403, "This is a demo account. Open it with “Try the demo”.");
    return this.realm.session("/sign-in", { email, password });
  }
  openDemo(customer: DemoCustomer): Promise<Session> {
    return this.realm.session("/sign-in", {
      email: DEMO_CUSTOMERS[customer],
      password: this.demoPassword,
    });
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
}
