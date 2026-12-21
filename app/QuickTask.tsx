import { useId, useRef } from "react";
import { duration, label, time } from "../lib/planner";
import type { QuickPatch } from "../lib/quickTask";
import "./quickTask.css";

type Props = {
  title: string;
  setTitle: (title: string) => void;
  patch: QuickPatch | null;
  keep: () => void;
  fresh: boolean;
};

function preview(patch: QuickPatch) {
  return [
    patch.date &&
      label(patch.date, { month: "short", day: "numeric", year: "numeric" }),
    patch.start !== undefined &&
      (patch.end === undefined
        ? time(patch.start) + " · Auto end"
        : [time(patch.start), time(patch.end)].join(" – ") +
          (patch.end > 1440 ? " (+1 day) · Fixed event" : "")),
    patch.minutes && duration(patch.minutes) + " flexible",
    patch.category && "#" + patch.category,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default function QuickTask({
  title,
  setTitle,
  patch,
  keep,
  fresh,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();

  return (
    <div className="qt">
      <label>
        Title
        <input
          ref={input}
          type="text"
          autoFocus
          required
          autoComplete="off"
          aria-describedby={hint}
          placeholder={fresh ? "What’s on your mind?" : "Name this item"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.repeat) e.preventDefault();
          }}
        />
      </label>
      <div className="qt-guide">
        <span id={hint} role="status">
          {patch ? (
            preview(patch)
          ) : (
            <>
              Try <b>17:30</b>, <b>17:30-18:00</b> or <b>~20m</b> · <b>#Work</b>{" "}
              · <b>@+1d</b>
            </>
          )}
        </span>
        {patch && (
          <button
            type="button"
            onClick={() => {
              keep();
              input.current?.focus();
            }}
          >
            Keep as typed
          </button>
        )}
      </div>
    </div>
  );
}
