"use client";
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import { ScheduleSettings, ZonePicker } from "./ScheduleSettings";
import {
  canonicalItems,
  defaultSchedule,
  sourceItem,
  projectItem,
  moveItem,
  reviseSchedule,
  validSchedule,
  zoneAt,
  type Schedule,
} from "../lib/schedule";
import { JumpDate } from "./WhenField";
import {
  occurrences,
  occurrenceById,
  nestedGroups,
  summarize,
} from "../lib/flexible";
import {
  blockProblem,
  prepareRoutine,
  updateRoutineBlock,
} from "../lib/routineChanges";
import {
  CalendarDays,
  BookOpen,
  ChartNoAxesColumn,
  NotebookTabs,
  Settings2,
  Palette,
  Plus,
  Check,
  Smartphone,
  Laptop,
  History,
  Undo2,
  Redo2,
  Repeat2,
  Keyboard,
  Sparkles,
  Sun as SunIcon,
  Clock,
  ChevronRight,
  RotateCcw,
  Menu,
  X,
  Brush,
  Monitor,
  CalendarClock,
  Plug,
  Inbox,
} from "lucide-react";
import {
  canMove,
  seed,
  categories as standardCategories,
  TODAY,
  NOW,
  addDays,
  label,
  duration,
  monday,
  time,
  conflicts,
  continuesOvernight,
  dayItems,
  type Item,
} from "../lib/planner";
import {
  applyBoundary,
  existingBoundaries,
  type Boundary,
} from "../lib/boundaries";
import {
  afterRemoval,
  changeRepeat,
  fillCatchUp,
  isExpired,
  itemsOn,
  materialize,
  resolveItems,
  pausedItems,
  saveRepeat,
  type Series,
  type RepeatRule,
  type RepeatScope,
  type RepeatAction,
} from "../lib/recurrence";
import { browseRows, focusRow, ShortcutGuide } from "./PlannerKeys";
import { Modal, Mark, IconBtn, SectionLoading } from "./ui";
import { Presence } from "./Presence";
import { changeView } from "./motion";
import {
  attrs,
  getTheme,
  isLayout,
  layouts,
  originals,
  timelineModes,
  taskEditors,
  type TaskEditor,
  type TimelineMode,
  type Look,
  type ThemeId,
} from "./themes";
import Planner from "./Layouts";
import {
  filteredRows,
  type View,
  type Panel as PlannerPanel,
  type Filter,
} from "./Planner";
import type { ExtrasData } from "./Extras";
import { type Activity, sampleLogs } from "../lib/logs";
import EditItem, { type EditorFields, type PlanOptions } from "./EditItem";
import type { CalendarState } from "../lib/googleCalendar";
import type { Reading } from "../lib/extrasData";
import { useShelf } from "./useShelf";
import {
  deadlines,
  onDay,
  storeAway,
  toInbox,
  updateSessions,
  type InboxTask,
  type WeeklyTarget,
  type Collections,
} from "../lib/taskPlan";
import { WeeklyStrip, WeeklySummary, InboxStrip } from "./WeeklyPlans";
import "./taskPlan.css";
import { initializeDeskClock, useDeskClock } from "./Clock";
import { DEFAULT_TIME_ZONE, localTimestamp } from "../lib/clock";
import {
  DeskGate,
  useDeskSync,
  BackupControls,
  ConnectionBar,
  type Connection,
} from "./DeskConnection";
import {
  ManageCategories,
  CategoriesProvider,
  type CustomCategory,
} from "./TaskCategories";

// Keep the default planner and its inline editor ready on the first load.
// Other sections can start loading on pointer or keyboard intent.
const TaskLibrary = dynamic(() => import("./TaskLibrary"), {
  loading: SectionLoading,
});
const FlexibleRoutines = dynamic(() => import("./FlexibleRoutines"), {
  loading: SectionLoading,
});
const WeeklyEditor = dynamic(
  () => import("./WeeklyPlans").then((m) => m.WeeklyEditor),
  { loading: SectionLoading },
);
const GoogleCalendar = dynamic(
  () => import("./GoogleCalendar").then((m) => m.GoogleCalendar),
  { loading: SectionLoading },
);
const GoogleCalendarSync = dynamic(() =>
  import("./GoogleCalendar").then((m) => m.GoogleCalendarSync),
);
const Designs = dynamic(() => import("./Designs"), { loading: SectionLoading });
const Connections = dynamic(() => import("./Connections"), {
  loading: SectionLoading,
});
const DeskAssistant = dynamic(() => import("./DeskAssistant"), {
  loading: SectionLoading,
});
const Proposals = dynamic(() => import("./Proposals"), {
  loading: SectionLoading,
});
const Month = dynamic(() => import("./Notebook").then((m) => m.Month));
const Extras = dynamic(() => import("./Extras"), { loading: SectionLoading });
const QuickLog = dynamic(() => import("./Extras").then((m) => m.QuickLog), {
  loading: SectionLoading,
});
const Available = dynamic(
  () => import("./TimeTools").then((m) => m.Available),
  { loading: SectionLoading },
);
const Routines = dynamic(() => import("./TimeTools").then((m) => m.Routines), {
  loading: SectionLoading,
});

function preloadExtras() {
  void import("./Extras").catch(() => {});
}

const pages = {
  Planner: CalendarDays,
  Shelf: BookOpen,
  Logs: NotebookTabs,
  Insights: ChartNoAxesColumn,
};
type Page = keyof typeof pages;
type Panel =
  | PlannerPanel
  | "flexible"
  | "connections"
  | "proposals"
  | "brief"
  | "search"
  | "gcal"
  | "googleEvent";
const titles: Record<Panel, string> = {
  flexible: "Flexible routines",
  library: "Task inbox",
  search: "Search desk",
  weekly: "Weekly goals",
  gcal: "Google Calendar",
  googleEvent: "Google event",
  filter: "Show in daybook",
  shortcuts: "Shortcuts & history",
  repeats: "Paused repeats",
  new: "Add item",
  edit: "Edit item",
  jump: "Jump to date",
  available: "Available time",
  routines: "Daily routines",
  log: "Quick log",
  earlier: "Earlier tasks",
  assistant: "Desk assistant",
  brief: "Desk assistant",
  schedule: "Schedule settings",
  vacations: "Schedule settings",
  settings: "Desk settings",
  connections: "Connections",
  proposals: "Schedule changes",
  gallery: "Explore designs",
};
// Keep the draft when a row moves between the list and a dialog.
type Popup = {
  name: Panel;
  reviewRoutines?: boolean;
  request?: string;
  proposalId?: string;
  item?: Item;
  date: string;
  focusTime?: boolean;
  fields?: EditorFields;
};
type Data = Collections & {
  schedule?: Schedule;
  calendar?: CalendarState;
  items: Item[];
  logs: Activity[];
  series: Series[];
  boundaries: Boundary[];
};
type Snapshot = {
  data: Data;
  date: string;
  category: string;
  filter: Filter;
  text: string;
};
type Preferences = {
  look: Look;
  categories?: CustomCategory[];
  favorites: ThemeId[];
  personal?: Partial<Record<ThemeId, Look>>;
};
const initial: Data = {
  items: seed,
  logs: sampleLogs,
  series: [],
  boundaries: [],
};
const defaults: Preferences = {
  look: { theme: "timeline", mode: "split", editor: "inline" },
  favorites: [],
};
const key = "sunnys-desk:planner-v1";
function remembered(prefs: Preferences, theme: ThemeId): Look {
  return prefs.look.theme === theme
    ? prefs.look
    : (prefs.personal?.[theme] ?? { theme });
}
type Workspace = {
  schema: 1;
  timeZone: string;
  imported?: { asOf: string; count: number };
  data: Data;
  prefs: Preferences;
  extras?: ExtrasData;
};

