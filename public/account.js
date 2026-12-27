import { $, api, busy, capital, day, el, forgetChat, problem, send, slot, toast } from "/ui.js";

const root = $("#account");
const CHAT = { open: "With Beacon", handoff: "With our team", closed: "Closed" };
const TICKET = { open: "Open", pending: "In progress", resolved: "Resolved" };
const tag = (text, tone = "") => el("span", { class: `tag ${tone}` }, text);

const section = (title, items, empty) =>
  el(
    "section",
    {},
    el("h2", {}, title),
    items.length > 0 ? el("ul", { class: "rows" }, items) : el("p", { class: "empty" }, empty),
  );

const order = (o) =>
  el(
    "li",
    {},
    el("div", {}, el("strong", {}, o.orderNo), el("span", {}, o.items)),
    el(
      "div",
      { class: "meta" },
      tag(capital(o.status), o.status === "delivered" ? "" : "live"),
      el("span", {}, o.total.toFixed(2)),
      o.eta && el("span", {}, `Arrives ${day(o.eta)}`),
    ),
  );
const chat = (c) =>
  el(
    "li",
    {},
    el("a", { href: `/chat?c=${c.id}` }, c.lastMessage || "New chat"),
    el(
      "div",
      { class: "meta" },
      tag(CHAT[c.status], c.status === "handoff" ? "live" : ""),
      el("span", {}, day(c.at)),
    ),
  );
const ticket = (t) =>
  el(
    "li",
    {},
    el("div", {}, el("strong", {}, t.subject), el("span", {}, `Ticket ${t.id.slice(0, 8)}`)),
    el(
      "div",
      { class: "meta" },
      tag(TICKET[t.status] ?? t.status, t.status === "resolved" ? "" : "live"),
      el("span", {}, day(t.at)),
    ),
  );

function call(b) {
  const row = el("li", {}, el("strong", {}, slot(b.start)));
  const cancel = el("button", { class: "link" }, "Cancel this call");
  cancel.setAttribute("aria-label", `Cancel the call on ${slot(b.start)}`);
  cancel.addEventListener("click", async () => {
    const list = row.parentElement;
    const after = row.nextSibling;
    row.remove();
    toast("The call is cancelled.");
    try {
      await api("POST", `/api/bookings/${b.id}/cancel`);
      if (list.children.length === 0) load();
    } catch (err) {
      list.insertBefore(row, after);
      toast(`Not cancelled. ${err.message}`);
    }
  });
  row.append(cancel);
  return row;
}

function older(items, make, limit = 6) {
  const rows = items.map(make);
  if (rows.length <= limit) return rows;
  const rest = rows.slice(limit);
  const more = el("li", {});
  more.append(
    el(
      "button",
      { class: "link", onclick: () => more.replaceWith(...rest) },
      `Show ${rest.length} more`,
    ),
  );
  return [...rows.slice(0, limit), more];
}

async function load() {
  try {
    const { person, orders, chats, tickets, bookings } = await api("GET", "/api/account");
    const out = el("button", { class: "btn outline" }, "Sign out");
    out.addEventListener("click", () =>
      busy(out, async () => {
        await send("POST", "/api/session/sign-out");
        forgetChat();
        location.assign("/");
      }),
    );
    const fresh = [orders, chats, tickets, bookings].every((list) => list.length === 0);
    const parts = [
      el(
        "div",
        { class: "account-head" },
        el("div", {}, el("h1", {}, person.name), el("p", {}, person.email)),
        el("p", { class: "row" }, el("a", { class: "btn primary", href: "/chat" }, "New chat"), out),
      ),
      person.demo &&
        el(
          "p",
          { class: "notice" },
          "This is a sample account, shared by everyone who tries the demo. Don’t type personal data.",
        ),
      fresh &&
        el(
          "div",
          { class: "notice" },
          el(
            "p",
            {},
            el("strong", {}, "Your account is ready. "),
            "It has no orders, because the shop is a sample. To see order lookup at work, open the demo customer.",
          ),
        ),
      el(
        "div",
        { class: "account-grid" },
        section("Orders", orders.map(order), "No orders. This sample shop only has orders for its demo customers."),
        section("Booked calls", bookings.map(call), "No calls booked. Ask for one in the chat, for example “Call me tomorrow at 11:00”."),
        section("Tickets", older(tickets, ticket), "No tickets. The chat opens one when you ask for it."),
        section("Chats", older(chats.filter((c) => c.lastMessage), chat), "No chats yet."),
      ),
      el(
        "section",
        { class: "account-note" },
        el("h2", {}, "Password"),
        el(
          "p",
          {},
          person.demo
            ? "The demo accounts have no password. They open with “Try the demo”."
            : "Changing your password is not available yet. Choose one you do not use anywhere else.",
        ),
      ),
    ];
    root.replaceChildren(...parts.filter(Boolean));
  } catch (err) {
    if (err.status === 401) location.replace("/sign-in?next=/account");
    else root.replaceChildren(el("h1", {}, "My account"), problem(err, load));
  }
}
load();
