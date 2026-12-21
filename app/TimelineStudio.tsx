import {
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  type CSSProperties,
} from "react";
import {
  ArrowLeft,
  Columns2,
  List,
  GalleryVerticalEnd,
  Paintbrush,
  X,
  RotateCcw,
  Check,
  Undo2,
} from "lucide-react";
import Timeline, { TimelineDay } from "./Timeline";
import TimelineContinuous from "./TimelineContinuous";
import TimelineSplit from "./TimelineSplit";
import SplitTools, { ToolPicker } from "./SplitTools";
import { shades, type Look, type TimelineMode } from "./themes";
import { Calendar, type PlannerProps } from "./Planner";
import { changeView } from "./motion";

export type TimelineOptions = {
  look: Look;
  applyLook: (look: Look) => void;
  styling: boolean;
  setStyling: (open: boolean) => void;
};
const modes = [
  { id: "daily", name: "Daily", Icon: List },
  { id: "continuous", name: "Continuous", Icon: GalleryVerticalEnd },
  { id: "split", name: "Split", Icon: Columns2 },
] as const;

export default function TimelineStudio({
  p,
}: {
  p: PlannerProps & TimelineOptions;
}) {
  const { look, styling, setStyling, applyLook } = p;
  const mode = look.mode ?? "daily";
  const view = modes.find((option) => option.id === mode) ?? modes[0];
  const week = p.weekTab || p.expanded;
  const styleToggle = useRef<HTMLButtonElement>(null);
  const close = () => {
    changeView("planner", () => setStyling(false));
    styleToggle.current?.focus({ preventScroll: true });
  };
  const select = (next: TimelineMode) => {
    if (next === mode) return;
    changeView("planner", () => {
      p.onSelect("");
      applyLook({ ...look, mode: next });
      window.scrollTo({ top: 0 });
    });
  };
  return (
    <div
      className={"ts-studio" + (styling ? " ts-editing" : "")}
      data-mode={week ? "week" : mode}
      data-fit-calendar={look.fitCalendar || undefined}
      style={
        {
          "--calendar-text":
            (look.calendarText ?? original.calendarText) + "px",
          "--hour-height": (look.hourHeight ?? original.hourHeight) + "px",
        } as CSSProperties
      }
    >
      <div className="ts-bar">
        <div className="ts-bar-inner">
          {week ? (
            <button className="btn small" onClick={() => p.tab(false)}>
              <ArrowLeft size={15} /> Back to Timeline
            </button>
          ) : (
            <>
              {p.split && <SplitTools p={p} />}
              <ToolPicker
                name="Timeline view"
                title={"Timeline view · " + view.name}
                Icon={view.Icon}
                compact
              >
                {(dismiss) => (
                  <>
                    <h3>Timeline view</h3>
                    {modes.map(({ id, name, Icon }) => (
                      <button
                        key={id}
                        className="st-option"
                        aria-pressed={mode === id}
                        onClick={() => {
                          dismiss();
                          select(id);
                        }}
                      >
                        <Icon size={16} />
                        <span>{name}</span>
                        {id === mode && <Check size={15} />}
                      </button>
                    ))}
                  </>
                )}
              </ToolPicker>
            </>
          )}
          <button
            className="st-trigger"
            ref={styleToggle}
            aria-label="Style"
            title="Timeline style"
            aria-expanded={styling}
            onClick={() => changeView("planner", () => setStyling(!styling))}
          >
            <Paintbrush size={16} />
          </button>
        </div>
      </div>
      {styling && (
        <StylePanel
          look={look}
          applyLook={applyLook}
          close={close}
          showCalendar={week || mode === "split"}
        />
      )}
      <div className="timeline-canvas" data-mode={mode}>
        {week ? (
          <div className="new-week">
            <Calendar p={p} />
          </div>
        ) : mode === "split" ? (
          <TimelineSplit
            p={p}
            ratio={look.splitRatio}
            onResize={(splitRatio) => applyLook({ ...look, splitRatio })}
          />
        ) : mode === "continuous" ? (
          <TimelineContinuous
            p={p}
            look={look}
            styling={styling}
            renderDay={(date, foldPast) => (
              <TimelineDay p={{ ...p, date }} key={date} foldPast={foldPast} />
            )}
          />
        ) : (
          <Timeline p={p} />
        )}
      </div>
    </div>
  );
}

