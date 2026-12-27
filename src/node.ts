import { depsFromEnv, handle } from "./agent/app.js";
import { serve } from "./static.js";

const deps = depsFromEnv({
  PLUGGIE_API_URL: process.env.PLUGGIE_URL,
  PLUGGIE_TOKEN: process.env.AGENT_ENV_TOKEN,
  PLUGGIE_ENVIRONMENT_ID: process.env.PLUGGIE_ENVIRONMENT_ID,
  DEMO_PASSWORD: process.env.DEMO_PASSWORD,
});
serve((request) => handle(request, deps), Number(process.env.PORT ?? 8787));
