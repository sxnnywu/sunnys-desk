import { illustrations, type CreateInput } from "../lib/shelf";

type Illustrated = Pick<CreateInput, "title" | "tags" | "illustration">;
type Drawing = (typeof illustrations)[number];

// Use local, reusable drawings, including for questions saved through MCP.
// Title hints come before broader topic matches. There is no image API call.
const subjects: [RegExp, Drawing][] = [
  [/\b(caf[eé]s?|coffee|restaurants?|baker(y|ies)|home)(?!\p{L})/iu, "Café"],
  [/\b(dreams?|lunar|stars?|moons?|space|night sky)\b/i, "Moon"],
  [/\b(music|song\w*|sounds?|audio|melod\w*|guitar\w*)\b/i, "Music"],
  [/\b(streets?|neighbou?rhoods?|cities|city|architecture|urban)\b/i, "Street"],
  [/\b(friends?\w*|mail|letters?|relatio\w*|love|postcards?)\b/i, "Letters"],
  [
    /\b(plants?|trees?|nature|garden\w*|flowers?|forests?|roots?|ecolog\w*)\b/i,
    "Seedling",
  ],
  [/\b(rest|sleep\w*|bedtime|lamps?|insomnia|routines?)\b/i, "Lamp"],
  [/\b((re)?read\w*|novels?|librar\w*|books?|literature)\b/i, "Books"],
  [/\b(typograph\w*|design\w*|fonts?|alphabets?|typefaces?)\b/i, "Type"],
  [
    /\b(earth|world|maps?|geograph\w*|countries|country|empires?|civili[sz]ations?|migration|borders?|global\w*)\b/i,
    "Globe",
  ],
  [
    /\b(ideas?|inven\w*|innovation|logic|reasoning|insights?|first principles|free will|meaning)\b/i,
    "Lightbulb",
  ],
  [
    /\b(ethics?|ethical|moral\w*|justice|fairness|equality|inequality|laws?|trade[- ]?offs?|balance|opportunity cost)\b/i,
    "Scales",
  ],
  [
    /\b(atoms?|energy|physics|chemistry|quantum|molecules?|particles?|gravity|ai|algorithms?|comput\w*|robots?|dna)\b/i,
    "Atom",
  ],
  [
    /\b(markets?|prices?|inflation|money|interest rates?|banks?|invest\w*|profits?|stocks?|finance|companies|startups?|supply|demand)\b/i,
    "Chart",
  ],
  [
    /\b(brains?|neuro\w*|mind|cogniti\w*|memor\w*|emotions?|bias\w*|habits?|motivation|attention|perception|behaviou?r\w*)\b/i,
    "Brain",
  ],
];

// For a broad topic, vary the drawing by title so it stays put on reorder.
const themes: [RegExp, Drawing[]][] = [
  [
    /\b(scien\w*|tech\w*|engineering)\b/i,
    ["Atom", "Lightbulb", "Magnifier", "Moon"],
  ],
  [/\bphilosoph\w*\b/i, ["Lightbulb", "Books", "Scales", "Brain"]],
  [
    /\b(business|strateg\w*|entrepreneur\w*)\b/i,
    ["Chart", "Lightbulb", "Street", "Scales"],
  ],
  [
    /\b(histor\w*|societ\w*|sociology|politic\w*)\b/i,
    ["Globe", "Street", "Books", "Scales"],
  ],
  [
    /\b(psych\w*|self[- ]development|self[- ]improvement)\b/i,
    ["Brain", "Seedling", "Lightbulb", "Books"],
  ],
  [
    /\b(mental models?|decision[- ]making|systems thinking)\b/i,
    ["Lightbulb", "Scales", "Brain", "Magnifier"],
  ],
  [/\beconom\w*\b/i, ["Chart", "Scales", "Globe", "Street"]],
  [/^creativity$/i, ["Music"]],
  [/^culture$/i, ["Café"]],
  [/^personal growth$/i, ["Books"]],
];

