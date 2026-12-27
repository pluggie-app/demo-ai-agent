import type { Article } from "../backend.js";
import { CATEGORY_FLAG, flag, FLAGS, type FlagName } from "./flags.js";
import { html, type Html } from "./html.js";
import { page, type PageContext } from "./layout.js";

const intro = (title: string, text: string): Html =>
  html`<div class="wrap intro"><h1>${title}</h1><p class="lead">${text}</p></div>`;
const shot = (name: string, alt: string, width: number, height: number, eager = false): Html =>
  html`<picture><source srcset="/img/${name}-dark.webp" media="(prefers-color-scheme: dark)" /><img src="/img/${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="${eager ? "eager" : "lazy"}" /></picture>`;

const JOBS: ReadonlyArray<{ flag: FlagName; said: string; does: string }> = [
  {
    flag: "charlie",
    said: "How long do I have to return an item?",
    does: "Answers from your help articles and names the ones it used.",
  },
  {
    flag: "xray",
    said: "Where is order BX-1042?",
    does: "Looks the order up for the person who is signed in, and gives its status and arrival date.",
  },
  {
    flag: "victor",
    said: "Open a ticket: my parcel arrived damaged",
    does: "Opens the ticket and gives its number. Your team is told at once.",
  },
  {
    flag: "papa",
    said: "Call me back on Tuesday at 10:00",
    does: "Books a free slot in your calendar, or asks for another time.",
  },
  {
    flag: "golf",
    said: "I want to talk to a person",
    does: "Fetches one. Your colleague replies in the same chat.",
  },
];

export const landingPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Beacon: customer support for online shops",
    description:
      "Beacon answers your customers from your own help articles, checks their orders, opens tickets, books calls, and fetches a person when one is needed.",
    bodyClass: "home",
    main: html`<section class="hero"><div class="wrap"><h1>Every question gets an answer. Or a person.</h1>
<p class="lead">Beacon handles your shop’s support chat. It answers from your own help articles, checks orders, opens tickets and books calls. When it should be a person, it fetches one.</p>
<div class="row"><button class="btn primary big" data-demo>Try the demo</button><a class="btn outline big" href="/features">See what it does</a></div>
<p class="small">Opens a sample shop as its customer Ada. No sign-up.</p></div>
<div class="wrap hero-shot">${shot("chat", "The Beacon chat: Ada asks about returns and an order, and gets answers with their sources.", 1200, 760, true)}</div></section>
<section class="wrap jobs"><h2>One chat, five jobs</h2><p class="lead">These are real messages. Try them in the demo in this order.</p>
<ol>${JOBS.map((j) => html`<li>${flag(j.flag)}<p class="said">${j.said}</p><p class="does">${j.does}</p></li>`)}</ol></section>
<section class="refuse"><div class="wrap split"><div><h2>Someone else’s order stays theirs</h2><p class="lead">Beacon looks up orders for the signed-in customer only. A guessed number gets the same answer as one that does not exist.</p></div>
<figure class="talk"><p class="bubble mine">Where is order BX-2001?</p><p class="bubble">I could not find order BX-2001 for ada@example.com. Check the number in your confirmation email.</p><figcaption>BX-2001 exists. It belongs to another customer.</figcaption></figure></div></section>
<section class="wrap desk"><div class="desk-text"><h2>Your team sees the whole story</h2><p class="lead">Chats that need a person come first. Next to each one: the customer’s orders, open tickets and earlier chats.</p><a class="link" href="/features#team">The staff workspace</a></div>${shot("staff", "The staff inbox: a list of chats, one open conversation, and the customer’s orders beside it.", 1200, 760)}</section>
<section class="end"><div class="wrap"><h2>See it answer you</h2><p class="lead">The demo takes about two minutes.</p><button class="btn primary big" data-demo>Try the demo</button></div></section>`,
  });

const FEATURES: ReadonlyArray<{ flag: FlagName; title: string; text: string; points: string[] }> = [
  {
    flag: "charlie",
    title: "Answers from your articles",
    text: "Beacon searches your help centre, writes a short answer, and shows which articles it used.",
    points: [
      "If no article fits, it says so and offers a person",
      "A new article is used from the next question on",
    ],
  },
  {
    flag: "xray",
    title: "Order lookup",
    text: "Customers ask about an order by its number, in their own words.",
    points: ["Only the signed-in customer’s own orders", "Status, items, total and arrival date"],
  },
  {
    flag: "victor",
    title: "Tickets",
    text: "“Open a ticket” is enough. The rest of the sentence becomes the subject.",
    points: ["Customers see their tickets in their account", "Your team is alerted when one opens"],
  },
  {
    flag: "papa",
    title: "Call-backs",
    text: "Beacon reads “Tuesday at 10:00”, checks the calendar and books the call.",
    points: ["A slot can only be booked once", "Customers can cancel from their account"],
  },
  {
    flag: "golf",
    title: "Hand-over to a person",
    text: "When a customer asks for a person, the chat moves to the top of your team’s inbox.",
    points: [
      "Beacon goes quiet once a colleague replies",
      "Your team can hand the chat back or close it",
    ],
  },
];

