import { flag } from "./flags.js";
import { html, type Html } from "./html.js";

export interface PageContext {
  url: URL;
  signedIn: boolean;
}
export interface PageOptions {
  title: string;
  description: string;
  main: Html;
  /** The module that drives this page, next to the shared one. */
  script?: string;
  /** Modules the script imports, fetched together with it. */
  modules?: readonly string[];
  /** Pages with their own chat do not get the floating one. */
  widget?: boolean;
  bodyClass?: string;
}

const NAV = [
  ["/features", "Features"],
  ["/pricing", "Pricing"],
  ["/help", "Help"],
  ["/about", "About"],
] as const;

const FOOTER = [
  [
    "Product",
    [
      ["/features", "Features"],
      ["/pricing", "Pricing"],
      ["/chat", "Chat"],
      ["/admin", "Staff sign-in"],
    ],
  ],
  [
    "Support",
    [
      ["/help", "Help centre"],
      ["/contact", "Contact"],
      ["/account", "My account"],
    ],
  ],
  [
    "Beacon",
    [
      ["/about", "About"],
      ["/privacy", "Privacy"],
      ["/terms", "Terms"],
    ],
  ],
] as const;

const links = (items: readonly (readonly [string, string])[], path: string): Html[] =>
  items.map(
    ([href, label]) =>
      html`<a href="${href}" ${path === href && html`aria-current="page"`}>${label}</a>`,
  );

const head = (ctx: PageContext, o: PageOptions): Html =>
  html`<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content" />
<title>${o.title}</title><meta name="description" content="${o.description}" />
<meta name="theme-color" content="#ffcb05" media="(prefers-color-scheme: light)" /><meta name="theme-color" content="#0a1128" media="(prefers-color-scheme: dark)" />
<meta property="og:title" content="${o.title}" /><meta property="og:description" content="${o.description}" /><meta property="og:type" content="website" />
<meta property="og:url" content="${ctx.url.origin}${ctx.url.pathname}" /><meta property="og:image" content="${ctx.url.origin}/img/share.png" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta name="twitter:card" content="summary_large_image" />
<link rel="canonical" href="${ctx.url.origin}${ctx.url.pathname}" /><link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin /><link rel="stylesheet" href="/app.css" />`;

const account = (signedIn: boolean): Html =>
  signedIn
    ? html`<a class="btn quiet" href="/account">My account</a>`
    : html`<a class="btn quiet" href="/sign-in">Sign in</a>`;

export function page(ctx: PageContext, o: PageOptions): string {
  const path = ctx.url.pathname;
  const doc = html`<!doctype html>
<html lang="en"><head>${head(ctx, o)}<script type="module" src="/app.js"></script><link rel="modulepreload" href="/ui.js" />${o.script && html`<script type="module" src="${o.script}"></script>`}${(o.modules ?? []).map((m) => html`<link rel="modulepreload" href="${m}" />`)}</head>
<body class="${o.bodyClass}" ${ctx.signedIn && html`data-signed-in`}><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="/">${flag("kilo")}<span>Beacon</span></a>
<nav class="nav" aria-label="Main">${links(NAV, path)}</nav>
<div class="actions">${account(ctx.signedIn)}<button class="btn primary" data-demo>Try the demo</button>
<button class="btn quiet menu" popovertarget="menu" aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button></div>
<nav class="sheet" id="menu" popover aria-label="Menu">${links([...NAV, ["/contact", "Contact"], ["/chat", "Chat"], ctx.signedIn ? ["/account", "My account"] : ["/sign-in", "Sign in"]], path)}</nav></header>
<main id="main" tabindex="-1">${o.main}</main>
<footer class="foot"><div class="wrap"><div class="foot-brand"><a class="brand" href="/">${flag("kilo")}<span>Beacon</span></a><p>This flag means “I wish to communicate with you”.</p></div>
${FOOTER.map(([title, items]) => html`<nav aria-label="${title}"><h2>${title}</h2>${links(items, path)}</nav>`)}
<p class="foot-end">Beacon is a demonstration product with a sample shop. <a href="/stack">Built on Pluggie</a></p></div></footer>
${o.widget !== false && html`<div id="widget"></div>`}<div id="toast" role="status" hidden></div></body></html>`;
  return doc.text;
}
