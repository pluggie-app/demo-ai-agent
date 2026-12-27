import { isRelevant } from "../answer.js";
import type { Backend } from "../backend.js";
import { htmlPage, HttpError } from "../web.js";
import type { PageContext } from "./layout.js";
import * as pages from "./pages.js";

const STATIC: Record<string, (ctx: PageContext) => string> = {
  "": pages.landingPage,
  features: pages.featuresPage,
  pricing: pages.pricingPage,
  about: pages.aboutPage,
  contact: pages.contactPage,
  privacy: pages.privacyPage,
  terms: pages.termsPage,
  stack: pages.stackPage,
  chat: pages.chatPage,
  "sign-in": pages.signInPage,
  "sign-up": pages.signUpPage,
  "forgot-password": pages.forgotPage,
  account: pages.accountPage,
  admin: pages.staffPage,
};

export interface SiteDeps {
  backend: Backend;
  signedIn: boolean;
}

async function help(ctx: PageContext, slug: string | undefined, backend: Backend): Promise<string> {
  const articles = await backend.listArticles();
  if (slug) {
    const article = articles.find((a) => a.slug === slug);
    if (!article) throw new HttpError(404, "This help article does not exist, or was renamed.");
    return pages.articlePage(ctx, article, articles);
  }
  const query = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (!query) return pages.helpPage(ctx, { articles, search: null });
  const found = (await backend.search(query)).filter((p) => isRelevant(query, p));
  return pages.helpPage(ctx, { articles, search: { query, found } });
}

/** Every page a person can open. */
export async function siteRoute(
  url: URL,
  parts: readonly string[],
  { backend, signedIn }: SiteDeps,
): Promise<Response> {
  const ctx: PageContext = { url, signedIn };
  if (parts[0] === "robots.txt")
    return new Response("User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /api\n", {
      headers: { "content-type": "text/plain" },
    });
  if (parts[0] === "help" && parts.length <= 2) return htmlPage(await help(ctx, parts[1], backend));
  const name = parts[0] ?? "";
  const show = parts.length <= 1 && Object.hasOwn(STATIC, name) ? STATIC[name] : undefined;
  if (!show) throw new HttpError(404, "The address may be mistyped, or the page has moved.");
  return htmlPage(show(ctx));
}

export const errorPage = (url: URL, status: number, message: string): string =>
  pages.messagePage(
    { url, signedIn: false },
    status === 404 ? "There is nothing here" : "That did not work",
    message,
  );
