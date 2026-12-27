import { html, type Html } from "./html.js";

/** Real flags of the International Code of Signals, used for what they say at sea. */
export const FLAGS = {
  kilo: {
    says: "I wish to communicate with you",
    art: html`<path fill="#ffcb05" d="M0 0h12v24H0z" /><path fill="#0b3ba7" d="M12 0h12v24H12z" />`,
  },
  xray: {
    says: "Watch for my signals",
    art: html`<path fill="#fff" d="M0 0h24v24H0z" /><path fill="#0b3ba7" d="M9.5 0h5v9.5H24v5h-9.5V24h-5v-9.5H0v-5h9.5z" />`,
  },
  papa: {
    says: "All aboard, we are about to sail",
    art: html`<path fill="#0b3ba7" d="M0 0h24v24H0z" /><path fill="#fff" d="M8 8h8v8H8z" />`,
  },
  sierra: {
    says: "My engines are going astern",
    art: html`<path fill="#fff" d="M0 0h24v24H0z" /><path fill="#0b3ba7" d="M8 8h8v8H8z" />`,
  },
  hotel: {
    says: "I have a pilot on board",
    art: html`<path fill="#fff" d="M0 0h12v24H0z" /><path fill="#d7263d" d="M12 0h12v24H12z" />`,
  },
  charlie: {
    says: "Affirmative",
    art: html`<path fill="#0b3ba7" d="M0 0h24v24H0z" /><path fill="#fff" d="M0 4.8h24v14.4H0z" /><path fill="#d7263d" d="M0 9.6h24v4.8H0z" />`,
  },
  golf: {
    says: "I require a pilot",
    art: html`<path fill="#ffcb05" d="M0 0h24v24H0z" /><path fill="#0b3ba7" d="M4 0h4v24H4zM12 0h4v24h-4zM20 0h4v24h-4z" />`,
  },
  victor: {
    says: "I require assistance",
    art: html`<path fill="#fff" d="M0 0h24v24H0z" /><path fill="#d7263d" d="M0 0h4l8 8 8-8h4v4l-8 8 8 8v4h-4l-8-8-8 8H0v-4l8-8-8-8z" />`,
  },
} as const;
export type FlagName = keyof typeof FLAGS;

export const flag = (name: FlagName): Html =>
  html`<svg class="flag" viewBox="0 0 24 24" aria-hidden="true">${FLAGS[name].art}</svg>`;

export const CATEGORY_FLAG: Record<string, FlagName> = {
  orders: "xray",
  shipping: "papa",
  returns: "sierra",
  account: "hotel",
  billing: "charlie",
};
