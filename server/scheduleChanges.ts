import { randomUUID } from "node:crypto";
import type { PlannerChange, Proposal } from "../lib/changeTypes";
import { validDesk } from "../lib/deskFormat";
import type { Routine, RoutineData, RoutineRecord } from "../lib/flexible";
import { prepareChanges } from "../lib/plannerChanges";
import type { Item } from "../lib/planner";
import type { Series } from "../lib/recurrence";
import { digest, type Grant } from "./mcpAuth";
import { prepareRoutineRequest } from "./routineProposals";
import type { RoutineCommand } from "./routineTools";
import {
  prepareScheduleSettings,
  type ScheduleCommand,
} from "./scheduleSettings";
import { mutateDesk, readDesk, type Stored } from "./storage";

type Command =
  RoutineCommand | { action: "settings"; settings: ScheduleCommand };
type Submission = {
  requestId: string;
  version: string;
  summary?: string;
} & (
  | { changes: PlannerChange[]; direct: boolean; command?: never }
  | { command: Command; direct: false; changes?: never }
);
type Entry = Omit<Proposal, "canUndo"> & {
  grantId: string;
  requestKey: string;
  fingerprint: string;
  base: string;
  changes?: PlannerChange[];
  command?: Command;
};
type Planner = {
  data: RoutineData & { removed?: { id: string }[] };
};
type Patches<T> = { remove: string[]; restore: [number, T][] };
export type ChangeHistory = {
  requests: Entry[];
  undo?: {
    id: string;
    items: Patches<Item>;
    series: Patches<Series>;
    boundaries?: RoutineData["boundaries"];
    schedule?: RoutineData["schedule"] | null;
    routines?: Patches<Routine> | null;
    routineRecords?: Patches<RoutineRecord> | null;
  };
};

const stale = "Your planner changed. Ask for a fresh suggestion.";
const missing = "This request is no longer available.";
const noAccess =
  "This connection is read only. Check access in Desk settings → Connections.";
const canSubmit = (grant: Grant) =>
  !!grant.active &&
  grant.changes === true &&
  (grant.mode === "propose" || grant.mode === "direct");
const entries = (record: Stored) => record.history?.requests ?? [];
const pending = (record: Stored, entry: Entry) =>
  entry.status === "pending" && entry.base === record.version;
export const pendingCount = (record: Stored) =>
  entries(record).filter((entry) => pending(record, entry)).length;

// Never serialize a stored request, grant or undo patch in an API response.
function project(record: Stored, entry: Entry, authorized = true): Proposal {
  const {
    id,
    client,
    summary,
    createdAt,
    updatedAt,
    direct,
    preview,
    reasons,
  } = entry;
  const status =
    entry.status === "pending" && (!pending(record, entry) || !authorized)
      ? "stale"
      : entry.status;
  return {
    id,
    client,
    summary,
    createdAt,
    updatedAt,
    direct,
    preview,
    status,
    reasons:
      status === "stale"
        ? [
            ...reasons,
            authorized
              ? stale
              : "This app no longer has access to suggest changes.",
          ]
        : reasons,
    canUndo: status === "applied" && record.history?.undo?.id === entry.id,
  };
}

export function inbox(record: Stored, connections: Grant[]) {
  const active = new Set(connections.filter(canSubmit).map((g) => g.id));
  return {
    version: record.version,
    proposals: entries(record).map((e) =>
      project(record, e, active.has(e.grantId)),
    ),
  };
}

// Keep one inverse patch. Private notes and import IDs stay server-side, and
// there is no need to copy the rest of the planner or unrelated logs.
function inverse<T extends { id: string }>(
  before: T[],
  after: T[],
): Patches<T> {
  const next = new Map(after.map((row) => [row.id, row]));
  const restore: [number, T][] = [];
  before.forEach((row, index) => {
    const updated = next.get(row.id);
    if (row === updated || JSON.stringify(row) === JSON.stringify(updated)) {
      next.delete(row.id);
    } else restore.push([index, row]);
  });
  return { remove: [...next.keys()], restore };
}
function revert<T extends { id: string }>(rows: T[], patch: Patches<T>) {
  const remove = new Set(patch.remove);
  const result = rows.filter((row) => !remove.has(row.id));
  for (const [index, row] of patch.restore) result.splice(index, 0, row);
  return result;
}

