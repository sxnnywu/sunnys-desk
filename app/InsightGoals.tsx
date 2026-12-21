import WhenField from "./WhenField";
import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import type { Goal } from "../lib/extrasData";
import { duration, label, TODAY } from "../lib/planner";
import { goalValue, type GoalSource } from "../lib/weeklyInsights";
import { Presence } from "./Presence";
import { RowMotion } from "./RowMotion";

const choices = {
  time: {
    label: "Planned time",
    field: "Hours per week",
    factor: 60,
    max: 168,
  },
  spending: {
    label: "Spending limit",
    field: "Weekly limit ($)",
    factor: 100,
    max: 999999999,
  },
  shelf: {
    label: "Finish shelf items",
    field: "Items per week",
    factor: 1,
    max: 99999,
  },
  followers: {
    label: "X followers",
    field: "Target followers",
    factor: 1,
    max: 9999999999,
  },
};
function title(g: Goal) {
  return g.kind === "time" ? g.category + " time" : choices[g.kind].label;
}
const amount = (g: Goal, n: number) =>
  g.kind === "time"
    ? duration(n)
    : g.kind === "spending"
      ? "$" +
        (n / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : n.toLocaleString("en-US");

function GoalForm({
  entry,
  categories,
  onSave,
  close,
}: {
  entry: Goal;
  categories: string[];
  onSave: (goal: Goal) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState(entry.kind);
  const [value, setValue] = useState(
    entry.id ? String(entry.target / choices[entry.kind].factor) : "",
  );
  const [category, setCategory] = useState(
    entry.category ?? categories[0] ?? "General",
  );
  const [due, setDue] = useState(entry.due ?? "");
  const choice = choices[kind];
  const action = entry.id ? "Edit goal" : "Add goal";
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ex-dialog"
      aria-label={action}
      onCancel={close}
    >
      <form
        className="ex-form"
        data-unsaved="true"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            id: entry.id || crypto.randomUUID(),
            kind,
            target: Math.round(Number(value) * choice.factor),
            ...(kind === "time" && { category }),
            ...(kind === "followers" && { due }),
          });
        }}
      >
        <div className="ex-between">
          <h2>{action}</h2>
          <button
            className="ex-close"
            aria-label="Close"
            type="button"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <label>
          Track
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Goal["kind"]);
              setValue("");
            }}
          >
            {Object.entries(choices).map(([id, option]) => (
              <option key={id} value={id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {kind === "time" && (
          <label>
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {[...new Set([...categories, category])].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          {choice.field}
          <input
            type="number"
            required
            min={choice.factor === 1 ? 1 : kind === "time" ? 0.05 : 0.01}
            step={choice.factor === 1 ? 1 : kind === "time" ? 0.05 : 0.01}
            max={choice.max}
            inputMode={choice.factor === 1 ? "numeric" : "decimal"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {kind === "followers" ? (
          <label>
            Target date
            <WhenField
              kind="date"
              title="Target date"
              value={due}
              required
              min={entry.due && entry.due < TODAY ? entry.due : TODAY}
              change={setDue}
            />
          </label>
        ) : (
          <small>
            Starts fresh every Monday.{" "}
            {kind === "time"
              ? "Uses scheduled time in your planner."
              : kind === "spending"
                ? "Uses expenses in your money log."
                : "Counts items you mark as finished on your shelf."}
          </small>
        )}
        <div className="ex-save">
          <button type="button" className="ex-ghost" onClick={close}>
            Cancel
          </button>
          <button className="ex-btn" type="submit">
            Save goal
          </button>
        </div>
      </form>
    </dialog>
  );
}

function GoalRow({
  goal,
  source,
  edit,
  remove,
}: {
  goal: Goal;
  source: GoalSource;
  edit: () => void;
  remove: () => void;
}) {
  const current = goalValue(goal, source);
  const remaining = goal.target - (current ?? 0);
  const cap = goal.kind === "spending";
  const unit = amount(goal, Math.abs(remaining));
  const status =
    current === null
      ? "No count recorded"
      : cap
        ? remaining === 0
          ? "At limit"
          : unit + (remaining < 0 ? " over" : " left")
        : remaining <= 0
          ? "Reached"
          : goal.due && goal.due < source.today
            ? "Ended"
            : unit + " to go";
  return (
    <li className="ins-goal" data-cat={goal.category}>
      <div className="ex-between">
        <b>{title(goal)}</b>
        <div className="ex-actions">
          <button onClick={edit} aria-label={"Edit " + title(goal)}>
            <Pencil size={15} />
          </button>
          <button onClick={remove} aria-label={"Delete " + title(goal)}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      <div className="ex-between ins-progress">
        <span>
          {current === null ? "—" : amount(goal, current)} /{" "}
          {amount(goal, goal.target)}
        </span>
        <small>{status}</small>
      </div>
      <div
        className="ins-track"
        data-over={cap && remaining < 0}
        aria-hidden="true"
      >
        <span
          style={{
            width: Math.min(100, ((current ?? 0) / goal.target) * 100) + "%",
          }}
        />
      </div>
      <small>
        {goal.due
          ? "By " +
            label(goal.due, { month: "short", day: "numeric", year: "numeric" })
          : "This week"}
      </small>
    </li>
  );
}

export function InsightGoals({
  source,
  categories,
  goals,
  saveGoals,
}: {
  source: GoalSource;
  categories: string[];
  goals: Goal[];
  saveGoals: (goals: Goal[]) => void;
}) {
  const [edit, setEdit] = useState<Goal>();
  const [removed, setRemoved] = useState<{ before: Goal[]; after: Goal[] }>();
  return (
    <section className="ex-paper" aria-label="Goals">
      <div className="ex-between">
        <h2>Goals</h2>
        <button
          className="ex-text"
          onClick={() => setEdit({ id: "", kind: "time", target: 0 })}
        >
          <Plus size={15} /> Add goal
        </button>
      </div>
      <RowMotion className="ins-goals" watch={[goals]} selector="li" resize>
        {!goals.length && (
          <p>
            Set a weekly goal for time, spending or your shelf, or choose a
            follower milestone.
          </p>
        )}
        <ul>
          {goals.map((goal) => (
            <GoalRow
              key={goal.id}
              goal={goal}
              source={source}
              edit={() => setEdit(goal)}
              remove={() => {
                const after = goals.filter((item) => item.id !== goal.id);
                setRemoved({ before: goals, after });
                saveGoals(after);
              }}
            />
          ))}
        </ul>
        {removed && removed.after === goals && (
          <div className="ex-feedback" role="status">
            Goal removed
            <button
              onClick={() => {
                saveGoals(removed.before);
                setRemoved(undefined);
              }}
            >
              Undo
            </button>
          </div>
        )}
      </RowMotion>
      <Presence>
        {edit && (
          <GoalForm
            entry={edit}
            categories={categories}
            close={() => setEdit(undefined)}
            onSave={(goal) => {
              saveGoals(
                edit.id
                  ? goals.map((old) => (old.id === edit.id ? goal : old))
                  : [...goals, goal],
              );
              setEdit(undefined);
              setRemoved(undefined);
            }}
          />
        )}
      </Presence>
    </section>
  );
}
