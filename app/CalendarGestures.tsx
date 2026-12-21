import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  conflicts,
  duration,
  effectiveEnd,
  label,
  time,
  canMove,
  addDays,
  type Item,
} from "../lib/planner";
import { displayEnd } from "../lib/calendarBlocks";
import type { PlannerProps } from "./Planner";
import "./calendarGestures.css";

type Point = { x: number; y: number };
type Drag = {
  item: Item;
  resize: boolean;
  arrival: boolean;
  initial: number | null;
  offset: number;
  origin: HTMLElement | null;
};
type Target = { element: HTMLElement; item: Item };
type Preview = Point & { drag: Drag; target: Target | null };

const snap = (value: number) => Math.round(value / 15) * 15;
const firstMinute = (lane: HTMLElement) => Number(lane.dataset.firstMinute);

// The drop preview and the saved block share the same grid coordinates. Only
// an open-ended marker gets a minimum height large enough for a full label.
export function blockPosition(
  first: number,
  start: number,
  end: number,
  open: boolean,
) {
  const scale = 100 / (1440 - first);
  const top = `calc(${(start - first) * scale}% + 1px)`;
  return {
    top: open ? `min(${top}, calc(100% - 16px))` : top,
    height: `calc(${(end - start) * scale}% - 2px)`,
    minHeight: open ? 16 : 1,
  };
}

function minuteAt(lane: HTMLElement, y: number) {
  const rect = lane.getBoundingClientRect();
  const first = firstMinute(lane);
  return first + ((y - rect.top) / rect.height) * (1440 - first);
}

// Hit-test the visible surface, including sticky dates. Pointer capture keeps
// the pointer's event target constant even while crossing columns.
function destination(
  root: HTMLElement,
  drag: Drag,
  point: Point,
): Target | null {
  const { item, resize, initial, offset, origin } = drag;
  const dateFor = (day: string) => (drag.arrival ? addDays(day, -1) : day);
  const hit = document.elementFromPoint(point.x, point.y);
  if (!hit || !root.contains(hit)) return null;
  const day = hit.closest<HTMLElement>("[data-calendar-date]");
  if (!resize && day)
    return {
      element: day,
      item: { ...item, date: dateFor(day.dataset.calendarDate!) },
    };

  const lane = hit.closest<HTMLElement>("[data-calendar-lane]");
  if (!lane) return null;
  const minute = minuteAt(lane, point.y) - offset;
  // A sideways move keeps exact minutes, including an automatic end. Only
  // snap to the grid after moving vertically by at least half a step.
  if (initial !== null && Math.abs(minute - initial) < 7.5) {
    if (resize && origin) return { element: origin, item };
    return {
      element: lane,
      item: { ...item, date: dateFor(lane.dataset.calendarLane!) },
    };
  }
  if (resize && origin) {
    const end = Math.min(
      drag.arrival ? item.start! + 1439 : 1440,
      Math.max(item.start! + 15, snap(minute) + (drag.arrival ? 1440 : 0)),
    );
    return { element: origin, item: { ...item, end } };
  }
  const first = firstMinute(lane);
  const length =
    item.start === null
      ? (item.minutes ?? null)
      : item.end === null
        ? null
        : item.end - item.start;
  if (length === null) {
    const start = Math.max(first, Math.min(1425, snap(minute)));
    return {
      element: lane,
      item: { ...item, date: lane.dataset.calendarLane!, start, end: null },
    };
  }
  if (item.kind === "event") {
    const slot = Math.max(
      drag.arrival ? -length + 15 : first,
      Math.min(1425, snap(minute)),
    );
    const start = slot < 0 ? slot + 1440 : slot;
    const day = lane.dataset.calendarLane!;
    return {
      element: lane,
      item: {
        ...item,
        date: slot < 0 ? addDays(day, -1) : day,
        start,
        end: start + length,
      },
    };
  }
  if (length > 1440 - first) return null;
  const start = Math.max(first, Math.min(1440 - length, snap(minute)));
  return {
    element: lane,
    item: {
      ...item,
      date: lane.dataset.calendarLane!,
      start,
      end: start + length,
    },
  };
}

// Scroll just inside the viewport edges, without turning a date drop into a
// time drop. Read the live grid each frame so Fit and zoom use the same math.
function scrollGrid(lane: HTMLElement, point: Point) {
  const area = lane.closest<HTMLElement>(".calendar-overflow")!;
  const dates = area.querySelector(".day-heads")!.getBoundingClientRect();
  const gutter = area.querySelector(".hour-labels")!.getBoundingClientRect();
  const rect = area.getBoundingClientRect();
  const speed = (near: number, far: number) =>
    Math.round((Math.max(0, 24 - far) - Math.max(0, 24 - near)) / 3);
  const dy = speed(point.y - dates.bottom, rect.bottom - point.y);
  const dx = speed(
    point.x - Math.max(rect.left, gutter.right),
    rect.right - point.x,
  );
  if (!dy && !dx) return false;
  area.scrollBy(dx, dy);
  return true;
}

