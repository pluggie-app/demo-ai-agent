/** Markup that is safe to send: made by `html`, which escapes every value put into it. */
export class Html {
  constructor(readonly text: string) {}
}
type Value = string | number | Html | false | null | undefined | readonly Value[];

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const render = (v: Value): string => {
  if (v === false || v === null || v === undefined) return "";
  if (v instanceof Html) return v.text;
  if (typeof v === "object") return v.map(render).join("");
  return String(v).replace(/[&<>"']/g, (c) => ENTITIES[c]!);
};

export const html = (strings: TemplateStringsArray, ...values: readonly Value[]): Html =>
  new Html(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
