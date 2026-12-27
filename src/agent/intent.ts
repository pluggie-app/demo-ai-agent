/** What the customer wants, decided by rules so the same words always take the same path. */
export type Intent =
  | { kind: "order"; orderNo: string }
  | { kind: "order_missing" }
  | { kind: "callback"; start: Date | null }
  | { kind: "ticket"; subject: string }
  | { kind: "handoff" }
  | { kind: "question"; query: string };

const ORDER_NO = /\b([A-Z]{2,4}-\d{3,8})\b/i;
const CLOCK_FORMS = [
  /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i,
  /\bat\s+(\d{1,2})(?::(\d{2}))?()\b/i,
  /\b(\d{1,2}):(\d{2})()\b/,
];

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const HANDOFF = [
  /\b(human|real person|agent|representative|operator)\b/i,
  /\b(talk|speak|chat|connect me|transfer me|put me through)\b.*\b(person|someone|somebody|staff|your team)\b/i,
];

/** "Open a ticket: my parcel is broken" becomes "My parcel is broken". */
function ticketSubject(text: string): string {
  const about = text.replace(
    /^.*?\b(?:ticket|case)\b\s*(?:please\b)?[\s:,.-]*(?:(?:for|about)\b)?\s*/i,
    "",
  );
  const subject = about || text;
  return (subject[0]?.toUpperCase() + subject.slice(1)).slice(0, 120);
}

/** Reads "tomorrow at 10", "Tuesday at 3:30pm" or an ISO time; `null` when no time was given. */
export function parseCallbackTime(text: string, now: Date): Date | null {
  const iso = /\b(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})\b/.exec(text);
  if (iso) return new Date(`${iso[1]}T${iso[2]}:00Z`);
  const at = CLOCK_FORMS.map((re) => re.exec(text)).find((m) => m !== null);
  if (!at) return null;
  let hour = Number(at[1]);
  const minute = at[2] === undefined || at[2] === "" ? 0 : Number(at[2]);
  const meridiem = at[3]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute),
  );
  const weekday = WEEKDAYS.findIndex((name) => new RegExp(`\\b${name}\\b`, "i").test(text));
  if (weekday >= 0) {
    day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 7) % 7));
    if (day <= now) day.setUTCDate(day.getUTCDate() + 7);
  } else if (/\btomorrow\b/i.test(text) || day <= now) day.setUTCDate(day.getUTCDate() + 1);
  return day;
}

export function classify(text: string, now: Date): Intent {
  const t = text.trim();
  const order = ORDER_NO.exec(t);
  if (/\b(call\s?-?back|call me|phone me|ring me)\b/i.test(t)) {
    return { kind: "callback", start: parseCallbackTime(t, now) };
  }
  if (HANDOFF.some((re) => re.test(t))) return { kind: "handoff" };
  if (/\b(open|create|raise|file|log)\b.*\b(ticket|case)\b|\bticket\b.*\b(please|for)\b/i.test(t)) {
    return { kind: "ticket", subject: ticketSubject(t) };
  }
  if (order && /\b(order|track|where|status|shipped|delivery|arrive)\b/i.test(t)) {
    return { kind: "order", orderNo: order[1]!.toUpperCase() };
  }
  if (/\b(where is my order|track my order|order status)\b/i.test(t))
    return { kind: "order_missing" };
  return { kind: "question", query: t };
}
