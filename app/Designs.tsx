import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Columns2,
  GalleryHorizontalEnd,
  Grid2X2,
  Heart,
  Laptop,
  Palette,
  Smartphone,
  Type,
  MoveVertical,
} from "lucide-react";
import {
  attrs,
  themes,
  layouts,
  originals,
  shades,
  isLayout,
  type Look,
  type ThemeId,
} from "./themes";

function Sample({
  phone,
  look,
  render,
}: {
  phone: boolean;
  look: Look;
  render: (look: Look) => ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const width = phone ? 390 : 1260;
  const [scale, setScale] = useState(0.28);
  useEffect(() => {
    const node = wrap.current!;
    const observer = new ResizeObserver((entries) =>
      setScale(entries[0].contentRect.width / width),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div
      ref={wrap}
      className={"sample" + (phone ? " is-phone" : "")}
      inert
      aria-hidden
    >
      <div
        style={{ transform: "scale(" + scale + ")", width }}
        key={[phone, look.theme, look.palette, look.spacing].join("-")}
        className="sample-content"
        {...attrs(look)}
      >
        {render(look)}
      </div>
    </div>
  );
}

type GalleryProps = {
  look: Look;
  apply: (look: Look, phone: boolean) => void;
  phone: boolean;
  render: (look: Look) => ReactNode;
  resolve: (theme: ThemeId) => Look;
  favorites: ThemeId[];
  star: (id: ThemeId) => void;
};
export default function Designs(props: GalleryProps) {
  const { look, apply, favorites, star, render } = props;
  const [phone, setPhone] = useState(props.phone || window.innerWidth < 781);
  const [archive, setArchive] = useState(false);
  const shown = archive
    ? originals
    : [
        ...layouts,
        { ...originals[0], detail: "The original Daybook and week" },
      ];
  const [tab, setTab] = useState("Gallery");
  const [left, right] = [...favorites, ...themes.map((t) => t.id)].filter(
    (x, i, a) => a.indexOf(x) === i,
  );
  const [picks, setPicks] = useState<ThemeId[]>([
    favorites.length ? left : look.theme,
    favorites.length
      ? right
      : look.theme !== "notebook"
        ? "notebook"
        : "timeline",
  ]);
  const [mix, setMix] = useState<Look>(look);
  const devices = (
    <div className="switch">
      {[
        ["Laptop", Laptop],
        ["Phone", Smartphone],
      ].map(([name, Icon]) => (
        <button
          key={String(name)}
          aria-pressed={phone === (name === "Phone")}
          onClick={() => setPhone(name === "Phone")}
        >
          <Icon size={16} />
          {String(name)}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="gallery-tools">
        <div className="switch">
          {["Gallery", "Compare", "Mix"].map((name, i) => {
            const Icon = [Grid2X2, Columns2, Palette][i];
            return (
              <button
                aria-pressed={tab === name}
                key={name}
                onClick={() => {
                  setTab(name);
                  if (name === "Compare" && favorites.length)
                    setPicks([left, right]);
                }}
              >
                <Icon size={16} />
                {name}
              </button>
            );
          })}
        </div>
        {devices}
      </div>
      {tab === "Gallery" && (
        <>
          <div className="gallery-info">
            <span>
              {archive
                ? "Earlier styles for the split view."
                : "Pick a layout or heart two to compare."}{" "}
              <span className="key-tip">
                {!archive && (
                  <>
                    Use <kbd>[</kbd> <kbd>]</kbd> on your desk to switch
                    layouts.
                  </>
                )}
              </span>
            </span>
            <button
              className="archive-toggle"
              onClick={() => setArchive(!archive)}
            >
              {archive ? "Back to layouts" : "Earlier styles"}
            </button>
            {favorites.length > 0 && (
              <button
                onClick={() => {
                  setTab("Compare");
                  setPicks([left, right]);
                }}
              >
                Compare {favorites.length}/2 <Columns2 size={15} />
              </button>
            )}
          </div>
          <div className={"tiles" + (phone ? " phone-tiles" : "")}>
            {shown.map((t) => (
              <div
                key={t.id}
                className={"tile" + (look.theme === t.id ? " active" : "")}
              >
                <Sample
                  render={render}
                  look={props.resolve(t.id)}
                  phone={phone}
                />
                <button
                  className="tile-target"
                  aria-label={"Use " + t.name}
                  onClick={() =>
                    apply(props.resolve(t.id), phone && window.innerWidth > 780)
                  }
                >
                  <span className="tile-title">
                    <span>
                      <b>
                        {t.name}
                        {look.theme === t.id && <Check size={14} />}
                      </b>
                      {"detail" in t && !phone && <small>{t.detail}</small>}
                    </span>
                  </span>
                </button>
                <button
                  className="ib favorite"
                  aria-pressed={favorites.includes(t.id)}
                  aria-label={"Favorite " + t.name}
                  onClick={() => star(t.id)}
                >
                  <Heart
                    size={17}
                    fill={favorites.includes(t.id) ? "currentColor" : "none"}
                  />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {tab === "Compare" && (
        <div className={"comparison" + (phone ? " on-phone" : "")}>
          {picks.map((id, index) => (
            <div key={index}>
              <div className="compare-pick">
                <select
                  aria-label={"Design " + (index + 1)}
                  value={id}
                  onChange={(event) =>
                    setPicks(
                      picks.map((t, i) =>
                        index === i ? (event.target.value as ThemeId) : t,
                      ),
                    )
                  }
                >
                  {themes.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn primary"
                  onClick={() =>
                    apply(props.resolve(id), phone && window.innerWidth > 780)
                  }
                >
                  Use this
                </button>
              </div>
              <Sample look={props.resolve(id)} phone={phone} render={render} />
            </div>
          ))}
        </div>
      )}
      {tab === "Mix" && (
        <div className="mixer">
          <div className="mix-controls">
            <label>
              <GalleryHorizontalEnd size={16} />
              Layout
              <select
                value={mix.theme}
                onChange={(e) =>
                  setMix({ ...mix, theme: e.target.value as ThemeId })
                }
              >
                {themes.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <Palette size={16} />
              Palette
              <select
                value={mix.palette || ""}
                onChange={(e) =>
                  setMix({
                    ...mix,
                    palette: (e.target.value as Look["palette"]) || undefined,
                  })
                }
              >
                <option value="">Match layout</option>
                <optgroup label="White and pastels">
                  {shades.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
                {originals.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pastels" role="group" aria-label="Pastel shades">
              {shades.map((t) => (
                <button
                  key={t.id}
                  title={t.name}
                  aria-label={t.name}
                  data-palette={t.id}
                  aria-pressed={(mix.palette || mix.theme) === t.id}
                  onClick={() => setMix({ ...mix, palette: t.id })}
                />
              ))}
            </div>
            <label>
              <Type size={16} />
              {isLayout(mix.theme) ? "Title font" : "Typography"}
              <select
                value={mix.type || ""}
                onChange={(e) =>
                  setMix({
                    ...mix,
                    type: (e.target.value as Look["type"]) || undefined,
                  })
                }
              >
                <option value="">Match layout</option>
                {Array.from(new Set(themes.map((t) => t.type))).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {isLayout(mix.theme) && (
              <label>
                <MoveVertical size={16} />
                Spacing
                <select
                  value={mix.spacing ?? "Standard"}
                  onChange={(e) =>
                    setMix({
                      ...mix,
                      spacing: e.target.value as Look["spacing"],
                    })
                  }
                >
                  <option>Compact</option>
                  <option>Standard</option>
                  <option>Airy</option>
                </select>
              </label>
            )}
            {mix.theme === "notebook" && (
              <label>
                <input
                  type="checkbox"
                  checked={mix.cover ?? true}
                  onChange={(e) => setMix({ ...mix, cover: e.target.checked })}
                />
                Meadow cover
              </label>
            )}
            <button
              className="btn primary"
              onClick={() => apply(mix, phone && window.innerWidth > 780)}
            >
              Apply design
            </button>
          </div>
          <div>
            <Sample render={render} look={mix} phone={phone} />
          </div>
        </div>
      )}
    </>
  );
}
