"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  Earth,
  Eye,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import WhenField from "./WhenField";
import { clockText } from "../lib/picker";
import { label, LIVE_CLOCK, time, TODAY, type Item } from "../lib/planner";
import {
  defaultProfile,
  profileFor,
  validSchedule,
  zoneAt,
  zoneOn,
  type Profile,
  type Schedule,
  type Travel,
  type Vacation,
} from "../lib/schedule";
import type { Series } from "../lib/recurrence";
import type { Routine } from "../lib/flexible";
import "./scheduleSettings.css";

const commonZones = new Map([
  ["America/Toronto", "Eastern Time · Toronto"],
  ["America/Los_Angeles", "Pacific Time · Los Angeles"],
  ["Pacific/Honolulu", "Hawaii Time · Honolulu"],
  ["America/Vancouver", "Pacific Time · Vancouver"],
  ["UTC", "UTC"],
]);
const otherZones = (Intl.supportedValuesOf?.("timeZone") ?? []).filter(
  (zone) => !commonZones.has(zone),
);
const zoneOptions = (
  <>
    {Array.from(commonZones, ([zone, name]) => (
      <option key={zone} value={zone}>
        {name}
      </option>
    ))}
    <optgroup label="Other time zones">
      {otherZones.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replaceAll("_", " ")}
        </option>
      ))}
    </optgroup>
  </>
);

export function ZoneSelect({
  title,
  value,
  change,
  children,
}: {
  title: string;
  value: string;
  change: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <label>
      {title}
      <span className="ei-select">
        <select
          aria-label={title}
          value={value}
          onChange={(e) => change(e.target.value)}
        >
          {children}
          {value &&
            value.includes("/") &&
            !commonZones.has(value) &&
            !otherZones.includes(value) && (
              <option value={value}>{value}</option>
            )}
          {zoneOptions}
        </select>
        <ChevronDown size={14} aria-hidden />
      </span>
    </label>
  );
}

const dateText = (date: string) =>
  label(date, { month: "short", day: "numeric", year: "numeric" });

function locationsOn(schedule: Schedule, date: string) {
  const zones = [zoneOn(schedule, date, 0)];
  const arrivals = schedule.travel
    .filter((leg) => leg.start === date && leg.minute)
    .map((leg) => leg.minute!)
    .sort((a, b) => a - b);
  for (const minute of arrivals) {
    const zone = zoneOn(schedule, date, minute);
    if (zone !== zones.at(-1)) zones.push(zone);
  }
  return zones.length === 1
    ? zones[0]
    : zones
        .map((zone) => zone.split("/").at(-1)!.replaceAll("_", " "))
        .join(" → ");
}

function Dates({
  start,
  end,
  required,
  update,
}: {
  start: string;
  end?: string;
  required?: boolean;
  update: (start: string, end?: string) => void;
}) {
  return (
    <div className="ei-pair">
      <label>
        Start date
        <WhenField
          kind="date"
          title="Start date"
          required
          value={start}
          change={(value) => update(value, end)}
        />
      </label>
      <label>
        End date
        <WhenField
          kind="date"
          title="End date"
          required={required}
          value={end ?? ""}
          anchor={start}
          min={start || undefined}
          clear={!required && end ? "Clear" : undefined}
          placeholder={required ? "Pick a date" : "No end date"}
          change={(value) => update(start, value || undefined)}
        />
      </label>
    </div>
  );
}

function Time({
  title,
  value,
  change,
}: {
  title: string;
  value: number;
  change: (value: number) => void;
}) {
  return (
    <label>
      {title}
      <WhenField
        kind="time"
        title={title}
        required
        value={clockText(Number.isFinite(value) ? value : null)}
        change={(clock) => {
          const [hour, minute] = clock.split(":").map(Number);
          change(hour * 60 + minute);
        }}
      />
    </label>
  );
}

