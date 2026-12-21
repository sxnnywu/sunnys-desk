import moment from "moment-timezone";
export type DeskClock = Readonly<{ today: string; now: number }>;

export const DEFAULT_TIME_ZONE = "America/Toronto";
export const DEMO_CLOCK: DeskClock = { today: "2027-03-01", now: 16 * 60 + 20 };

// Use the same IANA release for every clock, including browsers whose
// operating system still predicts a clock change that has been abolished.
export function zoneRules(name: string) {
  const zone = moment.tz.zone(name);
  if (!zone) throw new RangeError("Unknown time zone");
  return zone;
}
export function clockAt(
  instant: Date,
  timeZone = DEFAULT_TIME_ZONE,
): DeskClock {
  const epoch = instant.getTime();
  const wall = new Date(epoch - zoneRules(timeZone).utcOffset(epoch) * 60_000);
  return {
    today: wall.toISOString().slice(0, 10),
    now: wall.getUTCHours() * 60 + wall.getUTCMinutes(),
  };
}

export function zoneLabel(zone: string, instant: Date) {
  return zoneRules(zone).abbr(instant.getTime());
}

export const zoneNames = moment.tz.names();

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
