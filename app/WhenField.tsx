"use client";

import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { CalendarDays, Clock3, Keyboard, X } from "lucide-react";
import { label, time, NOW, TODAY } from "../lib/planner";
import { clockText, typedDate, typedTime } from "../lib/picker";
import DateChoices from "./DateChoices";
import TimeChoices from "./TimeChoices";
import "./whenField.css";

type Props = {
  kind: "date" | "time";
  title: string;
  value: string;
  change: (value: string) => void;
  anchor?: string;
  min?: string;
  max?: string;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  autoFocus?: boolean;
  after?: number | null;
  allowOvernight?: boolean;
  clear?: string;
};

// Put choices in the top layer so they stay inside the active dialog's
// focus boundary and can extend beyond a narrow or scrolling timeline.
function usePosition(
  input: React.RefObject<HTMLInputElement | null>,
  panel: React.RefObject<HTMLDivElement | null>,
  open: boolean,
  close: () => void,
) {
  useLayoutEffect(() => {
    const field = input.current;
    const popup = panel.current;
    if (!open || !field || !popup) return;
    popup.showPopover?.();
    const viewport = window.visualViewport;
    function place() {
      const box = field!.getBoundingClientRect();
      const w = viewport?.width ?? innerWidth;
      const h = viewport?.height ?? innerHeight;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const el = popup!;
      const compact = w < 560;
      const below = y + h - box.bottom - 14;
      const above = box.top - y - 14;
      // On short screens, try beside the field before shrinking the grid.
      // Keep the value visible so it can still be typed or corrected.
      el.style.maxHeight = Math.max(0, h - (compact ? 24 : 16)) + "px";
      let left = box.left;
      let top = box.bottom + 6;
      if (compact) {
        left = x + (w - el.offsetWidth) / 2;
        top = y + h - el.offsetHeight - 10;
      } else if (below < el.offsetHeight) {
        const right = x + w - box.right - 14;
        const before = box.left - x - 14;
        if (above >= el.offsetHeight) {
          top = box.top - el.offsetHeight - 6;
        } else if (Math.max(right, before) >= el.offsetWidth) {
          left =
            right >= before ? box.right + 6 : box.left - el.offsetWidth - 6;
          top = box.top + (box.height - el.offsetHeight) / 2;
        } else {
          el.style.maxHeight = Math.max(above, below) + "px";
          if (above > below) top = box.top - el.offsetHeight - 6;
        }
      }
      el.style.top =
        Math.max(y + 8, Math.min(top, y + h - el.offsetHeight - 8)) + "px";
      el.style.left =
        Math.max(x + 8, Math.min(left, x + w - el.offsetWidth - 8)) + "px";
    }
    function outside(e: Event) {
      if (e.target === field || popup!.contains(e.target as Node)) return;
      close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
      field!.focus({ preventScroll: true });
      field!.select();
    }
    function scroll(e: Event) {
      if (e.target instanceof Node && popup!.contains(e.target)) return;
      place();
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(popup);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    document.addEventListener("scroll", scroll, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      document.removeEventListener("scroll", scroll, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, close, input, panel]);
}

export default function WhenField({
  kind,
  title,
  value,
  change,
  anchor,
  min = "1900-01-01",
  max = "2100-12-31",
  required,
  hint,
  placeholder,
  autoFocus,
  after,
  allowOvernight,
  clear,
}: Props) {
  const isDate = kind === "date";
  const Icon = isDate ? CalendarDays : Clock3;
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [touch, setTouch] = useState(
    () =>
      !!autoFocus &&
      typeof window !== "undefined" &&
      window.matchMedia("(pointer:coarse)").matches,
  );
  const close = useCallback(() => setOpen(false), []);
  const parse = (text: string) =>
    isDate ? typedDate(text, TODAY) : typedTime(text, after !== undefined);
  const parsed = draft === undefined ? value : parse(draft);
  const invalid =
    parsed === null || (isDate && !!parsed && (parsed < min || parsed > max));
  const example = isDate
    ? max <= TODAY
      ? "Try yesterday or 3/14"
      : "Try tomorrow, Fri or 3/14"
    : "Try 930, 2:15p or 17:30";
  const message = invalid
    ? parsed === null
      ? example
      : "Choose a date from " + min + " to " + max
    : "";
  const display = !value
    ? ""
    : isDate
      ? label(
          value,
          value.slice(0, 4) === TODAY.slice(0, 4)
            ? undefined
            : { month: "short", day: "numeric", year: "numeric" },
        )
      : time(Number(value.slice(0, 2)) * 60 + Number(value.slice(3)));
  const host = input.current?.closest("dialog, .desk, .app-root");
  usePosition(input, panel, open && !!host, close);
  useLayoutEffect(() => {
    input.current?.setCustomValidity(message);
  }, [message]);
  useLayoutEffect(() => {
    if (autoFocus) {
      input.current?.select();
      setOpen(true);
    }
  }, [autoFocus]);

  function choose(next: string) {
    setDraft(undefined);
    change(next);
    close();
    if (!touch && document.activeElement?.matches("button:focus-visible")) {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    } else input.current?.blur();
  }

  function commit() {
    if (draft === undefined || parsed === null || invalid) return;
    if (parsed !== value) change(parsed);
    setDraft(undefined);
  }

  return (
    <span
      className={"pf-field pf-" + kind}
      data-invalid={invalid || undefined}
      data-touch={touch || undefined}
    >
      <input
        ref={input}
        type="text"
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? id + "-error" : hint}
        required={required}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        inputMode={touch ? "none" : "text"}
        value={draft ?? value}
        placeholder={placeholder ?? (isDate ? "Pick a date" : "Anytime")}
        onPointerDown={(e) => {
          const mobile = e.pointerType === "touch";
          e.currentTarget.inputMode = mobile ? "none" : "text";
          setTouch(mobile);
        }}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => {
          if (!open) {
            e.currentTarget.select();
            setOpen(true);
          }
        }}
        onChange={(e) => {
          const raw = e.target.value;
          const next = parse(raw);
          setDraft(raw);
          // Preserve incomplete input locally. Only complete values enter
          // the live conflict, repeat and automatic-end calculations.
          if (
            next !== null &&
            (isDate || next === raw || /[ap]m?$/i.test(raw))
          ) {
            change(next);
          } else if (next === null && !e.currentTarget.form) {
            change("");
          }
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && draft !== undefined) {
            e.preventDefault();
            e.stopPropagation();
            setDraft(undefined);
          }
          if (e.key === "Tab") {
            commit();
            close();
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
            requestAnimationFrame(() =>
              panel.current
                ?.querySelector<HTMLButtonElement>(
                  '[tabindex="0"]:not(:disabled)',
                )
                ?.focus(),
            );
          }
          if (e.key === "Enter") {
            if (invalid) {
              e.preventDefault();
              e.currentTarget.reportValidity();
              return;
            }
            if (open && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
            // A parent editor may synchronously submit on Ctrl/Shift+Enter.
            flushSync(commit);
          }
        }}
      />
      <span className="pf-face" aria-hidden>
        <Icon size={15} />
        <span>
          {display || placeholder || (isDate ? "Pick a date" : "Anytime")}
        </span>
      </span>
      {invalid && (
        <span id={id + "-error"} className="pf-error">
          {message}
        </span>
      )}
      {open &&
        host &&
        createPortal(
          <div
            id={id}
            ref={panel}
            className="pf-pop"
            popover="manual"
            role="dialog"
            aria-label={"Choose " + title.toLowerCase()}
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                const rect = e.currentTarget.getBoundingClientRect();
                if (
                  e.clientY < rect.top ||
                  e.clientY > rect.bottom ||
                  e.clientX < rect.left ||
                  e.clientX > rect.right
                )
                  close();
              }
            }}
          >
            <div className="pf-heading">
              <strong>{title}</strong>
              <span>{display}</span>
              <button type="button" aria-label="Close picker" onClick={close}>
                <X size={16} />
              </button>
            </div>
            {isDate ? (
              <DateChoices
                key={value}
                value={value}
                anchor={anchor || undefined}
                min={min || "1900-01-01"}
                max={max}
                choose={choose}
              />
            ) : (
              <TimeChoices
                key={value}
                value={value}
                after={after}
                allowOvernight={allowOvernight}
                today={anchor === TODAY}
                choose={choose}
              />
            )}
            <div className="pf-foot">
              {touch ? (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    setTouch(false);
                    const el = input.current!;
                    el.inputMode = "text";
                    el.blur();
                    el.focus();
                    el.select();
                  }}
                >
                  <Keyboard size={16} /> Type {kind}
                </button>
              ) : (
                <span>{example}</span>
              )}
              {!isDate && anchor === TODAY && after === undefined && (
                <button
                  type="button"
                  title={time(NOW)}
                  onClick={() => choose(clockText(NOW))}
                >
                  Now
                </button>
              )}
              {clear && (
                <button type="button" onClick={() => choose("")}>
                  {clear}
                </button>
              )}
            </div>
          </div>,
          host,
        )}
    </span>
  );
}

export function JumpDate({
  date,
  go,
}: {
  date: string;
  go: (value: string) => void;
}) {
  const [text, setText] = useState(date);
  const next = typedDate(text, TODAY);
  const valid =
    next && next >= "1900-01-01" && next <= "2100-12-31" ? next : "";
  return (
    <form
      className="goto"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) go(valid);
      }}
    >
      <DateChoices
        key={valid || date}
        value={valid}
        anchor={date}
        min="1900-01-01"
        max="2100-12-31"
        choose={go}
      />
      <div className="pf-jump">
        <input
          aria-label="Date"
          value={text}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tomorrow, Fri or 3/14"
          autoComplete="off"
        />
        <button className="btn primary" disabled={!valid}>
          Go to date
        </button>
      </div>
    </form>
  );
}
