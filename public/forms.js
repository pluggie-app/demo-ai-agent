import { $, api, el, forgetChat, send } from "/ui.js";

const wanted = new URLSearchParams(location.search).get("next") ?? "";
const next = /^\/[a-z][a-z/-]*$/.test(wanted) ? wanted : "/account";

const signedIn = () => {
  forgetChat();
  location.assign(next);
};
const FORMS = {
  "sign-in": async (values) => {
    await send("POST", "/api/session/sign-in", values);
    signedIn();
  },
  "sign-up": async (values) => {
    await send("POST", "/api/session/sign-up", values);
    signedIn();
  },
  ticket: async (values, form) => {
    const ticket = await api("POST", "/api/tickets", values);
    const done = el(
      "div",
      { class: "notice", role: "status", tabindex: "-1" },
      el(
        "p",
        {},
        el("strong", {}, `Ticket ${ticket.id.slice(0, 8)} is open. `),
        "You can follow it in ",
        el("a", { href: "/account" }, "your account"),
        ".",
      ),
    );
    form.replaceWith(done);
    done.focus();
  },
};

for (const form of document.querySelectorAll("[data-form]")) {
  const error = $(".err", form);
  const button = $("button", form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (button.getAttribute("aria-disabled") === "true") return;
    error.textContent = "";
    button.setAttribute("aria-disabled", "true");
    try {
      await FORMS[form.dataset.form](Object.fromEntries(new FormData(form)), form);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      button.removeAttribute("aria-disabled");
    }
  });
}
