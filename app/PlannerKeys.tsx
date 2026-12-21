import { Undo2, Redo2 } from "lucide-react";
import "./plannerKeys.css";

const actions = [
  ["New item", "N"],
  ["Save a title", "Enter"],
  ["Save from any field", "⌘ / Ctrl", "Enter"],
  ["Save & add another in Inline", "Shift", "Enter"],
  ["Cancel edit or drag", "Esc"],
  ["Jump to date", "G"],
  ["Quick log", "L"],
  ["Desk assistant", "A"],
  ["Today in Split", "T"],
  ["Previous or next day", "← / →"],
  ["Previous or next row", "↑ / ↓"],
  ["Edit focused row", "Enter"],
  ["Check off or reopen row", "X"],
  ["Replan unfinished row", "M"],
  ["Undo", "⌘ / Ctrl", "Z"],
  ["Redo", "⌘ / Ctrl", "Shift", "Z"],
  ["Show shortcuts", "?"],
];

export function ShortcutGuide({
  undo,
  redo,
  back,
  forward,
}: {
  undo: () => void;
  redo: () => void;
  back?: string;
  forward?: string;
}) {
  return (
    <div className="pk-help">
      <div className="pk-actions">
        <button className="btn" onClick={undo} disabled={!back} title={back}>
          <Undo2 size={15} />
          Undo
        </button>
        <button
          className="btn"
          onClick={redo}
          disabled={!forward}
          title={forward}
        >
          <Redo2 size={15} />
          Redo
        </button>
        <span>Up to 50 changes in this tab</span>
      </div>
      {actions.map(([action, ...keys]) => (
        <div className="pk-keys" key={action}>
          <span>{action}</span>
          {keys.map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
        </div>
      ))}
      <p className="note">
        Use the arrow keys in the Split list. While typing, Undo and Redo edit
        your text.
      </p>
    </div>
  );
}

export function focusRow(id: string) {
  requestAnimationFrame(() => {
    const button = document.querySelector<HTMLElement>(
      `.workspace .tl-split [data-row-id="${CSS.escape(id)}"]`,
    );
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest" });
  });
}

export function browseRows(
  event: KeyboardEvent,
  changeDay: (delta: number) => void,
) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const row = target.closest<HTMLElement>(".tl-split [data-row-id]");
  if (!row && target !== document.body && !target.closest(".tl-split .tl-day"))
    return;
  const key = event.key.toLowerCase();
  if (key === "arrowright" || key === "arrowleft") {
    event.preventDefault();
    changeDay(key === "arrowright" ? 1 : -1);
  } else if (key === "arrowup" || key === "arrowdown") {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".workspace .tl-split [data-row-id]",
      ),
    );
    if (!rows.length) return;
    event.preventDefault();
    const delta = key === "arrowdown" ? 1 : -1;
    const index = row
      ? rows.indexOf(row) + delta
      : delta > 0
        ? 0
        : rows.length - 1;
    const next = rows[Math.max(0, Math.min(index, rows.length - 1))];
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
  } else if (row && (key === "x" || key === "m") && !event.repeat) {
    const selector = key === "x" ? ".tl-check" : '[aria-label^="Replan "]';
    row.closest(".tl-item")?.querySelector<HTMLElement>(selector)?.click();
  }
}
