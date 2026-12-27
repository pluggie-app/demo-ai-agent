import { $, busy, el, openDemo } from "/ui.js";

for (const button of document.querySelectorAll("[data-demo]"))
  button.addEventListener("click", () => busy(button, () => openDemo()));

const place = $("#widget");
if (place) {
  const panel = el("section", { class: "widget-panel", "aria-label": "Chat with Beacon", hidden: true });
  const open = el(
    "button",
    { class: "widget-open", "aria-expanded": "false", onclick: () => toggle(panel.hidden) },
    "Ask Beacon",
  );
  let chat = null;
  const toggle = async (show) => {
    panel.hidden = !show;
    open.setAttribute("aria-expanded", String(show));
    open.textContent = show ? "Close chat" : "Ask Beacon";
    if (!show) {
      chat?.pause();
      open.focus();
      return;
    }
    const { mountChat } = await import("/chat.js");
    chat ??= mountChat(panel);
    chat.resume();
  };
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.isComposing) toggle(false);
  });
  place.append(panel, open);
}
