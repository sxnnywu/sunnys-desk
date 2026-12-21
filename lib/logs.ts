import { DEMO_TODAY } from "./planner.ts";

export const meals = [
  "Meal",
  "Breakfast",
  "Brunch",
  "Lunch",
  "Dinner",
  "Snack",
  "Drink",
] as const;

export type Activity = {
  id: string;
  date: string;
  title: string;
  meal?: (typeof meals)[number];
  note?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  // Retain details from entries saved before time moved to the planner.
  start?: number;
  minutes?: number;
  companion?: string;
  itemId?: string;
};

export const sampleLogs: Activity[] = [
  { id: "l3", date: DEMO_TODAY, title: "Walk in the park" },
  {
    id: "l2",
    date: DEMO_TODAY,
    title: "Oatmeal with berries",
    meal: "Breakfast",
  },
  { id: "l1", date: DEMO_TODAY, title: "Morning workout" },
];
