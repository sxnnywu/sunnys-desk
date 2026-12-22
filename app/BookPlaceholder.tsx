import type { ReactNode } from "react";

const fonts = {
  classic: '"Newsreader Variable", Georgia, serif',
  display: '"Fraunces Variable", Georgia, serif',
  bold: '"DM Sans Variable", sans-serif',
};

function flower(x: number, y: number, radius: number, color: string) {
  return (
    <g transform={`translate(${x} ${y}) scale(${radius / 40})`} fill={color}>
      {Array.from({ length: 9 }, (_, i) => (
        <ellipse
          key={i}
          cy="-21"
          rx="10"
          ry="22"
          transform={`rotate(${i * 40})`}
        />
      ))}
      <circle r="12" fill="#fbc056" />
    </g>
  );
}

function sun(y: number, color: string) {
  const points = Array.from({ length: 72 }, (_, i) => {
    const t = (i * Math.PI) / 36;
    const r = i % 2 ? 19 : i % 4 ? 50 : 60;
    return `${Math.round(r * Math.cos(t))},${Math.round(r * Math.sin(t))}`;
  });
  return (
    <g transform={`translate(95 ${y})`} fill={color}>
      <polygon points={points.join(" ")} />
      <circle r="17" fill="#ef9952" />
    </g>
  );
}

function waves(top: string, middle: string, base: string) {
  return [top, middle, base].map((color, i) => (
    <path
      key={color}
      fill={color}
      transform={`translate(0 ${i * 28})`}
      d="M0 169q30-22 60-4t60 0t60-7v105H0Z"
    />
  ));
}

const paper = "#fff1ce";
const moss = "#224a41";
const leaf = "M0 0C-6 -2 -22 -16 -5 -39C12 -24 9 -8 0 0Z";

// Static artwork is shared across shelves. The title occupies a clear band
// centered on titleY, leaving room on the left for the jacket's binding.
type Design = [
  background: string,
  ink: string,
  titleY: number,
  font: keyof typeof fonts,
  artwork: ReactNode,
];
const designs: Design[] = [
  [
    "#171f32",
    paper,
    62,
    "classic",
    <>
      <circle cx="95" cy="175" r="65" fill={paper} />
      <circle cx="120" cy="151" r="55" fill="#171f32" />
    </>,
  ],
  [
    "#282634",
    paper,
    199,
    "bold",
    <>
      <circle cx="94" cy="81" r="60" fill="#fe8358" />
      {Array.from({ length: 14 }, (_, i) => (
        <rect
          key={i}
          y={80 + i * 4.5}
          width="180"
          height={1 + i * 0.21}
          fill="#282634"
        />
      ))}
    </>,
  ],
  [
    "#f4d1bc",
    "#294537",
    128,
    "display",
    <>
      <path d="M22 3v79m142 86v84" stroke="#497156" strokeWidth="2" />
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          fill="#497156"
          d={leaf}
          transform={`translate(${i < 3 ? 22 : 164} ${(i < 3 ? 32 : 209) + (i % 3) * 23}) rotate(${i % 2 ? 55 : -40}) scale(.55)`}
        />
      ))}
      {flower(119, 23, 30, "#db5c46")}
      {flower(56, 227, 32, "#ed644e")}
    </>,
  ],
  [
    "#abc69a",
    moss,
    67,
    "display",
    <>
      <path d="M0 252 81 120 180 252Z" fill={moss} />
      <circle cx="128" cy="145" r="24" fill="#fbc056" />
    </>,
  ],
  [
    "#f8bc41",
    "#252628",
    66,
    "bold",
    <>
      <path
        d="M25 179Q94 101 162 179Q94 257 25 179"
        fill={paper}
        stroke="#252628"
        strokeWidth="3"
      />
      <circle cx="94" cy="179" r="31" fill="#173b54" />
      <circle cx="94" cy="179" r="15" fill="#252628" />
      <circle cx="104" cy="167" r="6" fill={paper} />
      {Array.from({ length: 9 }, (_, i) => (
        <path
          key={i}
          d="M94 135v-9"
          stroke="#252628"
          strokeWidth="1.7"
          transform={`rotate(${i * 12 - 48} 94 179)`}
        />
      ))}
    </>,
  ],
  ["#bfccea", "#282838", 80, "display", waves("#e47755", "#e79676", "#bf4c53")],
  [
    "#82b5bb",
    "#112f42",
    62,
    "display",
    <>
      <circle cx="98" cy="160" r="45" fill="#fbedc0" />
      {waves("#518993", "#356076", "#151c33")}
    </>,
  ],
  [
    "#d7c1ed",
    "#26213f",
    126,
    "display",
    <>
      {flower(12, 28, 36, "#69519b")}
      {flower(152, 7, 42, "#cd5856")}
      {flower(125, 239, 46, "#7851a0")}
      {flower(28, 222, 29, "#ee804e")}
    </>,
  ],
  [
    "#f4e5bf",
    "#6f3122",
    59,
    "classic",
    Array.from({ length: 9 }, (_, i) => (
      <path
        key={i}
        d={`M${19 + i * 7} 255V188a${77 - i * 7} ${77 - i * 7} 0 0 1 ${154 - i * 14} 0v67`}
        fill="none"
        stroke={i % 2 ? "#bf5e39" : "#e39149"}
        strokeWidth="4"
      />
    )),
  ],
  [
    moss,
    paper,
    184,
    "display",
    <>
      <rect
        x="16"
        y="7"
        width="157"
        height="238"
        rx="1"
        stroke="#f0ce86"
        strokeWidth="1.2"
        fill="none"
      />
      {sun(72, "#f9b450")}
      <path
        d="M36 26l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM154 113l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"
        fill="#fcde82"
      />
    </>,
  ],
  ["#ebd9a0", "#692332", 61, "bold", flower(92, 182, 58, "#e27439")],
  [
    "#cd5b42",
    paper,
    60,
    "classic",
    <>
      <path d="M32 254V177a63 63 0 0 1 126 0v77Z" fill="#e99c79" />
      <path d="M51 254V180a44 44 0 0 1 88 0v74Z" fill="#204e50" />
      <circle cx="94" cy="170" r="16" fill="#ffe6b8" />
      <path d="M51 218l33-27 16 21 24-16 15 10v48H51Z" fill="#529182" />
      <path d="M94 134v120M50 194h90" stroke="#e99c79" strokeWidth="6" />
    </>,
  ],
  ["#3d315d", "#ffddaa", 60, "display", sun(179, "#fa986f")],
  [
    "#e88eae",
    "#48233d",
    83,
    "display",
    <path
      d="M-20 250 190 138M-20 265 190 153M-20 280 190 168M-20 295 190 183M-20 310 190 198M-20 325 190 213"
      stroke="#aa2752"
      strokeWidth="7"
    />,
  ],
  [
    "#dfe9d2",
    moss,
    60,
    "classic",
    Array.from({ length: 10 }, (_, i) => (
      <path
        key={i}
        d={leaf}
        transform={`rotate(${i * 16 - 72} 91 184) translate(91 214) scale(2.4)`}
        fill={i % 2 ? "#177063" : "#63a67b"}
      />
    )),
  ],
  [
    "#355692",
    paper,
    60,
    "classic",
    <>
      <circle cx="127" cy="146" r="32" fill="#ffc95b" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={`translate(${i * 15} ${216 - ((i * 47) % 71)})`}>
          <path
            d="M0 108V0L8-19 16 0v108Z"
            fill={i % 3 ? "#253661" : "#889dc1"}
          />
          <path d="M8 7v5m0 6v5m0 6v5" stroke="#ffd897" strokeWidth="3.5" />
        </g>
      ))}
    </>,
  ],
  [
    "#a74238",
    paper,
    66,
    "classic",
    Array.from({ length: 5 }, (_, i) => (
      <path
        key={i}
        d={leaf}
        transform={`rotate(${i * 18 - 35} 90 212) translate(90 253) scale(3.3)`}
        fill={i % 2 ? "#fbc056" : "#f69357"}
      />
    )),
  ],
];