function DropPreview({ preview, items }: { preview: Preview; items: Item[] }) {
  const { x, y, drag, target } = preview;
  const item = target?.item ?? drag.item;
  const end = effectiveEnd(item, items);
  const timed = item.start !== null && end !== null;
  const overlap = target && conflicts(items, item).length > 0;
  const lane = target?.element.dataset.calendarLane ? target.element : null;
  const first = lane ? firstMinute(lane) : 0;
  const carry = lane && lane.dataset.calendarLane !== item.date ? 1440 : 0;
  const status = !target
    ? drag.resize
      ? "Release to cancel"
      : "Drop on a date or time"
    : label(item.date) +
      (item.start === null
        ? " · Anytime"
        : " · " + time(item.start) + (timed ? " – " + time(end) : ""));
  return (
    <>
      {target &&
        createPortal(
          lane ? (
            <div
              aria-hidden="true"
              data-cat={item.category}
              data-overlap={overlap || undefined}
              className={"calendar-ghost" + (timed ? "" : " calendar-point")}
              style={blockPosition(
                first,
                Math.max(first, item.start! - carry),
                Math.min(1440, (end ?? displayEnd(item, items)) - carry),
                !timed,
              )}
            >
              {item.short || item.title}
            </div>
          ) : (
            <i aria-hidden="true" className="calendar-date-target" />
          ),
          target.element,
        )}
      <div
        role="status"
        className="calendar-drag-hint"
        data-overlap={overlap || undefined}
        style={{
          left:
            "clamp(min(138px, 50vw), " + x + "px, max(100vw - 138px, 50vw))",
          top: y < 96 ? y + 22 : y - 22,
          translate: y < 96 ? "-50% 0" : "-50% -100%",
        }}
      >
        <strong>{item.title}</strong>
        {target && timed && <span> · {duration(end - item.start!)}</span>}
        {overlap && <b> · Overlap</b>}
        <div>{status}</div>
      </div>
    </>
  );
}

export default function CalendarGestures({
  area,
  p,
}: {
  area: RefObject<HTMLDivElement | null>;
  p: PlannerProps;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const planner = useEffectEvent(() => p);

  useEffect(() => {
    const grid = area.current;
    if (!grid || p.preview) return;
    const root = grid.closest<HTMLElement>(".tl-split") ?? grid;
    let cleanup: (() => void) | undefined;

    function down(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element))
        return;
      const source = e.target.closest<HTMLElement>("[data-calendar-source]");
      if (!source || !root.contains(source)) return;
      const origin = source.closest<HTMLElement>("[data-calendar-lane]");
      // Keep the list naturally scrollable on a phone. Drag from its icon.
      if (e.pointerType === "touch" && !origin && !e.target.closest(".tl-icon"))
        return;
      const item = planner().items.find(
        (i) => i.id === source.dataset.calendarSource,
      );
      if (!item || !canMove(item)) return;
      const arrival =
        !!origin &&
        (item.end ?? 0) > 1440 &&
        origin.dataset.calendarLane !== item.date;
      cleanup?.();
      const resize = !!e.target.closest(".calendar-resize");
      const initial = !origin
        ? null
        : resize
          ? arrival
            ? item.end! - 1440
            : displayEnd(item, planner().items)
          : arrival
            ? item.start! - 1440
            : item.start;
      const drag: Drag = {
        item,
        origin,
        resize,
        arrival,
        initial,
        // Keep the grabbed point under the pointer in every calendar layout.
        offset:
          origin && initial !== null
            ? minuteAt(origin, e.clientY) - initial
            : 0,
      };
      const controller = new AbortController();
      const options = { signal: controller.signal, capture: true };
      let active = false;
      let frame = 0;
      let point = { x: e.clientX, y: e.clientY };
      const cancel = () => {
        controller.abort();
        cancelAnimationFrame(frame);
        delete source.dataset.moving;
        delete root.dataset.dragging;
        if (active) setPreview(null);
        cleanup = undefined;
      };
      cleanup = cancel;
      const update = () => {
        let target = destination(root, drag, point);
        // The grid may move under a stationary pointer. Preview the same
        // post-scroll coordinates that pointerup will use.
        if (
          target?.element.dataset.calendarLane &&
          scrollGrid(target.element, point)
        )
          target = destination(root, drag, point);
        else if (
          !origin &&
          !target &&
          point.y >= 0 &&
          point.y < 60 &&
          root.getBoundingClientRect().top < 0
        )
          // On a phone or a long list the target dates can be above the fold.
          window.scrollBy(0, -10);
        setPreview({ ...point, drag, target });
      };
      // Also refresh when scrolling under a stationary pointer, including
      // wheel/trackpad input. Edge scrolling stops when the viewport stops.
      const scheduleUpdate = () => {
        if (!active) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      };
      const move = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        point = { x: event.clientX, y: event.clientY };
        if (!active) {
          if (Math.hypot(point.x - e.clientX, point.y - e.clientY) < 5) return;
          active = true;
          // Capture on a neutral ancestor so a release (even after Escape)
          // never dispatches an edit click on the button or the drop lane.
          root.setPointerCapture(event.pointerId);
          source.dataset.moving = "";
          root.dataset.dragging = resize ? "resize" : "move";
        }
        scheduleUpdate();
      };
      const finish = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        const next =
          active &&
          destination(root, drag, { x: event.clientX, y: event.clientY })?.item;
        cancel();
        if (
          next &&
          (next.start !== item.start ||
            next.end !== item.end ||
            next.date !== item.date)
        )
          planner().move(next);
      };
      window.addEventListener("pointermove", move, options);
      window.addEventListener("pointerup", finish, options);
      window.addEventListener("pointercancel", cancel, options);
      window.addEventListener("scroll", scheduleUpdate, options);
      // Ignore the previous button losing focus when pointerdown focuses
      // the drag source. Only leaving the browser should cancel the gesture.
      window.addEventListener("blur", cancel, { signal: controller.signal });
      window.addEventListener(
        "keydown",
        (event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancel();
          }
        },
        options,
      );
    }
    root.addEventListener("pointerdown", down);
    return () => {
      cleanup?.();
      root.removeEventListener("pointerdown", down);
    };
  }, [area, p.preview]);

  return (
    preview &&
    createPortal(
      <DropPreview preview={preview} items={p.items} />,
      area.current!.closest(".desk")!,
    )
  );
}
