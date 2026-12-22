"use client";

import WhenField from "./WhenField";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Footprints,
  Pencil,
  Plus,
  Utensils,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { TODAY, time, duration, label, type Item } from "../lib/planner";
import { meals, type Activity } from "../lib/logs";
import {
  defaultMoney,
  type ExtrasData,
  type Flow,
  type MoneyData,
  type Reading,
  type Transaction,
} from "../lib/extrasData";
import "./extras.css";
import { Shelf } from "./Shelf";
export { emptyExtras, type ExtrasData } from "../lib/extrasData";
import { useExtra, useShelf, type ExtraStore } from "./useShelf";
export { useExtra } from "./useShelf";
import { PlannerInsights } from "./PlannerInsights";
import { RowMotion } from "./RowMotion";

const logViews = ["Money", "Meals", "Activity"] as const;
type LogActions = {
  items: Item[];
  logs: Activity[];
  log: (entry: Activity) => void;
  removeLog: (id: string) => void;
};
type Props = LogActions &
  ExtraStore & {
    page: "Shelf" | "Logs" | "Insights";
    categories: string[];
    weeklyGoals?: ReactNode;
    onPlanShelf?: (reading: Reading) => void;
    onLinkShelf?: (item: Item, reading?: Reading) => void;
    shelfBudget?: number;
    openShelfId?: string;
    onShelfOpened?: () => void;
  };

const shortDate = (date: string) =>
  label(date, {
    month: "short",
    day: "numeric",
    year: date.slice(0, 4) === TODAY.slice(0, 4) ? undefined : "numeric",
  });
const dayName = (date: string) => (date === TODAY ? "Today" : shortDate(date));
const dayOrder = (a: { date: string }, b: { date: string }) =>
  b.date.localeCompare(a.date);
const newId = () => crypto.randomUUID();

function Switch<T extends string>({
  choices,
  selected,
  change,
  name,
}: {
  choices: readonly T[];
  selected: T;
  change: (choice: T) => void;
  name: string;
}) {
  return (
    <div className="ex-switch" role="group" aria-label={name}>
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={selected === choice}
          onClick={() => change(choice)}
        >
          {choice}
        </button>
      ))}
    </div>
  );
}

function Heading({
  title,
  caption,
  children,
}: {
  title: string;
  caption?: string;
  children?: ReactNode;
}) {
  return (
    <div className="ex-heading">
      <div>
        <h1>{title}</h1>
        {caption && <p>{caption}</p>}
      </div>
      {children}
    </div>
  );
}

function DateField({
  value,
  change,
}: {
  value: string;
  change: (date: string) => void;
}) {
  return (
    <label>
      Date
      <WhenField
        kind="date"
        title="Date"
        value={value}
        max={TODAY}
        required
        change={change}
      />
    </label>
  );
}

function Save({
  editing,
  cancel,
  children,
}: {
  editing: boolean;
  cancel: () => void;
  children: ReactNode;
}) {
  return (
    <div className="ex-save">
      {editing && (
        <button className="ex-ghost" type="button" onClick={cancel}>
          Cancel
        </button>
      )}
      <button className="ex-btn" type="submit">
        {editing ? (
          <>
            <Check size={17} />
            Save changes
          </>
        ) : (
          <>
            <Plus size={17} />
            {children}
          </>
        )}
      </button>
    </div>
  );
}

