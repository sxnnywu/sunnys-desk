import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  TextCursorInput,
  PanelRight,
  Command,
  Tags,
  Plus,
  Layers,
} from "lucide-react";
import { addDays, monday, label } from "../lib/planner";
import { filteredRows, type PlannerProps } from "./Planner";
import { useCategories, NewCategory } from "./TaskCategories";
import "./splitTools.css";

const editors = [
  {
    id: "inline",
    name: "Inline",
    Icon: TextCursorInput,
    hint: "Change a row right in the list.",
  },
  {
    id: "panel",
    name: "Side panel",
    Icon: PanelRight,
    hint: "See the details and find a free slot.",
  },
  {
    id: "quick",
    name: "Quick entry",
    Icon: Command,
    hint: "Type a plan, time and #category.",
  },
] as const;

export function weekRows(p: PlannerProps) {
  const first = monday(p.date);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(first, i);
    return { day, items: filteredRows(p.items, day, "All items", true) };
  });
}

export default function SplitTools({ p }: { p: PlannerProps }) {
  const split = p.split!;
  const [menu, show] = useState<"editor" | "category" | "new" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { names } = useCategories();
  const selected = editors.find((e) => e.id === split.editor) ?? editors[0];
  const first = monday(p.date);
  const rows = menu === "category" ? weekRows(p).flatMap((d) => d.items) : [];
  const close = () => {
    box.current
      ?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')
      ?.focus({ preventScroll: true });
    show(null);
  };
  useEffect(() => {
    if (!menu) return;
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) show(null);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);

  function choose(name: string) {
    split.chooseCategory(name);
    close();
  }
  return (
    <div
      className="st-tools"
      ref={box}
      onKeyDown={(e) => {
        if (menu && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          show(null);
      }}
    >
      <button
        className="st-trigger"
        aria-label="Categories"
        title="Browse or add categories"
        data-active={!!split.category}
        aria-expanded={menu === "category" || menu === "new"}
        onClick={() =>
          show(menu === "category" || menu === "new" ? null : "category")
        }
      >
        <Tags size={16} />
        <span>Categories</span>
      </button>
      <button
        className="st-trigger"
        aria-label="Editor"
        title={"Task editor · " + selected.name}
        aria-expanded={menu === "editor"}
        onClick={() => show(menu === "editor" ? null : "editor")}
      >
        <selected.Icon size={15} />
        <span>
          <span className="st-prefix">Editor · </span>
          {selected.name}
        </span>
        <ChevronDown className="st-arrow" size={13} />
      </button>
      {menu && (
        <div
          className="st-menu"
          role="group"
          aria-label={menu === "editor" ? "Task editor" : "Weekly categories"}
        >
          {menu === "editor" ? (
            <>
              <h3>How to add &amp; edit</h3>
              {editors.map(({ id, name, Icon, hint }) => (
                <button
                  key={id}
                  className="st-option"
                  aria-label={name}
                  aria-pressed={split.editor === id}
                  onClick={() => {
                    split.chooseEditor(id);
                    close();
                  }}
                >
                  <Icon size={17} />
                  <span>
                    {name}
                    <small>{hint}</small>
                  </span>
                  {id === split.editor && <Check size={15} />}
                </button>
              ))}
            </>
          ) : menu === "new" ? (
            <NewCategory onCreate={choose} onCancel={() => show("category")} />
          ) : (
            <>
              <h3>
                Categories{" "}
                <small>
                  {label(first, { month: "short", day: "numeric" })} –{" "}
                  {label(addDays(first, 6), { month: "short", day: "numeric" })}
                </small>
              </h3>
              <button
                className="st-option"
                aria-label="All categories"
                aria-pressed={!split.category}
                onClick={() => choose("")}
              >
                <Layers size={15} />
                <span>All categories</span>
                {!split.category && <Check size={15} />}
              </button>
              <div className="st-categories">
                {names.map((name) => (
                  <button
                    className="st-option"
                    key={name}
                    aria-label={name}
                    aria-pressed={split.category === name}
                    onClick={() => choose(name)}
                  >
                    <i data-cat={name} />
                    <span>{name}</span>
                    {split.category === name && <Check size={14} />}
                    <small>
                      {rows.filter((item) => item.category === name).length}
                    </small>
                  </button>
                ))}
              </div>
              <button
                className="st-option st-create"
                onClick={() => show("new")}
              >
                <Plus size={16} />
                New category
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
