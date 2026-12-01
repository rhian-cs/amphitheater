import { describe, expect, it } from "vitest";
import { formatChatTime } from "./chatTime";

// Local-time constructors keep these independent of the machine's zone.
const SENT = new Date(2026, 10, 30, 14, 32).getTime(); // Nov 30 2026, 2:32 PM

describe("formatChatTime (task 13)", () => {
  it("same local day → the time alone", () => {
    const now = new Date(2026, 10, 30, 15, 0).getTime();

    expect(formatChatTime(SENT, now, "en")).toBe("2:32 PM");
  });

  it("another day this year → the date and the time", () => {
    const now = new Date(2026, 10, 31, 9, 0).getTime(); // Dec 1

    expect(formatChatTime(SENT, now, "en")).toBe("Nov 30, 2:32 PM");
  });

  it("another year → the full date", () => {
    const now = new Date(2027, 0, 2, 9, 0).getTime(); // Jan 2 2027

    expect(formatChatTime(SENT, now, "en")).toBe("Nov 30, 2026, 2:32 PM");
  });

  it("midnight is the boundary, to the minute", () => {
    const late = new Date(2026, 10, 30, 23, 59).getTime();

    expect(formatChatTime(late, new Date(2026, 10, 30, 23, 59, 30).getTime(), "en")).toBe(
      "11:59 PM",
    );
    expect(formatChatTime(late, new Date(2026, 11, 1, 0, 0).getTime(), "en")).toBe(
      "Nov 30, 11:59 PM",
    );
  });

  it("follows the locale — the 24-hour clock and German dates", () => {
    const today = new Date(2026, 10, 30, 15, 0).getTime();
    const nextYear = new Date(2027, 0, 2, 9, 0).getTime();

    expect(formatChatTime(SENT, today, "de")).toBe("14:32");
    expect(formatChatTime(SENT, new Date(2026, 10, 31).getTime(), "de")).toBe("30. Nov., 14:32");
    expect(formatChatTime(SENT, nextYear, "de")).toBe("30. Nov. 2026, 14:32");
  });
});