function RecordButton({
  name,
  summary,
  edit,
}: {
  name: string;
  summary: ReactNode;
  edit: () => void;
}) {
  return (
    <button type="button" className="ss-row" onClick={edit}>
      <span>
        {name}
        <small>{summary}</small>
      </span>
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}

function Actions({
  name,
  cancel,
  remove,
}: {
  name: string;
  cancel: () => void;
  remove?: () => void;
}) {
  return (
    <div className="ei-actions">
      {remove && (
        <button
          type="button"
          className="ei-delete"
          aria-label={"Delete " + name}
          onClick={remove}
        >
          <Trash2 size={15} aria-hidden />
          Delete
        </button>
      )}
      <button type="button" className="ei-cancel" onClick={cancel}>
        Cancel
      </button>
      <button type="submit" className="btn small primary">
        Save {name}
      </button>
    </div>
  );
}

type PreviewProps = {
  schedule: Schedule;
  date?: string;
  preview: string;
  onPreview: (zone: string) => void;
};

export function ZonePicker({
  schedule,
  preview,
  date = TODAY,
  open,
  onPreview,
}: PreviewProps & { open: () => void }) {
  const now = LIVE_CLOCK && !preview && date === TODAY ? new Date() : undefined;
  const zone =
    preview || (now ? zoneAt(schedule, now) : zoneOn(schedule, date));
  const code = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "short",
  })
    .formatToParts(now ?? new Date(date + "T12:00:00Z"))
    .find((part) => part.type === "timeZoneName")?.value;
  const Icon = preview ? Eye : Earth;
  return (
    <>
      <button
        className="ss-zone"
        type="button"
        aria-label="Time zone"
        aria-haspopup="dialog"
        title={(preview ? "Preview · " : "") + zone}
        aria-description={preview ? "Previewing " + zone : zone}
        onClick={open}
        data-preview={!!preview || undefined}
      >
        <Icon size={15} aria-hidden />
        {preview && <span>Preview ·</span>}
        <span className="ss-code">{code}</span>
      </button>
      {preview && (
        <button
          className="ib"
          type="button"
          title="End preview"
          aria-label="End time zone preview"
          onClick={() => onPreview("")}
        >
          <X size={14} />
        </button>
      )}
    </>
  );
}

type SettingsProps = PreviewProps & {
  onChange: (schedule: Schedule) => void;
  items: Item[];
  series: Series[];
  routines?: Routine[];
  editItem: (item: Item) => void;
  section?: "zone" | "travel" | "profiles" | "vacations";
};

function LocationSettings({
  schedule,
  onChange,
  preview,
  onPreview,
  date = TODAY,
  items,
  editItem,
}: SettingsProps) {
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const review = items.filter(
    (item) => item.reviewZone && !item.continuationOf,
  );
  return (
    <div className="ss-section">
      <div className="ei">
        <ZoneSelect
          title="Local time zone"
          value={schedule.mode === "auto" ? "auto" : schedule.zone}
          change={(zone) =>
            onChange(
              zone === "auto"
                ? { ...schedule, mode: "auto", zone: detected }
                : { ...schedule, mode: "manual", zone },
            )
          }
        >
          <option value="auto">Automatic · {detected}</option>
        </ZoneSelect>
        <p className="ss-help">
          {dateText(date)} · {locationsOn(schedule, date)}. Travel dates can
          override your local time zone.
        </p>
        <ZoneSelect
          title="Preview time zone"
          value={preview}
          change={onPreview}
        >
          <option value="">Use my schedule</option>
        </ZoneSelect>
        <p className="ss-help">
          Preview changes how the calendar looks. Your location and saved times
          stay the same.
        </p>
      </div>
      {review.length > 0 && (
        <section>
          <div className="ss-heading">
            <h3>Review meeting times</h3>
          </div>
          <p className="ss-help">
            These times may already include a Pacific time adjustment. Open each
            meeting to check the time you entered.
          </p>
          {review.map((item) => (
            <RecordButton
              key={item.id}
              name={item.title}
              summary={
                dateText(item.date) +
                (item.start !== null ? " · " + time(item.start) : "")
              }
              edit={() => editItem(item)}
            />
          ))}
        </section>
      )}
    </div>
  );
}

type Hours = Pick<Profile, "wake" | "wind" | "bed" | "morningMinutes">;

function HoursFields({
  value,
  change,
}: {
  value: Hours;
  change: (patch: Partial<Hours>) => void;
}) {
  return (
    <>
      <div className="ei-pair">
        <Time
          title="Wake up"
          value={value.wake}
          change={(wake) => change({ wake })}
        />
        <label>
          Screen-free minutes
          <input
            type="number"
            required
            min="0"
            max="720"
            value={
              Number.isFinite(value.morningMinutes) ? value.morningMinutes : ""
            }
            onChange={(e) => change({ morningMinutes: e.target.valueAsNumber })}
          />
        </label>
      </div>
      <div className="ei-pair">
        <Time
          title="Wind-down starts"
          value={value.wind}
          change={(wind) => change({ wind: wind < 720 ? wind + 1440 : wind })}
        />
        <Time
          title="Bedtime"
          value={value.bed}
          change={(bed) => change({ bed: bed < 720 ? bed + 1440 : bed })}
        />
      </div>
    </>
  );
}

