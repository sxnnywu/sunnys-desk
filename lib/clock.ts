export type DeskClock = Readonly<{ today: string; now: number }>;

export const DEFAULT_TIME_ZONE = "America/Toronto";
export const DEMO_CLOCK: DeskClock = { today: "2027-03-01", now: 16 * 60 + 20 };

// Resolve the calendar date and minute from the same instant. The planner
// stores wall times, so both occurrences of a fall-back hour share a slot.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function clockAt(
  instant: Date,
  timeZone = DEFAULT_TIME_ZONE,
): DeskClock {
  const formatter =
    formatters.get(timeZone) ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  formatters.set(timeZone, formatter);
  const parts = formatter.formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    today: [part("year"), part("month"), part("day")].join("-"),
    now: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

// The planner's completion records use local wall time, without a UTC suffix.
export function localTimestamp({ today, now }: DeskClock) {
  const two = (value: number) => String(value).padStart(2, "0");
  return today + "T" + two(Math.floor(now / 60)) + ":" + two(now % 60);
}

// Recalculate after every tick. A late timer or a suspended tab must never
// accumulate drift by counting the number of elapsed callbacks.
export function untilNextMinute(epochMs: number) {
  return 60_000 - (epochMs % 60_000);
}
