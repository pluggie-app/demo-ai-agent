import {
  api,
  busy,
  currentChat,
  el,
  forgetChat,
  NOTES,
  openDemo,
  problem,
  rememberChat,
} from "/ui.js";

const DEMO_ASKS = [
  "How long do I have to return an item?",
  "Where is order BX-1042?",
  "Open a ticket: my parcel arrived damaged",
  "Call me back on Tuesday at 10:00",
  "I want to talk to a person",
];
const ASKS = [
  "How long do I have to return an item?",
  "How much does shipping cost?",
  "I want to talk to a person",
];
const POLL_MS = 3000;

function bubble(m) {
  const mine = m.role === "customer";
  const notes = [
    NOTES[m.tool],
    m.sources?.length && [
      "From: ",
      ...m.sources.flatMap((s, i) => [
        i > 0 && ", ",
        el("a", { href: `/help/${s}` }, s.replaceAll("-", " ")),
      ]),
    ],
    m.role === "agent" && "From our team",
  ].filter(Boolean);
  return el(
    "div",
    { class: `bubble${mine ? " mine" : ""}${m.role === "agent" ? " person" : ""}` },
    !mine && el("span", { class: "sr" }, m.role === "agent" ? "Support person: " : "Beacon: "),
    m.body,
    notes.length > 0 &&
      el("span", { class: "notes" }, notes.flatMap((n, i) => [i > 0 && " · ", n].flat())),
  );
}

