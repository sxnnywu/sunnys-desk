import type { Reading } from "../lib/shelf";

const colors = [
  ["#294e80", "#ffbbad", "#fff2ca"],
  ["#ed744a", "#733044", "#fff4cb"],
  ["#fac7cf", "#c13957", "#591438"],
  ["#194b46", "#f8af41", "#fff2c8"],
  ["#efc354", "#d24a39", "#1c2a48"],
  ["#bcaaeb", "#65498f", "#332552"],
  ["#b0d4e8", "#265946", "#143e32"],
  ["#633455", "#f6a6ae", "#ffe6ae"],
];

const star = "M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10";

function flower(x: number, y: number, r: number, color: string) {
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + r / 42 + ")"}>
      {Array.from({ length: 10 }, (_, i) => (
        <ellipse
          key={i}
          cy="-21"
          rx="10"
          ry="24"
          fill={color}
          transform={"rotate(" + 36 * i + ")"}
        />
      ))}
      <circle r="18" fill="#ffcf53" />
    </g>
  );
}

// Short title lockup. Full, unabridged titles are always in the surrounding UI.
function lines(title: string) {
  const result = [""];
  for (const word of title.trim().split(/\s+/)) {
    const i = result.length - 1;
    if (result[i] && result[i].length + word.length > 12) result.push(word);
    else result[i] = (result[i] + " " + word).trim();
  }
  return result
    .slice(0, 3)
    .map((s, i) =>
      s.length > 13 || (i === 2 && result.length > 3)
        ? Array.from(s).slice(0, 12).join("") + "…"
        : s,
    );
}

function Show({ title, index }: { title: string; index: number }) {
  const [paper, accent, ink] = colors[index],
    style = index % 4;
  const label = lines(title);
  const size = Math.min(
    42,
    88 / label.length,
    256 / Math.max(...label.map((t) => t.length)),
  );
  const center = [55, 60, 97, 145][style];
  return (
    <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
      <rect width="200" height="200" fill={paper} />
      {style === 0 ? (
        <>
          {flower(100, 143, 42, accent)}
          <path
            d="M95 138v2m10-2v2m-11 6q6 8 12 0"
            stroke={ink === "#1c2a48" ? ink : "#382b49"}
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <path d={star} transform="translate(39 124)" fill={ink} />
          <path d={star} transform="translate(162 161) scale(1.4)" fill={ink} />
        </>
      ) : style === 1 ? (
        <>
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={i}
              d="M-22 225 Q 89 67 216 140"
              transform={"translate(" + i * 16 + " 0)"}
              fill="none"
              stroke={i % 2 ? "#ffd66f" : accent}
              strokeWidth="11"
            />
          ))}
        </>
      ) : style === 2 ? (
        <>
          {flower(12, 4, 54, accent)}
          {flower(181, 190, 55, accent)}
          {flower(39, 169, 24, "#ed8053")}
        </>
      ) : (
        <>
          {Array.from({ length: 6 }, (_, i) => (
            <ellipse
              key={i}
              cx="100"
              cy="52"
              rx="78"
              ry="22"
              transform={
                "translate(0 16) scale(1 0.67) rotate(" + i * 30 + " 100 52)"
              }
              stroke={accent}
              strokeWidth="1.8"
              fill="none"
            />
          ))}
          <circle cx="100" cy="52" r="21" fill="#ffbe5a" />
        </>
      )}
      <g
        fontFamily='"Newsreader Variable",Georgia,serif'
        fontWeight={640}
        letterSpacing={-size * 0.04}
        textAnchor="middle"
        fill={ink}
        fontSize={size}
      >
        {label.map((line, i) => (
          <text
            key={i}
            x="100"
            y={center + (i - (label.length - 1) / 2 + 0.29) * size}
          >
            {line}
          </text>
        ))}
      </g>
    </svg>
  );
}

