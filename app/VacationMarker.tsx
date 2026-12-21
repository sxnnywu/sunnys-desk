import type { PlannerProps } from "./Planner";
import { vacationOn, zoneOn } from "../lib/schedule";
import { label } from "../lib/planner";
import "./vacation.css";

export function VacationMarker({
  p,
  date,
  column,
}: {
  p: PlannerProps;
  date: string;
  column?: number;
}) {
  const trip = vacationOn(p.schedule, date);
  if (!trip) return null;
  const zone = zoneOn(p.schedule, date);
  const title = trip.destination + " · " + zone + " · " + label(date);
  const open = () => p.open("vacations", { date });
  if (column)
    return (
      <button
        type="button"
        className="trip-strip"
        data-start={trip.start === date || column === 2}
        data-end={trip.end === date || column === 8}
        title={title}
        aria-label={"Vacation · " + title}
        style={{ gridColumn: column }}
        onClick={open}
      />
    );
  const abbreviation = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "short",
  })
    .formatToParts(new Date(date + "T12:00:00Z"))
    .find((p) => p.type === "timeZoneName")?.value;
  return (
    <button type="button" className="trip-badge" title={title} onClick={open}>
      {trip.destination} · {abbreviation}
    </button>
  );
}
