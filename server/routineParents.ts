import { editRules, routineTimes, sleepMinutes } from "../lib/boundaries.ts";
import type { ChangePreview, ChangeSnapshot } from "../lib/changeTypes.ts";
import type { DeskClock } from "../lib/clock.ts";
import { nestedGroups, type RoutineData } from "../lib/flexible.ts";
import { parentWindow, type NestedGroup, type Parent } from "../lib/nested.ts";
import { addDays, duration, effectiveEnd, time } from "../lib/planner.ts";
import {
  isPlannerDate,
  localSpan,
  plannerId,
  readDay,
} from "../lib/plannerRead.ts";
import type { RoutineCommand } from "./routineTools.ts";

export const parentTitle = (parent: Parent) =>
  parent === "wind-down" ? "Wind down" : "Screen-free morning";

// The agent needs the existing limits before proposing the first child.
export function protectedGroups(
  data: RoutineData,
  date: string,
  clock: DeskClock,
): NestedGroup[] {
  const groups = nestedGroups(data, date, clock);
  const parents: Parent[] = ["wind-down", "screen-free-morning"];
  return parents.map((parent) => {
    const group = groups.find((g) => g.parent === parent);
    if (group) return group;
    const { start, end } = parentWindow(
      data.boundaries,
      date,
      parent,
      data.schedule,
    );
    return { parent, date, start, end, remaining: end - start, children: [] };
  });
}

function snapshot(
  group: NestedGroup,
  wake?: number,
  schedule?: RoutineData["schedule"],
): ChangeSnapshot {
  const { parent, date, start, end, remaining, issue, children } = group;
  const span = localSpan(date, start, end);
  const details = children.map((child) => {
    const { start, end, title, status } = child;
    const range =
      start === null || end === null
        ? "No slot"
        : time(start) + " – " + time(end) + (end > 1440 ? " (+1 day)" : "");
    return title + " · " + range + " · " + status.replace("_", " ");
  });
  if (span.startDate !== date) details.unshift("Night of " + date);
  if (span.endDate !== span.startDate)
    details.unshift("Ends on " + span.endDate);
  if (issue) details.push(issue);
  details.push(duration(remaining) + " unstructured");
  if (wake !== undefined)
    details.push(
      duration(sleepMinutes(date, end, wake, schedule)) +
        " sleep · Wake at " +
        time(wake),
    );
  return {
    id: plannerId({
      id: (parent === "wind-down" ? "wind-" : "morning-") + date,
    }),
    date: span.startDate ?? date,
    title: parentTitle(parent),
    start: span.start,
    end: span.end,
    minutes: end - start,
    automaticEnd: false,
    category: "Routine",
    kind: "protected routine",
    completed: false,
    details,
  };
}

export function previewParents(
  before: RoutineData,
  after: RoutineData,
  date: string,
  clock: DeskClock,
  preview: ChangePreview[],
  reasons: string[],
  wake?: number,
) {
  const original = protectedGroups(before, date, clock);
  for (const group of protectedGroups(after, date, clock)) {
    const prior = original.find((g) => g.parent === group.parent)!;
    if (JSON.stringify(prior) === JSON.stringify(group)) continue;
    if (group.issue) reasons.push(group.issue);
    preview.push({
      before: snapshot(prior, wake, before.schedule),
      after: snapshot(group, wake, after.schedule),
      indirect: wake === undefined,
    });
  }
}

export function changeWindDown<T extends { data: RoutineData }>(
  desk: T,
  command: Extract<RoutineCommand, { action: "wind_down" }>,
  clock: DeskClock,
  now: Date,
) {
  const { date } = command;
  const tomorrow = addDays(date, 1);
  if (date < clock.today || !isPlannerDate(tomorrow))
    throw new RangeError("Choose a current or future night in the planner.");
  const original = desk.data;
  const current = routineTimes(original.boundaries, date, original.schedule);
  const following = routineTimes(
    original.boundaries,
    tomorrow,
    original.schedule,
  );
  const minutes = (t: string) =>
    Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const end = minutes(command.end);
  const bed = end < 720 ? end + 1440 : end;
  const start = minutes(command.start);
  const wind = start + 1440 < bed ? start + 1440 : start;
  if (bed === current.bed && wind === current.wind)
    throw new RangeError("This is already the wind-down period.");
  if (
    wind >= bed ||
    wind < current.wake + current.morningMinutes ||
    (date === clock.today && (wind < clock.now || current.bed <= clock.now))
  )
    throw new RangeError(
      "Choose a wind-down that starts after the morning and before bedtime, without changing the past.",
    );
  const wake = following.wake;
  const sleep = sleepMinutes(date, bed, wake, original.schedule);
  const previousSleep = sleepMinutes(
    date,
    current.bed,
    wake,
    original.schedule,
  );
  if (
    sleep <= 0 ||
    bed >= 1440 + wake ||
    wake <= 0 ||
    wake + following.morningMinutes > Math.min(following.wind, 1440)
  )
    throw new RangeError("Leave room for sleep and the next morning.");
  if (sleep < previousSleep && !command.allowLessSleep)
    throw new RangeError(
      "This would reduce sleep. Keep bedtime or ask the owner before requesting less sleep.",
    );
  const boundaries = editRules(original.boundaries, {
    date,
    wind,
    bed,
    ...(bed !== current.bed && { nextWake: wake }),
  });
  // Invalidate only cached protected blocks. Repeated events and one-off
  // exceptions are projected below on both sides of midnight.
  const changed = new Set([
    "wind-" + date,
    "sleep-night-" + date,
    "wind-carry-" + tomorrow,
    "sleep-" + tomorrow,
  ]);
  const items = original.items.filter(
    (i) => i.kind !== "routine" || !changed.has(i.id),
  );
  const data = { ...original, boundaries, items };
  const document = { ...desk, data };
  for (const day of [date, tomorrow]) {
    const offset = day === date ? 0 : 1440;
    const rows = readDay(document, day, now).items;
    if (
      rows.some(
        (i) =>
          i.kind !== "routine" &&
          i.start !== null &&
          offset + i.start < 1440 + wake &&
          offset + (effectiveEnd(i, rows) ?? 1440) > wind,
      )
    )
      throw new RangeError(
        "A scheduled item conflicts with wind-down or sleep. Review both days before moving the boundary.",
      );
  }
  const preview: ChangePreview[] = [];
  const reasons = [
    "Change wind-down for the night of " +
      date +
      " only. Keep the next wake time.",
  ];
  if (sleep < previousSleep)
    reasons.push(
      "This reduces sleep by " + duration(previousSleep - sleep) + ".",
    );
  previewParents(original, data, date, clock, preview, reasons, wake);
  return { document, preview, reasons };
}
