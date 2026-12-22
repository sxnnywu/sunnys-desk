import type { ShelfState } from "./shelf.ts";
export type { Reading } from "./shelf.ts";

export type Flow = "Expense" | "Income";
export type Transaction = {
  id: string;
  date: string;
  type: Flow;
  cents: number;
  label: string;
  note?: string;
};
export type MoneyData = {
  entries: Transaction[];
  labels: Record<Flow, string[]>;
};
export type Goal = {
  id: string;
  kind: "time" | "spending" | "shelf" | "followers";
  target: number;
  category?: string;
  due?: string;
};
export type ExtrasData = ShelfState & {
  money: MoneyData;
  snapshots: { date: string; count: number }[];
  logView: "Money" | "Meals" | "Activity";
  goals: Goal[];
};

export const defaultMoney: MoneyData = {
  entries: [],
  labels: {
    Expense: ["Groceries", "Eating out", "Clothes", "Rent", "Other"],
    Income: ["Internship", "Content", "Other"],
  },
};

export const emptyExtras: ExtrasData = {
  shelf: [],
  money: defaultMoney,
  snapshots: [],
  logView: "Money",
  goals: [],
};
