import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { Gateway } from "../src/agent/gateway.js";
import { PluggieStaff } from "../src/agent/staff.js";

const ENV = "c25cdd8d-bebb-487a-93b2-edaf50c22b03";
const ISSUER = `https://p.test/api/v1/_svc/auth/id/${ENV}/staff`;
const { publicKey, privateKey } = await generateKeyPair("EdDSA");
const stranger = await generateKeyPair("EdDSA");
const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: "1", alg: "EdDSA" }] };

const answers: Record<string, () => Response> = {
  "/.well-known/jwks.json": () => Response.json(jwks),
  "/sign-in": () =>
    Response.json({ error: "Wrong email or password.", code: "E" }, { status: 401 }),
  "/sign-out": () => new Response(null, { status: 204 }),
};
const fetchFn = async (input: string | URL | Request): Promise<Response> => {
  const url = input instanceof Request ? input.url : String(input);
  const answer = answers[url.replace(ISSUER, "")];
  if (answer) return answer();
  return Response.json({ emailed: false, token: "tok en" });
};
const staff = new PluggieStaff(
  new Gateway("https://p.test", "t", fetchFn),
  "https://p.test",
  ENV,
  fetchFn,
);

const token = (over: { iss?: string; typ?: string; exp?: string; key?: typeof privateKey } = {}) =>
  new SignJWT({ email: "sam@example.com", name: "Sam" })
    .setProtectedHeader({ alg: "EdDSA", kid: "1", typ: over.typ ?? "plg-staff+jwt" })
    .setSubject("u1")
    .setIssuer(over.iss ?? ISSUER)
    .setIssuedAt()
    .setExpirationTime(over.exp ?? "5m")
    .sign(over.key ?? privateKey);

describe("PluggieStaff", () => {
  it("reads the person from a valid staff token", async () => {
    expect(await staff.verify(await token())).toEqual({
      id: "u1",
      email: "sam@example.com",
      name: "Sam",
    });
  });
  it("refuses forged, expired, customer and foreign tokens", async () => {
    const bad = [
      "",
      "junk",
      await token({ key: stranger.privateKey }),
      await token({ exp: "-1m" }),
      await token({ typ: "JWT" }),
      await token({ iss: ISSUER.replace("/staff", "") }),
    ];
    for (const t of bad) expect(await staff.verify(t)).toBeNull();
  });
  it("passes the refusal on and signs out", async () => {
    await expect(staff.signIn("a@example.com", "x")).rejects.toMatchObject({
      status: 401,
      message: "Wrong email or password.",
    });
    await expect(staff.signOut("r")).resolves.toBeUndefined();
  });
  it("builds the invitation link when no mail was sent", async () => {
    const invitation = await staff.invite({
      email: "kim@example.com",
      name: "Kim",
      acceptUrl: "https://b.test/admin",
    });
    expect(invitation).toEqual({ emailed: false, link: "https://b.test/admin?invite=tok+en" });
  });
});