export const featuresPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Features · Beacon",
    description:
      "Answers with sources, order lookup, tickets, call-backs, hand-over to a person, and a workspace for your team.",
    main: html`${intro("What Beacon does", "Each job carries a flag from the International Code of Signals, the code ships use to talk to each other.")}
<div class="wrap features">${FEATURES.map((f) => html`<section>${flag(f.flag)}<div><h2>${f.title}</h2><p class="flag-says">At sea: “${FLAGS[f.flag].says}”</p></div><div><p>${f.text}</p><ul>${f.points.map((p) => html`<li>${p}</li>`)}</ul></div></section>`)}</div>
<section class="fog" id="team"><div class="wrap desk"><div class="desk-text"><h2>The staff workspace</h2><p class="lead">Your team signs in with their own accounts, by invitation only.</p>
<ul class="ticks"><li>An inbox with live replies</li><li>The customer’s orders, tickets and chats beside every conversation</li><li>Tickets you can sort by status</li><li>Help articles you write and publish in one place</li><li>Booked calls, and who is on the team</li></ul></div>${shot("staff", "The staff inbox with one open conversation.", 1200, 760)}</div></section>
<section class="end"><div class="wrap"><h2>See it answer you</h2><button class="btn primary big" data-demo>Try the demo</button></div></section>`,
  });

const PLANS = [
  { name: "Solo", price: "€19", for: "One person and a small shop", chats: "300", seats: "1" },
  { name: "Crew", price: "€59", for: "A shop with a support team", chats: "2,000", seats: "5" },
  { name: "Fleet", price: "€149", for: "Several people on every shift", chats: "10,000", seats: "20" },
];

export const pricingPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Pricing · Beacon",
    description: "Example prices for Beacon. Beacon is a demonstration product and is not for sale.",
    main: html`${intro("Pricing", "Every plan has every feature. You choose by the number of chats and colleagues.")}
<div class="wrap"><p class="notice">${flag("victor")}<span><strong>These are example prices.</strong> Beacon is a demonstration product. Nothing here is for sale and no payment is taken.</span></p>
<div class="plans">${PLANS.map((p) => html`<section><h2>${p.name}</h2><p>${p.for}</p><p class="price">${p.price}<span> a month</span></p><dl><div><dt>Chats a month</dt><dd>${p.chats}</dd></div><div><dt>Staff accounts</dt><dd>${p.seats}</dd></div></dl></section>`)}</div>
<div class="included"><h2>In every plan</h2><ul class="ticks"><li>Answers with sources</li><li>Order lookup</li><li>Tickets</li><li>Call-backs</li><li>Hand-over to a person</li><li>Help centre</li><li>Customer accounts</li><li>Staff workspace</li></ul></div>
<p class="row"><button class="btn primary big" data-demo>Try the demo</button></p></div>`,
  });

export const aboutPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "About · Beacon",
    description: "Why Beacon exists, what it will not do, and what is real in this demonstration.",
    main: html`${intro("About Beacon", "Most support questions have an answer already. It is written down somewhere the customer did not look.")}
<div class="wrap prose"><p>Beacon puts that answer in front of them. It reads your help articles, so it says what your shop says. For everything else it does the paperwork: it finds the order, opens the ticket, books the call.</p>
<h2>What it will not do</h2><ul><li>Guess. If no article fits, it says that and offers a person.</li><li>Pretend to be human. Its messages are signed “Beacon”; your colleagues’ messages carry their mark.</li><li>Show one customer another customer’s order.</li></ul>
<h2>What is real here</h2><p>Beacon is a demonstration product. The software works: accounts, chats, tickets, bookings and the staff workspace are all live. The shop, its orders and its two sample customers, Ada and Grace, are made up.</p>
<h2>The flags</h2><p>Ships have used the International Code of Signals to talk across languages since the 1850s. One flag says one thing. Ours is Kilo, yellow and blue: “I wish to communicate with you”.</p></div>`,
  });

