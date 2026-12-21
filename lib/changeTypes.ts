export type ChangeMode = "read" | "propose" | "direct";

export type PlannerChange = {
  action: "add" | "edit" | "complete" | "reopen" | "delete";
  date: string;
  id?: string;
  title?: string;
  kind?: "task" | "event" | "flex";
  toDate?: string;
  start?: string | null;
  end?: string | null;
  timeMode?: "floating" | "anchored";
  timeZone?: string;
  endTimeZone?: string;
  endDate?: string;
  category?: string;
  minutes?: number;
  due?: string | null;
};

export type ChangeSnapshot = {
  id: string;
  date: string;
  title: string;
  start: string | null;
  end: string | null;
  automaticEnd: boolean;
  details?: string[];
  category: string;
  kind: string;
  completed: boolean;
  minutes?: number;
  due?: string;
};

export type ChangePreview = {
  before: ChangeSnapshot | null;
  after: ChangeSnapshot | null;
  indirect?: boolean;
};

export type Proposal = {
  id: string;
  client: string;
  summary?: string;
  status: "pending" | "applied" | "dismissed" | "undone" | "stale";
  createdAt: string;
  updatedAt: string;
  direct: boolean;
  preview: ChangePreview[];
  reasons: string[];
  canUndo: boolean;
};
