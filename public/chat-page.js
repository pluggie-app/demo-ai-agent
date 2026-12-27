import { mountChat } from "/chat.js";
import { $, api, busy, day, el, openDemo, toast } from "/ui.js";

const side = $("#side");
let drawing = 0;
const chat = mountChat($("#chat"), { onChange: () => queueMicrotask(draw) });

/** Beside the chat: who is asking, and their earlier chats. */
async function draw() {
  const me = chat.person();
  side.hidden = !me;
  if (!me) return;
  const run = ++drawing;
  const other = me.email.startsWith("ada") ? ["grace", "Grace"] : ["ada", "Ada"];
  const swap = el("button", { class: "link" }, `Switch to ${other[1]}`);
  swap.addEventListener("click", () => busy(swap, () => openDemo(other[0])));
  const earlier = el("div", {});
  const known = side.querySelector(".earlier");
  if (known) earlier.append(known);
  side.replaceChildren(
    el("button", { class: "btn outline", onclick: () => chat.start() }, "New chat"),
    el("h2", {}, me.name),
    el("p", { class: "small" }, me.email),
    me.demo &&
      el(
        "p",
        { class: "small" },
        "A sample account, shared by everyone who tries the demo. Don’t type personal data. ",
        swap,
      ),
    el("p", {}, el("a", { class: "link", href: "/account" }, "Orders, tickets and calls")),
    earlier,
  );
  try {
    const { chats } = await api("GET", "/api/account");
    if (run !== drawing) return;
    const rest = chats.filter((c) => c.id !== chat.current() && c.lastMessage).slice(0, 6);
    earlier.replaceChildren(
      rest.length > 0 &&
        el(
          "div",
          { class: "earlier" },
          el("h3", {}, "Earlier chats"),
          el(
            "ul",
            {},
            rest.map((c) =>
              el(
                "li",
                {},
                el(
                  "button",
                  { onclick: () => chat.open(c.id).catch((err) => toast(err.message)) },
                  el("span", {}, c.lastMessage),
                  el("small", {}, day(c.at)),
                ),
              ),
            ),
          ),
        ) || "",
    );
  } catch (err) {
    if (run === drawing) earlier.replaceChildren(el("p", { class: "small" }, err.message));
  }
}
