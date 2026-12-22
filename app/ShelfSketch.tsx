import { Rabbit } from "lucide-react";
import type { shelfSection } from "../lib/shelf";

export function ShelfSketch({
  section,
}: {
  section: ReturnType<typeof shelfSection>;
}) {
  if (section === "Podcasts")
    return (
      <svg
        className="sv-sketch"
        aria-hidden="true"
        viewBox="0 0 66 59"
        width="54"
        height="52"
        fill="none"
        stroke="#493c34"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="rotate(-13 32 28)">
          <path fill="#f6cf65" d="M9 36C2 0 53-5 54 34L49 34C50 3 9 8 14 35Z" />
          <path d="M11 33V25M51 31V23" />
          <path
            fill="#c9afe7"
            d="M14 31C-1 31 3 53 16 51V31Z M49 30C64 30 60 53 49 51Z"
          />
          <rect x="13" y="28" width="8" height="26" rx="4" fill="#ecdafb" />
          <rect x="42" y="28" width="8" height="26" rx="4" fill="#ecdafb" />
          <path d="M16 34V47M46 34V47" stroke="#9b74c9" />
          <path d="M11 44q-3-5 0-8M52 35q4 3 1 8" />
        </g>
        <path d="M52 13V5L62 3V11M52 8L62 6" />
        <ellipse cx="49.5" cy="14" rx="3" ry="2" fill="#ffad76" />
        <ellipse cx="59" cy="12" rx="3" ry="2" fill="#ffad76" />
        <path d="M11 15l-4-3m9-2-1-4M8 20H3" />
      </svg>
    );
  if (section === "Rabbit holes")
    return (
      <Rabbit
        className="sv-sketch"
        aria-hidden
        fill="#f5dfc5"
        stroke="#493c34"
        strokeWidth={1.05}
      />
    );
  return (
    <svg
      className="sv-sketch"
      aria-hidden
      viewBox="0 0 65 57"
      fill="none"
      stroke="#493c34"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {section === "Journal prompts" ? (
        <>
          <g transform="rotate(-10 32 32)">
            <rect x="9" y="9" width="37" height="43" rx="4" fill="#ffe9a8" />
            <path d="M16 9V52M6 18h7m-7 9h7m-7 9h7m-7 9h7M22 25h15m-15 8h15m-15 8h9" />
            <path d="M22 17q-3-7 5-3q7-4 5 3l-5 5Z" fill="#fa997e" />
          </g>
          <path d="M43 45l9-28 5 2-10 28-6 6Z" fill="#c9b2ee" />
          <path d="M49 6v5m-3-2 6-1" />
        </>
      ) : (
        <>
          <path d="M6 17q-1-4 4-4h13l5 5h25q5 0 5 5v24H6Z" fill="#efb561" />
          <path d="M14 35L10 10l26-4 4 26" fill="#d5e5cc" />
          <path d="M21 32l3-25 26 4-2 24" fill="#f6e4ff" />
          <path d="M30 14l14 2m-15 4 13 2" />
          <path
            d="M6 27q0-2 4-2h46q4 0 3 4l-3 18q0 3-4 3H13q-4 0-4-3Z"
            fill="#ffd16f"
          />
          <path
            d="M33 30l2 5 6 1-4 4 1 5-6-3-5 3 1-6-4-4 6-1Z"
            fill="#fffad7"
          />
        </>
      )}
    </svg>
  );
}
