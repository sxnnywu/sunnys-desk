"use client";

import { useEffect, useState } from "react";
import { DEMO_TODAY, addDays } from "../lib/planner";
import {
  defaultMoney,
  emptyExtras,
  type ExtrasData,
  type MoneyData,
  type Reading,
} from "../lib/extrasData";

export type ExtraStore = {
  live: boolean;
  extras?: ExtrasData;
  saveExtras: (next: ExtrasData) => void;
};
// Keep the original browser keys for the demo. Personal records use only
// the same store as the planner, including on their first, empty render.
export function useExtra<K extends keyof ExtrasData>(
  { live, extras = emptyExtras, saveExtras }: ExtraStore,
  key: K,
) {
  const storageKey = "sunnys-desk:" + (key === "logView" ? "logs-view" : key);
  const [sample, setSample] = useState<ExtrasData[K]>(() =>
    live ? emptyExtras[key] : demoExtras[key],
  );
  useEffect(() => {
    if (live) return;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored !== null) setSample(JSON.parse(stored));
    } catch {
      /* Leave the sample usable without browser storage. */
    }
    // The keyboard shortcut can open Quick log on top of Logs.
    function sync(event: Event) {
      setSample((event as CustomEvent<ExtrasData[K]>).detail);
    }
    window.addEventListener(storageKey, sync);
    return () => window.removeEventListener(storageKey, sync);
  }, [storageKey, live]);
  function save(next: ExtrasData[K]) {
    if (live) {
      saveExtras({ ...emptyExtras, ...extras, [key]: next });
      return;
    }
    window.dispatchEvent(new CustomEvent(storageKey, { detail: next }));
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  }
  return [live ? (extras[key] ?? emptyExtras[key]) : sample, save] as const;
}

const starters: Reading[] = [
  {
    id: "book",
    title: "Pride and Prejudice",
    kind: "Book",
    status: "Continue",
    resume: "Jane Austen · Chapter 8",
  },
  {
    id: "idea",
    title: "What does an AI model remember?",
    kind: "Question",
    status: "Continue",
    resume: "Look up context windows",
  },
  {
    id: "psych",
    title: "Why some habits stick",
    kind: "Article",
    status: "Continue",
    resume: "Section 2 · Cues",
  },
  {
    id: "pod",
    title: "A brief history of colour",
    kind: "Podcast",
    status: "Saved",
    context: "On a walk",
    minutes: 18,
  },
  {
    id: "book2",
    title: "A Room of One’s Own",
    kind: "Book",
    status: "Saved",
    resume: "Virginia Woolf",
  },
  {
    id: "film",
    title: "How film scores tell a story",
    kind: "Video",
    status: "Saved",
    context: "At my desk",
    minutes: 12,
  },
];

const exampleMoney: MoneyData = {
  entries: [
    {
      id: "m1",
      date: DEMO_TODAY,
      type: "Expense",
      label: "Eating out",
      cents: 620,
    },
    {
      id: "m2",
      date: addDays(DEMO_TODAY, -2),
      type: "Expense",
      label: "Clothes",
      cents: 3900,
    },
    {
      id: "m3",
      date: addDays(DEMO_TODAY, -3),
      type: "Income",
      label: "Internship",
      cents: 48000,
    },
  ],
  labels: defaultMoney.labels,
};
const demoExtras: ExtrasData = {
  shelf: starters,
  money: exampleMoney,
  goals: [],
  logView: "Money",
  snapshots: [722, 743, 774, 802, 816].map((count, i) => ({
    date: addDays(DEMO_TODAY, (i - 4) * 7),
    count,
  })),
};

export function useShelf(store: ExtraStore) {
  return useExtra(store, "shelf");
}