function Resource({ item, index }: { item: Reading; index: number }) {
  const ink = ["#72354b", "#2e584b", "#44396c"][index % 3];
  const bg = ["#ffdec0", "#d6e8bd", "#e3d9fc"][index % 3];
  const text = Array.from(item.title);
  const caption =
    text.length > 21 ? text.slice(0, 20).join("") + "…" : item.title;
  return (
    <svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice">
      <rect width="400" height="225" fill={bg} />
      {item.category === "Courses" ? (
        <>
          {["#7c4c8a", "#e58965", "#deae82", "#356e65", "#fff8e2"].map(
            (color, i) => (
              <rect
                key={color}
                x="99"
                y="46"
                width="202"
                height="142"
                fill={color}
                rx="5"
                transform={"rotate(" + (i * 11 - 30) + " 200 118)"}
              />
            ),
          )}
          <g transform="rotate(14 200 118)">
            <rect x="110" y="57" width="180" height="106" fill={ink} />
            <circle cx="232" cy="94" r="24" fill="#ffd064" />
            <path fill="#a2c38c" d="M110 135l53-41 55 49 37-29 35 23v26H110Z" />
          </g>
        </>
      ) : item.category === "Videos" ? (
        <>
          <circle cx="291" cy="111" r="69" fill="#ffce6b" />
          {Array.from({ length: 10 }, (_, i) => (
            <g
              key={i}
              transform={
                "translate(" +
                (45 * i - 9) +
                " " +
                (108 + 32 * Math.sin(i * 0.84)) +
                ")"
              }
            >
              <path
                d="M0 150V0l22-22 23 22v150"
                fill={i % 2 ? ink : "#c66946"}
              />
              <path
                d="M14 12v13m17-13v13M14 36v13m17-13v13M14 60v13m17-13v13M14 84v13m17-13v13"
                stroke="#ffdc99"
                strokeWidth="8"
              />
            </g>
          ))}
          <text
            x="200"
            y="52"
            fontFamily='"Newsreader Variable",Georgia,serif'
            fontWeight="620"
            fontSize={Math.min(40, 526 / caption.length)}
            fill={ink}
            textAnchor="middle"
          >
            {caption}
          </text>
        </>
      ) : item.category === "Articles" ? (
        <>
          <circle cx="317" cy="72" r="46" fill="#ffae63" />
          <path d="M0 164Q74 53 197 100T400 157V225H0Z" fill={ink} />
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              d="M0 136q58-43 162 9T400 148"
              transform={"translate(0 " + i * 13 + ")"}
              stroke={bg}
              fill="none"
              strokeWidth="2"
            />
          ))}
          <text
            x="21"
            y="59"
            fontFamily='"Newsreader Variable",Georgia,serif'
            fontWeight="620"
            fontSize={Math.min(40, 359 / caption.length)}
            fill={ink}
          >
            {caption}
          </text>
        </>
      ) : (
        <>
          {index % 2
            ? ["#644590", "#a4bd9b", "#fbd65f", "#feab6b", "#ba4a6a"].map(
                (color, i) => (
                  <g
                    key={color}
                    transform={"rotate(" + (i * 18 - 36) + " 195 188)"}
                  >
                    <rect
                      x="158"
                      y="22"
                      width="74"
                      height="180"
                      fill={color}
                      rx="8"
                      stroke="#fff9df"
                      strokeWidth="3"
                    />
                    <circle cx="195" cy="180" r="8" fill="#fff5de" />
                  </g>
                ),
              )
            : flower(200, 110, 84, ink)}
          <path d={star} transform="translate(68 65) scale(2)" fill={ink} />
          <path d={star} transform="translate(335 144) scale(2.5)" fill={ink} />
          <path d={star} transform="translate(311 52)" fill={ink} />
        </>
      )}
    </svg>
  );
}

export function MediaIllustration({ item }: { item: Reading }) {
  let hash = 0;
  for (const c of item.title)
    hash = Math.imul(hash ^ c.codePointAt(0)!, 53) >>> 0;
  const index = (hash > 32767 ? hash >>> 15 : hash) % colors.length;
  return item.category === "Podcasts" ? (
    <Show title={item.title} index={index} />
  ) : (
    <Resource item={item} index={index} />
  );
}
