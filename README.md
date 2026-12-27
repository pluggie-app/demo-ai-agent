# Beacon Support: an AI customer-support agent on Pluggie

Beacon is a complete support product for an online shop, with everything it stores in one Pluggie project:

- **Public site:** landing, features, example pricing, a searchable help centre, contact and legal pages.
- **Chat:** a page and a widget. It answers from the help articles with its sources, looks up an order, opens a ticket, books a call and fetches a person.
- **Customer accounts:** sign-up and sign-in, with the customer's own orders, tickets, calls and chats. Another customer's order is never shown.
- **Staff workspace** (`/admin`): overview, inbox with live replies, tickets, booked calls, articles and team.

![The staff workspace](public/img/staff.webp)

| Pluggie service | What Beacon uses it for |
|---|---|
| Auth | the customers' accounts, and a separate staff pool that people join by invitation |
| Content | `articles`, `orders`, `conversations`, `messages`, `tickets` |
| Search | the `kb` index; every question is a keyword query |
| AI | the `support-answer` prompt that phrases the answer |
| Scheduling | `callbacks` resource: Monday to Friday, 30-minute slots |
| Notify | in-app notices for support agents (`agent-handoff`, `ticket-opened`) |
| Jobs | nightly re-index of the knowledge base (`kb-reindex`, 03:00) |

The web app is a [WinterTC](https://wintertc.org) `fetch(request, env)` handler in the shape of the [starter app](https://github.com/pluggie-app/starter-app): a Cloudflare Worker entry (`src/worker.ts`) and a Node entry (`src/node.ts`). It talks to the gateway through a small zod-checked client (`src/agent/gateway.ts`) instead of the generated OpenAPI client, because Content is reached through MCP tools (gap G6).

## Quickstart

```bash
cp .env.example .env     # PLUGGIE_URL, PLUGGIE_TOKEN, PLUGGIE_APP_ID, AGENT_URL
npm ci && npm run apply  # pluggie CLI: features + collections; then index, prompt, templates, job
python seed/seed.py      # same as npm run seed: sample knowledge base and demo orders
```

More in [QUICKSTART.md](QUICKSTART.md). What Pluggie could not do yet, and the workaround: [GAPS.md](GAPS.md).

## How a message is handled

1. `src/agent/intent.ts` classifies it: order lookup, callback, ticket, handoff, or a question. This is deterministic code, not a model.
2. A question runs a Search query, then `src/agent/answer.ts` picks the best sentences from the top passages. The AI service phrases it when its provider is real; with the `fake` provider the extracted answer is used as is.
3. Every reply cites its sources (the article slugs) and the tool it used.

The backend is two files. `pluggie.yaml` goes through `pluggie config apply`, and the CLI also turns on the features. `services.yaml` holds the service resources, applied one operation each because config apply does not know them yet (G1). The seed is Python (`seed/`); only `seed/pluggie_client.py` talks HTTP, so a Python SDK replaces one module.

## Who may see what

- A session lives in `HttpOnly` cookies. The browser never receives a Pluggie token.
- The server takes the customer from the session, never from the request. Someone else's chat answers 404, as if it did not exist.
- Customers and staff are two separate Auth pools; a customer session opens no staff route.
- Limits: 20 chats a day for each account, 80 messages in a chat, 20 open tickets.

## Live showcase

- Site: https://beacon.pluggie.app. "Try the demo" signs you in as the sample customer Ada.
- Staff workspace: https://beacon.pluggie.app/admin (by invitation)
- Backend: the "Dino Support Desk" project on pluggie.app

## Checks

```bash
npm run check        # lint, types and tests
npm run dev:memory   # the whole app on http://localhost:8788 without a Pluggie project
```

## License

MIT
