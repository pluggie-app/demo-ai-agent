export const $ = (selector, root = document) => root.querySelector(selector);

/** Builds an element; strings only ever become text, so stored content cannot inject markup. */
export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, "");
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...kids.flat().filter((k) => k != null && k !== false));
  return node;
}

let toastTimer;
export function toast(text) {
  const box = $("#toast");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 6000);
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function send(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, answer?.error ?? "Something went wrong. Try again.");
  return answer;
}

/** A client that renews an expired session once; tabs take turns, because a renewal works once. */
export function client({ probe, refresh }) {
  const renew = () =>
    navigator.locks.request(refresh, async () => {
      try {
        await send("GET", probe);
      } catch (err) {
        if (err.status !== 401) throw err;
        await send("POST", refresh);
      }
    });
  return async (method, path, body) => {
    try {
      return await send(method, path, body);
    } catch (err) {
      if (err.status !== 401) throw err;
      await renew();
      return send(method, path, body);
    }
  };
}
export const api = client({ probe: "/api/me", refresh: "/api/session/refresh" });

export async function openDemo(customer = "ada") {
  await send("POST", "/api/session/demo", { customer });
  forgetChat();
  location.assign("/chat");
}

const CHAT_KEY = "beacon-chat";
export const currentChat = () => sessionStorage.getItem(CHAT_KEY);
export const rememberChat = (id) => sessionStorage.setItem(CHAT_KEY, id);
export const forgetChat = () => sessionStorage.removeItem(CHAT_KEY);

/** Runs a button's work once at a time and says what went wrong. */
export async function busy(button, work) {
  if (button.getAttribute("aria-disabled") === "true") return;
  button.setAttribute("aria-disabled", "true");
  try {
    await work();
  } catch (err) {
    toast(err.message);
  } finally {
    button.removeAttribute("aria-disabled");
  }
}

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const time = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
export const day = (iso) => (iso ? date.format(new Date(iso)) : "");
export const slot = (iso) => `${time.format(new Date(iso))} UTC`;
export const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

export const NOTES = {
  lookup_order: "Checked the order",
  open_ticket: "Opened a ticket",
  book_callback: "Checked the calendar",
  handoff: "Told the team",
};
export const problem = (err, retry) =>
  el(
    "div",
    { class: "problem", role: "alert" },
    el("p", {}, err.message),
    el("button", { class: "btn outline", onclick: retry }, "Try again"),
  );