function saveEntry(record: Stored, entry: Entry, document?: unknown): Stored {
  const previous = entries(record).filter((other) => other.id !== entry.id);
  // Keep pending proposals, even when more recent actions fill the activity
  // list. A retry of an evicted edit still carries a superseded version.
  let retained = 0;
  const requests = [
    entry,
    ...previous.filter(
      (e) =>
        pending(record, e) ||
        e.id === record.history?.undo?.id ||
        retained++ < 49,
    ),
  ];
  if (document === undefined)
    return { ...record, history: { ...record.history, requests } };
  if (
    !validDesk(document) ||
    Buffer.byteLength(JSON.stringify(document)) > 3500000
  )
    throw new RangeError("This change would exceed the planner limits.");
  const before = (record.document as Planner).data;
  const after = (document as Planner).data;
  const undo =
    entry.status === "applied"
      ? {
          id: entry.id,
          items: inverse(before.items, after.items),
          series: inverse(before.series, after.series),
          ...(before.boundaries !== after.boundaries && {
            boundaries: before.boundaries,
          }),
          ...(before.schedule !== after.schedule && {
            schedule: before.schedule ?? null,
          }),
          ...((before.routines !== after.routines ||
            before.routineRecords !== after.routineRecords) && {
            routines: before.routines
              ? inverse(before.routines, after.routines ?? [])
              : null,
            routineRecords: before.routineRecords
              ? inverse(before.routineRecords, after.routineRecords ?? [])
              : null,
          }),
        }
      : undefined;
  return { version: randomUUID(), document, history: { requests, undo } };
}

function lookup(record: Stored, grant: Grant, requestId: string) {
  const key = digest(requestId);
  return entries(record).find(
    (e) => e.grantId === grant.id && e.requestKey === key,
  );
}

function receipt(record: Stored, grant: Grant, requestId: string) {
  const entry = lookup(record, grant, requestId);
  if (!entry) throw new RangeError(missing);
  return {
    ...project(record, entry),
    requestId,
    version: record.version,
    reviewUrl: new URL(
      "/?live=1&proposals=1&proposal=" + encodeURIComponent(entry.id),
      grant.resource,
    ).href,
  };
}

export async function changeStatus(grant: Grant, requestId: string) {
  if (!canSubmit(grant)) throw new RangeError(noAccess);
  return receipt((await readDesk()).record, grant, requestId);
}

function prepareCommand(
  document: unknown,
  command: Command,
  now: Date,
  id: string,
) {
  return command.action === "settings"
    ? prepareScheduleSettings(document, command.settings, now, id)
    : prepareRoutineRequest(document, command, now, id);
}

export async function submitChange(grant: Grant, input: Submission) {
  if (!canSubmit(grant)) throw new RangeError(noAccess);
  const { requestId, version, changes, command, summary } = input;
  const fingerprint = digest(JSON.stringify(input));
  const id = randomUUID();
  const result = await mutateDesk((record) => {
    const existing = lookup(record, grant, requestId);
    if (existing) {
      if (existing.fingerprint !== fingerprint)
        throw new RangeError(
          "This request ID was already used with different details.",
        );
      return record;
    }
    if (version !== record.version) throw new RangeError(stale);
    const now = new Date();
    const plan = command
      ? prepareCommand(record.document, command, now, id)
      : prepareChanges(record.document, changes, now, id);
    const reasons = [...plan.reasons];
    if (input.direct && grant.mode !== "direct")
      reasons.push("This connection requires approval for every change.");
    const direct =
      !command &&
      input.direct &&
      grant.mode === "direct" &&
      changes.length === 1 &&
      !reasons.length;
    if (!direct && pendingCount(record) >= 24)
      throw new RangeError(
        "Review or dismiss pending suggestions before sending more.",
      );
    const entry: Entry = {
      id,
      grantId: grant.id,
      client: grant.name,
      requestKey: digest(requestId),
      fingerprint,
      base: version,
      summary,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      direct,
      preview: plan.preview,
      reasons,
      status: direct ? "applied" : "pending",
      changes: direct ? undefined : changes,
      command,
    };
    if (Buffer.byteLength(JSON.stringify(entry)) > 48000)
      throw new RangeError("This preview is too large. Try fewer changes.");
    return saveEntry(record, entry, direct ? plan.document : undefined);
  });
  return receipt(result, grant, requestId);
}