export function rabbitIndex(item: Illustrated): number {
  if (item.illustration) return illustrations.indexOf(item.illustration);
  for (const text of [item.title, ...(item.tags ?? [])]) {
    const subject = subjects.find(([rule]) => rule.test(text));
    if (subject) return illustrations.indexOf(subject[1]);
    const choices = themes.find(([rule]) => rule.test(text))?.[1];
    if (!choices) continue;
    let hash = 0;
    if (text !== item.title) {
      for (const char of item.title)
        hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }
    return illustrations.indexOf(choices[hash % choices.length]);
  }
  return illustrations.indexOf("Magnifier");
}

export function RabbitArt({ item }: { item: Illustrated }) {
  return (
    <svg
      viewBox="0 0 140 110"
      fill="none"
      stroke="#493a2e"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {art[illustrations[rabbitIndex(item)]]}
    </svg>
  );
}

const art = {
  Café: (
    <>
      <path d="M10 98q52-2 120 0" />
      <path fill="#fee6b7" d="M24 95l-1-70 54-1 3 72Z" />
      <path fill="#526e62" d="M31 96l-1-48 17-1 2 49zm24-42h17l1 21H55z" />
      <path
        fill="#b4d0cf"
        d="M34 53h9l1 18H34zM58 57h11l.5 15H58z"
        strokeWidth="1.3"
      />
      <path d="M36 64l5-6m19 11 7-8" stroke="#fff8db" strokeWidth="1.8" />
      <path d="M56 81h17m-30 0v1" />
      <path
        fill="#f7f0d6"
        d="M24 23L77 22 86 40 Q81 51 75 41 Q70 51 64 41 Q59 51 53 41 Q48 51 42 41 Q36 51 31 41 Q24 51 20 41 Q15 50 10 41Z"
      />
      <path
        fill="#e97857"
        d="M24 23l8-.1L20 41q-5 9-10 0ZM40 23l8-.3L42 41q-6 10-11 0ZM55 22.5l7-.2L64 41q-5 10-11 0ZM70 22l7-.2L86 40q-5 11-11 1Z"
        strokeWidth="1.4"
      />
      <path d="M24 18l52-1" strokeWidth="3" />
      <path d="M99 74l-.5 20m-7 1 7-3 7 3M115 96l2-14 6-17m-6 17h-8l1 13m-28 0-5-14m12 1-1 13M79 83h11" />
      <path d="M84 71l29-1v5l-29 1z" fill="#e9a465" />
      <path d="M95 69q-4-1-4-7l11-.4q0 6-4 7z" fill="#fff6df" />
      <path d="M103 62q7 1 0 5M95 57q-3-3 0-6m4 6q4-3 1-6" strokeWidth="1.5" />
      <circle cx="104" cy="26" r="10" fill="#ffcc59" />
      <path d="M105 8v4m0 28v4M86 26h4m28 0h4M91 13l3 3m20 20 3 3m-25 0 3-3m19-20 3-3" />
    </>
  ),
  Moon: (
    <>
      <path
        d="M79 12C45 3 18 27 20 55c2 31 39 51 67 34q18-11 19-32C85 79 44 50 79 12Z"
        fill="#ffce5e"
      />
      <path d="M31 43Q26 20 61 16" stroke="#fff0a6" strokeWidth="4" />
      <path d="M44 45q5 9 13 0m-10 4-2 3m7-2-1 3m3 7q5 5 10-1" />
      <ellipse cx="40" cy="58" rx="6" ry="3.5" fill="#f69a76" stroke="none" />
      <path
        d="M53 93q-13-4-10-14t17-7q4-14 20-11t15 15q10-9 19-1t2 16q-3 6-15 5z"
        fill="#fffdf0"
      />
      <path d="M50 81q2 9 13 8t23 1" stroke="#b7d4df" strokeWidth="3.7" />
      <path
        d="M100 12l4 11 11 1-9 7 3 11-10-6-9 6 3-11-8-7 11-1Z"
        fill="#ffe09a"
      />
      <path
        d="M13 59q0 8 6 10-6 2-6 9-1-7-7-9 6-2 7-10Zm108-18q0 10 7 12-7 1-7 10-2-8-8-10 7-2 8-12ZM23 10q1 7 6 8-5 2-6 7-1-5-6-7 5-1 6-8Z"
        fill="#ffdc74"
        strokeWidth="1.6"
      />
      <path d="M22 93v-8m-4 4h8m57-42v7m-4-4h8" strokeWidth="1.8" />
    </>
  ),
  Music: (
    <>
      <path
        d="M25 60C16-8 113-11 106 60L100 58C105 0 24 1 31 60Z"
        fill="#b3a3df"
      />
      <path
        d="M65 29q-13-11-23 0Q23 30 24 48q-11 10 0 25 2 11 15 11 12 17 26 5 15 12 26-5 11-1 13-13 9-11-1-23 1-15-15-19-11-11-23 0Z"
        fill="#ffb7bc"
      />
      <path
        d="M65 29q1 24-1 46 0 10 1 14M40 29q10-1 12 8m-3-3q-11 1-10 13m0-5q-6-2-7 2m45 2q-5-10 7-15m-6 6q11-1 13 7M52 92q-7-8 0-12m-3 6q-6 0-8-7m44 12q5-9-5-13m7 5q4 0 5-6M64 48q-6 0-8-6m8 33q8-1 10-8"
        stroke="#a2525c"
        strokeWidth="1.8"
      />
      <path d="M50 60v3m29-3v3m-20 5q5 8 12 0" strokeWidth="2.5" />
      <path d="M44 70h7m28 0h7" stroke="#ed7e83" strokeWidth="4" />
      <path
        d="M30 49q-19-3-16 16t18 14L30 49ZM99 49q19-3 16 16T97 79Z"
        fill="#ffcc5c"
      />
      <rect
        x="27"
        y="48"
        width="9"
        height="34"
        rx="4"
        transform="rotate(-6 31 65)"
        fill="#cdb5ed"
      />
      <rect
        x="93"
        y="48"
        width="9"
        height="34"
        rx="4"
        transform="rotate(6 97 65)"
        fill="#cdb5ed"
      />
      <path d="M111 34V18l17-5v16m-17-6 17-5" />
      <ellipse cx="107" cy="35" rx="5" ry="4" fill="#b5dfbe" />
      <ellipse cx="124" cy="30" rx="5" ry="4" fill="#b5dfbe" />
      <path d="M17 20v13m-6-7h12m97 55v14m-7-7h14" strokeWidth="2" />
    </>
  ),
  Street: (
    <>
      <path d="M17 96l2-77 59-2 1 79Z" fill="#f8c59f" />
      <path d="M28 19l.1-9h12v8m16 .1V5.5m-6 3h13" fill="#f8c59f" />
      <path d="M15 22v-6l67-2-.1 6z" fill="#d37e5b" />
      <path
        d="M26 49V29l17-.5V49Zm26 0V29l17-.5V49ZM26 84l1-23 17 1v22Zm27 0V62l16 .3V84Z"
        fill="#ffedaa"
      />
      <path
        d="M34 29v20m26-20v20M27 38l16-.5M52 38l17-.5M26 71h18m9 1 16-.5M35 62v21m26-21v21"
        strokeWidth="1.5"
      />
      <path d="M74 97l.5-64 39 1 1 63Z" fill="#bdd2c3" />
      <path d="M77 30h40l.1 6-47-.3v-6Z" fill="#69927c" />
      <path d="M83 61V44l22-.5V61Z" fill="#c1e1e4" />
      <path d="M94 44v17M83 51l22-.3" strokeWidth="1.5" />
      <path d="M85 97V77q8-12 17 0v20Z" fill="#a75d48" />
      <path d="M98 84v1m-87 13q50-1 115 0M24 50h20m6 0 21-.5M24 85h22m5 0h19m11-23 26-.3" />
      <path
        d="M82 62l3 7h18l3-7ZM52 85l3 7h12l3-7ZM24 50l3 6h15l2-6Z"
        fill="#d97952"
      />
      <path
        d="M30 50q-8-6-4-10 5 0 7 7-1-12 5-11 4 5-1 11 1-6 7-5 0 7-5 8Zm59 12q-10-2-8-10 6 1 8 7-1-14 6-11 3 6-1 11 5-9 11-5 1 4-5 8Zm-32 23q-8-7-3-11 5 0 6 8-1-12 5-11 3 6-1 10 3-5 7-3 1 5-6 7Z"
        fill="#7eb782"
        strokeWidth="1.6"
      />
      <path
        d="M109 7q1 9 8 10-7 1-8 10-2-9-8-10 7-1 8-10Z"
        fill="#ffcb54"
        strokeWidth="1.5"
      />
    </>
  ),
  Letters: (
    <>
      <g transform="rotate(10 66 50)">
        <rect x="30" y="18" width="86" height="66" rx="3" fill="#c4b5ed" />
        <rect x="21" y="14" width="87" height="66" fill="#fffbe8" rx="3" />
        <path
          d="M33 28q7-8 7-1t9-1q7 3 10-2 3 6 11 2M32 36q8-4 13 0t12-3q4 5 17 1m-40 9h55"
          strokeWidth="1.8"
        />
        <path d="M85 22h14v14H85z" fill="#ffc961" strokeDasharray="2 2" />
      </g>
      <g transform="rotate(-9 60 65)">
        <rect x="20" y="38" width="94" height="59" rx="4" fill="#ffdbb3" />
        <path d="M21 94l35-28q11-9 19-2l38 30" fill="#fff1cd" />
        <path d="M21 39l40 33q6 5 11 0l41-33Z" fill="#fff5d5" />
        <path d="M21 42v51q0 4 4 4h84q5 0 5-5V42" />
        <path
          d="M56 62q5-6 11-3t9 5q6 5 2 11 0 7-7 7-4 5-9 1-9 1-8-7-6-5 0-10z"
          fill="#e5716e"
          strokeWidth="1.7"
        />
        <path
          d="M66 77q-13-9-6-12 4-2 6 3 3-6 7-3 5 4-7 12Z"
          fill="#fff0d5"
          strokeWidth="1.5"
        />
      </g>
      <path
        d="M12 16q0 8 6 10-6 2-6 9-1-7-7-9 6-2 7-10Zm113 34q1 8 7 10-7 2-7 9-2-7-8-9 7-2 8-10Z"
        fill="#ffd373"
        strokeWidth="1.6"
      />
      <path d="M120 12v11m-6-5h12" strokeWidth="1.9" />
    </>
  ),
  Seedling: (
    <>
      <path d="M39 58l9 40q18 4 44 0l9-40Z" fill="#e98f65" />
      <path d="M44 67l50-.5" stroke="#b36445" strokeWidth="4" />
      <path
        d="M55 52q-11-13-32-15 2 21 27 20m18-18Q36 38 34 8q34 0 34 31Zm9 8q10-19 41-15-11 23-41 15ZM74 35Q73 10 99 7 94 30 74 35Z"
        fill="#9bc67b"
      />
      <path d="M70 60q-4-20 10-36m-11 19Q48 25 47 21m24 35q7-12 33-18M34 45q14 3 27 12" />
      <path d="M37 55q32-4 66 0l-2 9q-32-3-63 0Z" fill="#ffb184" />
      <path
        d="M70 64q-3 12 2 18t-1 14m-1-30q-7 9-17 10m8-3q1 7-6 11m17-2q-9 1-11 10m14-12q8-4 10-12m-4 7q6-3 9 2m-16 9q9-1 10 7"
        strokeWidth="1.7"
        stroke="#824e36"
      />
      <path
        d="M113 56q0 9 7 11-7 2-7 10-2-8-8-10 7-2 8-11ZM16 13q1 9 7 11-6 2-7 9-1-7-7-9 6-2 7-11Z"
        fill="#ffd373"
        strokeWidth="1.7"
      />
      <path
        d="M26 62v12m-6-6h12m81-59v12m-6-6h12M37 101l67-.4"
        strokeWidth="1.9"
      />
    </>
  ),
  Lamp: (
    <>
      <path d="M23 99h96M31 96l2-17h75l2 17" fill="#be8059" />
      <path d="M71 12l-16 35q36 6 59 1L99 12Q85 8 71 12Z" fill="#ffd881" />
      <path d="M79 15l-6 28M95 15l6 29" stroke="#ce954d" />
      <path d="M63 48v11m20-9v23m5-23v23" />
      <circle cx="63" cy="61" r="2.9" fill="#dd8256" />
      <path d="M72 79q0-9 13-9t14 9Z" fill="#b6cbaa" />
      <rect x="25" y="67" width="39" height="11" rx="4" fill="#d8c2ef" />
      <path d="M58 69q-3 3 0 7H32v-7Z" fill="#fff8dd" />
      <path d="M25 28q0 17 15 17C25 56 10 39 25 28Z" fill="#ffcc63" />
      <path d="M43 14v10m-5-5h10m72 41v10m-5-5h10" />
    </>
  ),
  Books: (
    <>
      <path d="M15 99q42 2 114-1" />
      <path d="M27 80h84q9 8 0 17H27q-15-9 0-17Z" fill="#88b788" />
      <path d="M109 84H31q-6 4 0 9h78q-4-4 0-9" fill="#fff9df" />
      <path d="M40 62h82q-6 10 0 18H40q-14-9 0-18Z" fill="#ea9975" />
      <path d="M116 66H40q-5 5 0 10h76" fill="#fff3db" />
      <path d="M87 69v18l5-3 6 3V69Z" fill="#9f76ba" />
      <g transform="rotate(-8 76 57)">
        <rect x="17" y="41" width="91" height="17" rx="7" fill="#c0b3e6" />
        <path d="M25 45h71q-5 5 0 9H25" fill="#fff8e9" />
      </g>
      <path
        d="M65 14Q52 2 48 14q-3 6 16 19Q89 14 77 9q-6-3-12 5Z"
        fill="#ed8b88"
      />
      <path d="M25 21v12m-6-6h12m80-11v9m-5-4h10m5 18h8m-4-4v8" />
    </>
  ),
  Type: (
    <>
      <g transform="rotate(-11 59 57)">
        <rect x="17" y="23" width="62" height="71" rx="6" fill="#f4ba5e" />
        <rect x="14" y="19" width="62" height="71" rx="6" fill="#ffe194" />
        <path
          d="M27 73l16-37h6l16 37h-9l-4-10H37l-4 10Zm13-17h10l-5-13Z"
          fill="#774457"
        />
      </g>
      <g transform="rotate(9 91 66)">
        <rect x="64" y="33" width="56" height="64" rx="6" fill="#6ea897" />
        <rect x="61" y="30" width="56" height="64" rx="6" fill="#a5d0b9" />
        <path
          d="M75 55q15-11 26 2v21h-6l-1-4c-12 12-33-5-16-11l16-3q-1-7-15 0ZM94 65q-23 2-10 8 6 1 10-8Z"
          fill="#fffaf1"
        />
      </g>
      <path d="M100 9v12m-6-6h12m17 4v8m-4-4h8M12 89v9m-5-5h10" />
    </>
  ),
  Magnifier: (
    <>
      <g transform="rotate(-4 75 52)">
        <path d="M77 70l10-11 32 28q6 7 0 12t-13 0Z" fill="#e89b77" />
        <circle cx="60" cy="45" r="34" fill="#a58dc6" />
        <circle cx="60" cy="45" r="27" fill="#d8eff4" />
        <path d="M40 43q3-14 17-17" stroke="#fff" strokeWidth="5" />
        <path
          d="M60 31q1 13 11 14-10 2-11 14-2-12-11-14 10-2 11-14Z"
          fill="#ffce56"
        />
      </g>
      <path d="M24 74v13m-6-6h12m76-64v13m-6-6h12m6 13v8m-4-4h8" />
    </>
  ),
  Globe: (
    <>
      <path d="M24 100q42-2 93 0" />
      <path d="M66 78h8l2 15H64Z" fill="#ffcc67" />
      <path d="M45 99q1-9 13-9h23q12 0 14 9Z" fill="#d58b61" />
      <g transform="rotate(23 70 45)">
        <path d="M70 5a40 40 0 0 0 0 80v-4a36 36 0 0 1 0-72Z" fill="#ffca60" />
        <path d="M70 4v83" />
        <circle cx="70" cy="45" r="32" fill="#a7dbe8" />
        <path
          d="M40 34q5-14 21-19l5 7-11 5 2 7-6 1-3 8-7-3Zm3 13 11-1 10 8-1 6-8 4-1 8q-10-6-13-16Zm43-29q11 6 14 16l-9 2-2 9-8-8-9 1-4-4 6-6 6 1Zm-13 23 11 1 4 9 5 1-8 7-5 9-6-2-2-11-8-2-1-6Z"
          fill="#99c67f"
          strokeWidth="1.6"
        />
        <path
          d="M40 45q29 12 61 0M59 18l-3 3m27 48 5-6"
          stroke="#fff9dd"
          strokeWidth="1.6"
        />
      </g>
      <path
        d="M106 52q1 11 9 12-8 2-9 12-1-10-9-12 8-2 9-12ZM22 42q0 7 6 8-6 2-6 8-1-6-6-8 5-1 6-8Z"
        fill="#ffcf5c"
        strokeWidth="1.6"
      />
      <path d="M113 16v11m-6-6h12M32 73v10m-5-5h10" />
    </>
  ),
  Lightbulb: (
    <>
      <g transform="rotate(9 70 55)">
        <path
          d="M56 77C56 65 39 62 39 42c0-39 61-40 62-1 1 21-18 26-18 36Z"
          fill="#ffda68"
        />
        <path d="M47 39q1-14 16-18" stroke="#fff6bd" strokeWidth="5" />
        <path
          d="M66 78l-5-26q-10-1-8-7 4-6 8 7 8-1 9-10 1 9 10 10 3-12 8-7 3 7-8 7l-6 26"
          strokeWidth="1.8"
        />
        <path d="M63 92q6 13 14 0" fill="#9476ae" />
        <path d="M55 76q14-2 29-1l-2 15q-1 4-12 4t-13-4Z" fill="#c9b5e7" />
        <path d="M55 82l29-2m-28 9 27-2" />
      </g>
      <path
        d="M26 35l-11-4m13 21-14 2m29-32-9-10m68 9 7-10m8 28 10-4m-12 22 12 3"
        strokeWidth="2.6"
      />
      <path
        d="M34 64q0 11 9 13-9 2-9 12-2-10-10-12 8-2 10-13Zm67 8q0 9 7 10-7 1-7 10-1-9-7-10 6-1 7-10Z"
        fill="#f59a73"
        strokeWidth="1.7"
      />
    </>
  ),
  Scales: (
    <>
      <path d="M34 100q38-2 72 0" />
      <path d="M66 25h8l1 63H65Z" fill="#c5adde" />
      <path d="M50 95q1-11 19-11t21 11Z" fill="#95c8ac" />
      <path d="M44 99v-6l52-1v7Z" fill="#74aa91" />
      <path
        d="M28 35l-14 33h29L28 35m82-11L95 57h30l-15-33Z"
        strokeWidth="1.7"
      />
      <path
        d="M10 67q16 2 36 0-3 14-18 14T10 67Zm82-11q19 1 36 0-3 14-18 14T92 56Z"
        fill="#ffce66"
      />
      <path
        d="M17 72q4 6 12 5m70-16q4 5 11 5"
        stroke="#fff0b5"
        strokeWidth="2.5"
      />
      <path d="M27 31l84-11q5 0 3 5L28 37q-5-3-1-6Z" fill="#ec9a67" />
      <circle cx="70" cy="28" r="7" fill="#ffdc82" />
      <path
        d="M70 21q-13-10-6-13 4-2 6 3 3-6 7-3 4 4-7 13Z"
        fill="#ed8783"
        strokeWidth="1.6"
      />
      <path d="M29 10v10m-5-5h10m72 63v12m-6-6h12M84 44v8m-4-4h8" />
    </>
  ),
  Atom: (
    <>
      <path
        d="M36 46C53 18 98 13 105 45s-18 45-46 39Q23 75 36 46Z"
        fill="#fff7d3"
        stroke="none"
      />
      <g transform="rotate(-10 70 55)">
        <ellipse cx="70" cy="55" rx="55" ry="19" />
        <ellipse cx="70" cy="55" rx="55" ry="19" transform="rotate(60 70 55)" />
        <ellipse
          cx="70"
          cy="55"
          rx="55"
          ry="19"
          transform="rotate(-60 70 55)"
        />
        <circle cx="21" cy="46" r="6.5" fill="#ad94d3" />
        <circle cx="97" cy="11" r="6" fill="#ffce5e" />
        <circle cx="100" cy="99" r="6" fill="#76c0b1" />
      </g>
      <circle cx="70" cy="55" r="13" fill="#f59875" />
      <path d="M63 53q1-5 6-6" stroke="#ffecb8" strokeWidth="3" />
      <path
        d="M24 14q0 8 7 9-7 2-7 10-1-8-7-10 6-1 7-9Zm43 65q0 7 6 8-6 2-6 8-1-6-6-8 5-1 6-8Z"
        fill="#ffcd60"
        strokeWidth="1.6"
      />
      <path d="M111 11v11m-5-5h10m4 55v11m-5-5h10M15 88v9m-4-4h8" />
    </>
  ),
  Chart: (
    <>
      <g transform="rotate(-5 67 54)">
        <rect x="19" y="19" width="95" height="73" rx="5" fill="#ad9bd7" />
        <rect x="15" y="15" width="95" height="73" rx="5" fill="#fff8df" />
        <path
          d="M27 26h71M27 39h71M27 52h71M27 65h71M37 26v51m17-51v51m17-51v51m17-51v51"
          stroke="#e3d6bc"
          strokeWidth="1.2"
        />
        <path
          d="M32 77V60h10v17Zm17 0V49h10v28Zm17 0V55h10v22Zm17 0V41h10v36Z"
          fill="#88c4a3"
          strokeWidth="1.7"
        />
        <path d="M26 26v51h72" />
        <path
          d="M32 51l21-15 15 6 26-19m-10 .5 10-.5-.5 10"
          stroke="#d2694f"
          strokeWidth="3"
        />
      </g>
      <circle cx="103" cy="79" r="22" fill="#eba255" />
      <circle cx="100" cy="78" r="21" fill="#ffcf69" />
      <circle cx="100" cy="78" r="16" fill="#ffe499" strokeWidth="1.5" />
      <path
        d="M101 68l2 7 7 2-6 4v7l-5-4-7 2 2-7-4-5h7Z"
        fill="#efa958"
        strokeWidth="1.6"
      />
      <path d="M121 25v13m-6-6h12M38 8v5m-3-2h6M10 81v10m-5-5h10" />
    </>
  ),
  Brain: (
    <>
      <path
        d="M62 30q-9-10-21-2-13-1-17 15-12 6-8 22-4 14 12 19 6 14 20 11 10 7 15-2 13 9 22-2 16 0 19-14 13-12 2-26 2-12-11-15-7-16-21-11-6-1-12 5Z"
        fill="#ffb8b7"
      />
      <path
        d="M62 30q4 8 0 18m1 45q-3-8 1-13M41 28q-4 6 2 12m-2-2q5-1 9 5M24 43q10-3 11 7m-19 15q3-6 10-5m2 24q0-10 9-10m11 21q-3-8 3-11m23-59q7 4 3 12m18-1q-13-1-15 10m26 5q-8-2-10 4m8 22q-6 1-9-6m-10 20q-8-2-8-10"
        stroke="#b25c67"
        strokeWidth="1.8"
      />
      <path d="M46 56v4m33-4v4m-23 6q6 8 13-1" strokeWidth="2.8" />
      <path d="M37 66h8m35-1h8" stroke="#ed8386" strokeWidth="4" />
      <path
        d="M94 25q-7-12 6-13 5-12 16-3 13-2 12 10 7 11-8 14-7 8-16-1-8 2-10-7Z"
        fill="#fff9e9"
      />
      <circle cx="110" cy="42" r="3" fill="#fff9e9" />
      <path
        d="M111 11q1 8 7 9-6 1-7 8-1-7-7-8 6-1 7-9Z"
        fill="#ffcb55"
        strokeWidth="1.5"
      />
      <path d="M22 12v12m-6-6h12m38-9v8m-4-4h8m54 55v12m-6-6h12" />
    </>
  ),
};
