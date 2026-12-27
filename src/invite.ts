import { z } from "zod";
import { Gateway } from "./agent/gateway.js";
import { PluggieStaff } from "./agent/staff.js";

const env = z
  .object({
    PLUGGIE_URL: z.url(),
    AGENT_ENV_TOKEN: z.string().min(1),
    PLUGGIE_ENVIRONMENT_ID: z.uuid(),
    AGENT_URL: z.url(),
  })
  .parse(process.env);
const [email, name] = z
  .tuple([z.email(), z.string().min(1)], { error: 'usage: npm run invite -- <email> "<name>"' })
  .parse(process.argv.slice(2));

const baseUrl = env.PLUGGIE_URL.replace(/\/+$/, "");
const staff = new PluggieStaff(
  new Gateway(baseUrl, env.AGENT_ENV_TOKEN),
  baseUrl,
  env.PLUGGIE_ENVIRONMENT_ID,
);
await staff.enable();
const acceptUrl = `${env.AGENT_URL.replace(/\/+$/, "")}/admin`;
const invitation = await staff.invite({ email, name, acceptUrl });
process.stdout.write(
  invitation.emailed
    ? `Invitation mailed to ${email}.\n`
    : `Give ${email} this link; it works once, for 7 days:\n${invitation.link}\n`,
);
