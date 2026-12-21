import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowDown,
  CalendarDays,
  CalendarRange,
  Sunrise,
  NotebookTabs,
} from "lucide-react";
import {
  addDays,
  clockTitle,
  label,
  monday,
  NOW,
  time,
  TODAY,
} from "../lib/planner";
import type { PlannerProps } from "./Planner";
import type { Look } from "./themes";
import { Dates } from "./Timeline";

type Props = {
  p: PlannerProps;
  look: Look;
  styling: boolean;
  renderDay: (date: string, foldPast?: boolean) => ReactNode;
};

export default function TimelineContinuous({
  p,
  renderDay,
  look,
  styling,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const fromScroll = useRef<string | null>(null);
  const previous = useRef(p.date);
  const scrolling = useRef(0);
  const first = monday(p.date);
  const dates = Array.from({ length: 7 }, (_, index) => addDays(first, index));

  function stop() {
    cancelAnimationFrame(scrolling.current);
    scrolling.current = 0;
  }

  function reveal(date: string, animate = false) {
    stop();
    const node = root.current?.querySelector<HTMLElement>(
      `[data-flow-date="${date}"]`,
    );
    if (!node || !strip.current || p.preview) return;
    const offset =
      strip.current.offsetHeight +
      parseFloat(getComputedStyle(strip.current).top);
    const target = node.getBoundingClientRect().top - offset;
    if (Math.abs(target) <= 1) return;
    const motion =
      animate &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    // Jump straight to distant days rather than rushing through a whole week.
    if (!motion || Math.abs(target) > innerHeight * 1.3) {
      window.scrollBy({ top: target, behavior: "instant" });
      if (motion)
        node.animate([{ opacity: 0.35 }, { opacity: 1 }], {
          duration: 170,
          easing: "ease-out",
        });
      return;
    }
    const start = performance.now();
    const origin = window.scrollY;
    function step(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 225));
      window.scrollTo({
        top: origin + target * (1 - (1 - t) ** 3),
        behavior: "instant",
      });
      scrolling.current = t < 1 ? requestAnimationFrame(step) : 0;
    }
    scrolling.current = requestAnimationFrame(step);
  }

  // Keep the shared selection when moving between modes, including dates
  // chosen through the global date picker, without snapping on manual scroll.
  useLayoutEffect(() => {
    if (
      p.date !== fromScroll.current &&
      (p.date !== first || window.scrollY > 0)
    )
      reveal(p.date, previous.current !== p.date);
    previous.current = p.date;
    fromScroll.current = null;
  }, [p.date, first, p.filter, look, styling]);

  useEffect(() => {
    if (p.preview) return;
    let frame = 0;
    function follow() {
      // A layout transition can briefly expose another day while the style
      // panel or toolbar moves. Keep the chosen date through that snapshot.
      if (document.documentElement.dataset.deskTransition) return;
      if (scrolling.current || !strip.current || !root.current) return;
      const edge = strip.current.getBoundingClientRect().bottom + 3;
      const blocks =
        root.current.querySelectorAll<HTMLElement>("[data-flow-date]");
      let active = first;
      for (const block of blocks) {
        if (block.getBoundingClientRect().top > edge) break;
        active = block.dataset.flowDate!;
      }
      if (active !== p.date) {
        fromScroll.current = active;
        p.focusDay(active);
      }
    }
    function scroll() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scroll);
    };
  }, [first, p.date, p.focusDay, p.preview]);

  useEffect(() => {
    if (p.preview) return;
    const events = ["pointerdown", "wheel", "touchstart", "keydown"];
    for (const type of events)
      window.addEventListener(type, stop, { passive: true });
    return () => {
      stop();
      for (const type of events) window.removeEventListener(type, stop);
    };
  }, [p.preview]);

  function choose(date: string) {
    if (date === p.date) reveal(date, true);
    else p.focusDay(date);
  }

  return (
    <section className="tl tl-flow" ref={root} aria-label="Continuous timeline">
      <div className="tl-flow-strip" ref={strip}>
        <Dates p={{ ...p, focusDay: choose }} />
      </div>
      {dates.map((date, index) => {
        const Title = index === 0 ? "h1" : "h2";
        const today = date === TODAY;
        const tomorrow = date === addDays(TODAY, 1);
        return (
          <section
            key={date}
            className="tl-flow-day"
            data-flow-date={date}
            aria-label={label(date)}
          >
            <div className="tl-flow-date">
              <div className="tl-flow-relative">
                {today ? (
                  <span>
                    Today <small title={clockTitle()}>· {time(NOW)}</small>
                  </span>
                ) : tomorrow ? (
                  <span>Tomorrow</span>
                ) : (
                  <button onClick={() => choose(TODAY)} title="Back to today">
                    <CalendarDays size={15} />
                    Today
                  </button>
                )}
              </div>
              <Title>
                <button
                  title="Jump to date"
                  onClick={() => p.open("jump", { date })}
                >
                  {label(date, { weekday: "long" })},{" "}
                  <em>{label(date, { month: "long", day: "numeric" })}</em>
                </button>
              </Title>
              <div className="tl-flow-actions">
                {today && (
                  <small className="tl-flow-clock" title={clockTitle()}>
                    {time(NOW)}
                  </small>
                )}
                {!today && (
                  <button
                    className="tl-flow-today"
                    aria-label="Back to today"
                    onClick={() => choose(TODAY)}
                  >
                    <CalendarDays size={16} />
                  </button>
                )}
                <button
                  aria-label={"Routines for " + label(date)}
                  title="Daily routines"
                  onClick={() => p.open("routines", { date })}
                >
                  <Sunrise size={17} />
                </button>
                <button
                  aria-label="Quick log"
                  title="Quick log"
                  onClick={() => p.open("log")}
                >
                  <NotebookTabs size={16} />
                </button>
                <button
                  aria-label="Week"
                  title="Week"
                  onClick={() => {
                    p.focusDay(date);
                    p.tab(true);
                    window.scrollTo(0, 0);
                  }}
                >
                  <CalendarRange size={16} />
                  <span>Week</span>
                </button>
              </div>
            </div>
            {renderDay(date, today)}
          </section>
        );
      })}
      <button
        className="tl-flow-more"
        onClick={() => choose(addDays(first, 7))}
      >
        Next week ·{" "}
        {label(addDays(first, 7), { month: "long", day: "numeric" })}
        <ArrowDown size={16} />
      </button>
    </section>
  );
}
