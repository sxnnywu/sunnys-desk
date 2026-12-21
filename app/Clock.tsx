"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import {
  clockAt,
  DEFAULT_TIME_ZONE,
  DEMO_CLOCK,
  untilNextMinute,
} from "../lib/clock";
import { zoneAt, type Schedule } from "../lib/schedule";
import { CLOCK_ZONE, LIVE_CLOCK, setPlannerClock } from "../lib/planner";

// A single workspace owns the clock. Publish to planner utilities and React
// together so loading, event handlers and render all see the same minute.
let snapshot = DEMO_CLOCK;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getSnapshot = () => snapshot;
const getServerSnapshot = () => DEMO_CLOCK;

export function initializeDeskClock(
  live: boolean,
  timeZone = DEFAULT_TIME_ZONE,
) {
  if (typeof window === "undefined") return DEMO_CLOCK;
  const next = live ? clockAt(new Date(), timeZone) : DEMO_CLOCK;
  if (
    next.today === snapshot.today &&
    next.now === snapshot.now &&
    LIVE_CLOCK === live &&
    CLOCK_ZONE === timeZone
  )
    return snapshot;

  setPlannerClock(next, live, timeZone);
  snapshot = next;
  listeners.forEach((notify) => notify());
  return snapshot;
}

export function useDeskClock(
  live: boolean,
  timeZone = DEFAULT_TIME_ZONE,
  schedule?: Schedule,
) {
  const clock = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useLayoutEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      initializeDeskClock(
        live,
        schedule ? zoneAt(schedule, new Date()) : timeZone,
      );
      if (live && !document.hidden)
        timer = window.setTimeout(refresh, untilNextMinute(Date.now()));
    }
    refresh();
    if (!live) return;
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [live, timeZone, schedule]);
  return clock;
}
