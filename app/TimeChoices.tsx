import { useLayoutEffect, useRef, useState } from "react";
import { NOW, time, duration } from "../lib/planner";
import { clockText } from "../lib/picker";

export default function TimeChoices({
  value,
  after,
  today,
  choose,
}: {
  value: string;
  after?: number | null;
  today: boolean;
  choose: (value: string) => void;
}) {
  const [hour, minute] = value.split(":").map(Number);
  const current = value ? hour * 60 + minute : null;
  const suggested =
    after == null
      ? today
        ? NOW
        : 9 * 60
      : after >= 1425
        ? 0
        : Math.min(after + 30, 1439);
  const initial = current ?? suggested;
  const [half, setHalf] = useState(initial >= 720 ? 1 : 0);
  const grid = useRef<HTMLDivElement>(null);
  const first = half * 720;
  const target = initial >= first && initial < first + 720 ? initial : first;
  const active = Math.floor(target / 15) * 15;

  useLayoutEffect(() => {
    const group = grid.current!;
    const option = group.querySelector<HTMLElement>('[tabindex="0"]');
    if (!option) return;
    // The parent promotes the picker to the top layer after the children
    // mount. Wait for its visible size before centering the selected row.
    const observer = new ResizeObserver(() => {
      const step = option.offsetHeight + 2;
      group.scrollTop =
        Math.max(
          0,
          Math.floor((active % 720) / 60) -
            Math.floor(group.clientHeight / (2 * step)),
        ) * step;
    });
    observer.observe(group);
    return () => observer.disconnect();
  }, [active]);

  return (
    <>
      <div className="pf-hours">
        {["AM", "PM"].map((period, i) => (
          <button
            type="button"
            key={period}
            aria-pressed={half === i}
            onClick={() => setHalf(i)}
          >
            {period}
          </button>
        ))}
        {today && after == null && (
          <button
            type="button"
            className="pf-now"
            onClick={() => choose(clockText(NOW))}
          >
            Now · {time(NOW)}
          </button>
        )}
      </div>
      {after != null && (
        <div className="pf-offsets">
          {[15, 30, 45, 60].map((n) => (
            <button
              type="button"
              key={n}
              disabled={after + n > 1440}
              onClick={() => choose(clockText(after + n))}
            >
              +{duration(n)}
            </button>
          ))}
        </div>
      )}
      <div
        ref={grid}
        className="pf-times"
        role="group"
        aria-label="Quarter hours"
      >
        {Array.from({ length: 48 }, (_, i) => {
          const t = first + i * 15;
          const end = after != null && t === 0 ? 1440 : t;
          const valid = after == null || end > after;
          return (
            <button
              type="button"
              key={t}
              aria-label={time(t)}
              aria-pressed={current === t}
              tabIndex={active === t ? 0 : -1}
              disabled={!valid}
              title={valid && after != null ? duration(end - after) : undefined}
              onClick={() => choose(clockText(t))}
              onKeyDown={(e) => {
                const step = (
                  {
                    ArrowDown: 4,
                    ArrowUp: -4,
                    ArrowRight: 1,
                    ArrowLeft: -1,
                  } as Record<string, number>
                )[e.key];
                if (!step) return;
                e.preventDefault();
                e.stopPropagation();
                (
                  grid.current?.children[i + step] as
                    HTMLButtonElement | undefined
                )?.focus();
              }}
            >
              {time(t).slice(0, -3)}
            </button>
          );
        })}
      </div>
    </>
  );
}
