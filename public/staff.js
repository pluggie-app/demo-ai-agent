import { $, busy, capital, client, day, el, NOTES, problem, send, slot, toast } from "/ui.js";

const call = client({ probe: "/api/admin/me", refresh: "/api/staff/refresh" });
const view = $("#view");
const CATEGORIES = ["orders", "shipping", "returns", "account", "billing"];
const PAGES = {
  overview: ["Overview", overview],
  inbox: ["Inbox", inbox],
  tickets: ["Tickets", tickets],
  calls: ["Calls", calls],
  articles: ["Articles", articles],
  team: ["Team", team],
};
let me = null;
let run = 0;
let timer = null;

/** Like the customer's client, but an ended session shows the sign-in form. */
async function api(method, path, body) {
  try {
    return await call(method, `/api/admin/${path}`, body);
  } catch (err) {
    if (err.status === 401) gate("sign-in");
    throw err;
  }
}

function gate(form) {
  me = null;
  run++;
  clearInterval(timer);
  $("#app").hidden = true;
  $("#gate").hidden = false;
  for (const id of ["sign-in", "accept"]) $(`#${id}`).hidden = id !== form;
  $("input", $(`#${form}`)).focus();
}
function enter(person) {
  me = person;
  $("#me").textContent = me.name;
  $("#gate").hidden = true;
  $("#app").hidden = false;
  show();
}
function wire(id, request) {
  const form = $(`#${id}`);
  const error = $(".err", form);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    error.textContent = "";
    busy($("button", form), async () => {
      try {
        enter((await request(Object.fromEntries(new FormData(form)))).person);
        form.reset();
      } catch (err) {
        error.textContent = err.message;
      }
    });
  });
}

const head = (title, ...extra) => el("div", { class: "head" }, el("h1", {}, title), ...extra);
const empty = (text) => el("p", { class: "empty" }, text);
const tag = (text, tone = "") => el("span", { class: `tag ${tone}` }, text);
const table = (columns, rows) =>
  el(
    "div",
    { class: "table" },
    el(
      "table",
      {},
      el("thead", {}, el("tr", {}, columns.map((c) => el("th", { scope: "col" }, c || el("span", { class: "sr" }, "Action"))))),
      el(
        "tbody",
        {},
        rows.map((cells) => el("tr", {}, cells.map((c, i) => el("td", { "data-label": columns[i] }, c)))),
      ),
    ),
  );

async function show() {
  if (!me) return;
  clearInterval(timer);
  const mine = ++run;
  const [name, id] = (location.hash.slice(2) || "overview").split("/");
  const key = Object.hasOwn(PAGES, name) ? name : "overview";
  const [title, draw] = PAGES[key];
  $("#nav").replaceChildren(
    ...Object.entries(PAGES).map(([k, [label]]) =>
      el("a", { href: `#/${k}`, "aria-current": k === key && "page" }, label),
    ),
  );
  document.title = `${title} · Beacon staff`;
  view.className = key;
  if (!(key === "inbox" && view.querySelector(".desk")))
    view.replaceChildren(head(title), el("p", { role: "status" }, "Loading…"));
  let nodes;
  try {
    nodes = await draw(id, () => mine === run);
  } catch (err) {
    nodes = [head(title), problem(err, show)];
  }
  if (mine !== run) return;
  view.replaceChildren(...nodes);
  const log = $(".log", view);
  if (log) log.scrollTop = log.scrollHeight;
}

const total = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);
const waiting = (c) => c.status === "handoff" && !c.assignedTo;

/** Unread alerts; clearing them shows at once and comes back when Pluggie refuses. */
function alertList(items) {
  const none = empty("New tickets and hand-overs show up here.");
  if (items.length === 0) return none;
  const list = el("div", {});
  const clear = async () => {
    list.replaceWith(none);
    try {
      await api("POST", "inbox/read");
    } catch (err) {
      none.replaceWith(list);
      toast(`Not marked as read. ${err.message}`);
    }
  };
  list.append(
    el(
      "ul",
      { class: "rows" },
      items.slice(0, 6).map((a) => el("li", {}, el("strong", {}, a.title), el("span", {}, a.body), el("small", {}, day(a.createdAt)))),
    ),
    el("button", { class: "link", onclick: clear }, "Mark all as read"),
  );
  return list;
}