export const contactPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Contact · Beacon",
    description: "Chat with Beacon, ask for a person, or write to the team.",
    script: "/forms.js",
    main: html`${intro("Contact", "The chat is the fastest way. Say “I want to talk to a person” there at any time.")}
<div class="wrap narrow"><p><a class="btn primary" href="/chat">Open the chat</a></p><h2>Write to us</h2>
${
  ctx.signedIn
    ? html`<form class="form" data-form="ticket"><label>Subject<input name="subject" required minlength="3" maxlength="120" /></label><label>Message<textarea name="body" rows="6" required minlength="10" maxlength="4000"></textarea></label><p class="err" role="alert"></p><button class="btn primary">Send</button><p class="small">Your message becomes a ticket. You can follow it in <a href="/account">your account</a>.</p></form>`
    : html`<p>Sign in first, so we know who to answer and you can follow the reply in your account.</p><p class="row"><a class="btn outline" href="/sign-in?next=/contact">Sign in</a><a class="btn quiet" href="/sign-up?next=/contact">Create an account</a></p>`
}</div>`,
  });

export const privacyPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Privacy · Beacon",
    description: "What Beacon stores, why, and how to have it removed.",
    main: html`${intro("Privacy", "What we store, why, and how to have it removed.")}
<div class="wrap prose"><h2>What we store</h2><ul><li><strong>Your account:</strong> name, email address, and your password in hashed form.</li><li><strong>Your support history:</strong> chats, tickets and booked calls.</li><li><strong>Sign-in cookies:</strong> two, needed to keep you signed in. There are no others.</li></ul>
<h2>What we do with it</h2><ul><li>We use it to answer you, and for nothing else.</li><li>To answer a question, the question and the matching help articles are sent to an AI model. Your name, email address and orders are not added to it. Don’t put them in the question either.</li><li>There is no advertising, tracking or analytics on this site.</li></ul>
<h2>Who processes it</h2><p>Data is stored and processed by <a href="/stack">Pluggie</a>. The site runs on Cloudflare.</p>
<h2>The demo accounts</h2><p>Ada and Grace are shared. Everything typed there can be read by the next visitor, and may be deleted at any time.</p>
<h2>Seeing or deleting your data</h2><p>Your account page shows everything we hold about you. To have it deleted, <a href="/contact">write to us</a> while signed in.</p><p class="small">Last changed 28 December 2026.</p></div>`,
  });

export const termsPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Terms · Beacon",
    description: "The terms for using the Beacon demonstration.",
    main: html`${intro("Terms", "Short, because this is a demonstration.")}
<div class="wrap prose"><h2>What this is</h2><p>Beacon is a demonstration product. It is free to use and nothing is sold here. The shop, its orders and its prices are samples: no parcel is sent and no one will phone you.</p>
<h2>Using it</h2><ul><li>Use an email address that is yours.</li><li>Don’t enter confidential information, or other people’s.</li><li>Don’t try to disturb the service or reach other people’s accounts.</li></ul>
<h2>What we don’t promise</h2><p>Answers can be wrong, and the service can be changed, reset or switched off without notice. It comes as it is, without warranty.</p>
<h2>Ending it</h2><p>You can stop at any time. We may remove accounts that break these terms.</p><p class="small">Last changed 28 December 2026.</p></div>`,
  });

const SERVICES = [
  ["Auth", "Customer accounts and the separate staff accounts, sessions and invitations"],
  ["Content", "Articles, orders, chats, messages and tickets"],
  ["Search", "Finds the help articles that match a question"],
  ["AI", "Writes the answer from those articles"],
  ["Scheduling", "The call-back calendar: free slots, bookings, cancellations"],
  ["Notify", "Alerts the team when a ticket opens or a customer asks for a person"],
  ["Jobs", "Rebuilds the search index every night"],
] as const;

export const stackPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Built on Pluggie · Beacon",
    description: "Which Pluggie services Beacon uses, and what each one does.",
    main: html`${intro("Built on Pluggie", "Beacon has no database or server of its own. Pluggie provides the services; Beacon is one small Cloudflare Worker in front of them.")}
<div class="wrap prose"><dl class="services">${SERVICES.map(([name, what]) => html`<div><dt>${name}</dt><dd>${what}</dd></div>`)}</dl>
<p>The browser talks only to Beacon. The key to Pluggie stays on the server.</p>
<p><a href="https://pluggie.app" target="_blank" rel="noopener">About Pluggie</a> · <a href="https://github.com/pluggie-app/demo-ai-agent" target="_blank" rel="noopener">Beacon’s source code</a></p></div>`,
  });

