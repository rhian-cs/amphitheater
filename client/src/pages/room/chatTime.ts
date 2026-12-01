/**
 * How a chat line's time reads (task 13). Same local day → the time
 * alone; another day this year → "Nov 30, 2:32 PM"; another year →
 * "Nov 30, 2025, 2:32 PM". Intl formats in the UI's language (§7 Q7 —
 * the locale's default clock); `now` is injected so tests can pick
 * the day boundary. A line written before midnight reads as "yesterday"
 * after the panel's next re-render — there is no midnight timer.
 *
 * Formatters are built once per locale + options and reused: a fresh
 * `Intl.DateTimeFormat` costs ~46 µs to construct against ~1 µs per
 * format, and a full log formats every row on each render (CHAT4's
 * measurement made that visible at 10,000 rows).
 */
const TIME_OPTIONS: Intl.DateTimeFormatOptions = { timeStyle: "short" };
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
const DATE_WITH_YEAR_OPTIONS: Intl.DateTimeFormatOptions = { ...DATE_OPTIONS, year: "numeric" };

const FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let cached = FORMATTERS.get(key);

  if (!cached) {
    cached = new Intl.DateTimeFormat(locale, options);
    FORMATTERS.set(key, cached);
  }

  return cached;
}

export function formatChatTime(sentAt: number, now: number, locale: string): string {
  const sent = new Date(sentAt);
  const today = new Date(now);
  const time = formatter(locale, TIME_OPTIONS).format(sent);

  if (isSameLocalDay(sent, today)) return time;

  const date = formatter(
    locale,
    sent.getFullYear() === today.getFullYear() ? DATE_OPTIONS : DATE_WITH_YEAR_OPTIONS,
  ).format(sent);

  return `${date}, ${time}`;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