async function overview() {
  const [stats, alerts, { items: chats }] = await Promise.all([
    api("GET", "stats"),
    api("GET", "inbox"),
    api("GET", "conversations"),
  ]);
  const queue = chats.filter(waiting);
  const jobs = Object.keys(NOTES).map((k) => [NOTES[k], stats.tools[k] ?? 0]);
  const most = Math.max(1, ...jobs.map(([, n]) => n));
  const number = (n, label, href) =>
    el("a", { href }, el("strong", {}, String(n)), el("span", {}, label));
  return [
    head(`Hello ${me.name.split(" ")[0]}`),
    el(
      "div",
      { class: "numbers" },
      number(queue.length, queue.length === 1 ? "chat waits for a person" : "chats wait for a person", "#/inbox"),
      number(stats.tickets.open ?? 0, "open tickets", "#/tickets"),
      number(total(stats.conversations), "chats in all", "#/inbox"),
      number(`${Math.round(stats.selfServeRate * 100)}%`, "solved without a person", "#/inbox"),
    ),
    el(
      "div",
      { class: "columns" },
      el(
        "section",
        {},
        el("h2", {}, "Waiting for a person"),
        queue.length > 0
          ? el(
              "ul",
              { class: "rows" },
              queue.slice(0, 6).map((c) =>
                el("li", {}, el("a", { href: `#/inbox/${c.id}` }, c.customerEmail), el("span", { class: "clip" }, c.lastMessage)),
              ),
            )
          : empty("Nobody is waiting."),
      ),
      el(
        "section",
        {},
        el("h2", {}, "What Beacon did"),
        jobs.map(([label, n]) => {
          const bar = el("i");
          bar.style.inlineSize = `${(n / most) * 100}%`;
          return el("div", { class: "bar" }, el("span", {}, label), el("span", { class: "track" }, bar), el("b", {}, String(n)));
        }),
      ),
      el(
        "section",
        {},
        el("h2", {}, "Alerts"),
        alertList(alerts.items),
      ),
    ),
  ];
}

const stateTag = (c) =>
  c.status === "closed"
    ? tag("Closed")
    : waiting(c)
      ? tag("Needs a person", "hot")
      : c.assignedTo
        ? tag(`With ${c.assignedTo}`, "live")
        : tag("With Beacon");
const FILTERS = {
  active: ["Active", (c) => c.status !== "closed"],
  waiting: ["Needs a person", waiting],
  closed: ["Closed", (c) => c.status === "closed"],
};
let filter = "active";

async function inbox(id, current) {
  const { items } = await api("GET", "conversations");
  const list = el("div", { class: "list" });
  const draw = () => {
    const rows = items
      .filter((c) => c.lastMessage && FILTERS[filter][1](c))
      .sort((a, b) => Number(waiting(b)) - Number(waiting(a)));
    list.replaceChildren(
      el(
        "div",
        { class: "filters", role: "group", "aria-label": "Show" },
        Object.entries(FILTERS).map(([k, [label]]) =>
          el(
            "button",
            {
              "aria-pressed": String(k === filter),
              onclick: () => {
                filter = k;
                draw();
              },
            },
            label,
          ),
        ),
      ),
      rows.length > 0
        ? el(
            "ul",
            {},
            rows.map((c) =>
              el(
                "li",
                {},
                el(
                  "a",
                  { href: `#/inbox/${c.id}`, "aria-current": c.id === id && "true" },
                  el("strong", {}, c.customerEmail),
                  el("span", { class: "clip" }, c.lastMessage),
                  el("span", { class: "meta" }, stateTag(c), el("small", {}, day(c.at))),
                ),
              ),
            ),
          )
        : empty(filter === "waiting" ? "Nobody is waiting." : "No chats here."),
    );
  };
  draw();
  const thread = id
    ? await conversation(id, current, (patch) => {
        const known = items.find((c) => c.id === id);
        if (known) Object.assign(known, patch);
        draw();
      })
    : [el("div", { class: "none" }, el("p", {}, "Choose a chat to read it and reply."))];
  return [el("div", { class: `desk${id ? " open" : ""}` }, el("h1", { class: "sr" }, "Inbox"), list, ...thread)];
}

