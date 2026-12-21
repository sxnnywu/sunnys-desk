import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { Calendar, type PlannerProps } from "./Planner";
import Timeline from "./Timeline";
import { changeView } from "./motion";
import CalendarGestures from "./CalendarGestures";

const defaultRatio = 44;
const minList = 340;
const minWeek = 405;
// Drag previews only change the grid. Avoid rebuilding the week's event list.
const Week = memo(Calendar);

export default function TimelineSplit({
  p,
  ratio = defaultRatio,
  onResize,
}: {
  p: PlannerProps;
  ratio?: number;
  onResize: (percent: number) => void;
}) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  const weekId = useId();
  const container = useRef<HTMLDivElement>(null);
  const Toggle = open ? PanelRightClose : PanelRightOpen;
  const [available, setAvailable] = useState(0);
  const [preview, setPreview] = useState<number | null>(null);
  const drag = useRef<{ pointer: number; x: number; start: number } | null>(
    null,
  );

  // Clamp the rendered widths when the Style panel opens or the window shrinks.
  // Keep the saved ratio for when there's room again.
  useLayoutEffect(() => {
    const grid = container.current;
    if (!grid || !open) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(grid).columnGap);
      setAvailable(grid.clientWidth - gap);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [open]);

  const sideBySide = available >= minList + minWeek;
  const min = sideBySide ? Math.ceil((100 * minList) / available) : 0;
  const max = sideBySide ? Math.floor(100 * (1 - minWeek / available)) : 100;
  const clamp = (value: number) =>
    Math.min(max, Math.max(min, Math.round(value * 10) / 10));
  const percent = clamp(preview ?? ratio);

  function resize(e: PointerEvent<HTMLDivElement>) {
    const origin = drag.current;
    if (!origin || e.pointerId !== origin.pointer || !sideBySide) return;
    const next = clamp(
      origin.start + ((e.clientX - origin.x) * 100) / available,
    );
    if (e.type === "pointermove") {
      setPreview(next);
    } else {
      if (next !== origin.start) onResize(next);
      cancelDrag();
    }
  }
  function cancelDrag() {
    drag.current = null;
    setPreview(null);
  }

  // A long date can wrap in some typefaces. Match both weekday strips.
  useEffect(() => {
    const split = container.current;
    const title = split?.querySelector<HTMLElement>(".tl-head");
    if (!open || !split || !title) return;
    const resize = new ResizeObserver(() => {
      split.style.setProperty("--day-head", title.offsetHeight + "px");
    });
    resize.observe(title);
    return () => {
      resize.disconnect();
      split.style.removeProperty("--day-head");
    };
  }, [open]);
  return (
    <div
      ref={container}
      className="tl-split"
      data-week={open ? "open" : "closed"}
      style={
        {
          "--list": percent + "fr",
          "--week": 100 - percent + "fr",
        } as CSSProperties
      }
    >
      {!open && <CalendarGestures area={container} p={p} />}
      <Timeline
        p={p}
        id={listId}
        weekControl={
          <button
            className="tl-week-toggle"
            aria-expanded={open}
            aria-controls={weekId}
            onClick={() =>
              changeView("planner", () => setOpen((wasOpen) => !wasOpen))
            }
          >
            <Toggle size={16} />
            {open ? "Hide week" : "Show week"}
          </button>
        }
      />
      {open && (
        <div
          className="tl-divider"
          role="separator"
          tabIndex={0}
          aria-label="Resize timeline and week"
          aria-controls={listId}
          aria-orientation="vertical"
          aria-valuenow={percent}
          aria-valuetext={
            Math.round(percent) +
            "% timeline, " +
            (100 - Math.round(percent)) +
            "% week"
          }
          aria-valuemin={min}
          aria-valuemax={max}
          title="Drag or use arrow keys to resize. Double-click or press Enter to reset."
          onDoubleClick={() => onResize(defaultRatio)}
          onKeyDown={(e) => {
            const keys: Record<string, number> = {
              ArrowLeft: clamp(percent - 2),
              ArrowRight: clamp(percent + 2),
              Home: min,
              End: max,
              Enter: defaultRatio,
            };
            if (!Object.hasOwn(keys, e.key)) return;
            e.preventDefault();
            onResize(keys[e.key]);
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              pointer: e.pointerId,
              x: e.clientX,
              start: percent,
            };
          }}
          onPointerMove={resize}
          onPointerUp={resize}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={cancelDrag}
        />
      )}
      <aside
        id={weekId}
        className="tl-overview"
        aria-label="Week overview"
        hidden={!open}
      >
        {open && <Week p={p} />}
      </aside>
    </div>
  );
}
