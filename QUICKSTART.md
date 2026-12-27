# Beacon Support: 5-minute quickstart

You need Node 22+, Python 3.10+, the [`pluggie` CLI](https://pluggie.app/docs) on your PATH (or `PLUGGIE_CLI` set to how you run it), a Pluggie project (app + `dev` environment) and a personal management token.

```bash
git clone https://github.com/pluggie-app/demo-ai-agent && cd demo-ai-agent
cp .env.example .env     # set PLUGGIE_URL, PLUGGIE_TOKEN, PLUGGIE_APP_ID, AGENT_URL
npm ci
npm run apply            # the pluggie CLI turns on the features and applies pluggie.yaml; services.yaml goes in per resource
npm run seed             # Python: loads the sample knowledge base and demo orders
```

Look at the app first, without a Pluggie project: `npm run dev:memory` serves it with sample data on http://localhost:8788.

Run it against your project:

```bash
# .env also needs AGENT_ENV_TOKEN (an environment token, scope mcp), PLUGGIE_ENVIRONMENT_ID and DEMO_PASSWORD (12+ characters)
npm run demo -- register                          # creates the sample customers Ada and Grace
npm run invite -- you@example.com "Your Name"     # a one-time link to the staff workspace
npm run dev                                       # http://localhost:8787, staff at /admin
```

Try it: click "Try the demo" and ask "How long do I have to return an item?", "Where is order BX-1042?", "Open a ticket: my parcel arrived damaged" or "Call me back on Tuesday at 10:00". The staff workspace shows the chat, the ticket and the call.

Deploy to Cloudflare:

```bash
npx cf auth login
npm run deploy
```

`cloudflare.config.ts` names the Worker and your environment id; change both. `worker.env` holds `PLUGGIE_TOKEN` (an environment token, scope `mcp`) and `DEMO_PASSWORD`; keep it out of git.

Set `AGENT_URL` in `.env` to the Worker's public address before the first `npm run apply`: the nightly re-index job calls `${AGENT_URL}/hooks/reindex`, and a later apply keeps an existing job as it is.

Reset the demo data. This lists what the sample customers made since a moment; `--confirm` moves it to Pluggie's trash and cancels their calls still ahead:

```bash
npm run demo -- reset 2026-01-31T00:00:00Z
npm run demo -- reset 2026-01-31T00:00:00Z --confirm
```