async function conversation(id, current, changed) {
  const first = await api("GET", `conversations/${id}/messages`);
  const chat = first.chat;
  const file = await api("GET", `customer?email=${encodeURIComponent(chat.customerEmail)}`);
  const seen = new Set();
  let sending = false;
  const log = el("div", { class: "log", role: "log", "aria-live": "polite", tabindex: "0", "aria-label": "Messages" });
  const bubble = (m) =>
    el(
      "div",
      { class: `bubble${m.role === "agent" ? " mine" : ""}${m.role === "bot" ? " bot" : ""}` },
      el("span", { class: "sr" }, { customer: "Customer: ", bot: "Beacon: ", agent: "Team: " }[m.role]),
      m.body,
      m.role === "bot" && el("span", { class: "notes" }, ["Beacon", NOTES[m.tool]].filter(Boolean).join(" · ")),
    );
  const add = (m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    log.append(bubble(m));
    log.scrollTop = log.scrollHeight;
  };
  first.messages.forEach(add);

  const status = el("span", {});
  const actions = el("span", { class: "row" });
  const note = el("p", { class: "small" });
  const patch = (p) => {
    Object.assign(chat, p);
    changed(p);
    drawState();
  };
  const setStatus = async (to, done) => {
    const before = { status: chat.status, assignedTo: chat.assignedTo };
    patch({ status: to, assignedTo: "" });
    toast(done);
    try {
      await api("POST", `conversations/${id}/status`, { status: to });
    } catch (err) {
      patch(before);
      toast(`Not changed. ${err.message}`);
    }
  };
  function drawState() {
    status.replaceChildren(stateTag(chat));
    const closed = chat.status === "closed";
    actions.replaceChildren(
      ...[
        chat.status === "handoff" &&
          el("button", { class: "btn quiet", onclick: () => setStatus("open", "Beacon answers here again.") }, "Hand back to Beacon"),
        closed
          ? el("button", { class: "btn quiet", onclick: () => setStatus("open", "The chat is open again.") }, "Open again")
          : el("button", { class: "btn quiet", onclick: () => setStatus("closed", "The chat is closed.") }, "Close"),
      ].filter(Boolean),
    );
    form.hidden = closed;
    note.textContent = closed
      ? "This chat is closed. Open it again to reply."
      : chat.assignedTo
        ? "Beacon is quiet while a colleague has this chat."
        : "Your reply takes over from Beacon.";
  }

  const input = el("input", { name: "reply", maxlength: "2000", autocomplete: "off", enterkeyhint: "send", "aria-label": "Your reply", placeholder: `Reply as ${me.name}` });
  const button = el("button", { class: "btn primary" }, "Reply");
  const form = el("form", { class: "composer" }, input, button);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || sending) return;
    sending = true;
    input.value = "";
    const mine = bubble({ role: "agent", body: text });
    mine.classList.add("pending");
    log.append(mine);
    log.scrollTop = log.scrollHeight;
    try {
      const saved = await api("POST", `conversations/${id}/reply`, { text });
      seen.add(saved.id);
      mine.classList.remove("pending");
      patch({ status: "handoff", assignedTo: me.name, lastMessage: text });
    } catch (err) {
      mine.remove();
      input.value = text;
      toast(`Not sent. ${err.message}`);
    } finally {
      sending = false;
      input.focus();
    }
  });
  drawState();

  timer = setInterval(async () => {
    if (!current() || sending || document.hidden) return;
    try {
      const next = await api("GET", `conversations/${id}/messages`);
      if (!current() || sending) return;
      next.messages.forEach(add);
      if (next.chat.status !== chat.status || next.chat.assignedTo !== chat.assignedTo)
        patch({ status: next.chat.status, assignedTo: next.chat.assignedTo });
    } catch (err) {
      console.warn("the chat could not be read again", err.message);
    }
  }, 4000);

  const openTickets = file.tickets.filter((t) => t.status !== "resolved");
  return [
    el(
      "section",
      { class: "thread", "aria-label": `Chat with ${chat.customerEmail}` },
      el(
        "div",
        { class: "thread-head" },
        el("a", { class: "link back", href: "#/inbox" }, "Inbox"),
        el("div", {}, el("h2", {}, chat.customerEmail), status),
        actions,
      ),
      log,
      note,
      form,
    ),
    el(
      "aside",
      { class: "file", "aria-label": "About this customer" },
      el("h3", {}, "Orders"),
      file.orders.length > 0
        ? el("ul", { class: "rows" }, file.orders.map((o) => el("li", {}, el("strong", {}, o.orderNo), el("span", {}, `${capital(o.status)} · ${o.total.toFixed(2)}`), el("span", {}, o.items))))
        : empty("No orders."),
      el("h3", {}, "Open tickets"),
      openTickets.length > 0
        ? el("ul", { class: "rows" }, openTickets.slice(0, 5).map((t) => el("li", {}, el("a", { href: `#/tickets/${t.id}` }, t.subject), el("small", {}, day(t.at)))))
        : empty("None."),
      el("h3", {}, "Earlier chats"),
      el("p", {}, `${file.conversations.length} in all`),
    ),
  ];
}

const STATUSES = ["open", "pending", "resolved"];
const STATUS_LABEL = { open: "Open", pending: "In progress", resolved: "Resolved" };
let ticketFilter = "open";