export type Decision = {
  id: string;
  action: "approve" | "dismiss" | "undo";
  version: string;
};

// Called only by the owner endpoint. No request body can supply a replacement
// plan. On approval recompute from the stored inputs and compare the preview.
export async function decideChange(
  { id, action, version }: Decision,
  connections: Grant[],
) {
  return mutateDesk((record) => {
    const entry = entries(record).find((e) => e.id === id);
    if (!entry) throw new RangeError(missing);
    const now = new Date();
    const updatedAt = now.toISOString();
    if (action === "dismiss" && entry.status === "pending")
      return saveEntry(record, {
        ...entry,
        status: "dismissed",
        changes: undefined,
        command: undefined,
        updatedAt,
      });
    if (record.version !== version) throw new RangeError(stale);
    if (action === "undo") {
      const undo = record.history?.undo;
      if (entry.status !== "applied" || undo?.id !== id)
        throw new RangeError(
          "A more recent edit prevents undoing this change.",
        );
      const doc = record.document as Planner;
      // Undo the plan, keeping any link assigned, replaced or removed since
      // that edit. A removed addition leaves its calendar link for review.
      const current = new Map(doc.data.items.map((item) => [item.id, item]));
      const items = revert(doc.data.items, undo.items).map((item) => {
        const live = current.get(item.id);
        if (!live || live === item) return item;
        if (
          live.google?.source === "published" ||
          item.google?.source === "published"
        )
          return { ...item, google: live.google };
        return item;
      });
      const series = revert(doc.data.series, undo.series);
      const restored = new Set(undo.items.restore.map(([, i]) => i.id));
      return saveEntry(
        record,
        { ...entry, status: "undone", updatedAt },
        {
          ...doc,
          data: {
            ...doc.data,
            items,
            series,
            ...(undo.boundaries && { boundaries: undo.boundaries }),
            ...(undo.schedule !== undefined && {
              schedule: undo.schedule ?? undefined,
            }),
            ...(undo.routines !== undefined && {
              routines: undo.routines
                ? revert(doc.data.routines ?? [], undo.routines)
                : undefined,
            }),
            ...(undo.routineRecords !== undefined && {
              routineRecords: undo.routineRecords
                ? revert(doc.data.routineRecords ?? [], undo.routineRecords)
                : undefined,
            }),
            ...(doc.data.removed && {
              removed: doc.data.removed.filter((x) => !restored.has(x.id)),
            }),
          },
        },
      );
    }
    if (
      action !== "approve" ||
      !pending(record, entry) ||
      (!entry.changes && !entry.command)
    )
      throw new RangeError(stale);
    if (!connections.some((g) => g.id === entry.grantId && canSubmit(g)))
      throw new RangeError(
        "This app no longer has permission to suggest changes.",
      );
    const plan = entry.command
      ? prepareCommand(record.document, entry.command, now, id)
      : prepareChanges(record.document, entry.changes!, now, id);
    if (
      JSON.stringify(entry.preview) !== JSON.stringify(plan.preview) ||
      plan.reasons.some((r) => !entry.reasons.includes(r))
    )
      throw new RangeError(stale);
    return saveEntry(
      record,
      {
        ...entry,
        status: "applied",
        changes: undefined,
        command: undefined,
        updatedAt,
      },
      plan.document,
    );
  });
}
