import {
  Heart,
  Asterisk,
  Flower2,
  Sun as Rays,
  Cat,
  BookOpen,
  Clock3,
} from "lucide-react";
import Vignette from "./Vignettes";
import { getTheme, type ThemeId } from "./themes";

export default function Artwork({ theme }: { theme: ThemeId }) {
  const kind = getTheme(theme).art;
  if (kind === "none") return null;
  return (
    <div aria-hidden="true" className="illustration">
      {kind === "coast" || kind === "zen" || kind === "romance" ? (
        <Vignette kind={kind} />
      ) : kind === "cat" ? (
        <img src="/desk.png" alt="" />
      ) : kind === "press" ? (
        <div className="edition">
          The Daily <em>Desk</em>
          <small>VOL. I &nbsp; ◇ &nbsp; MARCH 2027</small>
        </div>
      ) : kind === "monogram" ? (
        <div className="monogram">
          <span>S</span>D
        </div>
      ) : kind === "city" ? (
        <svg viewBox="0 0 540 180">
          <circle fill="#ffbe98" cx="338" cy="78" r="72" />
          {Array.from({ length: 25 }, (_, i) => {
            const h = 16 + (((i * i + 6) * 7) % 88) + (i === 15 ? 46 : 0);
            return (
              <g key={i} transform={`translate(${i * 22} ${175 - h})`}>
                <rect
                  width="23"
                  height={h}
                  fill={["#665187", "#302e56", "#564170", "#483767"][i % 4]}
                />
                {i % 3 === 0 && (
                  <path d="M12 0V-20" stroke="#817cb0" strokeWidth="1.5" />
                )}
                {Array.from({ length: Math.floor(h / 10) * 2 }, (_, j) => (
                  <rect
                    x={5 + 9 * (j % 2)}
                    y={4 + Math.floor(j / 2) * 10}
                    width="4"
                    height="5"
                    fill={(i + j ** 2) % 5 > 1 ? "#292544" : "#ffbc86"}
                    key={j}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      ) : kind === "swiss" ? (
        <div className="swiss-art">01/03</div>
      ) : (
        <div className="art-icons">
          {kind === "pixel" ? (
            <>
              <Cat />
              <BookOpen />
              <Clock3 />
            </>
          ) : (
            <>
              <Asterisk />
              <Flower2 />
              <Heart />
              <Rays />
            </>
          )}
        </div>
      )}
    </div>
  );
}