/** One chat, on its own page or in the floating panel. */
export function mountChat(root, { onChange = () => {} } = {}) {
  let me = null;
  let id = null;
  let sending = false;
  let timer = null;
  let paused = false;
  const seen = new Set();

  const log = el("div", {
    class: "log",
    role: "log",
    "aria-live": "polite",
    tabindex: "0",
    "aria-label": "Conversation",
  });
  const state = el("p", { class: "chat-state", role: "status", hidden: true });
  const asks = el("div", { class: "asks", role: "group", "aria-label": "Questions to try" });
  const input = el("input", {
    name: "message",
    autocomplete: "off",
    enterkeyhint: "send",
    maxlength: "2000",
    "aria-label": "Your message",
    placeholder: "Type your question",
  });
  const button = el("button", { class: "btn primary" }, "Send");
  const form = el("form", { class: "composer" }, input, button);
  const again = el("button", { class: "btn outline", onclick: () => start() }, "Start a new chat");

  const toEnd = () => (log.scrollTop = log.scrollHeight);
  const add = (m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    log.append(bubble(m));
    toEnd();
  };

  function showState({ status, assignedTo }) {
    const closed = status === "closed";
    const changed = state.hidden !== (status === "open");
    state.hidden = status === "open";
    state.textContent = closed
      ? "This chat is closed."
      : assignedTo
        ? `${assignedTo} from our team is in this chat.`
        : "Our team has been told. A person will reply here.";
    form.hidden = closed;
    asks.hidden = closed;
    if (closed) state.append(" ", again);
    if (changed) toEnd();
  }

  async function poll() {
    if (!id || sending || paused || document.hidden) return;
    const at = id;
    try {
      const chat = await api("GET", `/api/conversations/${at}/messages`);
      if (sending || at !== id) return;
      chat.messages.forEach(add);
      showState(chat);
    } catch (err) {
      if (err.status === 404) start();
      else if (err.status === 401) signedOut();
    }
  }

  async function say(text) {
    if (sending) return;
    sending = true;
    button.setAttribute("aria-disabled", "true");
    const mine = bubble({ role: "customer", body: text });
    mine.classList.add("pending");
    const typing = el("div", { class: "bubble typing" }, "Beacon is looking");
    log.append(mine, typing);
    toEnd();
    try {
      if (!id) {
        id = (await api("POST", "/api/conversations")).id;
        rememberChat(id);
        onChange();
      }
      const turn = await api("POST", `/api/conversations/${id}/messages`, { text });
      seen.add(turn.sent.id);
      mine.classList.remove("pending");
      typing.remove();
      if (turn.reply) add(turn.reply);
      if (turn.tool) onChange();
      if (turn.tool === "handoff") showState({ status: "handoff", assignedTo: "" });
    } catch (err) {
      mine.classList.remove("pending");
      mine.classList.add("failed");
      typing.className = "problem";
      typing.setAttribute("role", "alert");
      typing.replaceChildren(
        el("span", {}, `Not sent. ${err.message}`),
        el(
          "button",
          {
            class: "link",
            onclick: () => {
              mine.remove();
              typing.remove();
              say(text);
            },
          },
          "Send again",
        ),
      );
      toEnd();
    } finally {
      sending = false;
      button.removeAttribute("aria-disabled");
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || sending) return;
    input.value = "";
    say(text);
  });

  function show() {
    asks.replaceChildren(
      ...(me.demo ? DEMO_ASKS : ASKS).map((q) =>
        el(
          "button",
          {
            type: "button",
            onclick: (e) => {
              if (sending) return;
              e.currentTarget.classList.add("used");
              say(q);
            },
          },
          q,
        ),
      ),
    );
    root.replaceChildren(state, log, asks, form);
  }

  function start() {
    id = null;
    forgetChat();
    seen.clear();
    state.hidden = true;
    form.hidden = false;
    asks.hidden = false;
    log.replaceChildren(
      el(
        "div",
        { class: "bubble" },
        `Hello ${me.name.split(" ")[0]}. Ask about an order, shipping or returns. I can also open a ticket, book a call, or fetch a person.`,
      ),
    );
    show();
    onChange();
  }

  async function open(chatId) {
    const chat = await api("GET", `/api/conversations/${chatId}/messages`);
    start();
    id = chatId;
    rememberChat(chatId);
    chat.messages.forEach(add);
    showState(chat);
    onChange();
  }

  function signedOut() {
    clearInterval(timer);
    timer = null;
    me = null;
    const next = location.pathname === "/" ? "/chat" : location.pathname;
    const demo = el("button", { class: "btn primary" }, "Try the demo");
    demo.addEventListener("click", () => busy(demo, () => openDemo()));
    root.replaceChildren(
      el(
        "div",
        { class: "chat-gate" },
        el("h2", {}, "Ask Beacon"),
        el(
          "p",
          {},
          "Beacon needs to know who is asking, so it can look up the right orders. The demo opens the sample customer Ada.",
        ),
        el(
          "p",
          { class: "row" },
          demo,
          el("a", { class: "btn outline", href: `/sign-in?next=${next}` }, "Sign in"),
        ),
        el(
          "p",
          { class: "small" },
          el("a", { href: "/sign-up?next=/chat" }, "Create an account"),
          " or ",
          el("a", { href: "/help" }, "search the help centre"),
          ".",
        ),
      ),
    );
    onChange();
  }

  async function load(chatId) {
    root.replaceChildren(el("p", { class: "chat-gate", role: "status" }, "Opening the chat…"));
    try {
      me = await api("GET", "/api/me");
      if (chatId)
        await open(chatId).catch((err) => {
          if (err.status !== 404) throw err;
          start();
        });
      else start();
      input.focus({ preventScroll: true });
      clearInterval(timer);
      timer = setInterval(poll, POLL_MS);
    } catch (err) {
      if (err.status === 401) signedOut();
      else root.replaceChildren(problem(err, () => load(chatId)));
    }
  }

  const wanted = new URLSearchParams(location.search).get("c");
  if (document.body.hasAttribute("data-signed-in")) load(wanted ?? currentChat());
  else signedOut();

  return {
    start: () => (me ? (start(), input.focus()) : signedOut()),
    open,
    pause: () => (paused = true),
    resume: () => {
      paused = false;
      if (me) input.focus();
    },
    person: () => me,
    current: () => id,
  };
}
