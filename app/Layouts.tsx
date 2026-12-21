import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import Planner, { Calendar, type PlannerProps } from "./Planner";
import TimelineStudio, { type TimelineOptions } from "./TimelineStudio";
import type { PageStyle } from "./Notebook";
import { isLayout, getTheme } from "./themes";
import { SectionLoading } from "./ui";

const Weekboard = dynamic(() => import("./Weekboard"), {
  loading: SectionLoading,
});
const Focus = dynamic(() => import("./Focus"), { loading: SectionLoading });
const CalendarLayout = dynamic(() => import("./CalendarLayout"), {
  loading: SectionLoading,
});
const Notebook = dynamic(() => import("./Notebook"), {
  loading: SectionLoading,
});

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