const titleFonts = [
  { id: "Newsreader", label: "Newsreader" },
  { id: "Sans", label: "DM Sans" },
  { id: "Playfair", label: "Playfair" },
  { id: "Fraunces", label: "Fraunces" },
  { id: "Bricolage", label: "Bricolage" },
  { id: "Caveat", label: "Caveat" },
] as const;
const baseLook = {
  type: "Newsreader",
  body: "DM Sans",
  palette: "timeline",
  colorStrength: "Pastel",
  spacing: "Standard",
} as const;
const original = {
  ...baseLook,
  calendarText: 10,
  hourHeight: 56,
  fitCalendar: false,
} as const;
const minHour = 32;
const maxHour = 96;
// Keep the calendar's text size and hour height independent of look presets.
const samples = [
  { name: "Original", ...baseLook },
  { name: "Sunny", ...baseLook, palette: "blush", spacing: "Airy" },
  {
    name: "Petal",
    ...baseLook,
    type: "Playfair",
    palette: "blush",
    spacing: "Airy",
  },
  {
    name: "Paper",
    ...baseLook,
    type: "Sans",
    palette: "board",
    body: "System",
    spacing: "Compact",
    colorStrength: "Light",
  },
  {
    name: "Honey",
    ...baseLook,
    type: "Fraunces",
    palette: "butter",
    colorStrength: "Rich",
  },
] as const;
const sections = ["Looks", "Type", "Color", "Spacing"] as const;
type Settings = Required<Pick<Look, keyof typeof original>>;
function settings(look: Look): Settings {
  return {
    type: look.type ?? original.type,
    body: look.body ?? original.body,
    palette: look.palette ?? original.palette,
    colorStrength: look.colorStrength ?? original.colorStrength,
    spacing: look.spacing ?? original.spacing,
    calendarText: look.calendarText ?? original.calendarText,
    hourHeight: look.hourHeight ?? original.hourHeight,
    fitCalendar: look.fitCalendar ?? original.fitCalendar,
  };
}
function same(a: Partial<Settings>, b: Settings) {
  return (Object.keys(a) as (keyof Settings)[]).every((k) => a[k] === b[k]);
}
function Choices<T extends string | number>({
  values,
  selected,
  onChoose,
  title,
}: {
  values: readonly T[];
  selected: T;
  onChoose: (choice: T) => void;
  title: string;
}) {
  return (
    <div className="ts-setting">
      <span>{title}</span>
      <div role="group" aria-label={title} className="ts-buttons">
        {values.map((value) => (
          <button
            key={value}
            onClick={() => onChoose(value)}
            aria-pressed={selected === value}
          >
            {typeof value === "number" ? value + " px" : value}
          </button>
        ))}
      </div>
    </div>
  );
}
function StylePanel({
  look,
  applyLook,
  close,
  showCalendar,
}: Pick<TimelineOptions, "look" | "applyLook"> & {
  close: () => void;
  showCalendar: boolean;
}) {
  const chosen = settings(look);
  const start = useRef(chosen);
  const panel = useRef<HTMLElement>(null);
  // In a narrow window the controls sit above the sticky date strip.
  useLayoutEffect(() => {
    const node = panel.current;
    const studio = node?.parentElement;
    if (!node || !studio) return;
    const update = () =>
      studio.style.setProperty("--ts-panel-height", node.offsetHeight + "px");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      observer.disconnect();
      studio.style.removeProperty("--ts-panel-height");
    };
  }, []);
  const [section, setSection] = useState<(typeof sections)[number]>("Looks");
  function edit(changes: Partial<Settings>) {
    // Commit the preset before another control (like hour height) can edit it.
    applyLook({ ...look, ...changes });
    if (
      ("type" in changes || "body" in changes || "spacing" in changes) &&
      matchMedia("(prefers-reduced-motion: no-preference)").matches
    )
      panel.current?.nextElementSibling?.animate(
        { opacity: [0.6, 1] },
        { duration: 160, easing: "ease-out" },
      );
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        close();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [close]);
  const color = shades.find((c) => c.id === chosen.palette);
  return (
    <aside ref={panel} className="ts-panel" aria-label="Timeline style">
      <div className="ts-panel-title">
        <h2>Timeline style</h2>
        <button
          className="ts-mobile-revert"
          disabled={same(chosen, start.current)}
          aria-label="Revert style"
          title="Revert style"
          onClick={() => edit(start.current)}
        >
          <Undo2 size={15} />
        </button>
        <button
          className="ts-reset"
          aria-label="Reset style"
          onClick={() => edit(original)}
        >
          <RotateCcw size={13} />
          Reset
        </button>
        <button
          className="ts-close"
          aria-label="Close style panel"
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      <div className="ts-sections" role="group" aria-label="Style settings">
        {sections.map((name) => (
          <button
            key={name}
            aria-pressed={name === section}
            onClick={() => setSection(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="ts-settings">
        <section data-visible={section === "Looks"}>
          <div className="ts-setting">
            <span>Try a look</span>
            <div className="ts-presets">
              {samples.map(({ name, ...sample }) => (
                <button
                  key={name}
                  onClick={() => edit(sample)}
                  aria-pressed={same(sample, chosen)}
                  aria-label={name}
                >
                  <b data-type={sample.type} data-palette={sample.palette}>
                    Aa
                  </b>
                  {name}
                </button>
              ))}
            </div>
          </div>
        </section>
        <section data-visible={section === "Type"}>
          <div className="ts-setting">
            <span>Title font</span>
            <div className="ts-fonts" role="group" aria-label="Title font">
              {titleFonts.map(({ id, label }) => (
                <button
                  key={id}
                  data-type={id}
                  onClick={() => edit({ type: id })}
                  aria-pressed={chosen.type === id}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Choices
            title="Body font"
            selected={chosen.body}
            onChoose={(body) => edit({ body })}
            values={["DM Sans", "System", "Bricolage"] as const}
          />
          {showCalendar && (
            <Choices
              title="Calendar text"
              selected={chosen.calendarText}
              onChoose={(calendarText) => edit({ calendarText })}
              values={[10, 11, 12] as const}
            />
          )}
        </section>
        <section data-visible={section === "Color"}>
          <div className="ts-setting">
            <span>
              Accent <small>{color?.name ?? "Custom"}</small>
            </span>
            <div className="ts-shades" role="group" aria-label="Accent">
              {shades.map(({ id, name }) => (
                <button
                  data-palette={id}
                  key={id}
                  title={name}
                  aria-label={name}
                  aria-pressed={chosen.palette === id}
                  onClick={() => edit({ palette: id })}
                >
                  {chosen.palette === id && <Check size={15} />}
                </button>
              ))}
            </div>
          </div>
          <Choices
            title="Category colors"
            selected={chosen.colorStrength}
            onChoose={(colorStrength) => edit({ colorStrength })}
            values={["Light", "Pastel", "Rich"] as const}
          />
        </section>
        <section data-visible={section === "Spacing"}>
          {showCalendar && (
            <div className="ts-setting ts-hours">
              <span>
                Hour height
                <small>
                  {chosen.fitCalendar ? "Auto" : chosen.hourHeight + " px"}
                </small>
              </span>
              <div>
                <input
                  aria-label="Hour height"
                  aria-valuetext={
                    chosen.fitCalendar
                      ? "Automatic"
                      : chosen.hourHeight + " pixels per hour"
                  }
                  type="range"
                  min={minHour}
                  max={maxHour}
                  step={2}
                  value={chosen.hourHeight}
                  style={
                    {
                      "--fill":
                        (100 * (chosen.hourHeight - minHour)) /
                          (maxHour - minHour) +
                        "%",
                    } as CSSProperties
                  }
                  onChange={(e) =>
                    edit({
                      hourHeight: e.currentTarget.valueAsNumber,
                      fitCalendar: false,
                    })
                  }
                />
                <button
                  aria-pressed={chosen.fitCalendar}
                  title="Fit the day into the available space"
                  onClick={() => edit({ fitCalendar: !chosen.fitCalendar })}
                >
                  Fit
                </button>
              </div>
            </div>
          )}
          <Choices
            title="Row spacing"
            selected={chosen.spacing}
            onChoose={(spacing) => edit({ spacing })}
            values={["Compact", "Standard", "Airy"] as const}
          />
        </section>
      </div>
      <div className="ts-panel-footer">
        <button
          onClick={() => edit(start.current)}
          disabled={same(chosen, start.current)}
        >
          <Undo2 size={14} />
          Revert
        </button>
        <button onClick={close}>Done</button>
      </div>
    </aside>
  );
}
