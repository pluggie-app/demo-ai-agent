import { depsFromEnv, handle, type AppDeps } from "./agent/app.js";

let deps: AppDeps | null = null;

export default {
  fetch(request: Request, env: Record<string, unknown>): Promise<Response> {
    // Kept for the life of the instance, so the article cache survives between requests.
    deps ??= depsFromEnv(env);
    return handle(request, deps);
  },
};
