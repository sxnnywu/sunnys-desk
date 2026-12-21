import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { categories } from "../lib/planner";
import { RowMotion } from "./RowMotion";
import "./taskCategories.css";

export type CustomCategory = { name: string; color: string };

type CategoryStore = {
  custom: CustomCategory[];
  add: (category: CustomCategory) => void;
};

const CategoryContext = createContext<
  (CategoryStore & { names: string[] }) | null
>(null);

export function CategoriesProvider({
  custom,
  live = false,
  add,
  children,
}: CategoryStore & { live?: boolean; children: ReactNode }) {
  const personal = custom.map((c) => c.name);
  const names = live ? personal : [...categories, ...personal];
  return (
    <CategoryContext.Provider value={{ names, custom, add }}>
      {/* The same data-cat tokens color the calendar, timelines and other layouts. */}
      {custom.length > 0 && (
        <style>
          {custom
            .filter((c) => validColor(c.color))
            .map(
              (c) =>
                '[data-theme] [data-cat="' +
                selectorName(c.name) +
                '"] { --edge: ' +
                c.color +
                "; }",
            )
            .join("\n")}
        </style>
      )}
      {children}
    </CategoryContext.Provider>
  );
}

export function useCategories() {
  const store = useContext(CategoryContext);
  if (!store) throw new Error("Wrap category controls in CategoriesProvider.");
  return store;
}

const swatches = [
  ["Rose", "#ee91a9"],
  ["Peach", "#f1ae77"],
  ["Butter", "#e3c155"],
  ["Mint", "#73c9a6"],
  ["Sky", "#83b7eb"],
  ["Lilac", "#b49be0"],
] as const;
const settingsSwatches = [
  ...swatches,
  ["Coral", "#e17f7d"],
  ["Aqua", "#51bec8"],
  ["Periwinkle", "#9296e9"],
  ["Mocha", "#c59477"],
  ["Gray", "#a7a3af"],
] as const;

const validColor = (value: string) => /^#[a-f\d]{6}$/i.test(value);

// Escape quotes, markup and other special characters even when rendering
// outside a browser. A category name can include punctuation and emoji.
function selectorName(name: string) {
  return name.replace(
    /[^\w -]/gu,
    (c) => "\\" + c.codePointAt(0)!.toString(16) + " ",
  );
}

function Colors({
  label,
  color,
  change,
  choices = swatches,
}: {
  label: string;
  color: string;
  change: (color: string) => void;
  choices?: readonly (readonly [string, string])[];
}) {
  const id = useId();
  return (
    <div className="tc-colors" role="radiogroup" aria-label={label}>
      {choices.map(([name, hex]) => (
        <label key={hex} className="tc-swatch" title={name}>
          <input
            type="radio"
            name={id}
            value={hex}
            aria-label={name}
            checked={color.toLowerCase() === hex}
            onChange={() => change(hex)}
          />
          <span style={{ backgroundColor: hex }}>
            {color.toLowerCase() === hex && (
              <Check size={14} strokeWidth={2.5} />
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

export function ManageCategories({
  custom,
  save,
}: {
  custom: CustomCategory[];
  save: (next: CustomCategory[]) => void;
}) {
  const [creating, setCreating] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setCreating(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <section className="tc-manage" aria-label="Task categories">
      <div className="tc-heading">
        <h3>Task categories</h3>
        <button
          type="button"
          ref={trigger}
          aria-expanded={creating}
          onClick={() => setCreating(!creating)}
        >
          <Plus size={15} /> Add category
        </button>
      </div>
      {creating && (
        <NewCategory
          onCreate={close}
          onCancel={close}
          addCategory={(c) => save([...custom, c])}
        />
      )}
      {custom.map(({ name, color }) => (
        <div className="tc-row" key={name}>
          <span>
            <i
              style={{ backgroundColor: validColor(color) ? color : undefined }}
            />
            {name}
          </span>
          <Colors
            label={"Color for " + name}
            choices={settingsSwatches}
            color={color}
            change={(hex) =>
              save(
                custom.map((c) => (c.name === name ? { ...c, color: hex } : c)),
              )
            }
          />
        </div>
      ))}
    </section>
  );
}

function clean(text: string) {
  return text.trim().replace(/\s+/g, " ");
}

function key(text: string) {
  return clean(text).normalize("NFKC").toLowerCase();
}

export function NewCategory({
  onCreate,
  onCancel,
  addCategory,
}: {
  onCreate: (name: string) => void;
  onCancel: () => void;
  addCategory?: (category: CustomCategory) => void;
}) {
  const { names, add } = useCategories();
  const [text, setText] = useState("");
  const [color, setColor] = useState<string>(swatches[0][1]);
  const [attempted, setAttempted] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const name = clean(text);
  const duplicate = names.some((c) => key(c) === key(name));
  const error = duplicate
    ? "That category already exists."
    : !name && attempted
      ? "Enter a category name."
      : "";

  useEffect(() => {
    // A Save action in the outer task editor must not silently discard this draft.
    if (input.current?.form) {
      input.current.setCustomValidity(
        "Create the category or cancel it before saving the item.",
      );
    }
  }, []);

  function create() {
    if (!name || duplicate) {
      setAttempted(true);
      input.current?.focus();
      return;
    }
    (addCategory ?? add)({ name, color });
    onCreate(name);
  }

  return (
    <div
      className="tc-editor"
      role="group"
      aria-label="New category"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        } else if (
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement
        ) {
          event.preventDefault();
          event.stopPropagation();
          create();
        }
      }}
    >
      <label className="tc-label" htmlFor={id}>
        Category name
      </label>
      <input
        id={id}
        ref={input}
        autoFocus
        autoComplete="off"
        className="tc-name"
        maxLength={32}
        placeholder="e.g. Creative projects"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? id + "-error" : undefined}
      />
      {error && (
        <div className="tc-error" id={id + "-error"} role="alert">
          {error}
        </div>
      )}
      <div className="tc-palette">
        <span aria-hidden="true">Color</span>
        <Colors label="Category color" color={color} change={setColor} />
      </div>
      <div className="tc-actions">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" onClick={create}>
          Create category
        </button>
      </div>
    </div>
  );
}

export function CategoryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (name: string) => void;
}) {
  const { names } = useCategories();
  const [creating, setCreating] = useState(false);
  const id = useId();
  const select = useRef<HTMLSelectElement>(null);

  function close() {
    setCreating(false);
    select.current?.focus({ preventScroll: true });
  }

  return (
    <RowMotion className="tc-field" watch={[creating]} resize>
      <div className="tc-main">
        <label htmlFor={id} className="tc-label">
          Category
        </label>
        <div className="tc-controls">
          <div className="tc-select">
            <select
              id={id}
              value={value}
              ref={select}
              onChange={(event) => {
                const name = event.target.value;
                if (!name) setCreating(true);
                else {
                  setCreating(false);
                  onChange(name);
                }
              }}
            >
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              <option value="">+ New category</option>
            </select>
            <ChevronDown size={14} />
          </div>
          <button
            type="button"
            className="tc-plus"
            title="New category"
            aria-label="New category"
            aria-expanded={creating}
            onClick={() => (creating ? close() : setCreating(true))}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>
      {creating && (
        <NewCategory
          onCreate={(name) => {
            onChange(name);
            close();
          }}
          onCancel={close}
        />
      )}
    </RowMotion>
  );
}
