import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  className: string;
  as?: "section" | "div";
  watch: readonly unknown[];
  selector?: string;
  resize?: boolean;
  disabled?: boolean;
};

type Snapshot = { bounds: DOMRect; rows: Map<Element, DOMRect> };
const timing = { duration: 185, easing: "cubic-bezier(.2,.75,.25,1)" };

// Capture keyed rows just before React moves them, including any motion still
// in progress. Only structural changes need measurements, never typing or drag.
export class RowMotion extends Component<Props> {
  private root!: HTMLElement;
  private playing: Animation[] = [];
  private attach = (node: HTMLElement | null) => {
    if (node) this.root = node;
  };

  private measure(): Snapshot | null {
    const bounds = this.root.getBoundingClientRect();
    if (bounds.bottom < 0 || bounds.top > innerHeight) return null;
    const rows = new Map<Element, DOMRect>();
    if (this.props.selector) {
      for (const row of this.root.querySelectorAll(this.props.selector)) {
        const rect = row.getBoundingClientRect();
        if (rect.bottom >= 0 && rect.top <= innerHeight) rows.set(row, rect);
      }
    }
    return { bounds, rows };
  }

  getSnapshotBeforeUpdate(prev: Props) {
    if (
      this.props.disabled ||
      this.props.watch.every((value, i) => Object.is(value, prev.watch[i])) ||
      !matchMedia("(prefers-reduced-motion: no-preference)").matches
    )
      return null;
    return this.measure();
  }

  componentDidUpdate(_: Props, _state: unknown, before: Snapshot | null) {
    if (!before) return;
    this.playing.forEach((animation) => animation.cancel());
    this.playing = [];
    const after = this.measure();
    if (!after) return;
    const { bounds, rows } = after;
    if (
      this.props.resize &&
      Math.abs(before.bounds.height - bounds.height) >= 1
    ) {
      this.playing.push(
        this.root.animate(
          {
            height: [before.bounds.height + "px", bounds.height + "px"],
            overflow: ["clip", "clip"],
          },
          timing,
        ),
      );
    }
    for (const [row, rect] of rows) {
      const old = before.rows.get(row);
      const dx = old
        ? old.left - before.bounds.left - (rect.left - bounds.left)
        : 0;
      const dy = old
        ? old.top - before.bounds.top - (rect.top - bounds.top)
        : 0;
      if (old && Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      // Long jumps in the sort order use a short local fade.
      const fade = !old || Math.abs(dy) > 110 || Math.abs(dx) > 400;
      const start = fade
        ? "0 " + (Math.sign(dy) || 1) * 6 + "px"
        : dx + "px " + dy + "px";
      this.playing.push(
        row.animate(
          {
            translate: [start, "0 0"],
            opacity: [fade ? 0 : 1, 1],
          },
          timing,
        ),
      );
    }
  }

  render() {
    const { as: Tag = "div", className, children } = this.props;
    return (
      <Tag ref={this.attach} className={className}>
        {children}
      </Tag>
    );
  }
}
