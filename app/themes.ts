export const layouts = [
  {
    id: "notebook",
    name: "Notebook",
    type: "Sans",
    art: "none",
    detail: "A daily page with a month in the margin",
  },
  {
    id: "timeline",
    name: "Timeline",
    type: "Newsreader",
    art: "none",
    detail: "Follow the day from morning to night",
  },
  {
    id: "board",
    name: "Weekboard",
    type: "Sans",
    art: "none",
    detail: "Drag cards between days",
  },
  {
    id: "calendar",
    name: "Calendar",
    type: "System",
    art: "none",
    detail: "Time blocks with a daily agenda",
  },
  {
    id: "focus",
    name: "Focus",
    type: "Sans",
    art: "none",
    detail: "One task at a time",
  },
] as const;
export const originals = [
  { id: "desk", name: "Sunny’s Desk", type: "Fraunces", art: "cat" },
  { id: "romance", name: "Rom-Com", type: "DM Serif", art: "romance" },
  { id: "coast", name: "West Coast", type: "Playfair", art: "coast" },
  { id: "zen", name: "Zen", type: "Lora", art: "zen" },
  { id: "clean", name: "Linen", type: "Sans", art: "none" },
  { id: "linear", name: "Midnight", type: "Sans", art: "none" },
  { id: "press", name: "Sunday Edition", type: "Newsreader", art: "press" },
  { id: "mac", name: "Desktop", type: "System", art: "none" },
  { id: "diary", name: "Dear Diary", type: "Caveat", art: "romance" },
  { id: "library", name: "Reading Room", type: "Playfair", art: "cat" },
  { id: "retro", name: "Floppy Disk", type: "Mono", art: "pixel" },
  { id: "swiss", name: "Zürich", type: "Helvetica", art: "swiss" },
  { id: "city", name: "City Lights", type: "Bricolage", art: "city" },
  { id: "pop", name: "Jellybean", type: "Bricolage", art: "pop" },
  { id: "luxe", name: "Monogram", type: "Newsreader", art: "monogram" },
] as const;
export const themes = [...layouts, ...originals] as const;
export type Theme = (typeof themes)[number];
export type ThemeId = Theme["id"];
export const shades = [
  { id: "blush", name: "Blush" },
  { id: "focus", name: "Peach" },
  { id: "butter", name: "Butter" },
  { id: "board", name: "Mint" },
  { id: "notebook", name: "Sky" },
  { id: "calendar", name: "Periwinkle" },
  { id: "timeline", name: "Lilac" },
] as const;
export const timelineModes = ["daily", "continuous", "split"] as const;
export type TimelineMode = (typeof timelineModes)[number];
export const taskEditors = ["inline", "panel", "quick"] as const;
export type TaskEditor = (typeof taskEditors)[number];
export type Look = {
  mode?: TimelineMode;
  editor?: TaskEditor;
  splitRatio?: number;
  calendarText?: 10 | 11 | 12;
  hourHeight?: number;
  fitCalendar?: boolean;
  body?: "DM Sans" | "System" | "Bricolage";
  colorStrength?: "Light" | "Pastel" | "Rich";
  theme: ThemeId;
  palette?: ThemeId | (typeof shades)[number]["id"];
  type?: Theme["type"];
  spacing?: "Standard" | "Compact" | "Airy";
  cover?: boolean;
};
export function isLayout(id: ThemeId) {
  return layouts.some((t) => t.id === id);
}
export function getTheme(id: string) {
  return themes.find((t) => t.id === id) ?? themes[0];
}
export function attrs(look: Look) {
  return {
    "data-body": look.theme === "timeline" ? look.body || "DM Sans" : undefined,
    "data-strength":
      look.theme === "timeline" ? look.colorStrength || "Pastel" : undefined,
    "data-spacing": look.spacing || "Standard",
    "data-layout": isLayout(look.theme) ? "new" : "classic",
    "data-theme": look.theme,
    "data-palette": look.palette || look.theme,
    "data-type": look.type || getTheme(look.theme).type,
  };
}
