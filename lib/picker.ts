import { addDays } from "./planner.ts";

export function clockText(minutes: number | null) {
  if (minutes === null) return "";
  minutes = ((minutes % 1440) + 1440) % 1440;
  return (
    String(Math.floor(minutes / 60) % 24).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0")
  );
}

// An end clock of midnight closes the day. Only fixed events can keep
// going past midnight. Equal clocks stay equal so validation rejects them.
export function endMinute(
  start: number | null,
  end: number,
  allowOvernight: boolean,
) {
  return start !== null && end < start && (end === 0 || allowOvernight)
    ? end + 1440
    : end;
}

// Bare digits use the 24-hour clock. Allow a short meridiem for fast entry.
export function typedTime(text: string, end = false): string | null {
  const raw = text.trim().toLowerCase();
  if (!raw) return "";
  if (end && /^(?:24:?00|midnight)$/.test(raw)) return "00:00";
  if (raw === "noon") return "12:00";
  if (raw === "midnight") return "00:00";
  const match = /^(\d{1,2})(?::?([0-5]\d))?\s*([ap]m?)?$/.exec(raw);
  if (!match) return null;
  const [, hour, minute, period] = match;
  let h = Number(hour);
  if (period) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (period[0] === "p" ? 12 : 0);
  }
  if (h > 23) return null;
  return clockText(h * 60 + Number(minute ?? 0));
}

const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

// Never parse locale-dependent dates with Date.parse or use the device's zone.
export function typedDate(text: string, today: string): string | null {
  const raw = text.trim().toLowerCase();
  if (!raw) return "";
  if (raw === "today") return today;
  if (/^(tom|tmr|tomorrow)$/.test(raw)) return addDays(today, 1);
  if (raw === "yesterday") return addDays(today, -1);
  if (
    /^(mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)$/.test(
      raw,
    )
  ) {
    const offset =
      weekdays.indexOf(raw.slice(0, 3)) -
      new Date(today + "T00:00:00Z").getUTCDay();
    return addDays(today, (offset + 7) % 7 || 7);
  }
  const short = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(raw);
  const date = short
    ? [
        short[3] ?? today.slice(0, 4),
        short[1].padStart(2, "0"),
        short[2].padStart(2, "0"),
      ].join("-")
    : raw;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)))
    return null;
  return addDays(date, 0) === date ? date : null;
}