async function tickets(id) {
  const { items } = await api("GET", "tickets");
  const statusOf = (t) => {
    const select = el(
      "select",
      { "aria-label": `Status of ${t.subject}` },
      STATUSES.map((s) => el("option", { value: s, selected: s === t.status }, STATUS_LABEL[s])),
    );
    select.addEventListener("change", async () => {
      const before = t.status;
      t.status = select.value;
      try {
        await api("POST", `tickets/${t.id}/status`, { status: t.status });
        toast(`Ticket ${t.id.slice(0, 8)}: ${STATUS_LABEL[t.status].toLowerCase()}`);
      } catch (err) {
        t.status = before;
        select.value = before;
        toast(`Not changed. ${err.message}`);
      }
    });
    return select;
  };
  const one = id && items.find((t) => t.id === id);
  if (one)
    return [
      head(one.subject, el("a", { class: "btn quiet", href: "#/tickets" }, "All tickets")),
      el(
        "div",
        { class: "paper" },
        el(
          "dl",
          {},
          el("div", {}, el("dt", {}, "Ticket"), el("dd", {}, one.id.slice(0, 8))),
          el("div", {}, el("dt", {}, "Customer"), el("dd", {}, one.customerEmail)),
          el("div", {}, el("dt", {}, "Opened"), el("dd", {}, day(one.at))),
          el("div", {}, el("dt", {}, "Status"), el("dd", {}, statusOf(one))),
        ),
        el("p", { class: "body" }, one.body || "No description."),
        one.conversationId && el("a", { class: "btn outline", href: `#/inbox/${one.conversationId}` }, "Open the chat"),
      ),
    ];
  if (id) return [head("Tickets", el("a", { class: "btn quiet", href: "#/tickets" }, "All tickets")), empty("This ticket does not exist.")];
  const place = el("div");
  const draw = () => {
    const rows = items.filter((t) => ticketFilter === "all" || t.status === ticketFilter);
    place.replaceChildren(
      el(
        "div",
        { class: "filters", role: "group", "aria-label": "Show" },
        [...STATUSES, "all"].map((s) =>
          el(
            "button",
            {
              "aria-pressed": String(s === ticketFilter),
              onclick: () => {
                ticketFilter = s;
                draw();
              },
            },
            STATUS_LABEL[s] ?? "All",
          ),
        ),
      ),
      rows.length > 0
        ? table(
            ["Subject", "Customer", "Opened", "Status"],
            rows.map((t) => [el("a", { href: `#/tickets/${t.id}` }, t.subject), t.customerEmail, day(t.at), statusOf(t)]),
          )
        : empty("No tickets here."),
    );
  };
  draw();
  return [head("Tickets"), place];
}

async function calls() {
  const { items } = await api("GET", "callbacks");
  if (items.length === 0)
    return [head("Calls"), empty("No calls booked. Customers can book Monday to Friday, 09:00 to 17:00 UTC.")];
  const rows = items.map((b) => {
    const cancel = el("button", { class: "btn quiet", "aria-label": `Cancel the call with ${b.customerEmail}` }, "Cancel");
    cancel.addEventListener("click", () =>
      busy(cancel, async () => {
        await api("POST", `callbacks/${b.id}/cancel`);
        toast("The call is cancelled and the time is free again.");
        show();
      }),
    );
    return [slot(b.start), b.customerEmail, cancel];
  });
  return [head("Calls"), table(["When", "Customer", ""], rows)];
}

async function articles(id) {
  const { items } = id === "new" ? { items: [] } : await api("GET", "kb");
  if (id) {
    const known = items.find((a) => a.slug === id);
    if (!known && id !== "new") return [head("Articles"), empty("This article does not exist.")];
    return articleForm(known);
  }
  const rebuild = el("button", { class: "btn quiet" }, "Rebuild the search index");
  rebuild.addEventListener("click", () =>
    busy(rebuild, async () => toast(`Search index rebuilt: ${(await api("POST", "reindex")).indexed} articles.`)),
  );
  return [
    head("Articles", el("span", { class: "row" }, rebuild, el("a", { class: "btn primary", href: "#/articles/new" }, "Write an article"))),
    el("p", { class: "lead" }, "Beacon answers from these, and customers read them in the help centre."),
    items.length > 0
      ? table(
          ["Title", "Topic", ""],
          items.map((a) => [
            el("a", { href: `#/articles/${a.slug}` }, a.title),
            capital(a.category || "None"),
            el("a", { href: `/help/${a.slug}`, target: "_blank", "aria-label": `View “${a.title}” in the help centre` }, "View"),
          ]),
        )
      : empty("No articles yet. Write the first one."),
  ];
}