const daysOfWeek = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const everyDay = daysOfWeek.map((_, index) => index);
function Days({
  days,
  change,
}: {
  days: number[];
  change: (days: number[]) => void;
}) {
  return (
    <div className="ss-days" role="group" aria-label="Days of the week">
      {daysOfWeek.map((name, index) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          aria-pressed={days.includes(index)}
          onClick={() =>
            change(
              days.includes(index)
                ? days.filter((d) => d !== index)
                : [...days, index].sort(),
            )
          }
        >
          {name.slice(0, 2)}
        </button>
      ))}
    </div>
  );
}

function ProfileFields({
  profile,
  change,
  activities,
}: {
  profile: Profile;
  change: (profile: Profile) => void;
  activities: Map<string, string>;
}) {
  const exceptions = profile.weekdays ?? [];
  const overrides = profile.activities ?? [];
  const patch = (fields: Partial<Profile>) => change({ ...profile, ...fields });
  return (
    <>
      <label>
        Profile name
        <input
          required
          maxLength={180}
          value={profile.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      <Dates
        start={profile.start}
        end={profile.end}
        update={(start, end) => patch({ start, end })}
      />
      <label className="ei-check">
        <input
          type="checkbox"
          checked={!!profile.nightOnly}
          onChange={(e) => patch({ nightOnly: e.target.checked })}
        />
        Start at wind-down on the first day
      </label>
      <HoursFields value={profile} change={patch} />
      {exceptions.map((row, index) => {
        const update = (dates: Partial<typeof row>) =>
          patch({
            weekdays: exceptions.map((r, i) =>
              i === index ? { ...r, ...dates } : r,
            ),
          });
        return (
          <fieldset key={index} className="ss-rule">
            <legend>Weekday rule {index + 1}</legend>
            <div className="ss-section">
              <Days days={row.days} change={(days) => update({ days })} />
              <HoursFields value={{ ...profile, ...row }} change={update} />
              <button
                type="button"
                className="ei-delete"
                onClick={() =>
                  patch({ weekdays: exceptions.filter((r) => r !== row) })
                }
              >
                Remove rule
              </button>
            </div>
          </fieldset>
        );
      })}
      <button
        className="ei-more"
        type="button"
        onClick={() => patch({ weekdays: [...exceptions, { days: [5, 6] }] })}
      >
        <Plus size={14} />
        Add weekday rule
      </button>
      {overrides.map((row, index) => {
        const update = (fields: Partial<typeof row>) =>
          patch({
            activities: overrides.map((r, i) =>
              i === index ? { ...r, ...fields } : r,
            ),
          });
        return (
          <fieldset key={index} className="ss-rule">
            <legend>Activity override {index + 1}</legend>
            <div className="ss-section">
              <label>
                Recurring activity
                <span className="ei-select">
                  <select
                    value={row.seriesId}
                    onChange={(e) => update({ seriesId: e.target.value })}
                  >
                    {!activities.has(row.seriesId) && (
                      <option value={row.seriesId}>{row.seriesId}</option>
                    )}
                    {Array.from(activities, ([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} aria-hidden />
                </span>
              </label>
              <Days
                days={row.days ?? everyDay}
                change={(days) => update({ days })}
              />
              <div className="ei-pair">
                <Time
                  title="Activity start"
                  value={row.start}
                  change={(start) => update({ start })}
                />
                <Time
                  title="Activity end"
                  value={row.end}
                  change={(end) => update({ end: end === 0 ? 1440 : end })}
                />
              </div>
              <button
                className="ei-delete"
                type="button"
                onClick={() =>
                  patch({ activities: overrides.filter((r) => r !== row) })
                }
              >
                Remove override
              </button>
            </div>
          </fieldset>
        );
      })}
      <button
        type="button"
        className="ei-more"
        onClick={() =>
          patch({
            activities: [
              ...overrides,
              { seriesId: "workouts", start: 480, end: 600 },
            ],
          })
        }
      >
        <Plus size={14} />
        Add activity override
      </button>
    </>
  );
}

function VacationFields({
  trip,
  change,
  options,
}: {
  trip: Vacation;
  change: (trip: Vacation) => void;
  options: Map<string, string>;
}) {
  const patch = (fields: Partial<Vacation>) => change({ ...trip, ...fields });
  return (
    <>
      <label>
        Destination
        <input
          required
          maxLength={180}
          value={trip.destination}
          onChange={(e) => patch({ destination: e.target.value })}
        />
      </label>
      <Dates
        start={trip.start}
        end={trip.end}
        required
        update={(start, end) => patch({ start, end: end ?? "" })}
      />
      <ZoneSelect
        title="Destination time zone"
        value={trip.zone}
        change={(zone) => patch({ zone })}
      />
      <fieldset>
        <legend>Pause during vacation</legend>
        <p className="ss-help">
          Selected activities resume after the last day. Skipped sessions won’t
          need to be made up.
        </p>
        {Array.from(options, ([id, name]) => (
          <label key={id} className="ei-check">
            <input
              type="checkbox"
              checked={trip.paused.includes(id)}
              onChange={(e) =>
                patch({
                  paused: e.target.checked
                    ? [...trip.paused, id]
                    : trip.paused.filter((key) => key !== id),
                })
              }
            />
            {name}
          </label>
        ))}
      </fieldset>
      <label>
        Notes
        <textarea
          rows={2}
          maxLength={4000}
          value={trip.notes ?? ""}
          onChange={(e) => patch({ notes: e.target.value || undefined })}
        />
      </label>
    </>
  );
}

const sections = {
  zone: "Time zone",
  travel: "Travel",
  profiles: "Profiles",
  vacations: "Vacations",
};
const names = {
  travel: "location",
  profiles: "profile",
  vacations: "vacation",
};
type Draft =
  | { kind: "profiles"; data: Profile }
  | { kind: "vacations"; data: Vacation }
  | { kind: "travel"; data: Travel };

function replace<T extends { id: string }>(
  records: T[],
  value: T,
  remove: boolean,
) {
  if (remove) return records.filter((row) => row.id !== value.id);
  return records.some((row) => row.id === value.id)
    ? records.map((row) => (row.id === value.id ? value : row))
    : [...records, value];
}

export function ScheduleSettings(props: SettingsProps) {
  const { schedule, onChange, series, routines, date = TODAY } = props;
  const [section, setSection] = useState(props.section ?? "zone");
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const editing = !!draft;
  const wasEditing = useRef(false);
  useLayoutEffect(() => {
    if (editing === wasEditing.current) return;
    wasEditing.current = editing;
    panel.current
      ?.querySelector<HTMLElement>(
        editing ? "h3" : '.ss-tabs [aria-pressed="true"]',
      )
      ?.focus();
  }, [editing]);
  const period = draft?.data;
  const selected = draft?.kind === "vacations" ? draft.data.paused : [];
  const activities = new Map([["workouts", "Workouts"]]);
  for (const row of series) {
    if (row.template.timing) continue;
    if (period && !selected.includes(row.id)) {
      if (row.before && row.before <= period.start) continue;
      if (row.rule.until && row.rule.until < period.start) continue;
      if (period.end && row.anchor > period.end) continue;
    }
    activities.set(row.id, row.template.title);
  }
  const pauses = new Map(activities);
  for (const routine of routines ?? []) {
    if (period && !selected.includes(routine.id)) {
      if (routine.until && routine.until < period.start) continue;
      if (period.end && routine.since > period.end) continue;
    }
    pauses.set(routine.id, routine.title);
  }

  function edit(next?: Draft) {
    setError("");
    setDraft(next);
  }
  function create() {
    const id = crypto.randomUUID();
    const zone = zoneOn(schedule, date);
    if (section === "travel")
      edit({ kind: section, data: { id, start: date, zone } });
    if (section === "vacations")
      edit({
        kind: section,
        data: { id, destination: "", start: date, end: date, zone, paused: [] },
      });
    if (section === "profiles") {
      const base = profileFor(schedule, date) ?? defaultProfile(date);
      edit({
        kind: section,
        data: {
          id,
          name: "",
          start: date,
          wake: base.wake,
          bed: base.bed,
          wind: base.wind,
          morningMinutes: base.morningMinutes,
          activities: base.activities,
        },
      });
    }
  }
  function save(remove = false) {
    if (!draft) return;
    const next = { ...schedule };
    if (draft.kind === "profiles")
      next.profiles = replace(
        schedule.profiles,
        { ...draft.data, name: draft.data.name.trim() },
        remove,
      );
    else if (draft.kind === "vacations")
      next.vacations = replace(
        schedule.vacations,
        {
          ...draft.data,
          destination: draft.data.destination.trim(),
          notes: draft.data.notes?.trim() || undefined,
        },
        remove,
      );
    else next.travel = replace(schedule.travel, draft.data, remove);
    if (!validSchedule(next)) {
      setError(
        draft.kind === "profiles"
          ? "Check the profile name, dates and times. Choose days for each rule and leave enough time for your morning before wind-down."
          : "Check the name, dates and time zone.",
      );
      return;
    }
    onChange(next);
    edit();
  }
  if (draft) {
    const exists = schedule[draft.kind].some((row) => row.id === draft.data.id);
    const name = names[draft.kind];
    return (
      <div className="ss" ref={panel}>
        <div className="ss-heading">
          <h3 tabIndex={-1}>
            {exists ? "Edit" : "New"} {name}
          </h3>
        </div>
        <form
          className="ei"
          aria-label={sections[draft.kind]}
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {draft.kind === "profiles" ? (
            <ProfileFields
              profile={draft.data}
              activities={activities}
              change={(data) => edit({ kind: "profiles", data })}
            />
          ) : draft.kind === "vacations" ? (
            <VacationFields
              trip={draft.data}
              options={pauses}
              change={(data) => edit({ kind: "vacations", data })}
            />
          ) : (
            <>
              <ZoneSelect
                title="Time zone"
                value={draft.data.zone}
                change={(zone) =>
                  edit({ kind: "travel", data: { ...draft.data, zone } })
                }
              />
              <Dates
                start={draft.data.start}
                end={draft.data.end}
                update={(start, end) =>
                  edit({ kind: "travel", data: { ...draft.data, start, end } })
                }
              />
              <Time
                title="Arrival time"
                value={draft.data.minute ?? 0}
                change={(minute) =>
                  edit({ kind: "travel", data: { ...draft.data, minute } })
                }
              />
              <p className="ss-help">
                Use the local arrival time. Leave the end blank for a move.
              </p>
            </>
          )}
          {error && (
            <p className="ei-notice" role="alert">
              {error}
            </p>
          )}
          <Actions
            name={name}
            cancel={() => edit()}
            remove={exists ? () => save(true) : undefined}
          />
        </form>
      </div>
    );
  }

  return (
    <div className="ss" ref={panel}>
      <div className="ss-tabs" role="group" aria-label="Schedule settings">
        {(Object.keys(sections) as (keyof typeof sections)[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={section === key}
            onClick={() => setSection(key)}
          >
            {sections[key]}
          </button>
        ))}
      </div>
      {section === "zone" ? (
        <LocationSettings {...props} />
      ) : (
        <section className="ss-section">
          <div className="ss-heading">
            <h3>
              {section === "travel"
                ? "Planned locations"
                : section === "profiles"
                  ? "Schedule profiles"
                  : "Vacations"}
            </h3>
            <button type="button" className="btn small" onClick={create}>
              <Plus size={14} aria-hidden />
              Add {names[section]}
            </button>
          </div>
          <p className="ss-help">
            {section === "travel"
              ? "Set where you’ll be on specific dates. These locations take priority over a vacation’s time zone."
              : section === "profiles"
                ? "Choose the dates for each routine. Individual edits to your calendar still apply."
                : "Pause selected activities through the last day of each trip. Meetings and manual plans stay in place."}
          </p>
          <div>
            {[...schedule[section]]
              .sort(
                (a, b) =>
                  a.start.localeCompare(b.start) ||
                  (("minute" in a && a.minute) || 0) -
                    (("minute" in b && b.minute) || 0),
              )
              .map((row) => {
                const range =
                  dateText(row.start) +
                  (row.end ? " – " + dateText(row.end) : " onward");
                if ("name" in row)
                  return (
                    <RecordButton
                      key={row.id}
                      name={row.name}
                      summary={
                        range +
                        " · Wake " +
                        time(row.wake) +
                        " · Bed " +
                        time(row.bed)
                      }
                      edit={() => edit({ kind: "profiles", data: row })}
                    />
                  );
                if ("destination" in row)
                  return (
                    <RecordButton
                      key={row.id}
                      name={row.destination}
                      summary={range + " · " + row.zone}
                      edit={() => edit({ kind: "vacations", data: row })}
                    />
                  );
                return (
                  <RecordButton
                    key={row.id}
                    name={row.zone}
                    summary={
                      range + (row.minute ? " · From " + time(row.minute) : "")
                    }
                    edit={() => edit({ kind: "travel", data: row })}
                  />
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
}
