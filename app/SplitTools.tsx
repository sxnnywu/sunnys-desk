import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  PencilLine,
  type LucideIcon,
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
import { Presence } from "./Presence";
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
    // A weekly category list needs just one entry, even across midnight.
    const items = filteredRows(p.items, day, "All items", true).filter(
      (row) => !row.continuationOf || day === first,
    );
    return { day, items };
  });
}

export function ToolPicker({
  name,
  title,
  Icon,
  groupLabel = name,
  active,
  showLabel,
  compact,
  children,
}: {
  name: string;
  title: string;
  Icon: LucideIcon;
  groupLabel?: string;
  active?: boolean;
  showLabel?: boolean;
  compact?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  const close = () => {
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      className="st-tools"
      data-labeled={showLabel}
      ref={box}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const choices = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>(".st-option"),
          );
          if (!choices.length) return;
          e.preventDefault();
          const i = choices.indexOf(e.target as HTMLButtonElement);
          const next = e.key === "ArrowDown" ? i + 1 : (i < 0 ? 0 : i) - 1;
          choices[(next + choices.length) % choices.length].focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="st-trigger"
        aria-label={name}
        title={title}
        data-active={active}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon size={16} />
        {showLabel && <span>{name}</span>}
      </button>
      <Presence>
        {open && (
          <div
            className="st-menu"
            id={id}
            role="group"
            aria-label={groupLabel}
            data-compact={compact}
          >
            {children(close)}
          </div>
        )}
      </Presence>
    </div>
  );
}

export default function SplitTools({ p }: { p: PlannerProps }) {
  const split = p.split!;
  const selected = editors.find((e) => e.id === split.editor) ?? editors[0];
  return (
    <>
      <ToolPicker
        name="Categories"
        title="Browse or add categories"
        groupLabel="Weekly categories"
        active={!!split.category}
        Icon={Tags}
        showLabel
      >
        {(close) => <CategoryChoices p={p} close={close} />}
      </ToolPicker>
      <ToolPicker
        name="Editor"
        title={"Task editor · " + selected.name}
        groupLabel="Task editor"
        Icon={PencilLine}
      >
        {(close) => (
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
        )}
      </ToolPicker>
    </>
  );
}

function CategoryChoices({ p, close }: { p: PlannerProps; close: () => void }) {
  const split = p.split!;
  const [creating, setCreating] = useState(false);
  const { names } = useCategories();

  function choose(name: string) {
    split.chooseCategory(name);
    close();
  }
  if (creating)
    return (
      <NewCategory onCreate={choose} onCancel={() => setCreating(false)} />
    );

  const first = monday(p.date);
  const rows = weekRows(p).flatMap((d) => d.items);
  return (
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
      <button className="st-option st-create" onClick={() => setCreating(true)}>
        <Plus size={16} />
        New category
      </button>
    </>
  );
}
