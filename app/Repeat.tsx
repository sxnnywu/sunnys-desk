import WhenField from "./WhenField";
import { useState } from "react";
import { ChevronDown, Repeat2 } from "lucide-react";
import { label, type Item } from "../lib/planner";
import {
  nextDates,
  repeatProblem,
  weekday,
  type RepeatAction,
  type RepeatRule,
  type RepeatScope,
  type Series,
} from "../lib/recurrence";
import "./repeat.css";

type Props = {
  weeklyCount?: string;
  onWeekly?: () => void;
  date: string;
  kind: Item["kind"];
  rule?: RepeatRule;
  onChange: (rule?: RepeatRule) => void;
  existing: boolean;
  scope: RepeatScope;
  onScope: (scope: RepeatScope) => void;
  paused: boolean;
  onAction: (action: RepeatAction) => void;
  completed?: boolean;
  series?: Series[];
  original?: Item;
};

const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const units = {
  daily: "day",
  weekdays: "weekday",
  weekly: "week",
  monthly: "month",
};

function summary(rule: RepeatRule) {
  if (rule.frequency === "weekdays") return "Weekdays";
  const every =
    rule.interval > 1
      ? "Every " + rule.interval + " " + units[rule.frequency] + "s"
      : rule.frequency === "daily"
        ? "Daily"
        : rule.frequency === "monthly"
          ? "Monthly"
          : "Weekly";
  const on = rule.days?.map((day) => weekdays[day].slice(0, 3)).join(", ");
  return rule.frequency === "weekly" && on ? every + " on " + on : every;
}

export default function Repeat({
  weeklyCount,
  onWeekly,
  date,
  kind,
  rule,
  onChange,
  existing,
  scope,
  onScope,
  paused,
  onAction,
  completed,
  series,
  original,
}: Props) {
  const [confirm, setConfirm] = useState<"pause" | "resume" | null>(null);
  const edit = !existing || scope === "following";
  const problem = repeatProblem(rule, date);
  const source = series?.find((s) => s.id === original?.seriesId);
  const preview =
    rule && edit && !paused
      ? nextDates(rule, date, 3, source, original?.occurrence)
      : [];
  function choose(value: string) {
    if (value === "target") return onWeekly?.();
    if (!value) return onChange(undefined);
    const day = weekday(date);
    onChange({
      frequency: value as RepeatRule["frequency"],
      interval: 1,
      days: value === "weekly" ? [Number.isNaN(day) ? 0 : day] : undefined,
      until: rule?.until,
      missed: rule?.missed ?? "expire",
    });
  }
  return (
    <div className="rp">
      {existing && (
        <div className="rp-segment" role="group" aria-label="Edit scope">
          <button
            type="button"
            aria-pressed={!edit}
            onClick={() => onScope("one")}
          >
            Just this one
          </button>
          <button
            type="button"
            aria-pressed={edit}
            onClick={() => onScope("following")}
          >
            This and following
          </button>
        </div>
      )}
      <div className="rp-row">
        <span>
          <Repeat2 size={15} aria-hidden /> Repeat
        </span>
        {edit ? (
          <span className="rp-select">
            <select
              aria-label="Repeat"
              value={
                weeklyCount !== undefined ? "target" : (rule?.frequency ?? "")
              }
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Doesn’t repeat</option>
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              {onWeekly && <option value="target">Times per week</option>}
            </select>
            <ChevronDown size={13} aria-hidden />
          </span>
        ) : (
          <span>
            {paused ? "Paused" : rule ? summary(rule) : "This occurrence"}
          </span>
        )}
      </div>
      {edit && rule && (
        <>
          {rule.frequency === "weekly" && (
            <div className="rp-days" role="group" aria-label="Repeat on">
              {weekdays.map((name, day) => {
                const days = rule.days ?? [];
                const selected = days.includes(day);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    aria-pressed={selected}
                    onClick={() =>
                      onChange({
                        ...rule,
                        days: selected
                          ? days.filter((d) => d !== day)
                          : [...days, day].sort(),
                      })
                    }
                  >
                    {name.slice(0, 2)}
                  </button>
                );
              })}
            </div>
          )}
          <div className="rp-dates">
            {rule.frequency !== "weekdays" && (
              <label>
                Every
                <span>
                  <input
                    type="number"
                    aria-label="Repeat interval"
                    min={1}
                    max={99}
                    required
                    value={rule.interval || ""}
                    onChange={(e) =>
                      onChange({ ...rule, interval: Number(e.target.value) })
                    }
                  />
                  {units[rule.frequency]}
                  {rule.interval !== 1 && "s"}
                </span>
              </label>
            )}
            <label>
              Ends <small>(optional)</small>
              <WhenField
                kind="date"
                title="Ends"
                min={date}
                value={rule.until ?? ""}
                anchor={date}
                placeholder="Never"
                clear={rule.until ? "Clear" : undefined}
                change={(until) =>
                  onChange({ ...rule, until: until || undefined })
                }
              />
            </label>
          </div>
          {kind === "task" && (
            <div className="rp-row">
              <span>If missed</span>
              <span className="rp-select">
                <select
                  aria-label="If missed"
                  value={rule.missed}
                  onChange={(e) =>
                    onChange({
                      ...rule,
                      missed: e.target.value as RepeatRule["missed"],
                    })
                  }
                >
                  <option value="expire">Expire after the day</option>
                  <option value="catch-up">Keep for catch-up</option>
                </select>
                <ChevronDown size={13} aria-hidden />
              </span>
            </div>
          )}
          <div className="rp-preview" role="status">
            {problem ||
              (paused
                ? "Paused until you resume."
                : preview.length
                  ? "Starts " +
                    label(date) +
                    " · Next " +
                    preview
                      .map((d) => label(d, { month: "short", day: "numeric" }))
                      .join(", ")
                  : "Only this date is scheduled.")}
          </div>
        </>
      )}
      {existing && edit && !rule && (
        <div className="rp-preview">
          Keep this item and stop future repeats.
        </div>
      )}
      {existing &&
        (confirm ? (
          <div
            className="rp-confirm"
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              setConfirm(null);
            }}
          >
            <p role="status">
              {confirm === "pause"
                ? "Pause repeats after this date? Completed items and individual edits stay in place."
                : "Resume this schedule? Dates missed during the pause stay skipped."}
            </p>
            <div className="rp-actions">
              <button autoFocus type="button" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirm(null);
                  onAction(confirm);
                }}
              >
                {confirm === "pause" ? "Pause series" : "Resume series"}
              </button>
            </div>
          </div>
        ) : (
          <div className="rp-actions">
            {!completed && (
              <button type="button" onClick={() => onAction("skip")}>
                Skip once
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirm(paused ? "resume" : "pause")}
            >
              {paused ? "Resume" : "Pause"}
            </button>
          </div>
        ))}
    </div>
  );
}