function withoutRoutines(data: Data) {
  return {
    ...data,
    items: canonicalItems(data.items.filter((i) => i.kind !== "routine")),
  };
}

// Navigation can cache new occurrences, but preview clocks, vacation filters
// and profile times never replace a saved source row.
function loadWeek(data: Data, date: string) {
  return materialize(canonicalItems(data.items), data.series, date);
}
function storedRows(previous: Data, updated: Item[], series = previous.series) {
  const rows = canonicalItems(updated);
  if (!previous.schedule?.vacations.length) return rows;
  const visible = new Set(
    resolveItems(previous.items, previous.series, previous.schedule).map(
      (i) => i.id,
    ),
  );
  const saved = new Set(rows.map((i) => i.id));
  const hidden = previous.items.filter(
    (i) =>
      !visible.has(i.id) &&
      !saved.has(i.id) &&
      series.some(
        (s) =>
          s.id === i.seriesId &&
          (!s.before || i.date < s.before) &&
          !s.skipped.includes(i.date),
      ),
  );
  return hidden.length ? rows.concat(hidden) : rows;
}

function Header({
  zonePicker,
  page,
  navigate,
  open,
  phone,
  device,
  theme,
  date,
  focus,
  pendingCount,
  attention,
}: {
  zonePicker?: React.ReactNode;
  attention?: string;
  pendingCount?: number;
  theme: ThemeId;
  date: string;
  focus: (d: string) => void;
  page: Page;
  navigate: (p: Page) => void;
  open: (name: Panel) => void;
  phone: boolean;
  device: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const PageIcon = pages[page];
  return (
    <header className="mast">
      <div className="shell topbar">
        <button className="wordmark" onClick={() => navigate("Planner")}>
          <Mark theme={theme} />
          <span>Sunny’s Desk</span>
        </button>
        <nav className={menu ? "menu-open" : ""}>
          {theme === "notebook" && (
            <>
              <div className="nb-brand">
                <Mark theme={theme} />
                Sunny’s Desk
              </div>
              <span className="nb-pages">Workspace</span>
            </>
          )}
          {(Object.keys(pages) as Page[]).map((name) => {
            const Icon = pages[name];
            return (
              <button
                key={name}
                aria-current={page === name ? "page" : undefined}
                onPointerEnter={name === "Planner" ? undefined : preloadExtras}
                onFocus={name === "Planner" ? undefined : preloadExtras}
                onClick={() => {
                  navigate(name);
                  setMenu(false);
                }}
              >
                <Icon size={17} />
                {name}
              </button>
            );
          })}
          {theme === "notebook" && (
            <Month
              key={date}
              date={date}
              focus={(day) => {
                focus(day);
                navigate("Planner");
              }}
            />
          )}
        </nav>
        {theme === "notebook" && (
          <div className="nb-crumb">
            <span>
              <PageIcon size={16} />
              {page}
            </span>
            {page === "Planner" && (
              <>
                <i>/</i>
                <button onClick={() => open("jump")}>
                  {label(date, { month: "long", year: "numeric" })}
                </button>
              </>
            )}
          </div>
        )}
        <div className="global-actions">
          <button
            className="ib desk-brief"
            aria-label="Desk assistant"
            title={attention || "Desk assistant · A"}
            aria-description={attention}
            onClick={() => open("brief")}
          >
            <Sparkles size={17} />
            {attention && <i aria-hidden="true" />}
          </button>
          {pendingCount !== undefined && (
            <button
              className="ib desk-inbox"
              aria-label="Schedule changes"
              aria-description={pendingCount + " awaiting review"}
              title={"Schedule changes · " + pendingCount + " awaiting review"}
              onClick={() => open("proposals")}
            >
              <Inbox size={17} />
              {pendingCount > 0 && (
                <span aria-hidden="true" key={pendingCount}>
                  {pendingCount}
                </span>
              )}
            </button>
          )}
          {theme === "timeline" ? (
            <IconBtn
              icon={Palette}
              label="Designs"
              onClick={() => open("gallery")}
            />
          ) : (
            <button
              className="design-btn btn"
              onClick={() => open("gallery")}
              aria-label="Designs"
            >
              <Palette size={17} />
              <span>Designs</span>
            </button>
          )}
          <div className="device">
            <IconBtn
              icon={phone ? Monitor : Smartphone}
              label={phone ? "Laptop view" : "Phone preview"}
              onClick={device}
            />
          </div>
          {zonePicker}
          <IconBtn
            icon={Settings2}
            label="Desk settings"
            onClick={() => open("settings")}
          />
          <span className="divider" />
          <button
            className="btn primary quick"
            aria-label="Quick add"
            onClick={() => open("new")}
          >
            <Plus size={18} />
            <span>Quick add</span>
          </button>
          <div className="menu-button">
            <IconBtn
              icon={menu ? X : Menu}
              label="Navigation"
              onClick={() => setMenu(!menu)}
            />
          </div>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  return (
    <DeskGate<Workspace>>
      {(connection) => <Desk connection={connection} />}
    </DeskGate>
  );
}

function Desk({ connection }: { connection: Connection<Workspace> | null }) {
  const live = !!connection;
  const zone = connection?.document.timeZone ?? DEFAULT_TIME_ZONE;
  const [data, setData] = useState<Data>(initial);
  const [zonePreview, setZonePreview] = useState("");
  const [ready, setReady] = useState(false);
  const schedule = ready ? data.schedule : connection?.document.data.schedule;
  const displaySchedule = useMemo(
    () =>
      zonePreview
        ? {
            ...(schedule ?? defaultSchedule()),
            zone: zonePreview,
            travel: [],
            vacations: [],
          }
        : schedule,
    [schedule, zonePreview],
  );
  const clock = useDeskClock(live, zone, schedule);
  const completedAt = localTimestamp(clock);
  const lastToday = useRef(clock.today);
  const [extras, setExtras] = useState(connection?.document.extras);
  const [shelf] = useShelf({ live, extras, saveExtras: setExtras });
  const [openShelfId, selectShelf] = useState<string>();
  const [imported, setImported] = useState(connection?.document.imported);
  const baseCategory = live ? "General" : "Personal";
  const [prefs, setPrefs] = useState(defaults);
  const [changedStyle, setChangedStyle] = useState("");
  const [phone, setPhone] = useState(false);
  const [styling, setStyling] = useState(false);
  const pageKey = live ? "sunnys-desk:page" : "sunnys-desk:demo-page";
  const [page, setPage] = useState<Page>("Planner");
  const [date, setDate] = useState(TODAY);
  const [weekTab, tab] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<Filter>("All items");
  const [category, setCategory] = useState("");
  const [popup, show] = useState<Popup | null>(null);
  const [pending, setPending] = useState<Popup | null>(null);
  const [selected, onSelect] = useState("");
  const [notice, notify] = useState<{
    text: string;
    history?: boolean;
  } | null>(null);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const itemsFor = (day: string) => {
    const rows = itemsOn(data, day, clock);
    return zonePreview
      ? rows.map((i) => (i.timing ? projectItem(i, displaySchedule) : i))
      : rows;
  };
  const [reset, confirmReset] = useState(false);
  const lastScroll = useRef(0);
  const { look, favorites } = prefs;
  const { logs } = data;
  const items = useMemo(
    () => itemsFor(date),
    [data, date, clock, displaySchedule],
  );
  const routineProgress = useMemo(
    () => summarize(occurrences(data, date, date, clock)),
    [data, date, clock],
  );
  const due = useMemo(() => deadlines(data), [data]);
  const activeInbox = useMemo(
    () => data.inbox?.filter((i) => !i.completed) ?? [],
    [data.inbox],
  );
  const weekly = data.weekly ?? [];
  const blockTitles = useMemo(() => {
    const titles = new Map(shelf.map((r) => [r.id, r.title]));
    return items.map((item) => {
      if (!item.shelfId) return item;
      const title = titles.get(item.shelfId);
      return { ...item, companion: title === item.title ? undefined : title };
    });
  }, [items, shelf]);
  // Include both weeks of repeats for comparisons, without saving a browsed week.
  const insightItems = useMemo(() => {
    if (page !== "Insights") return items;
    const week = itemsOn(data, clock.today, clock);
    return itemsOn({ ...data, items: week }, addDays(clock.today, -7), clock);
  }, [page, data, items, clock]);
  const split =
    page === "Planner" && look.theme === "timeline" && look.mode === "split";
  const editor = look.editor ?? "inline";
  const applyLook = (look: Look) =>
    setPrefs((current) => ({
      ...current,
      look,
      personal: {
        ...current.personal,
        [current.look.theme]: current.look,
        [look.theme]: look,
      },
    }));
  const current = useMemo<Workspace>(
    () => ({
      schema: 1,
      timeZone: zone,
      imported,
      data: live ? withoutRoutines(data) : data,
      prefs,
      extras,
    }),
    [zone, imported, data, prefs, extras, live],
  );
  const shelfBudget = useMemo(
    () =>
      live && page === "Shelf"
        ? 3500000 - new TextEncoder().encode(JSON.stringify(current)).length
        : undefined,
    [live, page, current],
  );
  function receive(doc: Workspace, restore = false) {
    const hydrated = {
      ...doc.data,
      items: fillCatchUp(
        loadWeek(doc.data, date),
        doc.data.series,
        TODAY,
        doc.data.schedule,
      ),
    };
    // Preserve the identity of unchanged slices. In particular, a Shelf edit
    // must not reset the timeline's scroll position, filters or planner undo.
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a) === JSON.stringify(b);
    if (restore || !same(hydrated, data)) {
      past.current = [];
      future.current = [];
      setData(hydrated);
      notify((old) => (old?.history ? null : old));
    }
    if (!same(prefs, doc.prefs)) setPrefs(doc.prefs);
    if (!same(extras, doc.extras)) setExtras(doc.extras);
    if (!same(imported, doc.imported)) setImported(doc.imported);
    if (restore) {
      setCategory("");
      setFilter("All items");
    }
    return {
      schema: doc.schema,
      timeZone: zone,
      imported: doc.imported,
      data: withoutRoutines(hydrated),
      prefs: doc.prefs,
      extras: doc.extras,
    };
  }
  const {
    status: sync,
    pendingCount,
    checkInbox,
    isCurrent,
    syncInbox,
    verifyPreview,
  } = useDeskSync(
    connection,
    current,
    ready,
    !!popup &&
      [
        "edit",
        "new",
        "routines",
        "gcal",
        "googleEvent",
        "assistant",
        "brief",
        "available",
        "settings",
      ].includes(popup.name),
    !!popup?.fields,
    receive,
  );
  useLayoutEffect(() => {
    const initialClock = initializeDeskClock(
      live,
      schedule ? zoneAt(schedule, new Date()) : zone,
    );
    lastToday.current = initialClock.today;
    setDate(initialClock.today);
    const params = new URLSearchParams(window.location.search);
    // Restore before the first visible render. Planner-specific links still
    // open the planner, even when another section was active in this tab.
    if (
      !["mode", "editor", "theme", "style", "gallery"].some((key) =>
        params.has(key),
      )
    ) {
      try {
        const saved = sessionStorage.getItem(pageKey);
        if (saved && Object.hasOwn(pages, saved)) setPage(saved as Page);
      } catch {
        // Browser storage is optional.
      }
    }
    try {
      const stored =
        connection?.document ?? JSON.parse(localStorage.getItem(key) ?? "null");
      if (stored) {
        const restored = {
          ...initial,
          ...stored.data,
          boundaries:
            stored.data.boundaries ?? existingBoundaries(stored.data.items),
        };
        setData({
          ...restored,
          items: fillCatchUp(
            loadWeek(restored, TODAY),
            restored.series,
            TODAY,
            restored.schedule,
          ),
        });
        setPrefs(stored.prefs);
      }
      if (params.size)
        queueMicrotask(() =>
          history.replaceState(null, "", window.location.pathname),
        );
      // DeskGate keeps the request in the URL through Google sign-in. Only
      // the signed-in page consumes it, without applying other URL options.
      if (live && params.has("connect")) {
        show({
          name: "connections",
          date: TODAY,
          request: params.get("connect")!,
        });
        setReady(true);
        return;
      }
      if (params.get("assistant") === "1") {
        show({ name: "brief", date: TODAY });
        setReady(true);
        return;
      }
      if (
        live &&
        (params.get("proposals") === "1" || params.get("connections") === "1")
      ) {
        show({
          name: params.get("proposals") === "1" ? "proposals" : "connections",
          proposalId: params.get("proposal")?.slice(0, 100) || undefined,
          date: TODAY,
        });
        setReady(true);
        return;
      }
      const requestedMode = params.get("mode") as TimelineMode;
      const requestedEditor = params.get("editor") as TaskEditor;
      const editor = taskEditors.includes(requestedEditor)
        ? requestedEditor
        : undefined;
      const mode = editor
        ? "split"
        : timelineModes.includes(requestedMode)
          ? requestedMode
          : undefined;
      const theme = params.get("theme") ?? (mode ? "timeline" : null);
      if (theme)
        setPrefs((current) => {
          const saved = remembered(current, getTheme(theme).id);
          return {
            ...current,
            look:
              saved.theme === "timeline" && mode
                ? { ...saved, mode, editor: editor ?? saved.editor }
                : saved,
          };
        });
      if (params.get("style") === "1") setStyling(true);
      if (params.get("view") === "phone") setPhone(true);
      if (editor && params.get("add") === "1") open("new");
      if (params.has("gallery")) show({ name: "gallery", date: TODAY });
    } catch {}
    setReady(true);
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(pageKey, page);
    } catch {
      // Navigation still works with storage disabled.
    }
  }, [ready, pageKey, page]);
  useEffect(() => {
    if (!live || !ready || data.schedule?.mode === "manual") return;
    function detect() {
      if (document.hidden) return;
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setData((prev) =>
        prev.schedule?.mode === "manual" ||
        prev.schedule?.zone === detected ||
        (!prev.schedule && detected === zone)
          ? prev
          : {
              ...prev,
              schedule: {
                ...(prev.schedule ?? defaultSchedule()),
                zone: detected,
              },
            },
      );
    }
    detect();
    window.addEventListener("focus", detect);
    document.addEventListener("visibilitychange", detect);
    return () => {
      window.removeEventListener("focus", detect);
      document.removeEventListener("visibilitychange", detect);
    };
  }, [live, ready, data.schedule?.mode, zone]);
  useEffect(() => {
    if (ready && !live) {
      try {
        localStorage.setItem(key, JSON.stringify({ data, prefs }));
      } catch {
        notify({ text: "Storage unavailable. Edits last until refresh." });
      }
    }
  }, [data, prefs, ready, live]);
  useEffect(() => {
    if (!live || !ready || lastToday.current === clock.today) return;
    const follow = date === lastToday.current && !popup;
    lastToday.current = clock.today;
    setData((previous) => ({
      ...previous,
      items: fillCatchUp(
        loadWeek(previous, clock.today),
        previous.series,
        clock.today,
        previous.schedule,
      ),
    }));
    if (follow) setDate(clock.today);
  }, [live, ready, clock.today, date, popup]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => notify(null), 8500);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const focusDay = (d: string) => {
    document.querySelector(".workspace .day-list")?.scrollTo({ top: 0 });
    setData((s) => {
      const next = loadWeek(s, d);
      return next === s.items ? s : { ...s, items: next };
    });
    setDate(d);
  };
  function open(
    name: Panel,
    args?: { item?: Item; date?: string; minute?: number; focusTime?: boolean },
  ) {
    if (name === "edit" && args?.item?.google?.source === "import")
      name = "googleEvent";
    const d =
      name === "routines" && args?.item?.id.startsWith("wind-carry-")
        ? addDays(args.item.date, -1)
        : (args?.date ?? args?.item?.date ?? date);
    const start = args?.minute ?? null;
    const item =
      name === "new"
        ? {
            id: crypto.randomUUID(),
            title: "",
            start,
            end: null,
            date: d,
            category: split && category ? category : baseCategory,
            kind: "task" as const,
          }
        : (args?.item?.continuationOf ?? args?.item);
    const next = { name, date: d, item, focusTime: args?.focusTime };
    if (popup?.fields && split) {
      setPending(next);
      return;
    }
    display(next);
  }
  function display(next: Popup) {
    const { name, date: day, item } = next;
    if (split && (name === "new" || name === "edit")) {
      if (day !== date) focusDay(day);
      if (category && item?.category !== category) setCategory("");
    }
    confirmReset(false);
    setPending(null);
    show(next);
  }
  function close() {
    show(null);
    onSelect("");
  }
  function snapshot(text: string): Snapshot {
    return { data, date, category, filter, text };
  }
  function change(next: Data, text: string) {
    past.current.push(snapshot(text));
    if (past.current.length > 50) past.current.shift();
    future.current = [];
    notify({ text, history: true });
    setData({ ...next, items: storedRows(data, next.items, next.series) });
  }
  function stepHistory(redo = false) {
    const from = redo ? future : past;
    const to = redo ? past : future;
    const previous = from.current.pop();
    if (!previous) return;
    to.current.push(snapshot(previous.text));
    // Undo changes the plan. Keep remote event IDs and the last confirmed
    // version so the next automatic sync updates the existing Google copy.
    const next = previous.data;
    if (data.calendar?.syncAll && next.calendar !== data.calendar) {
      const links = new Map(
        data.calendar.links?.map((l) => [l.itemId, l.eventId]),
      );
      const calendarId = data.calendar.destination;
      setData({
        ...next,
        calendar: data.calendar,
        items: next.items.map((i) => {
          const eventId = links.get(i.id);
          return eventId && calendarId
            ? {
                ...i,
                google: { source: "published" as const, calendarId, eventId },
              }
            : i;
        }),
      });
    } else setData(next);
    setDate(previous.date);
    setCategory(previous.category);
    setFilter(previous.filter);
    close();
    notify({
      text: (redo ? "Redid · " : "Undid · ") + previous.text,
      history: true,
    });
  }
  const apply = (updated: Item[], text: string) => {
    change({ ...data, items: updated }, text);
    close();
  };
  function commitPlan(plan: Partial<Data>, text: string, visible = date) {
    const next = { ...data, ...plan };
    if (next.series !== data.series)
      next.items = fillCatchUp(next.items, next.series, TODAY, next.schedule);
    change({ ...next, items: loadWeek(next, visible) }, text);
    close();
  }
  function repeatAction(item: Item, action: RepeatAction) {
    const message = {
      skip: "Skipped",
      pause: "Paused",
      resume: "Resumed",
      delete: "Stopped",
    };
    const plan = changeRepeat(
      data.items,
      data.series,
      sourceItem(item),
      action,
    );
    commitPlan(plan, message[action] + " · " + item.title);
  }
  function save(
    item: Item,
    rule?: RepeatRule,
    scope: RepeatScope = "one",
    more = false,
    options?: PlanOptions,
  ) {
    if (item.google?.source === "import") return;
    if (item.routineKey) {
      try {
        const next = updateRoutineBlock(data, item, clock);
        commitPlan(next, "Routine block saved", item.date);
        if (item.date !== date) setDate(item.date);
      } catch (error) {
        notify({
          text:
            error instanceof RangeError
              ? error.message
              : "Check this routine’s time.",
        });
      }
      return;
    }
    let inbox = data.inbox;
    if (options?.inbox) {
      change(
        {
          ...data,
          items: afterRemoval(
            items,
            items.filter((i) => i.id !== item.id),
            data.series,
          ),
          inbox: [
            toInbox(item),
            ...(inbox ?? []).filter((t) => t.id !== item.id),
          ],
        },
        "Saved to inbox",
      );
      close();
      return;
    }
    if (inbox?.some((t) => t.id === item.id))
      inbox = inbox.filter((t) => t.id !== item.id);
    let goals = data.weekly;
    if (options?.goalCount) {
      const goal = {
        id: crypto.randomUUID(),
        title: item.title,
        category: item.category,
        count: options.goalCount,
        since: monday(item.date),
      };
      goals = [...weekly, goal];
      item = { ...item, targetId: goal.id };
    }
    if (item.targetId) item = { ...item, missed: "expire" };
    const before = items.find((i) => i.id === item.id);
    // Stay on the arrival day when editing a Sunday flight from Monday.
    const fromArrival =
      before && continuesOvernight(before) && addDays(before.date, 1) === date;
    const shown = projectItem(item, displaySchedule);
    const changedDay =
      shown.date !== before?.date ||
      (fromArrival
        ? !continuesOvernight(shown)
        : monday(date) !== monday(shown.date));
    const plan = saveRepeat(data.items, data.series, item, rule, scope);
    const text = !before
      ? "Added " + item.title
      : shown.date !== before.date
        ? "Moved to " + label(shown.date)
        : shown.start !== before.start && shown.start !== null
          ? "Moved to " + time(shown.start)
          : "Changes saved";
    plan.items = updateSessions(plan.items, item, options?.additional);
    let next = { ...data, ...plan, inbox, weekly: goals };
    if (options?.release && item.taskId && item.completed) {
      for (const row of plan.items)
        if (
          row.taskId === item.taskId &&
          row.id !== item.id &&
          (row.date > TODAY || (row.date === TODAY && (row.start ?? 0) > NOW))
        )
          next = storeAway(next, row.id, "trash", completedAt, false);
    }
    commitPlan(next, text, changedDay ? shown.date : date);
    if (split) {
      if (category && item.category !== category) setCategory(item.category);
      if (
        filter !== "All items" &&
        !filteredRows([item], item.date, filter, true).length
      )
        setFilter("All items");
    }
    if (changedDay) setDate(shown.date);
    if (more) {
      const next: Item = {
        id: crypto.randomUUID(),
        title: "",
        date: item.date,
        category: item.category,
        start: null,
        end: null,
        kind: "task",
      };
      show({ name: "new", date: next.date, item: next });
    } else if (inline && before && !changedDay) focusRow(item.id);
  }
  function move(item: Item) {
    const origin = items.find((other) => other.id === item.id);
    if (!origin || !canMove(origin)) return;
    if (popup?.fields) {
      notify({
        text: "Save or cancel your current edit before moving a task.",
      });
      return;
    }
    const draft = moveItem(origin, item, displaySchedule);
    if (
      draft.timing?.endInstant &&
      Date.parse(draft.timing.endInstant) <= Date.parse(draft.timing.instant!)
    ) {
      notify({ text: "Choose a time after departure." });
      return;
    }
    if (item.kind !== "event" && conflicts(itemsFor(item.date), item).length)
      open("edit", { item: draft, date: item.date });
    else save(draft);
  }
  function toggle(item: Item) {
    if (item.routineKey) {
      routineAction(item.routineKey, item.completed ? "reopen" : "complete");
      return;
    }
    const completed = item.completed ? undefined : completedAt;
    change(
      {
        ...data,
        items: items.map((i) =>
          i.id === item.id || (item.taskId && item.taskId === i.taskId)
            ? { ...i, completed, inProgress: undefined }
            : i,
        ),
      },
      completed ? "Completed " + item.title : "Reopened " + item.title,
    );
  }
  function toggleNested(id: string) {
    const row = occurrenceById(data, id, clock);
    if (row?.nested)
      routineAction(
        id,
        row.completed || row.status === "skipped" ? "reopen" : "complete",
      );
  }
  function routineAction(
    id: string,
    action: "complete" | "reopen" | "unschedule",
  ) {
    try {
      const next = prepareRoutine(
        data,
        { action, id },
        clock,
        crypto.randomUUID(),
      );
      change(next.data, next.summary);
      if (action === "unschedule") close();
    } catch (error) {
      notify({
        text:
          error instanceof RangeError
            ? error.message
            : "Check the session in Flexible routines.",
      });
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        popup ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof HTMLElement &&
          e.target.matches("input,select,textarea,[contenteditable]"))
      )
        return;
      if (
        (e.metaKey || e.ctrlKey) &&
        ["z", "y"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        stepHistory(e.shiftKey || e.key.toLowerCase() === "y");
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("search");
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "[" || e.key === "]") {
        const themes = isLayout(look.theme) ? layouts : originals;
        const index = themes.findIndex((t) => t.id === look.theme);
        const next =
          themes[
            (themes.length + index + (e.key === "]" ? 1 : -1)) % themes.length
          ];
        changeView("page", () => {
          applyLook(remembered(prefs, next.id));
          setChangedStyle(next.name);
          tab(false);
          setExpanded(false);
          window.scrollTo(0, 0);
        });
        return;
      }
      if (split && !weekTab && !expanded) {
        if (e.key === "t") focusDay(TODAY);
        browseRows(e, (delta) => focusDay(addDays(date, delta)));
      }
      if (e.key === "?") open("shortcuts");
      if (e.key === "n") open("new");
      if (e.key === "a") open("brief");
      if (e.key === "l") open("log");
      if (e.key === "g") open("jump");
      if (e.key === "Escape" && expanded) setWeek(false);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  useEffect(() => {
    if (changedStyle) {
      const t = setTimeout(() => setChangedStyle(""), 1550);
      return () => clearTimeout(t);
    }
  }, [changedStyle]);
  function upsertLog(a: Activity) {
    const editing = logs.some((l) => l.id === a.id);
    const label = a.meal ? "Meal" : "Activity";
    const next = editing
      ? logs.map((l) => (l.id === a.id ? a : l))
      : [a, ...logs];
    if (popup?.name === "log") {
      close();
      change({ ...data, logs: next }, "Logged " + a.title);
    } else
      change(
        { ...data, logs: next },
        label + (editing ? " updated" : " added"),
      );
  }
  function navigate(p: Page) {
    const select = () => {
      notify(null);
      setPage(p);
      window.scrollTo(0, 0);
    };
    if (p === page || popup) select();
    else changeView("page", select);
  }
  function setWeek(visible: boolean, full = false) {
    changeView("planner", () => {
      setExpanded(visible && full);
      tab(visible);
    });
  }
  function switchDevice() {
    const el = document.querySelector<HTMLElement>(".workspace .day-list");
    lastScroll.current = el?.scrollTop ?? 0;
    setPhone((v) => !v);
    setExpanded(false);
    tab(false);
    if (matchMedia("(prefers-reduced-motion: no-preference)").matches)
      document
        .querySelector(".workspace")
        ?.animate(
          { opacity: [0.55, 1], scale: [0.99, 1] },
          { duration: 190, easing: "ease-out" },
        );
    requestAnimationFrame(() => {
      if (el) el.scrollTop = lastScroll.current;
    });
  }
  const view: View = {
    items: blockTitles,
    date,
    filter,
    selected: popup?.item?.id || selected,
    expanded,
    weekTab,
  };
  const pnl = popup?.name;
  const editing = (pnl === "new" || pnl === "edit") && popup?.item;
  const inline =
    !!editing && split && editor === "inline" && !expanded && !weekTab;
  const variant =
    editing && split ? (editor === "quick" ? "quick" : "panel") : undefined;
  const itemEditor = editing && (
    <EditItem
      schedule={displaySchedule}
      routineProblem={(candidate) => {
        if (!candidate.routineKey) return "";
        const row = occurrenceById(data, candidate.routineKey, clock);
        if (!row?.block) return "This session changed. Open it again.";
        if (candidate.completed && !row.completed && row.first > clock.today)
          return "This period hasn’t started yet.";
        if (
          row.block.date === candidate.date &&
          row.block.start === candidate.start &&
          row.block.end === candidate.end
        )
          return "";
        return blockProblem(data, row, candidate, clock);
      }}
      shelf={shelf}
      targets={weekly}
      archive={(item) => {
        change(
          storeAway(data, item.id, "archive", completedAt),
          "Archived " + item.title,
        );
        close();
      }}
      key={editing.id}
      variant={inline ? "inline" : variant}
      fresh={pnl === "new"}
      itemsFor={itemsFor}
      series={data.series}
      onAction={(action) => repeatAction(editing, action)}
      focusTime={popup.focusTime}
      item={
        editing.timing
          ? sourceItem(editing)
          : editing.originalTime
            ? { ...editing, originalTime: undefined }
            : editing
      }
      fields={popup.fields}
      setFields={(fields) => show({ ...popup, fields })}
      close={() => {
        close();
        if (inline && pnl === "edit") focusRow(editing.id);
      }}
      save={save}
      remove={(item) =>
        item.routineKey
          ? routineAction(item.routineKey, "unschedule")
          : item.seriesId
            ? repeatAction(item, "skip")
            : commitPlan(
                storeAway(data, item.id, "trash", completedAt, false),
                "Removed " + item.title,
              )
      }
    />
  );
  function showPlanner(item: Item, existing: boolean) {
    if (page !== "Planner") navigate("Planner");
    setCategory("");
    setFilter("All items");
    setExpanded(false);
    tab(false);
    focusDay(item.date);
    display({
      name:
        item.google?.source === "import"
          ? "googleEvent"
          : existing
            ? "edit"
            : "new",
      item,
      date: item.date,
    });
  }
  function planInbox(row: InboxTask, day = date, start?: number) {
    const item = onDay(row, day);
    if (start !== undefined) item.start = start;
    showPlanner(item, false);
  }
  function dropInbox(id: string, day: string, minute?: number) {
    const row = activeInbox.find((t) => t.id === id);
    if (row && !popup) planInbox(row, day, minute);
  }
  function planGoal(t: WeeklyTarget) {
    showPlanner(
      {
        id: crypto.randomUUID(),
        title: t.title,
        category: t.category,
        targetId: t.id,
        kind: "task",
        date: popup?.date ?? date,
        start: null,
        end: null,
      },
      false,
    );
  }
  function planReading(r: Reading) {
    const category =
      live && !prefs.categories?.some((c) => c.name === "Learning")
        ? baseCategory
        : "Learning";
    showPlanner(
      {
        id: crypto.randomUUID(),
        title: r.title,
        category,
        shelfId: r.id,
        kind: "flex",
        date: date < TODAY ? TODAY : date,
        minutes: 20,
        start: null,
        end: null,
      },
      false,
    );
  }
  function linkReading(item: Item, r?: Reading) {
    if (item.kind === "routine" || item.google?.source === "import") return;
    const plan = saveRepeat(items, data.series, {
      ...item,
      shelfId: r?.id,
      companion: r?.title === item.title ? undefined : r?.title,
    });
    commitPlan(plan, r ? "Shelf item linked" : "Shelf item unlinked");
  }
  function showReading(id: string) {
    selectShelf(id);
    close();
    navigate("Shelf");
  }
  function onDue(t: InboxTask | Item) {
    if ("date" in t) showPlanner(t, true);
    else planInbox(t);
  }
  function saveCalendar(
    updated: Item[],
    calendar: CalendarState,
    message: string,
  ) {
    past.current = [];
    future.current = [];
    setData((prev) => ({
      ...prev,
      items: storedRows(prev, updated),
      calendar,
    }));
    notify({ text: message });
  }
  const attention = useMemo(() => {
    if (!live) return;
    const today = clock.today;
    const day = dayItems(items, today);
    const next = day.filter((i) => !i.completed && i.kind !== "routine");
    if (activeInbox.some((t) => t.due && t.due <= today))
      return "A deadline in your task inbox needs a plan";
    if (next.some((i) => i.start === null && i.due && i.due <= today))
      return "An unscheduled task is due";
    if (
      next.some(
        (i) =>
          i.start !== null && i.start >= clock.now && conflicts(day, i).length,
      )
    )
      return "Upcoming plans overlap";
    if (next.some((i) => i.kind === "flex" && i.start === null && i.minutes))
      return "Find a time for your flexible plans";
  }, [items, clock, activeInbox, live]);
  const [seenHint, markHint] = useState("");
  const hintKey = clock.today + " " + attention;
  useEffect(() => {
    if (popup?.name === "brief") markHint(hintKey);
  }, [popup?.name, hintKey]);
  function render(theme: Look, preview = false) {
    return (
      <div
        className={"desk " + (preview ? "sample-desk" : "workspace")}
        {...attrs(theme)}
      >
        <Header
          zonePicker={
            !preview && (
              <ZonePicker
                schedule={schedule ?? defaultSchedule(zone)}
                preview={zonePreview}
                date={date}
                onPreview={setZonePreview}
                open={() => open("schedule")}
              />
            )
          }
          pendingCount={live && !preview ? pendingCount : undefined}
          attention={!preview && seenHint !== hintKey ? attention : undefined}
          theme={theme.theme}
          page={preview ? "Planner" : page}
          navigate={navigate}
          open={open}
          phone={phone}
          device={switchDevice}
          date={date}
          focus={(d) => {
            focusDay(d);
            tab(false);
            setExpanded(false);
          }}
        />
        <main className="shell">
          {!preview && live && data.calendar?.syncAll && (
            <GoogleCalendarSync
              schedule={schedule}
              items={data.items}
              calendar={data.calendar}
              series={data.series}
              date={clock.today}
              active={!popup && !zonePreview && sync === "saved"}
              open={() => open("gcal")}
              save={(updated, calendar) =>
                setData((prev) => ({
                  ...prev,
                  items: storedRows(prev, updated),
                  calendar,
                }))
              }
            />
          )}

          {preview || page === "Planner" ? (
            <Planner
              schedule={schedule}
              {...view}
              due={due}
              inboxCount={activeInbox.length}
              onDue={onDue}
              dropInbox={dropInbox}
              weeklyStrip={
                !preview && (
                  <>
                    <InboxStrip rows={activeInbox} plan={planInbox} />
                    {!!routineProgress.required && (
                      <div className="task-strip">
                        <button onClick={() => open("flexible")}>
                          <Repeat2 size={13} /> Routines
                          <span>
                            {routineProgress.completed}/
                            {routineProgress.required} done
                            {routineProgress.unallocatedMinutes > 0
                              ? " · " +
                                duration(routineProgress.unallocatedMinutes) +
                                " to plan"
                              : ""}
                          </span>
                        </button>
                      </div>
                    )}
                    <WeeklyStrip
                      items={items}
                      date={date}
                      targets={weekly}
                      manage={() => open("weekly")}
                      plan={planGoal}
                    />
                  </>
                )
              }
              itemsFor={itemsFor}
              split={
                split && !preview
                  ? {
                      category,
                      chooseCategory: (next) => {
                        setFilter("All items");
                        setCategory(next);
                      },
                      editor,
                      chooseEditor: (next) =>
                        applyLook({ ...look, editor: next }),
                      inline:
                        inline && editing
                          ? { id: editing.id, form: itemEditor }
                          : undefined,
                    }
                  : undefined
              }
              look={theme}
              applyLook={applyLook}
              styling={!preview && styling}
              setStyling={setStyling}
              notebook={{
                cover: theme.cover ?? true,
                spacing: theme.spacing ?? "Standard",
              }}
              configure={(notebook) => applyLook({ ...theme, ...notebook })}
              theme={theme.theme}
              expanded={!preview && expanded}
              weekTab={!preview && weekTab}
              preview={preview}
              open={open}
              focusDay={focusDay}
              onSelect={onSelect}
              toggle={toggle}
              toggleNested={toggleNested}
              expand={() => setWeek(!expanded, true)}
              tab={(v) => setWeek(v)}
              move={move}
              add={(date, title) =>
                change(
                  {
                    ...data,
                    items: [
                      ...items,
                      {
                        id: crypto.randomUUID(),
                        date,
                        title,
                        kind: "task",
                        category: baseCategory,
                        start: null,
                        end: null,
                      },
                    ],
                  },
                  "Added " + title,
                )
              }
            />
          ) : (
            <Extras
              key={page}
              live={live}
              extras={extras}
              saveExtras={setExtras}
              page={page}
              weeklyGoals={
                <>
                  {!!data.routines?.length && (
                    <button
                      className="choice"
                      onClick={() => open("flexible", { date: clock.today })}
                    >
                      <Repeat2 size={16} />
                      Routine progress &amp; history
                      <ChevronRight size={15} />
                    </button>
                  )}
                  <WeeklySummary
                    targets={weekly}
                    items={insightItems}
                    date={clock.today}
                    shelf={shelf}
                    manage={() => open("weekly", { date: clock.today })}
                    read={showReading}
                  />
                </>
              }
              openShelfId={openShelfId}
              onShelfOpened={() => selectShelf(undefined)}
              onPlanShelf={planReading}
              onLinkShelf={linkReading}
              shelfBudget={shelfBudget}
              items={insightItems}
              categories={[
                ...new Set([
                  baseCategory,
                  ...(live ? [] : standardCategories),
                  ...(prefs.categories ?? []).map((c) => c.name),
                  ...insightItems
                    .filter((i) => i.kind !== "routine")
                    .map((i) => i.category),
                ]),
              ]}
              logs={logs}
              log={upsertLog}
              removeLog={(id) =>
                change(
                  { ...data, logs: logs.filter((l) => l.id !== id) },
                  "Entry deleted",
                )
              }
            />
          )}
        </main>
      </div>
    );
  }
  const param = { date: popup?.date ?? date, items, apply };
  if (!ready) return null;
  return (
    <CategoriesProvider
      live={live}
      custom={prefs.categories ?? []}
      add={(c) =>
        setPrefs((current) => ({
          ...current,
          categories: [...(current.categories ?? []), c],
        }))
      }
    >
      <div
        className={"app-root" + (phone ? " preview-phone" : "")}
        {...attrs(look)}
      >
        {phone && (
          <div className="device-bar">
            <button onClick={switchDevice}>
              <Laptop size={16} />
              Back to laptop
            </button>
            <span>390 px</span>
            <button onClick={() => open("gallery")}>
              <Palette size={16} /> Designs
            </button>
          </div>
        )}
        {render(look)}
        {live && <ConnectionBar status={sync} doc={current} />}
        <Presence>
          {popup && !inline && (
            <Modal
              key={popup.name}
              variant={variant}
              title={
                popup.request !== undefined
                  ? "Review connection"
                  : variant === "quick"
                    ? "Quick entry"
                    : titles[popup.name]
              }
              close={close}
              wide={pnl === "gallery"}
            >
              {(pnl === "library" || pnl === "search") && (
                <TaskLibrary
                  initial={pnl === "search" ? "Search" : "Inbox"}
                  data={data}
                  shelf={shelf}
                  now={completedAt}
                  baseCategory={baseCategory}
                  change={(plan, text) => change({ ...data, ...plan }, text)}
                  edit={(i) => showPlanner(i, true)}
                  viewShelf={showReading}
                  plan={planInbox}
                />
              )}
              {pnl === "flexible" && (
                <FlexibleRoutines
                  data={data}
                  date={param.date}
                  clock={clock}
                  review={popup.reviewRoutines}
                  save={(next, text) => change({ ...data, ...next }, text)}
                />
              )}
              {pnl === "weekly" && (
                <WeeklyEditor
                  date={param.date}
                  items={items}
                  targets={weekly}
                  baseCategory={baseCategory}
                  plan={planGoal}
                  edit={(i) => showPlanner(i, true)}
                  save={(list) =>
                    change({ ...data, weekly: list }, "Weekly goals saved")
                  }
                />
              )}
              {pnl === "gcal" && (
                <GoogleCalendar
                  schedule={schedule}
                  date={date}
                  items={data.items}
                  series={data.series}
                  calendar={data.calendar}
                  live={live}
                  save={saveCalendar}
                />
              )}
              {pnl === "googleEvent" && popup.item && (
                <>
                  <h3>{popup.item.title}</h3>
                  <p className="note">
                    {label(popup.item.date)} ·{" "}
                    {popup.item.start !== null
                      ? time(popup.item.start)
                      : "All day"}
                    <br />
                    Read-only from Google Calendar. Edit the original there,
                    then refresh your calendar in Desk.
                  </p>
                  <button className="btn" onClick={() => open("gcal")}>
                    Google Calendar
                  </button>
                </>
              )}
              {pnl === "gallery" && (
                <Designs
                  render={(look) => render(look, true)}
                  look={look}
                  phone={phone}
                  resolve={(theme) => remembered(prefs, theme)}
                  favorites={favorites}
                  star={(id) =>
                    setPrefs({
                      ...prefs,
                      favorites: favorites.includes(id)
                        ? favorites.filter((x) => x !== id)
                        : [...favorites.slice(-1), id],
                    })
                  }
                  apply={(look, nextPhone) => {
                    applyLook(look);
                    if (phone !== nextPhone) switchDevice();
                    tab(false);
                    setExpanded(false);
                    navigate("Planner");
                    close();
                  }}
                />
              )}
              {pnl === "available" && (
                <Available
                  {...param}
                  edit={(item) => open("edit", { item, date: item.date })}
                />
              )}
              {pnl === "routines" && (
                <>
                  <button
                    className="choice"
                    onClick={() => open("flexible", { date: param.date })}
                  >
                    <Repeat2 size={16} />
                    Flexible routines
                    <ChevronRight size={15} />
                  </button>
                  <Routines
                    schedule={schedule}
                    toggleNested={toggleNested}
                    nestedFor={(rules, day) =>
                      nestedGroups({ ...data, boundaries: rules }, day, clock)
                    }
                    date={param.date}
                    items={items}
                    rules={data.boundaries}
                    itemsFor={itemsFor}
                    save={(rule) =>
                      commitPlan(
                        applyBoundary(items, data.boundaries, rule, schedule),
                        rule.weekdays
                          ? "Updated repeating routines"
                          : "Routines updated for " + label(rule.date),
                      )
                    }
                  />
                </>
              )}
              {pnl === "shortcuts" && (
                <ShortcutGuide
                  back={past.current.at(-1)?.text}
                  forward={future.current.at(-1)?.text}
                  undo={() => stepHistory()}
                  redo={() => stepHistory(true)}
                />
              )}
              {pnl === "repeats" && (
                <>
                  <p className="note">
                    Resume from today. Dates missed during the pause stay clear.
                  </p>
                  {pausedItems(data.series).map((item) => (
                    <button
                      className="choice"
                      key={item.seriesId}
                      onClick={() => repeatAction(item, "resume")}
                    >
                      <Repeat2 size={16} />
                      <span>{item.title}</span>Resume
                    </button>
                  ))}
                </>
              )}
              {pnl === "log" && (
                <QuickLog
                  items={insightItems}
                  logs={logs}
                  live={live}
                  extras={extras}
                  saveExtras={setExtras}
                  log={upsertLog}
                  onMoneyAdded={(message) => {
                    close();
                    notify({ text: message });
                  }}
                />
              )}
              {itemEditor}
              {pnl === "filter" &&
                (["All items", "Remaining", "Tasks", "Events"] as Filter[]).map(
                  (f) => (
                    <button
                      key={f}
                      className="choice"
                      onClick={() => {
                        setFilter(f);
                        close();
                      }}
                    >
                      {f}
                      {f === filter && <Check size={17} />}
                    </button>
                  ),
                )}
              {pnl === "jump" && (
                <JumpDate
                  date={popup.date}
                  go={(next) => {
                    focusDay(next);
                    close();
                    navigate("Planner");
                  }}
                />
              )}
              {pnl === "earlier" && (
                <>
                  <p className="note">
                    Complete a task here to keep its original date.
                  </p>
                  {items
                    .filter(
                      (i) =>
                        i.date < TODAY &&
                        i.kind === "task" &&
                        !i.routineKey &&
                        !isExpired(i),
                    )
                    .map((i) => (
                      <button
                        className="choice"
                        key={i.id}
                        onClick={() => toggle(i)}
                      >
                        <span>
                          {i.title}
                          <small>
                            Planned {label(i.date)}
                            {i.completed
                              ? " · Done " + label(i.completed.slice(0, 10))
                              : ""}
                          </small>
                        </span>
                        {i.completed ? (
                          <Check size={17} />
                        ) : (
                          <span>Complete</span>
                        )}
                      </button>
                    ))}
                </>
              )}
              {(pnl === "brief" || pnl === "assistant") && (
                <DeskAssistant
                  data={data}
                  reviewRoutines={(day) =>
                    show({ name: "flexible", date: day, reviewRoutines: true })
                  }
                  shelf={shelf}
                  clock={clock}
                  live={live}
                  initialDate={
                    pnl === "assistant" ||
                    page !== "Planner" ||
                    param.date < clock.today
                      ? clock.today
                      : param.date
                  }
                  initialIntent={pnl === "assistant" ? "late" : "plan"}
                  pendingCount={pendingCount}
                  syncing={sync !== "saved"}
                  verify={verifyPreview}
                  applyChanges={(rows, d) => {
                    commitPlan({ items: rows }, "Applied plan", d);
                    setDate(d);
                    setFilter("All items");
                    setCategory("");
                    if (page !== "Planner") navigate("Planner");
                  }}
                  openPlan={(item, existing) =>
                    showPlanner(
                      { ...item, category: item.category || baseCategory },
                      existing,
                    )
                  }
                  inbox={() => open("proposals")}
                  close={close}
                />
              )}
              {pnl === "connections" && live && (
                <Connections request={popup.request} />
              )}
              {pnl === "proposals" && live && (
                <Proposals
                  checkInbox={checkInbox}
                  focusId={popup.proposalId}
                  status={sync}
                  isCurrent={isCurrent}
                  syncInbox={syncInbox}
                  zone={zone}
                  connections={() => open("connections")}
                />
              )}
              {(pnl === "schedule" || pnl === "vacations") && (
                <ScheduleSettings
                  section={pnl === "vacations" ? "vacations" : "zone"}
                  schedule={schedule ?? defaultSchedule(zone)}
                  items={items}
                  date={param.date}
                  series={data.series}
                  routines={data.routines}
                  preview={zonePreview}
                  onPreview={setZonePreview}
                  editItem={(item) => open("edit", { item })}
                  onChange={(next) => {
                    const revised = reviseSchedule(
                      schedule ?? defaultSchedule(zone),
                      next,
                      clock.today,
                    );
                    if (!validSchedule(revised)) {
                      notify({ text: "Check your schedule dates and hours." });
                      return;
                    }
                    change(
                      {
                        ...data,
                        schedule: revised,
                        items: data.items.filter((i) => i.kind !== "routine"),
                      },
                      "Schedule saved",
                    );
                  }}
                />
              )}
              {pnl === "settings" && (
                <>
                  <button className="choice" onClick={() => open("schedule")}>
                    <CalendarClock size={18} />
                    Time zones, profiles &amp; vacations
                    <ChevronRight size={15} />
                  </button>
                  <button className="choice" onClick={() => open("library")}>
                    <Inbox size={18} />
                    Task inbox
                    <ChevronRight size={15} />
                  </button>
                  <button className="choice" onClick={() => open("search")}>
                    <History size={18} />
                    Search desk · ⌘ K<ChevronRight size={15} />
                  </button>
                  <button className="choice" onClick={() => open("flexible")}>
                    <Repeat2 size={18} />
                    Flexible routines
                    <ChevronRight size={15} />
                  </button>
                  <button className="choice" onClick={() => open("weekly")}>
                    <Repeat2 size={18} />
                    Weekly goals
                    <ChevronRight size={15} />
                  </button>
                  <button className="choice" onClick={() => open("gcal")}>
                    <CalendarDays size={18} />
                    Google Calendar
                    <ChevronRight size={15} />
                  </button>
                  {connection ? (
                    <>
                      <p className="note">
                        {zone} ·{" "}
                        {sync === "saved"
                          ? connection.local
                            ? "Saved on this Mac"
                            : "Synced"
                          : sync === "saving"
                            ? "Saving…"
                            : "Check connection"}
                        {imported && (
                          <>
                            <br />
                            {imported.count} Notion items copied on{" "}
                            {label(imported.asOf, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </>
                        )}
                      </p>
                      <button
                        className="choice"
                        onClick={() => open("connections")}
                      >
                        <Plug size={18} />
                        Connections
                        <ChevronRight size={15} />
                      </button>
                      <ManageCategories
                        custom={prefs.categories ?? []}
                        save={(categories) =>
                          setPrefs((current) => ({ ...current, categories }))
                        }
                      />
                      <BackupControls
                        doc={current}
                        local={connection.local}
                        status={sync}
                        restore={(next) => {
                          receive(next, true);
                          close();
                          notify({ text: "Backup restored" });
                        }}
                      />
                    </>
                  ) : (
                    <p className="note">
                      Fictional week · March 1, 2027 at 4:20 PM
                      <br />
                      Changes stay in this browser.
                    </p>
                  )}
                  {(
                    [
                      ["shortcuts", Keyboard, "Shortcuts & history · ?"],
                      ["gallery", Brush, "Designs"],
                      ["routines", SunIcon, "Daily routines"],
                      ["available", Clock, "Available time"],
                      ["log", NotebookTabs, "Quick log · L"],
                      ["jump", CalendarClock, "Jump to date · G"],
                      ["earlier", History, "Earlier tasks"],
                      ["brief", Sparkles, "Desk assistant · A"],
                    ] as const
                  ).map(([action, Icon, title]) => (
                    <button
                      key={action}
                      className="choice"
                      onClick={() => open(action)}
                    >
                      <Icon size={18} />
                      {title}
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {pausedItems(data.series).length > 0 && (
                    <button className="choice" onClick={() => open("repeats")}>
                      <Repeat2 size={18} />
                      Paused repeats
                      <ChevronRight size={15} />
                    </button>
                  )}
                  {!live && (
                    <button
                      className="choice"
                      onClick={() => {
                        if (!reset) {
                          confirmReset(true);
                          return;
                        }
                        try {
                          for (const k of [
                            key,
                            ...[
                              "shelf",
                              "logs-view",
                              "snapshots",
                              "money",
                              "goals",
                            ].map((s) => "sunnys-desk:" + s),
                          ])
                            localStorage.removeItem(k);
                          sessionStorage.removeItem(pageKey);
                        } catch {}
                        location.reload();
                      }}
                    >
                      <RotateCcw size={17} />
                      {reset
                        ? "Clear all local edits and restore sample? Click to confirm"
                        : "Reset sample data and designs"}
                    </button>
                  )}
                </>
              )}
            </Modal>
          )}
        </Presence>
        <Presence>
          {changedStyle ? (
            <div className="style-flash" role="status">
              <Palette size={16} />
              {changedStyle}
            </div>
          ) : null}
        </Presence>
        <Presence>
          {pending && (
            <Modal title="Discard your edits?" close={() => setPending(null)}>
              <p className="note">
                You have unsaved changes to{" "}
                {popup?.fields?.title.trim() || "this item"}.
              </p>
              <div className="flex gap-2 justify-end">
                <button className="btn" onClick={() => display(pending)}>
                  Discard edits
                </button>
                <button
                  autoFocus
                  className="btn primary"
                  onClick={() => setPending(null)}
                >
                  Keep editing
                </button>
              </div>
            </Modal>
          )}
        </Presence>
        <Presence>
          {notice && (!popup || !notice.history) && (
            <div className="toast" role="status">
              <span key={notice.text}>{notice.text}</span>
              {notice.history && future.current.length > 0 && (
                <button onClick={() => stepHistory(true)}>
                  <Redo2 size={15} />
                  Redo
                </button>
              )}
              {notice.history && past.current.length > 0 && (
                <button onClick={() => stepHistory()}>
                  <Undo2 size={15} />
                  Undo
                </button>
              )}
              <IconBtn
                label="Dismiss message"
                icon={X}
                onClick={() => notify(null)}
              />
            </div>
          )}
        </Presence>
      </div>
    </CategoriesProvider>
  );
}