function articleForm(known) {
  const error = el("p", { class: "err", role: "alert" });
  const save = el("button", { class: "btn primary" }, known ? "Save changes" : "Publish");
  const body = el("textarea", { name: "body", rows: "12", required: true });
  body.value = known?.body ?? "";
  const form = el(
    "form",
    { class: "form paper" },
    el("label", {}, "Title", el("input", { name: "title", required: true, maxlength: "200", value: known?.title })),
    el(
      "label",
      {},
      "Topic",
      el("select", { name: "category" }, CATEGORIES.map((c) => el("option", { value: c, selected: c === known?.category }, capital(c)))),
    ),
    el("label", {}, "Text", body),
    error,
    save,
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    error.textContent = "";
    busy(save, async () => {
      try {
        await api("POST", "kb", { ...Object.fromEntries(new FormData(form)), ...(known && { slug: known.slug }) });
        toast("Published. Beacon can answer from it now.");
        location.hash = "#/articles";
      } catch (err) {
        error.textContent = err.message;
      }
    });
  });
  return [head(known ? "Edit article" : "Write an article", el("a", { class: "btn quiet", href: "#/articles" }, "All articles")), form];
}

async function team(id) {
  if (id === "new") return inviteForm();
  const { items } = await api("GET", "team");
  const rows = items.map((p) => {
    const status = el("span");
    const button = el("button", { class: "btn quiet" });
    const draw = () => {
      const off = p.status === "disabled";
      status.replaceChildren(tag(off ? "Suspended" : p.joined ? "Active" : "Invited", off ? "hot" : ""));
      button.textContent = off ? "Let back in" : "Suspend";
      button.setAttribute("aria-label", `${button.textContent}: ${p.name}`);
    };
    draw();
    button.addEventListener("click", async () => {
      const before = p.status;
      p.status = before === "active" ? "disabled" : "active";
      draw();
      try {
        await api("POST", `team/${p.id}/status`, { status: p.status });
      } catch (err) {
        p.status = before;
        draw();
        toast(`Not changed. ${err.message}`);
      }
    });
    return [p.name, p.email, status, p.id === me.id ? "You" : button];
  });
  return [head("Team", el("a", { class: "btn primary", href: "#/team/new" }, "Invite someone")), table(["Name", "Email", "Status", ""], rows)];
}

function inviteForm() {
  const error = el("p", { class: "err", role: "alert" });
  const invite = el("button", { class: "btn primary" }, "Invite");
  const form = el(
    "form",
    { class: "form paper" },
    el("label", {}, "Name", el("input", { name: "name", required: true, maxlength: "200", autocomplete: "off" })),
    el("label", {}, "Email", el("input", { name: "email", type: "email", required: true, autocomplete: "off" })),
    error,
    invite,
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    error.textContent = "";
    busy(invite, async () => {
      try {
        const input = Object.fromEntries(new FormData(form));
        const sent = await api("POST", "team", input);
        if (sent.emailed) {
          toast(`Invitation sent to ${input.email}.`);
          location.hash = "#/team";
          return;
        }
        const link = el("input", { readonly: true, value: sent.link, "aria-label": "Invitation link" });
        const copy = el("button", { type: "button", class: "btn primary" }, "Copy link");
        copy.addEventListener("click", () =>
          busy(copy, async () => {
            await navigator.clipboard.writeText(sent.link);
            toast("Link copied.");
          }),
        );
        form.replaceChildren(el("p", {}, `Email is not set up here. Give ${input.name} this link. It works once, for 7 days.`), link, copy);
      } catch (err) {
        error.textContent = err.message;
      }
    });
  });
  return [head("Invite someone", el("a", { class: "btn quiet", href: "#/team" }, "Team")), form];
}

const out = $("#out");
out.addEventListener("click", () =>
  busy(out, async () => {
    await send("POST", "/api/staff/sign-out");
    gate("sign-in");
  }),
);
addEventListener("hashchange", show);
const invitation = new URLSearchParams(location.search).get("invite");
wire("sign-in", (values) => send("POST", "/api/staff/sign-in", values));
wire("accept", ({ password }) => send("POST", "/api/staff/accept", { token: invitation, password }));
if (invitation) {
  history.replaceState(null, "", "/admin");
  gate("accept");
} else
  api("GET", "me")
    .then(enter)
    .catch((err) => {
      if (err.status !== 401) {
        gate("sign-in");
        toast(err.message);
      }
    });
