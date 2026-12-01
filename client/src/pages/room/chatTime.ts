/**
 * How a chat line's time reads (task 13). Same local day → the time
 * alone; another day this year → "Nov 30, 2:32 PM"; another year →
 * "Nov 30, 2025, 2:32 PM". Intl formats in the UI's language (§7 Q7 —
 * the locale's default clock); `now` is injected so tests can pick
 * the day boundary. A line written before midnight reads as "yesterday"
 * after the panel's next re-render — there is no midnight timer.
 */
const TIME_OPTIONS: Intl.DateTimeFormatOptions = { timeStyle: "short" };
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
const DATE_WITH_YEAR_OPTIONS: Intl.DateTimeFormatOptions = { ...DATE_OPTIONS, year: "numeric" };

export function formatChatTime(sentAt: number, now: number, locale: string): string {
  const sent = new Date(sentAt);
  const today = new Date(now);
  const time = sent.toLocaleTimeString(locale, TIME_OPTIONS);

  if (isSameLocalDay(sent, today)) return time;

  const date = sent.toLocaleDateString(
    locale,
    sent.getFullYear() === today.getFullYear() ? DATE_OPTIONS : DATE_WITH_YEAR_OPTIONS,
  );

  return `${date}, ${time}`;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
