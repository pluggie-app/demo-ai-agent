import { bindings, defineConfig } from "cf/config";

/** Pages, styles and scripts are in `public/` (see wrangler.config.ts); every other path runs the Worker. */
export default defineConfig({
  worker: {
    name: "beacon-next",
    compatibilityDate: "2026-08-01",
    entrypoint: "./src/worker.ts",
    env: {
      PLUGGIE_API_URL: bindings.text("https://pluggie.app"),
      PLUGGIE_ENVIRONMENT_ID: bindings.text("c25cdd8d-bebb-487a-93b2-edaf50c22b03"),
      PLUGGIE_TOKEN: bindings.secret(),
      DEMO_PASSWORD: bindings.secret(),
    },
  },
});
