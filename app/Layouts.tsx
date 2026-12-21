import { ArrowLeft } from "lucide-react";
import Planner, { Calendar, type PlannerProps } from "./Planner";
import Weekboard from "./Weekboard";
import TimelineStudio, { type TimelineOptions } from "./TimelineStudio";
import Focus from "./Focus";
import CalendarLayout from "./CalendarLayout";
import Notebook, { type PageStyle } from "./Notebook";
import { isLayout, getTheme } from "./themes";

export default function Layouts(
  p: PlannerProps &
    TimelineOptions & {
      notebook: PageStyle;
      configure: (s: PageStyle) => void;
    },
) {
  if (!isLayout(p.theme)) return <Planner {...p} />;
  if (p.theme === "timeline") return <TimelineStudio p={p} />;
  if (p.weekTab || p.expanded)
    return (
      <div className="new-week">
        <button className="btn small" onClick={() => p.tab(false)}>
          <ArrowLeft size={15} />
          Back to {getTheme(p.theme).name}
        </button>
        <Calendar p={p} />
      </div>
    );
  if (p.theme === "notebook")
    return <Notebook p={p} style={p.notebook} configure={p.configure} />;
  if (p.theme === "calendar") return <CalendarLayout p={p} />;
  if (p.theme === "board") return <Weekboard p={p} />;
  if (p.theme === "focus") return <Focus p={p} />;
  return <Planner {...p} />;
}