const label = (category: string): string =>
  category ? category[0]!.toUpperCase() + category.slice(1) : "Other";
const articleLink = (a: Article): Html => html`<li><a href="/help/${a.slug}">${a.title}</a></li>`;
const searchForm = (q: string): Html =>
  html`<form class="search" action="/help" role="search"><label class="sr" for="q">Search the help centre</label><input id="q" name="q" type="search" value="${q}" placeholder="Returns, delivery, invoices" maxlength="200" /><button class="btn primary">Search</button></form>`;

export interface HelpView {
  articles: readonly Article[];
  /** Null when nothing was searched for. */
  search: { query: string; found: readonly Pick<Article, "slug" | "title" | "body">[] } | null;
}

export function helpPage(ctx: PageContext, { articles, search }: HelpView): string {
  const groups = [...new Set(articles.map((a) => a.category))].sort();
  return page(ctx, {
    title: search ? `“${search.query}” · Help · Beacon` : "Help centre · Beacon",
    description: "Answers about orders, shipping, returns, accounts and billing at the sample shop.",
    main: html`<div class="help-top"><div class="wrap"><h1>Help centre</h1><p>The articles of Beacon’s sample shop. The chat answers from these.</p>${searchForm(search?.query ?? "")}</div></div>
${
  search
    ? html`<div class="wrap results"><h2>${search.found.length === 0 ? "Nothing found" : `${search.found.length} ${search.found.length === 1 ? "article" : "articles"} for “${search.query}”`}</h2>${search.found.length === 0 ? html`<p>Try fewer or other words, or <a href="/chat">ask in the chat</a>.</p>` : html`<ul>${search.found.map((a) => html`<li><a href="/help/${a.slug}">${a.title}</a><p>${a.body.slice(0, 150)}…</p></li>`)}</ul>`}<p><a class="link" href="/help">All articles</a></p></div>`
    : html`<div class="wrap topics">${groups.map((g) => html`<section><h2>${flag(CATEGORY_FLAG[g] ?? "kilo")}${label(g)}</h2><ul>${articles.filter((a) => a.category === g).map(articleLink)}</ul></section>`)}${articles.length === 0 && html`<p>There are no articles yet.</p>`}</div>`
}`,
  });
}

export function articlePage(ctx: PageContext, article: Article, all: readonly Article[]): string {
  const more = all.filter((a) => a.category === article.category && a.slug !== article.slug);
  return page(ctx, {
    title: `${article.title} · Help · Beacon`,
    description: article.body.slice(0, 155),
    main: html`<article class="wrap prose article"><p><a class="link back" href="/help">Help centre</a></p><h1>${article.title}</h1><p class="topic">${flag(CATEGORY_FLAG[article.category] ?? "kilo")}${label(article.category)}</p>
${article.body.split(/\n{2,}/).map((p) => html`<p>${p}</p>`)}
<aside class="ask-more"><h2>Still not clear?</h2><p>Ask in the chat. Beacon has read this article too, and can fetch a person.</p><a class="btn primary" href="/chat">Ask in the chat</a></aside>
${more.length > 0 && html`<h2>More about ${article.category || "this"}</h2><ul>${more.map(articleLink)}</ul>`}</article>`,
  });
}

export const chatPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Chat · Beacon",
    description: "Ask about an order, shipping or returns, book a call, or talk to a person.",
    script: "/chat-page.js",
    modules: ["/chat.js"],
    widget: false,
    bodyClass: "chat-page",
    main: html`<h1 class="sr">Chat</h1><div class="chat-layout"><section id="chat" class="chat" aria-label="Chat with Beacon"></section><aside id="side" class="side" hidden></aside></div>`,
  });

const authPage = (
  ctx: PageContext,
  o: { title: string; description: string; lead: string; form: Html },
): string =>
  page(ctx, {
    title: `${o.title} · Beacon`,
    description: o.description,
    script: "/forms.js",
    widget: false,
    main: html`<div class="wrap auth"><div><h1>${o.title}</h1><p>${o.lead}</p>${o.form}</div><aside><h2>Just looking?</h2><p>Open the sample shop as its customer Ada, with orders to ask about.</p><button class="btn outline" data-demo>Try the demo</button></aside></div>`,
  });
/** Only a path on this site may follow a sign-in. */
const nextOf = (url: URL): string => {
  const next = url.searchParams.get("next") ?? "";
  return /^\/[a-z][a-z/-]*$/.test(next) ? `?next=${next}` : "";
};

