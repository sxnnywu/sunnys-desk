"use client";

import { useEffect, useState } from "react";
import { migrateShelf, type ShelfState } from "../lib/shelf";
import { DEMO_TODAY, addDays } from "../lib/planner";
import {
  defaultMoney,
  emptyExtras,
  type ExtrasData,
  type MoneyData,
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
  shelf: [],
  money: exampleMoney,
  goals: [],
  logView: "Money",
  snapshots: [722, 743, 774, 802, 816].map((count, i) => ({
    date: addDays(DEMO_TODAY, (i - 4) * 7),
    count,
  })),
};

// Demo storage keeps the item array and tag preferences together. Read the
// previous array format on demand and only replace it after a successful edit.
const demoKey = "sunnys-desk:shelf";
export function useShelf({
  live,
  extras = emptyExtras,
  saveExtras,
}: ExtraStore) {
  const [sample, setSample] = useState<ShelfState>({ shelf: [] });
  const [error, setError] = useState("");
  useEffect(() => {
    if (live) return;
    function load() {
      try {
        const data = JSON.parse(localStorage.getItem(demoKey) ?? "[]");
        setSample(migrateShelf(Array.isArray(data) ? { shelf: data } : data));
        setError("");
      } catch {
        setError(
          "Couldn't read the saved demo Shelf. Your browser copy is unchanged.",
        );
      }
    }
    load();
    function sync(event: Event) {
      setSample((event as CustomEvent<ShelfState>).detail);
    }
    window.addEventListener(demoKey, sync);
    return () => window.removeEventListener(demoKey, sync);
  }, [live]);
  function save(next: ShelfState) {
    if (live) return saveExtras({ ...emptyExtras, ...extras, ...next });
    if (error) throw new RangeError(error);
    try {
      localStorage.setItem(demoKey, JSON.stringify(next));
    } catch {
      throw new RangeError(
        "Couldn't save to browser storage. Check available space.",
      );
    }
    window.dispatchEvent(new CustomEvent(demoKey, { detail: next }));
  }
  const state = live ? extras : sample;
  return [
    state.shelf ?? emptyExtras.shelf,
    save,
    state.shelfTags,
    error,
  ] as const;
}