// Estimate glyph advances in em so line breaks are stable before fonts load.
function width(text: string) {
  let em = 0;
  for (const c of text) {
    if (/[fijltI.,:;’'! ]/.test(c)) em += 0.29;
    else if (/[mwMW@]|[^\p{Script=Latin}\p{Number}\p{P}]/u.test(c)) em += 0.96;
    else em += /[A-Z]/.test(c) ? 0.68 : 0.5;
  }
  return em;
}

// Fit the largest legible type in a 144 × 94 title band. Break a word
// only when it would still overflow at the smallest size.
function layout(title: string) {
  const words: string[] = [];
  for (const word of title.trim().split(/\s+/)) {
    let part = "";
    for (const c of word) {
      if (width(part + c) * 18 > 144) {
        words.push(part);
        part = "";
      }
      part += c;
    }
    words.push(part);
  }
  const longest = Math.max(...words.map(width));
  let size = Math.min(41, Math.floor(144 / longest));
  for (; ; size--) {
    const lines: string[] = [];
    for (const word of words) {
      const previous = lines.at(-1);
      if (previous && width(previous + " " + word) * size <= 144)
        lines[lines.length - 1] += " " + word;
      else lines.push(word);
    }
    if (lines.length * size <= 94) return { lines, size };
    if (size <= 18) {
      lines.length = 5;
      lines[4] = Array.from(lines[4]).slice(0, -1).join("") + "…";
      return { lines, size };
    }
  }
}

export function BookPlaceholder({ title }: { title: string }) {
  let hash = 0;
  for (const char of title)
    hash = Math.imul(hash ^ char.codePointAt(0)!, 53) >>> 0;
  const [background, ink, y, font, art] = designs[hash % designs.length];
  const bold = font === "bold";
  const { size, lines } = layout(bold ? title.toUpperCase() : title);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="100%"
      height="100%"
      viewBox="0 0 180 252"
      style={{ display: "block" }}
    >
      <rect width="180" height="252" fill={background} />
      {art}
      <g
        textAnchor="middle"
        fill={ink}
        fontFamily={fonts[font]}
        fontSize={size}
        fontWeight={bold ? 850 : 550}
        letterSpacing={-size * 0.035}
      >
        {lines.map((line, i) => (
          <text
            key={i}
            x="95"
            y={y + (i - (lines.length - 1) / 2 + 0.33) * size}
            lengthAdjust="spacingAndGlyphs"
            textLength={Math.min(144, width(line) * size)}
          >
            {line}
          </text>
        ))}
      </g>
    </svg>
  );
}
