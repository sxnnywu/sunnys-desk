import { flushSync } from "react-dom";

// Only discrete layout changes use a snapshot. Fields, drag gestures and
// sliders always update directly, even during another animation.
export function changeView(area: "page" | "planner", update: () => void) {
  if (
    !document.startViewTransition ||
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.deskTransition = area;
  const transition = document.startViewTransition(() => {
    // Only the outgoing view is a snapshot. Keep new controls in the live
    // document so a click or drag during the fade hits its actual target.
    if (active === transition) root.dataset.deskTransition = "leaving";
    flushSync(update);
  });
  // Rapid navigation cancels the previous animation, never a state update.
  active = transition;
  const clear = () => {
    if (active === transition) {
      delete root.dataset.deskTransition;
      active = undefined;
    }
  };
  void transition.finished.then(clear, clear);
}

let active: ViewTransition | undefined;