export const signInPage = (ctx: PageContext): string =>
  authPage(ctx, {
    title: "Sign in",
    description: "Sign in to see your chats, tickets and booked calls.",
    lead: "See your chats, tickets and booked calls.",
    form: html`<form class="form" data-form="sign-in"><label>Email<input name="email" type="email" autocomplete="username" required /></label><label>Password<input name="password" type="password" autocomplete="current-password" required /></label><p class="err" role="alert"></p><button class="btn primary">Sign in</button><p class="small"><a href="/forgot-password">Forgot your password?</a> · <a href="/sign-up${nextOf(ctx.url)}">Create an account</a></p></form>`,
  });

export const signUpPage = (ctx: PageContext): string =>
  authPage(ctx, {
    title: "Create an account",
    description: "Create a customer account for the Beacon sample shop.",
    lead: "Your chats, tickets and calls stay together, and you can come back to them.",
    form: html`<form class="form" data-form="sign-up"><label>Name<input name="name" autocomplete="name" required maxlength="200" /></label><label>Email<input name="email" type="email" autocomplete="username" required /></label><label>Password<input name="password" type="password" autocomplete="new-password" minlength="12" required aria-describedby="pw" /></label><p class="small" id="pw">At least 12 characters. Three or four words work well.</p><p class="err" role="alert"></p><button class="btn primary">Create account</button><p class="small">By creating an account you accept the <a href="/terms">terms</a> and the <a href="/privacy">privacy notice</a>. Have one already? <a href="/sign-in${nextOf(ctx.url)}">Sign in</a></p></form>`,
  });

export const forgotPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "Forgot your password? · Beacon",
    description: "What to do when you cannot sign in.",
    main: html`${intro("Forgot your password?", "We can’t reset it here yet.")}
<div class="wrap prose"><p>A reset link has to go to your inbox, and this demonstration does not send email. Two ways on:</p><ul><li><a href="/sign-up">Create a new account</a> with another email address.</li><li>Use the sample customer: <button class="link" data-demo>try the demo</button>.</li></ul><p>After several wrong passwords an account is closed for 15 minutes. If you remember it, wait and <a href="/sign-in">try again</a>.</p></div>`,
  });

export const accountPage = (ctx: PageContext): string =>
  page(ctx, {
    title: "My account · Beacon",
    description: "Your orders, chats, tickets and booked calls.",
    script: "/account.js",
    main: html`<div class="wrap account" id="account"><h1>My account</h1><p role="status">Loading your account…</p></div>`,
  });

export const staffPage = (ctx: PageContext): string =>
  html`<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content" /><meta name="robots" content="noindex" /><title>Beacon staff</title><link rel="icon" href="/favicon.svg" type="image/svg+xml" /><meta property="og:image" content="${ctx.url.origin}/img/share.png" />
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin /><link rel="stylesheet" href="/app.css" /><link rel="stylesheet" href="/staff.css" /><script type="module" src="/staff.js"></script></head>
<body class="staff"><main class="gate" id="gate" hidden><div class="gate-card"><a class="brand" href="/">${flag("kilo")}<span>Beacon</span></a>
<form id="sign-in" class="form" hidden><h1>Sign in</h1><p>For the support team. Staff join by invitation only.</p><label>Email<input type="email" name="email" autocomplete="username" required /></label><label>Password<input type="password" name="password" autocomplete="current-password" required /></label><p class="err" role="alert"></p><button class="btn primary">Sign in</button></form>
<form id="accept" class="form" hidden><h1>Set your password</h1><p>You have been invited to the support team.</p><label>New password<input type="password" name="password" autocomplete="new-password" minlength="12" required aria-describedby="ac" /></label><p class="small" id="ac">At least 12 characters.</p><p class="err" role="alert"></p><button class="btn primary">Join the team</button></form>
<p class="small">Looking for help with an order? <a href="/chat">Open the customer chat</a></p></div></main>
<div id="app" hidden><aside class="rail"><a class="brand" href="/admin">${flag("kilo")}<span>Beacon</span></a><nav id="nav" aria-label="Workspace"></nav><div class="me"><span id="me"></span><button class="link" id="out">Sign out</button></div></aside><main id="view" tabindex="-1"></main></div><div id="toast" role="status" hidden></div></body></html>`.text;

export const messagePage = (ctx: PageContext, title: string, text: string): string =>
  page(ctx, {
    title: `${title} · Beacon`,
    description: text,
    main: html`${intro(title, text)}<div class="wrap">${searchForm("")}<p class="row"><a class="btn outline" href="/">Home</a><a class="btn quiet" href="/help">Help centre</a><a class="btn quiet" href="/chat">Chat</a></p></div>`,
  });