function RowActions({
  name,
  edit,
  remove,
}: {
  name: string;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <div className="ex-actions">
      <button aria-label={"Edit " + name} onClick={edit}>
        <Pencil size={15} />
      </button>
      <button aria-label={"Delete " + name} onClick={remove}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function Feedback({ message, undo }: { message: string; undo?: () => void }) {
  return (
    <div className="ex-feedback" role="status">
      <span>{message}</span>
      {undo && (
        <button onClick={undo}>
          <Undo2 size={14} />
          Undo
        </button>
      )}
    </div>
  );
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
type QuickMoney = { onMoneyAdded?: (message: string) => void };
function Money(store: ExtraStore & QuickMoney) {
  const [data, save] = useExtra(store, "money");
  const [editing, setEditing] = useState("");
  const [type, setType] = useState<Flow>("Expense");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [selected, select] = useState<string>();
  // Older live desks started with empty arrays. Keep any custom labels.
  const choices = data.labels[type].length
    ? data.labels[type]
    : defaultMoney.labels[type];
  const category = selected ?? choices[0];
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(TODAY);
  const [previous, setPrevious] = useState<{
    data: MoneyData;
    applied: MoneyData;
    message: string;
  }>();
  const amountInput = useRef<HTMLInputElement>(null);
  const field = type === "Income" ? "Source" : "Category";

  function reset() {
    setEditing("");
    setAmount("");
    setNote("");
    setDate(TODAY);
    setCustom("");
    select(undefined);
  }
  function edit(entry: Transaction) {
    setEditing(entry.id);
    setDate(entry.date);
    setAmount((entry.cents / 100).toFixed(2));
    setNote(entry.note ?? "");
    setType(entry.type);
    select(entry.label);
    setCustom("");
    amountInput.current?.focus();
  }
  const form = (
    <form
      className={store.onMoneyAdded ? "ex-form" : "ex-paper ex-form"}
      data-unsaved={
        !!(
          editing ||
          amount ||
          note ||
          custom ||
          selected != null ||
          date !== TODAY
        ) || undefined
      }
      onSubmit={(e) => {
        e.preventDefault();
        const name = category || custom.trim();
        const cents = Math.round(Number(amount) * 100);
        if (!name || cents <= 0 || !Number.isSafeInteger(cents)) return;
        const existing = choices.find(
          (l) => l.toLowerCase() === name.toLowerCase(),
        );
        const labels = {
          ...data.labels,
          [type]: existing ? choices : [...choices, name],
        };
        const entry = {
          id: editing || newId(),
          date,
          cents,
          type,
          label: existing || name,
          note: note.trim() || undefined,
        };
        const entries = editing
          ? data.entries.map((a) => (a.id === editing ? entry : a))
          : [entry, ...data.entries];
        const applied = { ...data, entries, labels };
        const message = type + (editing ? " updated" : " added");
        setPrevious({ data, applied, message });
        save(applied);
        reset();
        store.onMoneyAdded?.(message);
      }}
    >
      {!store.onMoneyAdded && (
        <h2 key={editing}>
          {editing ? "Edit transaction" : "New transaction"}
        </h2>
      )}
      <Switch
        choices={["Expense", "Income"]}
        selected={type}
        change={(next) => {
          setType(next);
          select(undefined);
          setCustom("");
        }}
        name="Transaction type"
      />
      <label>
        Amount ($)
        <input
          ref={amountInput}
          autoFocus={!!store.onMoneyAdded}
          type="number"
          min="0.01"
          step="0.01"
          max="999999999.99"
          inputMode="decimal"
          required
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label key={field} className="ex-changing">
        {field}
        <select value={category} onChange={(e) => select(e.target.value)}>
          {choices.map((k) => (
            <option key={k}>{k}</option>
          ))}
          {category && !choices.includes(category) && (
            <option>{category}</option>
          )}
          <option value="">+ New {field.toLowerCase()}</option>
        </select>
      </label>
      {!category && (
        <label className="ex-changing">
          New {field.toLowerCase()}
          <input
            required
            pattern=".*\S.*"
            maxLength={40}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        </label>
      )}
      <DateField value={date} change={setDate} />
      <label>
        Note (optional)
        <input
          value={note}
          maxLength={240}
          placeholder={
            type === "Expense" ? "What was it for?" : "Where did it come from?"
          }
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <Save editing={!!editing} cancel={reset}>
        Add {type.toLowerCase()}
      </Save>
    </form>
  );
  if (store.onMoneyAdded) return form;
  return (
    <div className="ex-columns">
      {form}
      <RowMotion
        as="section"
        className="ex-paper ex-list"
        watch={[data.entries]}
        selector=".ex-row"
        resize
      >
        <div className="ex-between">
          <h2>Transactions</h2>
          <small>USD</small>
        </div>
        {previous?.applied === data && (
          <Feedback
            key={previous.message}
            message={previous.message}
            undo={() => {
              save(previous.data);
              setPrevious(undefined);
              reset();
            }}
          />
        )}
        {[...data.entries].sort(dayOrder).map((entry) => {
          const credit = entry.type === "Income";
          const Icon = credit ? ArrowDownLeft : ArrowUpRight;
          return (
            <div
              key={entry.id}
              className="ex-row"
              data-editing={entry.id === editing}
            >
              <button className="ex-select" onClick={() => edit(entry)}>
                <span
                  className={credit ? "ex-round ex-tone2" : "ex-round ex-tone1"}
                >
                  <Icon size={18} />
                </span>
                <span>
                  <b>{entry.label}</b>
                  <small>
                    {dayName(entry.date)} · {entry.type}
                  </small>
                  {entry.note && (
                    <small className="ex-note">{entry.note}</small>
                  )}
                </span>
              </button>
              <b className="ex-price">
                {credit ? "+" : "−"}
                {dollars.format(entry.cents / 100)}
              </b>
              <RowActions
                name={entry.label}
                edit={() => edit(entry)}
                remove={() => {
                  const applied = {
                    ...data,
                    entries: data.entries.filter((a) => a.id !== entry.id),
                  };
                  setPrevious({
                    data,
                    applied,
                    message: entry.type + " deleted",
                  });
                  save(applied);
                  if (editing === entry.id) reset();
                }}
              />
            </div>
          );
        })}
        {!data.entries.length && <p>No transactions yet.</p>}
      </RowMotion>
    </div>
  );
}

export function QuickLog(
  props: ExtraStore & Required<QuickMoney> & JournalData,
) {
  const [view, setView] = useExtra(props, "logView");
  return (
    <RowMotion className="ex-page ex-quick" watch={[view]} resize>
      <Switch
        choices={logViews}
        selected={view}
        change={setView}
        name="Log type"
      />
      {view === "Money" ? (
        <Money {...props} />
      ) : (
        <QuickEntry key={view} view={view} {...props} />
      )}
    </RowMotion>
  );
}

type Journal = { view: "Meals" | "Activity" };
type JournalData = Pick<LogActions, "log" | "logs" | "items">;

function QuickEntry(props: JournalData & Journal) {
  const [editing, edit] = useState<Activity>();
  return (
    <EntryForm
      key={editing?.id ?? "new"}
      {...props}
      editing={editing}
      edit={edit}
      cancel={editing ? () => edit(undefined) : undefined}
    />
  );
}

function canLink(item: Item) {
  return item.kind !== "routine" && item.google?.source !== "import";
}

const nutrients = [
  ["calories", "Calories", "kcal"],
  ["protein", "Protein (g)", "g protein"],
  ["carbs", "Carbs (g)", "g carbs"],
  ["fat", "Fat (g)", "g fat"],
] as const;
type Nutrition = Pick<Activity, (typeof nutrients)[number][0]>;
function nutrientSummary(values: Nutrition) {
  return nutrients
    .flatMap(([key, , unit]) =>
      values[key] == null ? [] : [values[key] + " " + unit],
    )
    .join(" · ");
}

function EntryForm({
  view,
  log,
  logs,
  items,
  edit,
  editing,
  cancel,
}: Journal &
  JournalData & {
    edit: (entry: Activity) => void;
    editing?: Activity;
    cancel?: () => void;
  }) {
  const isMeal = view === "Meals";
  const noun = isMeal ? "meal" : "activity";
  const [title, setTitle] = useState(editing?.title ?? "");
  const [date, setDate] = useState(editing?.date ?? TODAY);
  const [itemId, setItemId] = useState(editing?.itemId ?? "");
  const plans = useMemo(
    () =>
      items
        .filter((item) => item.date === date && canLink(item))
        .sort((a, b) => (a.start ?? 1440) - (b.start ?? 1440)),
    [items, date],
  );
  // A moved or archived block can still be unlinked when editing its log.
  const outsideDay = itemId && !plans.some((item) => item.id === itemId);
  const duplicate =
    itemId &&
    logs.find(
      (entry) =>
        entry.id !== editing?.id &&
        entry.itemId === itemId &&
        !!entry.meal === isMeal,
    );
  const [meal, setMeal] = useState(editing?.meal ?? "Meal");
  const [note, setNote] = useState(editing?.note ?? "");
  const [nutrition, setNutrition] = useState<Nutrition>({
    calories: editing?.calories,
    protein: editing?.protein,
    carbs: editing?.carbs,
    fat: editing?.fat,
  });
  const summary = nutrientSummary(nutrition);
  const [expanded, expand] = useState(!!summary);
  const fields = useRef<HTMLDivElement>(null);
  return (
    <form
      className={cancel ? "ex-paper ex-form" : "ex-form"}
      data-unsaved={
        !!(
          editing ||
          itemId ||
          title ||
          note ||
          summary ||
          date !== TODAY ||
          meal !== "Meal"
        ) || undefined
      }
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || duplicate) return;
        log({
          ...editing,
          id: editing?.id ?? newId(),
          itemId: itemId || undefined,
          title: title.trim(),
          date,
          meal: isMeal ? meal : undefined,
          note: note.trim() || undefined,
          ...(isMeal && nutrition),
        });
      }}
    >
      {cancel && (
        <h2>
          {editing ? "Edit " : "New "}
          {noun}
        </h2>
      )}
      <label>
        {isMeal ? "Meal" : "Activity"}
        <input
          autoFocus={!!editing || !cancel}
          required
          pattern=".*\S.*"
          maxLength={240}
          value={title}
          placeholder={isMeal ? "What did you eat?" : "What did you do?"}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className={isMeal ? "ex-grid" : undefined}>
        {isMeal && (
          <label>
            Meal type
            <select
              value={meal}
              onChange={(e) => setMeal(e.target.value as typeof meal)}
            >
              {meals.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        <DateField
          value={date}
          change={(next) => {
            setDate(next);
            setItemId("");
          }}
        />
      </div>
      {(plans.length > 0 || itemId) && (
        <label>
          Planner block (optional)
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">No link</option>
            {outsideDay && (
              <option value={itemId}>Original block · moved or removed</option>
            )}
            {plans.map((item) => (
              <option key={item.id} value={item.id}>
                {item.start == null ? "Anytime" : time(item.start)} ·{" "}
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Notes (optional)
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {isMeal && (
        <RowMotion className="ex-nutrition" watch={[expanded]} resize>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              if (expanded) {
                const invalid =
                  fields.current?.querySelector<HTMLInputElement>(
                    "input:invalid",
                  );
                if (invalid) {
                  invalid.reportValidity();
                  return;
                }
              }
              expand(!expanded);
            }}
          >
            Nutrition (optional)
            <ChevronDown size={16} />
          </button>
          {expanded ? (
            <div ref={fields} className="ex-grid ex-changing">
              {nutrients.map(([key, name]) => (
                <label key={key}>
                  {name}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={key === "calories" ? 100000 : 10000}
                    step={0.1}
                    value={nutrition[key] ?? ""}
                    placeholder="—"
                    onChange={(e) =>
                      setNutrition({
                        ...nutrition,
                        [key]: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          ) : (
            summary && <small>{summary}</small>
          )}
        </RowMotion>
      )}
      {duplicate ? (
        <div role="status">
          <p>Already linked to “{duplicate.title}”.</p>
          <button
            className="ex-text"
            type="button"
            onClick={() => edit(duplicate)}
          >
            <Pencil size={14} /> Edit existing {noun}
          </button>
        </div>
      ) : (
        <Save editing={!!editing} cancel={() => cancel?.()}>
          Log {noun}
        </Save>
      )}
    </form>
  );
}

function JournalLog({
  view,
  items,
  logs,
  log,
  removeLog,
}: LogActions & Journal) {
  const [editing, setEditing] = useState<Activity>();
  const [revision, setRevision] = useState(0);
  const isMeal = view === "Meals";
  const Icon = isMeal ? Utensils : Footprints;
  const entries = logs.filter((l) => !!l.meal === isMeal).sort(dayOrder);
  const planTitles = useMemo(
    () => new Map(items.filter(canLink).map((item) => [item.id, item.title])),
    [items],
  );
  function reset() {
    setEditing(undefined);
    setRevision((n) => n + 1);
  }
  return (
    <div className="ex-columns">
      <EntryForm
        key={editing?.id || revision}
        view={view}
        items={items}
        logs={logs}
        edit={setEditing}
        editing={editing}
        cancel={reset}
        log={(entry) => {
          log(entry);
          reset();
        }}
      />
      <RowMotion
        as="section"
        className="ex-paper ex-list"
        watch={[logs]}
        selector=".ex-row"
        resize
      >
        <div className="ex-between">
          <h2>Recent {view.toLowerCase()}</h2>
        </div>
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="ex-row"
            data-editing={entry.id === editing?.id}
          >
            <button className="ex-select" onClick={() => setEditing(entry)}>
              <span
                className={"ex-round " + (isMeal ? "ex-tone1" : "ex-tone2")}
              >
                <Icon size={18} />
              </span>
              <span>
                <b>
                  {entry.title}
                  {entry.companion && " + " + entry.companion}
                </b>
                <small>
                  {dayName(entry.date)}
                  {entry.meal && entry.meal !== "Meal" && " · " + entry.meal}
                  {entry.start != null && " · " + time(entry.start)}
                  {entry.minutes != null && " · " + duration(entry.minutes)}
                </small>
                {isMeal && nutrientSummary(entry) && (
                  <small>{nutrientSummary(entry)}</small>
                )}
                {entry.itemId && planTitles.has(entry.itemId) && (
                  <small>Planned · {planTitles.get(entry.itemId)}</small>
                )}
                {entry.note && <small className="ex-note">{entry.note}</small>}
              </span>
            </button>
            <RowActions
              name={entry.title}
              edit={() => setEditing(entry)}
              remove={() => {
                removeLog(entry.id);
                if (editing?.id === entry.id) reset();
              }}
            />
          </div>
        ))}
        {!entries.length && <p>No {view.toLowerCase()} yet.</p>}
      </RowMotion>
    </div>
  );
}

function Logs(props: Props) {
  const [preferred, saveView] = useExtra(props, "logView");
  // A different device's preferred tab must not unmount the open log.
  const [active, select] = useState(preferred);
  const view = props.live ? active : preferred;
  function setView(next: ExtrasData["logView"]) {
    select(next);
    saveView(next);
  }
  return (
    <>
      <Heading
        title="Logs"
        caption={label(TODAY, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })}
      >
        <Switch
          choices={logViews}
          selected={view}
          change={setView}
          name="Log type"
        />
      </Heading>
      {view === "Money" ? (
        <Money {...props} />
      ) : (
        <JournalLog key={view} view={view} {...props} />
      )}
    </>
  );
}

function Followers({
  live,
  history,
  save,
}: {
  live: boolean;
  history: ExtrasData["snapshots"];
  save: (next: ExtrasData["snapshots"]) => void;
}) {
  const recent = history.slice(-5);
  const latest = recent.at(-1);
  const [count, setCount] = useState("");
  const [notice, setNotice] = useState(false);
  const ceiling = Math.max(1, ...recent.map((s) => s.count));
  return (
    <section className="ex-paper ex-stats">
      <h2>X followers</h2>
      <p>
        {live
          ? latest
            ? "Most recent counts"
            : "Enter today’s count to start a history."
          : "Manual snapshots · Sample data"}
      </p>
      {latest && (
        <div className="ex-bars">
          {recent.map((s) => (
            <div key={s.date}>
              <b key={s.count}>{s.count.toLocaleString("en-US")}</b>
              <span style={{ height: (s.count / ceiling) * 110 }} />
              <small>{shortDate(s.date)}</small>
            </div>
          ))}
        </div>
      )}
      <form
        className="ex-capture"
        data-unsaved={!!count || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          save(
            [
              ...history.filter((s) => s.date !== TODAY),
              { date: TODAY, count: Number(count) },
            ].sort((a, b) => a.date.localeCompare(b.date)),
          );
          setCount("");
          setNotice(true);
        }}
      >
        <input
          required
          aria-label="Today's follower count"
          type="number"
          min="0"
          max="9999999999"
          inputMode="numeric"
          value={count}
          onChange={(e) => {
            setCount(e.target.value);
            setNotice(false);
          }}
          placeholder={
            latest?.date === TODAY ? "Today · " + latest.count : "Today’s count"
          }
        />
        <button className="ex-btn" type="submit">
          {notice ? (
            <>
              <Check size={15} />
              Saved
            </>
          ) : latest?.date === TODAY ? (
            "Update today"
          ) : (
            "Save count"
          )}
        </button>
      </form>
    </section>
  );
}

function Insights(props: Props) {
  const [money] = useExtra(props, "money");
  const [shelf] = useShelf(props);
  const [snapshots, saveSnapshots] = useExtra(props, "snapshots");
  const [goals, saveGoals] = useExtra(props, "goals");
  return (
    <>
      <Heading title="Insights" />
      <PlannerInsights
        items={props.items}
        weeklyGoals={props.weeklyGoals}
        categories={props.categories}
        logs={props.logs}
        money={money}
        shelf={shelf}
        snapshots={snapshots}
        goals={goals}
        saveGoals={saveGoals}
      >
        <Followers live={props.live} history={snapshots} save={saveSnapshots} />
      </PlannerInsights>
    </>
  );
}

export default function Extras(props: Props) {
  return (
    <div className="ex-page" key={props.live ? "personal" : "demo"}>
      {props.page === "Shelf" ? (
        <Shelf {...props} />
      ) : props.page === "Logs" ? (
        <Logs {...props} />
      ) : (
        <Insights {...props} />
      )}
    </div>
  );
}
